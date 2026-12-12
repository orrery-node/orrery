import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { sameFilesLines } from '../src/doctor.ts';
import { sameFilesStatusText } from '../src/mcp.ts';

const GPT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const LLAMA = '9a0c55e1' + '3'.repeat(56);
const iron = { name: 'Ironbridge Compute', address: 'IRON1111', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }, { model: 'llama-3.3-70b', root: LLAMA }] };
const vault = { name: 'Vault Nine', address: 'VAULT222', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }, { model: 'llama-3.3-70b', root: LLAMA }] };
const beacon = { name: 'Beacon Lanes', address: 'BEACON44' };

describe('orrery doctor on nodes that state the same weight files', () => {
  it('gives one line for each files root two or more nodes state for a model, in the words of the status tool of orrery mcp', () => {
    const lines = sameFilesLines([iron, vault, beacon]);
    assert.deepEqual(lines, [
      'Ironbridge Compute and Vault Nine state one files root for gpt-oss-120b (1db62946\u20263262), so they say they serve the very same weight files; ask gpt-oss-120b:root-1db62946 to send only there',
      'Ironbridge Compute and Vault Nine state one files root for llama-3.3-70b (9a0c55e1\u20263333), so they say they serve the very same weight files; ask llama-3.3-70b:root-9a0c55e1 to send only there',
    ]);
    assert.equal(sameFilesStatusText([iron, vault, beacon]), `same weight files:\n${lines.join('\n')}`);
  });

  it('says nothing when no two nodes state one root for a model', () => {
    assert.deepEqual(sameFilesLines([iron, beacon]), []);
    assert.deepEqual(sameFilesLines(undefined), []);
  });

  it('puts the lines under the agents, as same files, from the providers in the router\'s status', () => {
    const src = readFileSync(new URL('../src/doctor.ts', import.meta.url), 'utf8');
    const at = src.indexOf("what: '  agent answers'");
    const same = src.indexOf("for (const l of sameFilesLines(status?.providers as Parameters<typeof sameFilesLines>[0])) out.push({ ok: null, what: '  same files', detail: l });");
    assert.ok(at > 0 && same > at);
  });
});
