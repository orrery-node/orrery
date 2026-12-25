// The last step of the build: tsx devtools/vendor.ts <dist>
//
// A node uses two libraries, @solana/web3.js and bs58. Listed as dependencies they bring dozens of packages and
// thousands of files along, in whatever versions npm finds on the day of the install. Here the parts a node uses are
// written into the package itself, as dist/vendor/*.js, from the versions pnpm-lock.yaml pins. Installing orrery-node
// then fetches orrery-node and nothing else, and what runs next to the wallet is what was tested, on every computer.
//
// The files stay readable: nothing is minified, and every part says which package, version and file it came from. The same
// lock file gives the same bytes on any computer, so a release can still be built again and compared.
import { build, type Plugin } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const NODE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIBS = { '@solana/web3.js': 'web3.js', bs58: 'bs58.js' } as const;
type Lib = keyof typeof LIBS;
const IMPORT = /^import (?:([\w$]+)|\{([^}]*)\}) from '([^'.][^']*)';$/gm;
const BUILTIN = new Set(builtinModules);

const filesOf = (dir: string): string[] => readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.js') && !f.startsWith('vendor')).sort();

/** What the compiled node takes from each library, read from its own import lines, so nothing has to be listed twice. */
export function used(dist: string): Record<Lib, string[]> {
  const names: Record<Lib, Set<string>> = { '@solana/web3.js': new Set(), bs58: new Set() };
  for (const f of filesOf(dist)) for (const [line, whole, some, from] of readFileSync(join(dist, f), 'utf8').matchAll(IMPORT)) {
    if (from!.startsWith('node:')) continue;
    if (!(from! in LIBS)) throw new Error(`${f}: ${line} is no library that is put inside the package`);
    if (whole) names[from as Lib].add('default');
    for (const n of some?.split(',') ?? []) if (n.trim()) names[from as Lib].add(n.trim().split(' as ')[0]!);
  }
  return { '@solana/web3.js': [...names['@solana/web3.js']].sort(), bs58: [...names.bs58].sort() };
}

// Node has had fetch of its own since 18, and web3.js takes that one when it is there. The older one it would fall back
// to brings a table of every Unicode domain name along, 300 KB of it.
const ownFetch: Plugin = {
  name: 'own-fetch',
  setup(b) {
    b.onResolve({ filter: /^node-fetch$/ }, () => ({ path: 'node-fetch', namespace: 'own-fetch' }));
    b.onLoad({ filter: /.*/, namespace: 'own-fetch' }, () => ({ contents: 'export default globalThis.fetch;', loader: 'js' }));
  },
};

type From = { name: string; version: string; dir: string };
const packageOf = (file: string): From => {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const p = join(dir, 'package.json');
    if (existsSync(p)) {
      const { name, version } = JSON.parse(readFileSync(p, 'utf8')) as { name?: string; version?: string };
      if (name && version) return { name, version, dir };
    }
    if (dir === dirname(dir)) throw new Error(`${file} is in no package`);
  }
};

async function bundle(lib: Lib, names: string[]): Promise<{ code: string; from: Map<string, From> }> {
  const out = await build({
    stdin: { contents: `export { ${names.join(', ')} } from '${lib}';`, resolveDir: NODE, sourcefile: 'names' },
    absWorkingDir: NODE,
    bundle: true, platform: 'node', format: 'esm', target: 'node22', write: false, metafile: true, logLevel: 'error', legalComments: 'none',
    // Native speed-ups of the websocket library. It asks for them and goes on without them.
    external: ['bufferutil', 'utf-8-validate'],
    plugins: [ownFetch],
    banner: { js: "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);" },
  });
  let code = out.outputFiles[0]!.text;
  const from = new Map<string, From>();
  // Where a package lies on this computer is not where it lies on another: what is written down is its name and version.
  for (const path of Object.keys(out.metafile.inputs).sort((a, b) => b.length - a.length)) {
    if (path === 'names' || path.startsWith('own-fetch:')) continue;
    const file = resolve(NODE, path), p = packageOf(file), id = `${p.name}@${p.version}`;
    from.set(id, p);
    code = code.replaceAll(path, `${id}/${relative(p.dir, file).split(sep).join('/')}`);
  }
  const left = code.match(/.*node_modules\/.*/);
  if (left) throw new Error(`${lib}: a path of this computer is still in it: ${left[0].slice(0, 200)}`);
  return { code: `// The parts of ${lib} that this package uses, put here by devtools/vendor.ts. Their licenses are in LICENSES.txt.\n${code}`, from };
}

const licenseOf = (p: From): string => {
  const file = readdirSync(p.dir).filter((f) => /^(licen[sc]e|copying)/i.test(f)).sort()[0];
  const said = (JSON.parse(readFileSync(join(p.dir, 'package.json'), 'utf8')) as { license?: string }).license;
  if (!file && !said) throw new Error(`${p.name} says no license`);
  return file ? readFileSync(join(p.dir, file), 'utf8').replaceAll('\r\n', '\n').trim() : `License: ${said}`;
};

/** Writes dist/vendor and points every import of the two libraries at it. */
export async function vendor(dist: string): Promise<{ packages: string[]; files: string[] }> {
  // Runs in a holder's browser and here, so it is written for both and goes in as it is.
  mkdirSync(join(dist, 'desk'), { recursive: true });
  copyFileSync(join(NODE, 'src/desk/pass.js'), join(dist, 'desk/pass.js'));
  const names = used(dist), out = join(dist, 'vendor'), all = new Map<string, From>();
  mkdirSync(out, { recursive: true });
  for (const lib of Object.keys(LIBS) as Lib[]) {
    if (!names[lib].length) continue;
    const { code, from } = await bundle(lib, names[lib]);
    for (const [id, p] of from) all.set(id, p);
    writeFileSync(join(out, LIBS[lib]), code);
  }
  const packages = [...all.keys()].sort();
  writeFileSync(join(out, 'LICENSES.txt'), `${packages.map((id) => `${id}\n\n${licenseOf(all.get(id)!)}\n`).join(`\n${'-'.repeat(80)}\n\n`)}`);
  for (const f of filesOf(dist)) {
    const path = join(dist, f), was = readFileSync(path, 'utf8'), up = '../'.repeat(f.split(sep).length - 1) || './';
    const now = was.replace(IMPORT, (line, _whole, _some, from: string) => (from in LIBS ? line.replace(`'${from}'`, `'${up}vendor/${LIBS[from as Lib]}'`) : line));
    if (now !== was) writeFileSync(path, now);
  }
  const files = [...filesOf(dist), ...Object.values(LIBS).map((f) => join('vendor', f))];
  for (const f of files) for (const [, from] of readFileSync(join(dist, f), 'utf8').matchAll(/(?:^(?:import|export)[^'"\n]*from |^import |\bimport\(|\brequire\()['"]([^'"]+)['"]/gm)) {
    if (from!.startsWith('.') || from!.startsWith('node:') || BUILTIN.has(from!) || (f.startsWith('vendor') && /^(bufferutil|utf-8-validate)$/.test(from!))) continue;
    throw new Error(`${f} still asks for ${from}`);
  }
  return { packages, files };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] ?? 'dist'), { packages } = await vendor(dist);
  // What a desk hands to web pages and to Python runs there and is written for them: it goes in as it is.
  for (const f of ['ask.js', 'ask.py']) copyFileSync(join(NODE, 'src/desk', f), join(dist, 'desk', f));
  // The types a TypeScript program gets for `import ... from 'orrery-node'`, beside the code they describe.
  copyFileSync(join(NODE, 'types/embed.d.ts'), join(dist, 'embed.d.ts'));
  console.log(`inside the package now: ${packages.join(', ')}`);
}
