import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handle, rootAskHint } from '../src/mcp.ts';

const GPT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const NEAR = '1db62946aa0000000000000000000000000000000000000000000000000000ff';
const OTHER = '9f3c00aa0000000000000000000000000000000000000000000000000000e1a2';
const iron = { address: 'Iron1111', name: 'Ironbridge Compute', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }] };
const vault = { address: 'Vault222', name: 'Vault Nine', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }] };
const beacon = { address: 'Beacon33', name: 'Beacon', filesRoots: [{ model: 'qwen3-32b', root: OTHER }] };
const REFUSAL = 'none of the 2 nodes serving gpt-oss-120b states a files root starting deadbeef (they state 1db62946\u20263262 at 2 nodes), so :root-deadbeef has no node to ask; without it the request goes to any of them';
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body });

describe('the ask tool of orrery mcp, refused at a :root- name', () => {
  it('names the files roots the nodes state for the model and the name that sends only there, keeping the other suffixes', () => {
    assert.equal(rootAskHint('gpt-oss-120b:root-deadbeef:cheap', [iron, vault, beacon]),
      'files roots the nodes on the map state for gpt-oss-120b:\nIronbridge Compute and Vault Nine state files root 1db62946\u20263262 for gpt-oss-120b: ask gpt-oss-120b:root-1db62946:cheap');
  });

  it('lengthens the hex past 8 where two stated roots share the first 8, and says states for one node', () => {
    const lone = { address: 'Lone4444', name: 'Lone', filesRoots: [{ model: 'gpt-oss-120b', root: NEAR }] };
    assert.equal(rootAskHint('gpt-oss-120b:root-deadbeef', [iron, vault, lone]),
      'files roots the nodes on the map state for gpt-oss-120b:\nIronbridge Compute and Vault Nine state files root 1db62946\u20263262 for gpt-oss-120b: ask gpt-oss-120b:root-1db62946e\nLone states files root 1db62946\u202600ff for gpt-oss-120b: ask gpt-oss-120b:root-1db62946a');
  });

  it('says nothing for a name without :root- or where no node states a files root for the model', () => {
    assert.equal(rootAskHint('gpt-oss-120b:original', [iron, vault]), '');
    assert.equal(rootAskHint('llama-3.3-70b:root-deadbeef', [iron, vault, beacon]), '');
    assert.equal(rootAskHint('gpt-oss-120b:root-deadbeef', undefined), '');
  });

  it('follows the router\'s reason with it, from the router\'s own status, and only on a :root- refusal', async () => {
    const asked: string[] = [];
    const fetchFn = (code: string, message: string) => async (url: string) => {
      asked.push(url.replace('http://r', ''));
      return url.endsWith('/orrery/status') ? reply(200, { providers: [iron, vault, beacon] }) : reply(404, { error: { code, message } });
    };
    const ask = async (model: string, f: ReturnType<typeof fetchFn>) => ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model, prompt: 'hi' } } }, 'http://r', f as never, '0')) as { result: { content: { text: string }[]; isError?: boolean } }).result;
    const refused = await ask('gpt-oss-120b:root-deadbeef', fetchFn('weights_not_stated', REFUSAL));
    assert.equal(refused.isError, true);
    assert.deepEqual(refused.content[0].text.split('\n'), [
      `the router could not answer: ${REFUSAL}`,
      'files roots the nodes on the map state for gpt-oss-120b:',
      'Ironbridge Compute and Vault Nine state files root 1db62946\u20263262 for gpt-oss-120b: ask gpt-oss-120b:root-1db62946',
    ]);
    asked.length = 0;
    const open = await ask('qwen3-32b:open', fetchFn('weights_not_stated', 'no node to ask'));
    assert.equal(open.content[0].text, 'the router could not answer: no node to ask');
    assert.ok(!asked.includes('/orrery/status'));
  });
});
