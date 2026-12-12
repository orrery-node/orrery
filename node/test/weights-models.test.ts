import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { weightsModelRows, type WeightsFitAt } from '../src/router/policy.ts';

const META = 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct';
const AWQ = 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq';

const llama = {
  id: 'llama-3.3-70b', object: 'model', providers: 3, private_providers: 1, lan_providers: 0, context_length: 131072,
  pricing: { prompt_per_million: 0.12, completion_per_million: 0.3 },
  weights: { stated: 2, original: 1, derived: 1, sources: [{ source: META, nodes: 1 }, { source: AWQ, derivedFrom: META, nodes: 1 }], of: 3 },
};
const qwen = { id: 'qwen3-32b', object: 'model', providers: 2, private_providers: 0, lan_providers: 0, context_length: 32768, pricing: { prompt_per_million: 0.1, completion_per_million: 0.2 } };
const gemma = {
  id: 'gemma-3-27b', object: 'model', providers: 2, pricing: { prompt_per_million: 0.08, completion_per_million: 0.16 },
  weights: { stated: 2, original: 2, derived: 0, sources: [{ source: 'huggingface.co/google/gemma-3-27b-it', nodes: 2 }], of: 2 },
};
const awqOnly = {
  id: 'deepseek-v3', object: 'model', providers: 1, pricing: { prompt_per_million: 0.3, completion_per_million: 0.9 },
  weights: { stated: 1, original: 0, derived: 1, sources: [{ source: 'huggingface.co/someone/deepseek-v3-awq', derivedFrom: 'huggingface.co/deepseek-ai/DeepSeek-V3', nodes: 1 }], of: 1 },
};
const flux = { ...gemma, id: 'flux-schnell', kind: 'image' };

const fitAt: WeightsFitAt = new Map([
  ['llama-3.3-70b', { open: { nodes: 2, input: 200_000, output: 450_000 }, original: { nodes: 1, input: 200_000, output: 450_000 } }],
  ['gemma-3-27b', { open: { nodes: 2, input: 90_000, output: 180_000 }, original: { nodes: 2, input: 90_000, output: 180_000 } }],
  ['deepseek-v3', { open: { nodes: 1, input: 300_000, output: 900_000 } }],
  ['flux-schnell', { open: { nodes: 2, input: 1, output: 1 }, original: { nodes: 2, input: 1, output: 1 } }],
]);

describe('orrery router --weights-models', () => {
  const rows = weightsModelRows([llama, qwen, gemma, awqOnly, flux], fitAt);
  const byId = new Map(rows.map((r) => [r.id, r]));

  it('lists <model>:original where a node states the original weights, counting and pricing only those nodes', () => {
    const o = byId.get('llama-3.3-70b:original')!;
    assert.ok(o);
    assert.equal(o.providers, 1);
    assert.deepEqual(o.pricing, { prompt_per_million: 0.2, completion_per_million: 0.45 });
    assert.equal(o.weights_ask, 'original');
    assert.deepEqual(o.weights, { stated: 1, original: 1, derived: 0, sources: [{ source: META, nodes: 1 }], of: 1 });
    assert.equal('private_providers' in o, false);
    assert.equal('lan_providers' in o, false);
  });

  it('lists <model>:open where a derived build is stated too, with every statement and the lowest price of all of them', () => {
    const o = byId.get('llama-3.3-70b:open')!;
    assert.ok(o);
    assert.equal(o.providers, 2);
    assert.deepEqual(o.pricing, { prompt_per_million: 0.2, completion_per_million: 0.45 });
    assert.equal(o.weights_ask, 'open');
    assert.deepEqual(o.weights, { stated: 2, original: 1, derived: 1, sources: llama.weights.sources, of: 2 });
  });

  it('does not list :open twice where every node stating weights states the original, and lists only :open where none does', () => {
    assert.ok(byId.has('gemma-3-27b:original'));
    assert.equal(byId.has('gemma-3-27b:open'), false);
    assert.ok(byId.has('deepseek-v3:open'));
    assert.equal(byId.has('deepseek-v3:original'), false);
    assert.equal(byId.get('deepseek-v3:open')!.providers, 1);
  });

  it('lists nothing for a model no node states weights for, or for a model that is not a chat model', () => {
    assert.equal(rows.some((r) => r.id.startsWith('qwen3-32b')), false);
    assert.equal(rows.some((r) => r.id.startsWith('flux-schnell')), false);
    assert.deepEqual(rows.map((r) => r.id), ['llama-3.3-70b:original', 'llama-3.3-70b:open', 'gemma-3-27b:original', 'deepseek-v3:open']);
  });

  it('lists nothing without the nodes counted, so a row never names a build no node it counted states', () => {
    assert.deepEqual(weightsModelRows([llama], new Map()), []);
  });
});
