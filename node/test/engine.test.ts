import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { NEEDS, tooOld } from '../src/engine.ts';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const read = (p: string) => readFileSync(at(p), 'utf8');

/** The command line as a terminal with another Node.js would start it. */
const onNode = (version: string, args: string[], env: Record<string, string>) => new Promise<{ code: number; out: string; err: string }>((done) => {
  const pretend = `data:text/javascript,${encodeURIComponent(`Object.defineProperty(process.versions, 'node', { value: '${version}' })`)}`;
  const { NVM_DIR: _nvm, ...rest } = process.env;
  execFile(process.execPath, ['--import', 'tsx', '--import', pretend, at('../src/cli.ts'), ...args], { cwd: at('..'), env: { ...rest, ...env } }, (e, out, err) => done({ code: e ? Number(e.code) : 0, out, err }));
});

describe('a Node.js that is too old', () => {
  it('is told apart by its first number, and one that cannot be read is let through', () => {
    for (const v of ['22.0.0', '22.23.3', '24.1.0', '100.0.0', '', 'unknown', undefined]) assert.equal(tooOld(v, false), null, String(v));
    for (const v of ['21.7.3', '20.19.0', '18.0.0', '9.11.2']) assert.ok(tooOld(v, false)?.includes(`this terminal runs ${v}.`), v);
  });

  it('hears where the right one is, in the words of the tool it has', () => {
    assert.equal(tooOld('20.11.1', false), 'orrery-node needs Node.js 22 or newer, and this terminal runs 20.11.1. Install it from nodejs.org, open a new terminal, then type the same command again. Nothing was started or written.');
    assert.equal(tooOld('18.20.4', true), 'orrery-node needs Node.js 22 or newer, and this terminal runs 18.20.4. Type "nvm install 22", then type the same command again. Nothing was started or written.');
  });

  it('is the version the package asks for', () => {
    assert.equal((JSON.parse(read('../package.json')) as { engines: { node: string } }).engines.node, `>=${NEEDS}`);
  });

  it('stops the command before it writes anything', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-engine-'));
    const home = join(dir, 'home');
    try {
      const old = await onNode('20.11.1', ['wallet', 'new'], { ORRERY_HOME: home });
      assert.deepEqual(old, { code: 1, out: '', err: `${tooOld('20.11.1', false)}\n` });
      assert.equal(existsSync(home), false);
      const nvm = await onNode('20.11.1', ['--version'], { ORRERY_HOME: home, NVM_DIR: dir });
      assert.deepEqual(nvm, { code: 1, out: '', err: `${tooOld('20.11.1', true)}\n` });
      const right = await onNode('22.0.0', ['--version'], { ORRERY_HOME: home });
      assert.equal(right.code, 0);
      assert.match(right.out, /^orrery-node \d+\.\d+\.\d+\n$/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is asked about before anything that could break on it is loaded', () => {
    const imports = [...read('../src/cli.ts').matchAll(/^import .*$/gm)].map((m) => m[0]);
    assert.deepEqual(imports.slice(0, 2), ["import './quiet.ts';", "import './engine.ts';"]);
    for (const f of ['quiet.ts', 'engine.ts']) assert.doesNotMatch(read(`../src/${f}`), /^import /m, `${f} brings nothing with it`);
  });

  it('is not needed to read an address: URL.parse is new in 22, and an app that embeds the router may run it elsewhere', () => {
    assert.doesNotMatch(read('../src/provider/paidfor.ts'), /= .*URL\.parse\(/);
  });
});
