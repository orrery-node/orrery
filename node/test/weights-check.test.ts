import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderCheck, weightsCheckLine } from '../src/provider/check.ts';

const META = 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct';
const AWQ = 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq';
const SHA = '3b02c9c19444982878f5aac6985cffe9544aa5521a044e6ebb0c6f2b4ff2ced8';
const ROOT = 'e6c163814e3e8ab2f204640866f8b82c15d3d52a6f075d7b7e9fed3dcc86a563';

describe('orrery provider check says what routers read of the weights', () => {
  it('names the original and says both :open and :original asks reach it, and that every answer carries it', () => {
    const l = weightsCheckLine([{ id: 'llama-3.3-70b', weights: { source: META, revision: '6f6073b', sha256: SHA, license: 'llama3.3', root: ROOT } }]);
    assert.deepEqual(l, { ok: true, what: 'weights', detail: `llama-3.3-70b, original: ${META} at 6f6073b, sha256 3b02c9c1…ced8, files root e6c16381…a563, llama3.3 license — :open and :original asks reach it. Every answer from it carries this in x-orrery-weights` });
    assert.equal(renderCheck('Ironbridge Compute', [l!]).split('\n')[1].slice(0, 32), '✓ weights        llama-3.3-70b, ');
  });

  it('says a derived build hears only :open, and names the models that state none', () => {
    const l = weightsCheckLine([{ id: 'llama-3.3-70b', weights: { source: AWQ, derivedFrom: META } }, { id: 'qwen3-32b' }, { id: 'gemma-3-27b', weights: {} }]);
    assert.equal(l?.ok, true);
    assert.equal(l?.detail, `llama-3.3-70b, derived from ${META}: ${AWQ} — :open asks reach it, :original ones go to nodes that state the original. Every answer from it carries this in x-orrery-weights. qwen3-32b, gemma-3-27b state none, so those asks skip them`);
    const two = weightsCheckLine([{ id: 'a', weights: { source: META } }, { id: 'b', weights: { source: AWQ, derivedFrom: META } }, { id: 'c' }]);
    assert.match(two!.detail, /^a, original: .+ — :open and :original asks reach it; b, derived from .+ — :open asks reach it, :original ones go to nodes that state the original\. Every answer from these carries this in x-orrery-weights\. c states none, so those asks skip it$/);
  });

  it('tells a node that states none, without failing it, how to start', () => {
    const l = weightsCheckLine([{ id: 'qwen3-32b' }, { id: 'gemma-3-27b' }, { id: 'phi-4' }, { id: 'mistral-small' }, { id: 'bad', weights: { source: META, sha256: 'abc' } }]);
    assert.deepEqual(l, { ok: null, what: 'weights', detail: 'no model here states its weights (qwen3-32b, gemma-3-27b, phi-4 and 2 more), so :open and :original asks never reach this node. Add "weights" to a model in provider.json ("source" at least; orrery provider weights <folder> gives its files root), then provider register' });
    assert.equal(weightsCheckLine([]), null);
  });
});
