import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../src/mcp.ts';
import { lanModelRows } from '../src/router/policy.ts';

const models = (data: unknown[]) => (async () => new Response(JSON.stringify({ object: 'list', data }), { headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
const row = (id: string, lanProviders: number) => ({ id, object: 'model', providers: 2, private_providers: 0, lan_providers: lanProviders, context_length: 32_768, pricing: { prompt_per_million: 0.2, completion_per_million: 0.6 } });
const call = async (f: typeof fetch) => {
  const r = (await (handle as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'models', arguments: {} } }, 'http://router.test', f, 'test'));
  return r?.result?.content?.[0]?.text ?? '';
};

describe('models on this network, through orrery mcp', () => {
  it('names how many nodes on this network serve a model, on its own line, and nothing on the rest', async () => {
    const out = await call(models([row('gpt-oss-120b', 1), row('qwen3-32b', 0)]));
    const [oss, qwen] = out.split('\n');
    assert.match(oss, /  ·  1 on this network, reached directly$/);
    assert.doesNotMatch(qwen, /this network/);
  });

  it('a router that reads no lan_providers (an older one) shows nothing about this network', async () => {
    const out = await call(models([{ id: 'm', object: 'model', providers: 1, pricing: { prompt_per_million: 0.1, completion_per_million: 0.2 } }]));
    assert.doesNotMatch(out, /this network/);
  });

  it('--lan-models lists <model>:lan for each model a node on this network serves, counting only those nodes', () => {
    const rows = lanModelRows([
      { id: 'gpt-oss-120b', object: 'model', providers: 2, private_providers: 1, lan_providers: 1, context_length: 131_072 },
      { id: 'qwen3-32b', object: 'model', providers: 2, private_providers: 1, lan_providers: 0, context_length: 131_072 },
    ]);
    assert.deepEqual(rows, [{ id: 'gpt-oss-120b:lan', object: 'model', providers: 1, lan_providers: 1, context_length: 131_072, lan_only: true }]);
    assert.deepEqual(lanModelRows([]), []);
  });
});

describe('models on this network by name, through orrery mcp', () => {
  it('names the nodes on this network that serve a model as the ones :near asks first', async () => {
    const out = await call(models([{ ...row('gpt-oss-120b', 1), lan_names: ['Vault Nine'] }, { ...row('llama-3.3-70b', 2), lan_names: ['Vault Nine', 'Halo Compute'] }, row('qwen3-32b', 0)]));
    const [oss, llama, qwen] = out.split('\n');
    assert.match(oss, /  ·  :near asks Vault Nine first  ·  1 on this network, reached directly$/);
    assert.match(llama, /  ·  :near asks Vault Nine, Halo Compute first  ·  2 on this network, reached directly$/);
    assert.doesNotMatch(qwen, /this network|:near/);
  });
});
