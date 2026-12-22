import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
/** What a small program prints to its error stream after importing the module first. */
const said = (code: string) => new Promise<string>((done) => {
  execFile(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `import '${new URL('../src/quiet.ts', import.meta.url).href}';\n${code}`], { cwd: at('..') }, (_e, _out, err) => done(err));
});

describe('the first line a newcomer reads', () => {
  it('is not about a package that runs without its compiled part', async () => {
    assert.equal(await said("console.warn('bigint: Failed to load bindings, pure JS will be used (try npm run rebuild?)')"), '');
  });

  it('leaves every other warning as it is, with all it was given', async () => {
    assert.equal(await said("console.warn('bigint: something else'); console.warn('low on', 'disk', 3); console.warn()"), 'bigint: something else\nlow on disk 3\n\n');
  });

  it('comes before anything the command line imports, or that package has spoken already', async () => {
    const first = /^import .*$/m.exec(readFileSync(at('../src/cli.ts'), 'utf8'))?.[0];
    assert.equal(first, "import './quiet.ts';");
    const all = await new Promise<string>((done) => execFile(process.execPath, ['--import', 'tsx', at('../src/cli.ts'), '--version'], { cwd: at('..') }, (_e, out, err) => done(out + err)));
    assert.match(all, /^orrery-node \d+\.\d+\.\d+\n$/);
  });
});
