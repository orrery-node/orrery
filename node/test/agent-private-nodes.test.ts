import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateNodes } from '../src/agent.ts';
import { handle } from '../src/mcp.ts';

const listed = [
  { id: 'gpt-oss-120b', context_length: 131072, private_providers: 2, pricing: { completion_per_million: 0.4 } },
  { id: 'llama-3.3-70b', context_length: 131072, private_providers: 0, pricing: { completion_per_million: 0.3 } },
  { id: 'qwen3-32b', context_length: 32768, private_providers: 1, pricing: { completion_per_million: 0.2 } },
];

test('before a private job: how many nodes in an enclave the router verified serve each model it will ask', () => {
  const one = privateNodes([{ ...listed[0], private_providers: 1 }], { small: 'gpt-oss-120b', big: 'gpt-oss-120b' });
  assert.equal(one.line, 'private: gpt-oss-120b (small and big) has 1 node in an enclave this router verified');
  assert.deepEqual(one.counts, { 'gpt-oss-120b': 1 });
  assert.equal(one.refusal, null);
  const two = privateNodes(listed, { small: 'qwen3-32b', big: 'gpt-oss-120b' });
  assert.equal(two.line, 'private: gpt-oss-120b (big) has 2 nodes, qwen3-32b (small) has 1 node, in an enclave this router verified');
  assert.deepEqual(two.counts, { 'gpt-oss-120b': 2, 'qwen3-32b': 1 });
  assert.equal(privateNodes(listed, { small: 'gpt-oss-120b:root-1db62946', big: 'gpt-oss-120b' }).line, 'private: gpt-oss-120b (small and big) has 2 nodes in an enclave this router verified');
});

test('a model with no private node refuses the job before anything is paid, naming the models private nodes serve', () => {
  assert.equal(privateNodes(listed, { small: 'llama-3.3-70b', big: 'gpt-oss-120b' }).refusal,
    '--small llama-3.3-70b has no node in an enclave this router verified, so a private job could not ask it; private nodes serve gpt-oss-120b (2), qwen3-32b (1)');
  assert.equal(privateNodes(listed, { small: 'llama-3.3-70b', big: 'llama-3.3-70b' }).refusal,
    '--small llama-3.3-70b and --big llama-3.3-70b have no node in an enclave this router verified, so a private job could not ask them; private nodes serve gpt-oss-120b (2), qwen3-32b (1)');
  assert.equal(privateNodes([listed[1]], { small: 'llama-3.3-70b', big: 'llama-3.3-70b' }).refusal?.endsWith('; no model on this router has a private node yet'), true);
});

test('the agent tool of orrery mcp refuses the same private job before it asks anything', async () => {
  const asked: string[] = [];
  const fetchFn = async (url: string) => {
    asked.push(url);
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: listed }), body: null, text: async () => '' };
  };
  const out = ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'agent', arguments: { job: 'Sum it up.', private: true, small: 'llama-3.3-70b' } } }, 'http://r', fetchFn as never, '0', null)) as { result: { content: { text: string }[]; isError?: boolean } }).result;
  assert.equal(out.isError, true);
  assert.equal(out.content[0].text, 'small llama-3.3-70b has no node in an enclave this router verified, so a private job could not ask it; private nodes serve gpt-oss-120b (2), qwen3-32b (1)');
  assert.deepEqual(asked, ['http://r/v1/models']);
});
