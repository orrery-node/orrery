// /run says which model fits a computer and the lines to type. A visitor who follows it meets `orrery join` next, which
// picks a model by the same memory: the two have to name the same one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstModel, FIRST_MODELS, KNOWN_UPSTREAMS } from '../src/provider/init.ts';
import { typedAs } from '../src/provider/always.ts';
import { modelAsk } from '../src/provider/join.ts';
import { COMPUTERS, INSTALL, ONE_LINE, osOf, toComputer } from '../../web/src/lib/first-computer.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the page and the join command pick the same model for the same memory', () => {
  for (const c of COMPUTERS) {
    const bytes = c.memoryGb * 2 ** 30;
    assert.deepEqual([c.model, c.gb], firstModel(bytes), `${c.label}`);
    assert.ok(modelAsk(null, { memoryBytes: bytes }).includes(`ollama pull ${c.model}`), `join asks for ${c.model} at ${c.label}`);
    assert.ok(c.gb * 1e9 * 2 <= bytes, `${c.model} leaves half of ${c.label} free, as the page says`);
  }
});

test('every model a computer can be given is on the page, and the sizes go up', () => {
  assert.deepEqual([...new Set(COMPUTERS.map((c) => c.model))].reverse(), FIRST_MODELS.map(([m]) => m));
  assert.deepEqual(COMPUTERS.map((c) => c.memoryGb), [...COMPUTERS.map((c) => c.memoryGb)].sort((a, b) => a - b));
});

test('what a phone sends has the whole command and a link to the lines', () => {
  const command = 'npx -y orrery-node join --paid-by orrerynode.com';
  const it = toComputer(command);
  assert.ok(it.text.endsWith(command), 'nothing after the command, so it can be copied to the end');
  assert.equal(it.url, 'https://orrerynode.com/run#start');
  assert.match(read('../../web/src/components/StartHere.tsx'), /id="start"/);
});

test('the lines name everything a bare computer lacks, with the Node.js the package asks for', () => {
  const lines = read('../../web/src/components/StartHere.tsx');
  const wants = (JSON.parse(read('../package.json')) as { engines: { node: string } }).engines.node.replace('>=', '');
  assert.ok(lines.includes(`Node.js ${wants} or newer`));
  // One line for each system, with Ollama in it, and Node.js in it or a word on where it comes from.
  assert.deepEqual(INSTALL.map((x) => x.os), ['Windows', 'Mac', 'Linux']);
  for (const x of INSTALL) {
    assert.match(x.line, /ollama/i, x.os);
    assert.match(`${x.line} ${x.then}`, /node/i, x.os);
    assert.doesNotMatch(x.line, /sudo|\n/, x.os);
  }
  assert.match(INSTALL[0]!.line, /OpenJS\.NodeJS\.LTS/);
  const byHand = lines.slice(lines.indexOf('<ol className="start__lines">'));
  assert.ok(byHand.indexOf('nodejs.org') < byHand.indexOf('{command}</code>') && byHand.indexOf('ollama.com/download') < byHand.indexOf('{pull}</code>'), 'what to install comes before what to type');
});

test('the page starts on the system it is read on, and on Windows where that says nothing', () => {
  const on = (ua: string) => INSTALL[osOf(ua)]!.os;
  assert.equal(on('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36'), 'Windows');
  assert.equal(on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19.0 Safari/605.1.15'), 'Mac');
  assert.equal(on('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36'), 'Linux');
  assert.equal(on('Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'), 'Windows');
  assert.equal(on('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'), 'Windows');
  assert.equal(on(''), 'Windows');
});

test('the page gives the picker the command it shows on its first screen', () => {
  const page = read('../../web/src/app/run/page.tsx');
  assert.match(page, /<StartHere command=\{init\} paid=\{free > 0\} pulls=\{has\(PULLS_FROM\)\} oneLine=\{oneLine\} share=\{share && /);
  assert.match(page, /<SendToComputer command=\{oneLine \? null : init\} \/>/);
  assert.doesNotMatch(page, /href="#steps"[^>]*>Run a node/);
  // The bar around it is drawn by this page's own styles: it lost its frame once, when another page let go of a shared one.
  const bar = /\n\.joinbar \{([^}]*)\}/.exec(read('../../web/src/app/run/run.css'))?.[1] ?? '';
  for (const rule of ['display: flex', 'gap: 16px', 'border: 1px solid']) assert.ok(bar.includes(rule), rule);
});

test('the page leaves the download to orrery join only once the release that does it is on npm', () => {
  const page = read('../../web/src/app/run/page.tsx'), lines = read('../../web/src/components/StartHere.tsx');
  assert.match(page, /const PULLS_FROM = '1\.17\.0';/);
  assert.match(lines, /\{!pulls && \(\s*<li>\s*<b>Give Ollama a model that fits<\/b>/, 'until then the model is a step of its own');
  assert.match(lines, /\{pulls && <p aria-live="polite">It asks once, then has Ollama download/);
});

const sh = read('../../web/public/join.sh'), ps1 = read('../../web/public/join.ps1');

test('the one line is the file this site serves, for every system, and does what the three steps do', () => {
  assert.deepEqual(ONE_LINE.map((x) => x.os), INSTALL.map((x) => x.os), 'the same tabs choose both');
  for (const x of ONE_LINE) {
    const file = { '/join.sh': sh, '/join.ps1': ps1 }[x.file];
    assert.ok(file, x.file);
    assert.ok(x.line.includes(`https://orrerynode.com${x.file}`), x.os);
    assert.ok(file.includes(`#   ${x.line}\n`), `${x.file} opens with the line that runs it`);
    assert.match(file, /npx(\.cmd)? -y orrery-node join/);
    assert.ok(file.includes('--paid-by') && file.includes('orrerynode.com'));
  }
  // The installers are the ones the page names for doing it by hand.
  assert.ok(ps1.includes('Ollama.Ollama') && ps1.includes('OpenJS.NodeJS.LTS'));
  for (const x of INSTALL.slice(1)) for (const part of x.line.split(' && ')) assert.ok(sh.includes(part.replace('install node ollama', 'install ollama')), part);
  // Both look for a model server on the ports the node does, so neither installs a second one.
  const ports = KNOWN_UPSTREAMS.map(([, url]) => new URL(url).port);
  assert.ok(sh.includes(`for port in ${ports.join(' ')}; do`), 'join.sh');
  assert.ok(ps1.includes(`foreach ($port in ${ports.join(', ')})`), 'join.ps1');
});

test('the page offers the one line once the release that knows it is on npm', () => {
  const page = read('../../web/src/app/run/page.tsx'), lines = read('../../web/src/components/StartHere.tsx');
  assert.match(page, /const ONE_LINE_FROM = '1\.17\.0';/);
  assert.match(page, /oneLine = has\(ONE_LINE_FROM\)/);
  assert.match(page, /oneLine=\{oneLine\}/);
  assert.equal([...page.matchAll(/\{oneLine \? <OneLine[^>]*\/> : \(/g)].length, 2, 'on the first screen and at the end of the page');
  const sent = toComputer(null).text;
  for (const x of ONE_LINE) assert.ok(sent.includes(x.line), `a phone sends the line for ${x.os}`);
  assert.match(lines, /\{oneLine \? \(/);
  assert.match(lines, /href=\{ONE_LINE\[os\]\.file\}/, 'it can be read before it is run');
  assert.match(read('../../web/next.config.ts'), /'\/join\.sh', '\/join\.ps1'[^\n]*text\/plain/, 'shown by a browser rather than saved');
});

/** Runs join.sh in a home of its own with only the programs named, and answers what it printed. */
async function run(o: { args?: string[]; has: Record<string, string>; text?: string; shell?: string }): Promise<{ code: number | null; out: string; calls: string[]; home: string }> {
  const home = mkdtempSync(join(tmpdir(), 'orrery-join-')), bin = join(home, 'bin'), log = join(home, 'calls');
  mkdirSync(bin);
  writeFileSync(log, '');
  // What every system has; nothing here reaches past this computer, and no installer is the real one.
  for (const real of ['sh', 'cat', 'grep', 'mkdir', 'chmod', 'mktemp', 'tar', 'rm', 'mv', 'dirname', 'shasum', 'sha256sum', 'sleep', 'gzip', 'env', 'perl']) {
    const at = ['/bin', '/usr/bin', '/usr/local/bin'].map((d) => join(d, real)).find((p) => existsSync(p));
    if (at) symlinkSync(at, join(bin, real));
  }
  for (const [name, body] of Object.entries(o.has)) writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >>"${log}"\n${body}\n`, { mode: 0o755 });
  // In a session of its own, so there is no terminal to ask on: a server's shell, or a pipe in a pipe.
  const p = spawn(o.shell ?? '/bin/sh', ['-s', '--', ...(o.args ?? [])], { env: { PATH: bin, HOME: home, ORRERY_HOME: join(home, '.orrery') }, detached: true });
  let out = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (c) => { out += c; });
  p.stdin.on('error', () => {});
  p.stdin.end(o.text ?? sh);
  const code = await new Promise<number | null>((done) => p.on('close', done));
  return { code, out, calls: readFileSync(log, 'utf8').trim().split('\n').filter(Boolean), home };
}
const ON = { skip: process.platform === 'win32' };
const SERVES = 'case "$*" in *:11434/v1/models*) exit 0 ;; esac\nexit 22';

test('join.sh: with a model server and Node.js there, it only joins', ON, async () => {
  const r = await run({ has: { curl: SERVES, node: 'exit 0', npx: 'echo joined', uname: 'echo Linux' } });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Starting the node: npx -y orrery-node join --paid-by orrerynode\.com\njoined/);
  assert.doesNotMatch(r.out, /Installing|Getting|Opening/);
  assert.deepEqual(r.calls.filter((c) => c.startsWith('npx')), ['npx -y orrery-node join --paid-by orrerynode.com']);
  // Most Linux systems run it with dash, which is stricter than the shell of a Mac.
  if (existsSync('/bin/dash')) assert.match((await run({ shell: '/bin/dash', has: { curl: SERVES, node: 'exit 0', npx: 'echo joined', uname: 'echo Linux' } })).out, /orrerynode\.com\njoined/);
  const own = await run({ args: ['--name', 'My Node', '--always-on'], has: { curl: SERVES, node: 'exit 0', npx: 'exit 0', uname: 'echo Linux' } });
  assert.deepEqual(own.calls.filter((c) => c.startsWith('npx')), ['npx -y orrery-node join --name My Node --always-on'], 'what is written after it goes to join, and nothing else does');
});

/** An official build in miniature: an archive with a node and an npx in it, and the list of checksums beside it. */
function nodejsOrg(o: { listed?: string; works?: boolean } = {}): string {
  const at = mkdtempSync(join(tmpdir(), 'orrery-dist-')), dir = join(at, 'node-v24.9.0-linux-x64', 'bin');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'node'), `#!/bin/sh\nexit ${o.works === false ? 127 : 0}\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'npx'), '#!/bin/sh\necho "own npx: $* as $ORRERY_AS"\n', { mode: 0o755 });
  spawnSync('tar', ['-czf', join(at, 'node.tar.gz'), '-C', at, 'node-v24.9.0-linux-x64']);
  const sum = createHash('sha256').update(readFileSync(join(at, 'node.tar.gz'))).digest('hex');
  writeFileSync(join(at, 'SHASUMS256.txt'), `${'0'.repeat(64)}  node-v24.9.0-linux-arm64.tar.gz\n${o.listed ?? sum}  node-v24.9.0-linux-x64.tar.gz\n${'1'.repeat(64)}  node-v24.9.0-linux-x64.tar.xz\n`);
  // This curl knows two addresses, and writes the archive where -o says.
  return `case "$*" in *:11434/v1/models*) exit 0 ;; *latest-v24.x/SHASUMS256.txt) exec cat "${at}/SHASUMS256.txt" ;; esac
to=; for a in "$@"; do [ "$to" = next ] && to=$a; [ "$a" = -o ] && to=next; done
case "$*" in *latest-v24.x/node-v24.9.0-linux-x64.tar.gz) cat "${at}/node.tar.gz" >"$to" ;; *) exit 22 ;; esac`;
}
const LINUX = 'case "$1" in -m) echo x86_64 ;; *) echo Linux ;; esac';

test('join.sh: a computer without Node.js gets the official build, checked, and a command to type', ON, async () => {
  const r = await run({ has: { curl: nodejsOrg(), uname: LINUX } });
  const own = join(r.home, '.orrery');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Getting Node\.js from nodejs\.org into \S+\.orrery\/nodejs/);
  assert.ok(r.out.includes(`own npx: -y orrery-node join --paid-by orrerynode.com as ${own}/orrery`), r.out);
  assert.equal(statSync(own).mode & 0o777, 0o700, 'the folder the wallet goes to is nobody else\u2019s');
  assert.deepEqual(readdirSync(own).sort(), ['nodejs', 'orrery'], 'nothing is left of the download');
  const typed = spawnSync(join(own, 'orrery'), ['leave', 'now'], { env: { PATH: '/usr/bin:/bin' }, encoding: 'utf8' });
  assert.equal(typed.stdout, `own npx: -y orrery-node leave now as ${join(own, 'orrery')}\n`);
  assert.equal(typedAs('/x/_npx/1/node_modules/orrery-node/dist/cli.js', join(own, 'orrery')), join(own, 'orrery'), 'the node names that command in what it says');
  assert.equal(typedAs('/x/_npx/1/node_modules/orrery-node/dist/cli.js', ''), 'npx -y orrery-node');
});

test('join.sh: a download that is not the listed file is not installed, nor is one that does not run here', ON, async () => {
  const wrong = await run({ has: { curl: nodejsOrg({ listed: 'f'.repeat(64) }), uname: LINUX } });
  assert.equal(wrong.code, 1);
  assert.match(wrong.out, /not the file nodejs\.org lists\. Nothing was installed/);
  assert.ok(!existsSync(join(wrong.home, '.orrery/nodejs')) && !/own npx/.test(wrong.out));
  const dead = await run({ has: { curl: nodejsOrg({ works: false }), uname: LINUX } });
  assert.equal(dead.code, 1);
  assert.match(dead.out, /does not run on this system/);
  assert.ok(!existsSync(join(dead.home, '.orrery/nodejs')));
  const other = await run({ has: { curl: nodejsOrg(), uname: 'case "$1" in -m) echo riscv64 ;; *) echo Linux ;; esac' } });
  assert.equal(other.code, 1);
  assert.match(other.out, /no build for this processor \(riscv64\)/);
});

test('join.sh: a file that arrived only in part runs nothing', ON, async () => {
  const has = { curl: SERVES, node: 'exit 0', npx: 'echo joined', uname: 'echo Linux', brew: 'exit 0' };
  for (const at of [0.2, 0.5, 0.8, 0.97]) {
    const r = await run({ has, text: sh.slice(0, Math.floor(sh.length * at)) });
    assert.deepEqual(r.calls, [], `cut at ${at}`);
  }
});

test('join.sh: Ollama is installed the way this system does it, and waited for', ON, async () => {
  // Answers from the third time it is asked, as a server does that is still coming up.
  const later = (home: string) => `n=$(cat "${home}" 2>/dev/null | grep -c .); echo x >>"${home}"\ncase "$*" in *install.sh*) echo 'echo installed-by-ollama' ; exit 0 ;; esac\n[ "$n" -ge 7 ] && exit 0\nexit 7`;
  const count = () => join(mkdtempSync(join(tmpdir(), 'orrery-n-')), 'n');
  const mac = await run({ has: { curl: later(count()), brew: 'exit 0', node: 'exit 0', npx: 'exit 0', uname: 'echo Darwin' } });
  if (!existsSync('/Applications/Ollama.app')) assert.deepEqual(mac.calls.filter((c) => c.startsWith('brew')), ['brew install ollama', 'brew services start ollama']);
  assert.equal(mac.code, 0, mac.out);
  const linux = await run({ has: { curl: later(count()), node: 'exit 0', npx: 'exit 0', uname: 'echo Linux' } });
  if (!existsSync('/Applications/Ollama.app')) assert.match(linux.out, /installed-by-ollama[\s\S]*Starting the node/);
  assert.equal(linux.code, 0, linux.out);
});
