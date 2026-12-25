import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { rootFits, rootModelRows, stripRoot, type RootFitAt } from '../src/router/policy.ts';

const GPT_ROOT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const OTHER_ROOT = '437bf02d' + '0'.repeat(52) + '4478';
const NEAR_A = 'abcdef123' + '1'.repeat(55);
const NEAR_B = 'abcdef129' + '2'.repeat(55);

const gpt = {
  id: 'gpt-oss-120b', object: 'model', providers: 3, private_providers: 1, lan_providers: 0, context_length: 131072,
  pricing: { prompt_per_million: 0.15, completion_per_million: 0.6, cached_prompt_per_million: 0.009375 },
  weights: { stated: 3, original: 3, derived: 0, sources: [{ source: 'huggingface.co/openai/gpt-oss-120b', nodes: 3 }], of: 3 },
};
const qwen = { id: 'qwen3-32b', object: 'model', providers: 2, pricing: { prompt_per_million: 0.1, completion_per_million: 0.2 } };
const near = { id: 'near-roots', object: 'model', providers: 4, pricing: { prompt_per_million: 0.1, completion_per_million: 0.2 } };
const flux = { id: 'flux-schnell', object: 'model', providers: 2, kind: 'image', pricing: { prompt_per_million: 0.1, completion_per_million: 0.2 } };

const rootAt: RootFitAt = new Map([
  ['gpt-oss-120b', new Map([[GPT_ROOT, { nodes: 2, input: 150_000, output: 600_000 }], [OTHER_ROOT, { nodes: 1, input: 100_000, output: 400_000 }]])],
  ['qwen3-32b', new Map([[OTHER_ROOT, { nodes: 1, input: 1, output: 1 }]])],
  ['near-roots', new Map([[NEAR_A, { nodes: 2, input: 1_000, output: 2_000 }], [NEAR_B, { nodes: 2, input: 3_000, output: 4_000 }]])],
  ['flux-schnell', new Map([[GPT_ROOT, { nodes: 2, input: 1, output: 1 }]])],
]);

describe('orrery router --weights-models, rows held to the very weight files', () => {
  const rows = rootModelRows([gpt, qwen, near, flux], rootAt);
  const byId = new Map(rows.map((r) => [r.id, r]));

  it('lists <model>:root-<first 8 of the root> where two nodes state one files root, counting only them and priced at the lowest of their prices', () => {
    const r = byId.get('gpt-oss-120b:root-1db62946')!;
    assert.ok(r);
    assert.equal(r.providers, 2);
    assert.deepEqual(r.pricing, { prompt_per_million: 0.15, completion_per_million: 0.6 });
    assert.equal(r.files_root, GPT_ROOT);
    assert.equal((r as unknown as { context_length: number }).context_length, 131072);
    assert.equal('weights' in r, false);
    assert.equal('private_providers' in r, false);
    assert.equal('lan_providers' in r, false);
  });

  it('lists no row for a root only one node states, and none for a model that is not a chat model', () => {
    assert.equal(rows.some((r) => r.id.startsWith('gpt-oss-120b:root-437bf02d')), false);
    assert.equal(rows.some((r) => r.id.startsWith('qwen3-32b')), false);
    assert.equal(rows.some((r) => r.id.startsWith('flux-schnell')), false);
    assert.deepEqual(rows.map((r) => r.id), ['gpt-oss-120b:root-1db62946', 'near-roots:root-abcdef123', 'near-roots:root-abcdef129']);
  });

  it('takes more of the root where another root stated for the model starts with the same 8, so the listed name asks exactly the nodes it counts', () => {
    const offers = [NEAR_A, NEAR_A, NEAR_B, NEAR_B].map((root) => ({ weights: { root } }));
    for (const [id, files] of [['near-roots:root-abcdef123', NEAR_A], ['near-roots:root-abcdef129', NEAR_B]] as const) {
      const asked = stripRoot(id);
      assert.equal(asked.raw, 'near-roots');
      assert.equal(asked.root, files.slice(0, 9));
      assert.equal(offers.filter((o) => rootFits(o, asked.root!)).length, 2);
      assert.ok(offers.filter((o) => rootFits(o, asked.root!)).every((o) => o.weights.root === files));
    }
    assert.equal(offers.filter((o) => rootFits(o, 'abcdef12')).length, 4);
  });

  it('lists nothing without the nodes counted', () => {
    assert.deepEqual(rootModelRows([gpt], new Map()), []);
  });

  it('is listed by /v1/models under --weights-models only, after the builds, from the price lists the router holds', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /const roots = this\.o\.weightsModels \? rootModelRows\(rows, this\.rootFitAt\(\)\) : \[\];/);
    assert.match(server, /data: this\.withLocal\(\[\.\.\.rows, \.\.\.kept, \.\.\.held, \.\.\.builds, \.\.\.roots, \.\.\.sealedTo\], !picked\)/);
    assert.match(server, /private rootFitAt\(\): RootFitAt \{\n\s*const at: RootFitAt = new Map\(\);\n\s*for \(const e of this\.o\.registry\.offering\(\)\)/);
  });
});
