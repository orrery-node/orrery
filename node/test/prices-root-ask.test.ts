import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { sameFilesAsks, sameFilesLines } from '../../web/src/lib/weights.ts';

const GPT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const NEAR = '1db62946aa0000000000000000000000000000000000000000000000000000ff';
const OTHER = '9f3c00aa0000000000000000000000000000000000000000000000000000e1a2';
const row = (provider: string, root: string | null, one: number) => ({ provider, root, one });

describe('the price page names the model that asks only the nodes on one files root', () => {
  it('gives <model>:root-<first 8> beside each same-files line, in the same order', () => {
    const rows = [row('Vault Nine', GPT, 163), row('Ironbridge Compute', GPT, 173), row('Kestrel', OTHER, 120), row('Plain', null, 90)];
    assert.deepEqual(sameFilesAsks('gpt-oss-120b', rows), ['gpt-oss-120b:root-1db62946']);
    assert.equal(sameFilesAsks('gpt-oss-120b', rows).length, sameFilesLines('gpt-oss-120b', rows).length);
  });

  it('lengthens the hex where another root stated for the model starts with the same 8', () => {
    const rows = [row('Vault Nine', GPT, 163), row('Ironbridge Compute', GPT, 173), row('Lone', NEAR, 150)];
    assert.deepEqual(sameFilesAsks('gpt-oss-120b', rows), ['gpt-oss-120b:root-1db62946e']);
  });

  it('gives nothing where no two nodes state one files root', () => {
    assert.deepEqual(sameFilesAsks('gpt-oss-120b', [row('Vault Nine', GPT, 163), row('Kestrel', OTHER, 120)]), []);
    assert.deepEqual(sameFilesAsks('gpt-oss-120b', []), []);
  });

  it('is shown under the same-files lines on the price page', () => {
    const calc = readFileSync(new URL('../../web/src/components/PriceCalc.tsx', import.meta.url), 'utf8');
    assert.match(calc, /const asks = sameFilesAsks\(model, rows\.filter\(\(r\) => r\.l\.address !== 'you'\)\.map\(\(r\) => \(\{ root: r\.l\.root \?\? null \}\)\)\);/);
    assert.match(calc, /<\/p>\n\s+\)\)\}\n\s+\{asks\.length \? \(\n\s+<p className="pc__weights pc__same">\n\s+\{asks\.map\(\(a, i\) => \[i \? ' or ' : '', <code key=\{a\}>\{a\}<\/code>\]\)\} \{asks\.length === 1 \? 'asks only those nodes' : 'asks only the nodes on that files root'\}, the name <code>orrery router --weights-models<\/code> lists\./);
  });
});
