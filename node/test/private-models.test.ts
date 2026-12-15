import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateFitAt, privateModelRows } from '../src/router/policy.ts';

const node = (verified: boolean, models: [string, number, number, number][]) => ({
  tee: verified ? { verified: true } : { verified: false },
  manifest: { models: models.map(([id, input, output, context]) => ({ id, price: { input, output }, context })) },
});

test('only nodes in an enclave the router verified are counted, at the lowest of their prices and the longest context', () => {
  const at = privateFitAt([
    node(true, [['llama-3.3-70b', 250_000, 600_000, 32_768], ['qwen3-32b', 150_000, 300_000, 16_384]]),
    node(true, [['llama-3.3-70b', 220_000, 700_000, 131_072]]),
    node(true, [['llama-3.3-70b', 300_000, 900_000, 8_192]]),
    node(false, [['llama-3.3-70b', 100_000, 200_000, 262_144], ['gemma-3-27b', 200_000, 800_000, 8_192]]),
    { tee: null, manifest: { models: [{ id: 'gemma-3-27b', price: { input: 1, output: 1 }, context: 1 }] } },
  ]);
  assert.deepEqual(at.get('llama-3.3-70b'), { nodes: 3, input: 250_000, output: 600_000, context: 131_072 });
  assert.deepEqual(at.get('qwen3-32b'), { nodes: 1, input: 150_000, output: 300_000, context: 16_384 });
  assert.equal(at.has('gemma-3-27b'), false);
  assert.equal(privateFitAt([]).size, 0);
});

test('a :private row for each chat model a verified enclave serves, counting only those nodes and priced at them', () => {
  const rows = [
    { id: 'llama-3.3-70b', providers: 4, pricing: { prompt_per_million: 0.1, completion_per_million: 0.2 }, private_providers: 3, lan_providers: 1 },
    { id: 'qwen3-32b', kind: 'chat', providers: 2 },
    { id: 'flux-schnell', kind: 'image', providers: 1 },
    { id: 'gemma-3-27b', providers: 1 },
  ];
  const at = new Map([
    ['llama-3.3-70b', { nodes: 3, input: 250_000, output: 600_000, context: 131_072 }],
    ['qwen3-32b', { nodes: 1, input: 150_000, output: 300_000, context: 16_384 }],
    ['flux-schnell', { nodes: 1, input: 1, output: 1, context: 1 }],
  ]);
  assert.deepEqual(privateModelRows(rows, at), [
    { id: 'llama-3.3-70b:private', object: 'model', owned_by: 'network', providers: 3, context_length: 131_072, pricing: { prompt_per_million: 0.25, completion_per_million: 0.6 }, private_only: true },
    { id: 'qwen3-32b:private', object: 'model', owned_by: 'network', providers: 1, context_length: 16_384, pricing: { prompt_per_million: 0.15, completion_per_million: 0.3 }, private_only: true },
  ]);
  assert.deepEqual(privateModelRows(rows, new Map()), []);
});
