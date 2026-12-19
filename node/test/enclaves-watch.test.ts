import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { watchEvery, watchHead } from '../src/doctor.ts';

// orrery enclaves --watch draws the running router's own enclave check again every few seconds, as orrery lan and
// orrery peers --watch do: the same interval rule, the same time line, and every frame asks only the router.
const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
const block = cli.slice(cli.indexOf("if (cmd === 'enclaves') {"), cli.indexOf("if (cmd === 'enclaves') {") + 3_000);

describe('orrery enclaves --watch', () => {
  it('draws the list again on the watch interval, under the watch time line, until stopped', () => {
    const loop = block.slice(block.indexOf("if (!has('watch'))"));
    assert.match(loop, /const every = watchEvery\(flag\('every'\)\);/);
    assert.match(loop, /for \(;;\) \{[\s\S]*console\.log\(watchHead\(every\)\);\s*await draw\(\);\s*await new Promise\(\(done\) => setTimeout\(done, every \* 1000\)\);/);
    assert.equal(watchEvery(undefined), 5);
    assert.equal(watchHead(1, new Date('2026-12-19T23:30:05Z')), '23:30:05 UTC, every 1 s (Ctrl-C to stop)');
  });

  it('asks only the router for each frame, and without --watch draws once and exits 1 when no router answers', () => {
    const draw = block.slice(block.indexOf('const draw = async'), block.indexOf("if (!has('watch'))"));
    assert.equal(draw.split('fetchWithTimeout(').length - 1, 1);
    assert.match(draw, /fetchWithTimeout\(`\$\{at\}\/orrery\/enclaves`/);
    assert.doesNotMatch(draw, /Connection|getProgramAccounts|rpc/i);
    assert.match(block, /if \(!has\('watch'\)\) \{\s*if \(!\(await draw\(\)\)\) process\.exitCode = 1;\s*return;\s*\}/);
  });

  it('is in the help line of orrery enclaves', () => {
    const help = cli.split('\n').find((l) => l.includes('${CLI} enclaves [')) ?? '';
    assert.ok(help.includes('[--watch [--every <s>]]'));
    assert.ok(help.includes('--watch draws it again every 5 s'));
  });
});
