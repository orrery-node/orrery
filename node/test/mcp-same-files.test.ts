import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { handle, sameFilesStatusText } from '../src/mcp.ts';

const GPT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const NEAR = '1db62946' + 'f'.repeat(56);
const LLAMA = '9a0c55e1' + '3'.repeat(56);

const iron = { name: 'Ironbridge Compute', address: 'IRON1111', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }, { model: 'llama-3.3-70b', root: LLAMA }] };
const vault = { name: 'Vault Nine', address: 'VAULT222', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }] };
const halo = { name: null, address: 'HALO3333abcdef', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }] };
const beacon = { name: 'Beacon Lanes', address: 'BEACON44' };
const reply = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });

describe('the status tool of orrery mcp on nodes that state the same weight files', () => {
  it('names the nodes that state one files root for a model and the model name that asks only them', () => {
    assert.equal(sameFilesStatusText([iron, vault, beacon]),
      'same weight files:\nIronbridge Compute and Vault Nine state one files root for gpt-oss-120b (1db62946\u20263262), so they say they serve the very same weight files; ask gpt-oss-120b:root-1db62946 to send only there');
  });

  it('lists every node stating the root, a node with no name by the start of its address', () => {
    assert.equal(sameFilesStatusText([iron, vault, halo]),
      'same weight files:\nIronbridge Compute, Vault Nine and HALO3333 state one files root for gpt-oss-120b (1db62946\u20263262), so they say they serve the very same weight files; ask gpt-oss-120b:root-1db62946 to send only there');
  });

  it('lengthens the hex past 8 where another root stated for the model starts the same, so the name asks exactly those nodes', () => {
    const near = { name: 'Near Miss', address: 'NEAR7777', filesRoots: [{ model: 'gpt-oss-120b', root: NEAR }] };
    assert.equal(sameFilesStatusText([iron, vault, near]),
      'same weight files:\nIronbridge Compute and Vault Nine state one files root for gpt-oss-120b (1db62946\u20263262), so they say they serve the very same weight files; ask gpt-oss-120b:root-1db62946e to send only there');
  });

  it('says nothing of a root only one node states, of the same root stated for another model, or when no node states any', () => {
    const elsewhere = { name: 'Elsewhere', address: 'ELSE5555', filesRoots: [{ model: 'qwen3-32b', root: GPT }] };
    assert.equal(sameFilesStatusText([iron, beacon]), '');
    assert.equal(sameFilesStatusText([vault, elsewhere]), '');
    assert.equal(sameFilesStatusText([beacon]), '');
    assert.equal(sameFilesStatusText(undefined), '');
  });

  it('puts the lines under the nodes in what the status tool returns, from filesRoots in /orrery/status', async () => {
    const fetchFn = async (url: string) => {
      if (url.endsWith('/orrery/status')) return reply({ spentToday: '0', channels: [], providers: [{ ...iron, modelServer: 'up', healthMs: 4 }, { ...vault, modelServer: 'up', healthMs: 6 }, beacon] });
      return reply({});
    };
    const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, 'http://r', fetchFn, '0')) as { result: { content: { text: string }[] } };
    assert.match(out.result.content[0].text, /\nnodes:\nIronbridge Compute: model server up \(4 ms\)\nVault Nine: model server up \(6 ms\)\nsame weight files:\nIronbridge Compute and Vault Nine state one files root for gpt-oss-120b \(1db62946\u20263262\), so they say they serve the very same weight files; ask gpt-oss-120b:root-1db62946 to send only there$/);
    const none = async (url: string) => (url.endsWith('/orrery/status') ? reply({ spentToday: '0', channels: [], providers: [beacon] }) : reply({}));
    const quiet = (await handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'status', arguments: {} } }, 'http://r', none, '0')) as { result: { content: { text: string }[] } };
    assert.doesNotMatch(quiet.result.content[0].text, /same weight files/);
  });

  it('tells an agent through the ask tool that :root- holds a request to those files', () => {
    const src = readFileSync(new URL('../src/mcp.ts', import.meta.url), 'utf8');
    assert.ok(src.includes(':root-<hex> only nodes that state that weight files root (status names them)'));
  });
});
