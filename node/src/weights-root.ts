import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

/** One file a model is served from: its path under the folder given (with /), its size in bytes and its sha256. */
export type WeightsFile = { path: string; size: number; sha256: string };

const sha = (...parts: Buffer[]) => createHash('sha256').update(Buffer.concat(parts)).digest();
const byPath = (a: { path: string }, b: { path: string }) => Buffer.compare(Buffer.from(a.path, 'utf8'), Buffer.from(b.path, 'utf8'));

function fileSha256(full: string): Promise<string> {
  return new Promise((done, fail) => {
    const h = createHash('sha256');
    createReadStream(full).on('data', (c) => h.update(c)).on('error', fail).on('end', () => done(h.digest('hex')));
  });
}

/** The files under a folder (or the one file given) that a model is served from, sorted by path: every regular file,
 * symlinks followed as a Hugging Face cache keeps them, each folder once, anything whose name starts with a dot left out. */
export async function weightsFiles(at: string): Promise<WeightsFile[]> {
  const found: { full: string; path: string }[] = [];
  if (statSync(at).isFile()) found.push({ full: at, path: basename(at) });
  else {
    const seen = new Set<string>();
    const walk = (dir: string) => {
      const real = realpathSync(dir);
      if (seen.has(real)) return;
      seen.add(real);
      for (const name of readdirSync(dir)) {
        if (name.startsWith('.')) continue;
        const full = join(dir, name);
        const s = statSync(full);
        if (s.isDirectory()) walk(full);
        else if (s.isFile()) found.push({ full, path: relative(at, full).split(sep).join('/') });
      }
    };
    walk(at);
  }
  if (!found.length) throw new Error(`no files under ${at}`);
  found.sort(byPath);
  const files: WeightsFile[] = [];
  for (const f of found) files.push({ path: f.path, size: statSync(f.full).size, sha256: await fileSha256(f.full) });
  return files;
}

/** One file as a leaf: sha256(0x00, sha256 of its path, its size as 8 bytes big-endian, its sha256). */
export function weightsLeaf(f: WeightsFile): Buffer {
  const size = Buffer.alloc(8);
  size.writeBigUInt64BE(BigInt(f.size));
  return sha(Buffer.from([0]), sha(Buffer.from(f.path, 'utf8')), size, Buffer.from(f.sha256, 'hex'));
}

/** The root of a model's weight files: leaves sorted by path, each pair hashed as sha256(0x01, left, right) and an odd
 * one carried up, until one is left. The same files give the same root wherever they are hashed. */
export function weightsRoot(files: WeightsFile[]): string {
  if (!files.length) throw new Error('no files to hash');
  const sorted = [...files].sort(byPath);
  const twice = sorted.find((f, i) => i > 0 && f.path === sorted[i - 1].path);
  if (twice) throw new Error(`${twice.path} is listed twice`);
  let level = sorted.map(weightsLeaf);
  while (level.length > 1) {
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? sha(Buffer.from([1]), level[i], level[i + 1]) : level[i]);
    level = next;
  }
  return level[0].toString('hex');
}

const bytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} kB` : `${n} B`);

/** What orrery provider weights prints: each file, the root, and where it goes in provider.json, or whether it is the
 * same as a root someone states. */
export function weightsRootText(at: string, files: WeightsFile[], root: string, asked?: string): string {
  const total = files.reduce((a, f) => a + f.size, 0);
  const wide = Math.max(...files.map((f) => f.path.length));
  return [
    `${files.length} file${files.length === 1 ? '' : 's'}, ${bytes(total)}, under ${at}:`,
    ...files.map((f) => `  ${f.path.padEnd(wide)}  ${bytes(f.size).padStart(8)}  sha256 ${f.sha256.slice(0, 8)}\u2026${f.sha256.slice(-4)}`),
    `root ${root}`,
    asked === undefined
      ? `Put it in the model's weights in provider.json: "root": "${root}". Anyone with the same files gets the same root.`
      : asked === root ? `The same files as the root ${asked.slice(0, 8)}\u2026${asked.slice(-4)}.` : `Not the same files as the root ${asked.slice(0, 8)}\u2026${asked.slice(-4)}: these give ${root.slice(0, 8)}\u2026${root.slice(-4)}.`,
  ].join('\n');
}
