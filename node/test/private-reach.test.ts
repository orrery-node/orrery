import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { privateReach } from '../src/router/private-refused.ts';
import { privateFitAt } from '../src/router/policy.ts';
import { handle } from '../src/mcp.ts';

const model = (id: string) => ({ id, price: { input: 0.1, output: 0.2 }, context: 32_768 });

describe('a refusal for want of a verified enclave says what a :private prompt can reach instead', () => {
  it('names the models on the enclaves that passed the check, sorted and once each', () => {
    const fit = privateFitAt([
      { tee: { verified: true }, manifest: { models: [model('qwen3-32b'), model('llama-3.3-70b')] } },
      { tee: { verified: true }, manifest: { models: [model('gpt-oss-120b'), model('qwen3-32b')] } },
      { tee: { verified: false }, manifest: { models: [model('deepseek-v3')] } },
      { tee: null, manifest: { models: [model('bge-m3')] } },
    ]);
    assert.deepEqual(privateReach(fit.keys()), { models: ['gpt-oss-120b', 'llama-3.3-70b', 'qwen3-32b'], line: 'models a :private prompt can reach now: gpt-oss-120b, llama-3.3-70b, qwen3-32b' });
  });

  it('says so when no enclave on the map has passed, and names eight with a count of the rest', () => {
    assert.deepEqual(privateReach([]), { models: [], line: "no enclave on this router's map has passed its check, so a :private prompt can reach no model yet" });
    const ten = privateReach(Array.from({ length: 10 }, (_, i) => `m${i}`));
    assert.equal(ten.models.length, 10);
    assert.equal(ten.line, 'models a :private prompt can reach now: m0, m1, m2, m3, m4, m5, m6, m7 and 2 more');
  });

  it('orrery mcp puts the line under the refusal it gives an agent, and adds nothing when the router said none', async () => {
    const said = 'models a :private prompt can reach now: gpt-oss-120b, llama-3.3-70b, qwen3-32b';
    const ask = async (tool: string, args: Record<string, unknown>, error: Record<string, unknown>) => {
      const fetchFn = async () => ({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({ error }) });
      const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: { patience: 0, ...args } } }, 'http://r', fetchFn as never, '0', null, { private: true })) as { result: { content: { text: string }[]; isError?: boolean } };
      return { text: r.result.content[0]?.text ?? '', isError: !!r.result.isError };
    };
    const refusal = { code: 'no_provider', message: 'no provider with a verified enclave serves deepseek-v3', privateReach: said, privateModels: ['gpt-oss-120b', 'llama-3.3-70b', 'qwen3-32b'] };
    const chat = await ask('ask', { model: 'deepseek-v3', prompt: 'hi' }, refusal);
    assert.ok(chat.isError);
    assert.deepEqual(chat.text.split('\n').slice(0, 2), ['the router could not answer: no provider with a verified enclave serves deepseek-v3', said]);
    for (const [tool, args] of [['embed', { model: 'bge-m3', input: 'x' }], ['rerank', { model: 'bge-reranker-v2-m3', query: 'q', documents: ['a'] }], ['image', { model: 'flux-schnell', prompt: 'p' }]] as const) {
      const r = await ask(tool, args, { ...refusal, message: `no provider with a verified enclave serves ${args.model}` });
      assert.equal(r.text.split('\n')[1], said, tool);
    }
    const plain = await ask('ask', { model: 'deepseek-v3', prompt: 'hi' }, { code: 'no_provider', message: 'no provider serves deepseek-v3' });
    assert.equal(plain.text.split('\n')[0], 'the router could not answer: no provider serves deepseek-v3');
    assert.ok(!plain.text.includes('can reach'));
  });
});
