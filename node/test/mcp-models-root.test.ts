import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { filesRootModelText, handle } from '../src/mcp.ts';

const GPT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const reply = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const models = async (data: unknown[]) => {
  const fetchFn = async (url: string) => (url.endsWith('/v1/models') ? reply({ data }) : reply({}));
  const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'models', arguments: {} } }, 'http://r', fetchFn, '0')) as { result: { content: { text: string }[] } };
  return out.result.content[0].text.split('\n');
};

describe('the models tool of orrery mcp on a row held to one set of weight files', () => {
  it('says how many nodes state the files root and its first and last hex digits', () => {
    assert.equal(filesRootModelText(GPT, 2), 'held to one set of weight files: 2 nodes state files root 1db62946\u20263262');
  });

  it('puts it at the end of the :root- row that a router started with --weights-models lists, and not on the plain row', async () => {
    const plain = { id: 'gpt-oss-120b', providers: 2, pricing: { prompt_per_million: 0.035, completion_per_million: 0.14 } };
    const pinned = { id: 'gpt-oss-120b:root-1db62946', providers: 2, pricing: { prompt_per_million: 0.035, completion_per_million: 0.14 }, files_root: GPT };
    const lines = await models([plain, pinned]);
    assert.equal(lines[0], 'gpt-oss-120b  \u00b7  2 providers  \u00b7  from $0.0350 in / $0.14 out per million');
    assert.equal(lines[1], 'gpt-oss-120b:root-1db62946  \u00b7  2 providers  \u00b7  from $0.0350 in / $0.14 out per million  \u00b7  held to one set of weight files: 2 nodes state files root 1db62946\u20263262');
  });

  it('says nothing of it where the router lists no such row', async () => {
    const lines = await models([{ id: 'llama-3.3-70b', providers: 3, pricing: { prompt_per_million: 0.2, completion_per_million: 0.6 } }]);
    assert.ok(!lines.some((l) => l.includes('one set of weight files')));
  });
});
