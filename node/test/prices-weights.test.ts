import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { weightsSay } from '../src/manifest.ts';
import { statedWeights, weightsSummary } from '../../web/src/lib/weights.ts';

const ORIGINAL = { source: 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct', revision: '6f6073b', sha256: 'a'.repeat(60) + 'beef', license: 'llama3.3', root: 'c0ffee' + '0'.repeat(54) + 'f00d' };
const DERIVED = { source: 'huggingface.co/bartowski/Llama-3.3-70B-Instruct-GGUF', derivedFrom: 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct', sha256: 'b'.repeat(64) };

describe('the price page shows where each node states its weights come from', () => {
  it('in the same words routers use, from the price list it already reads', () => {
    assert.deepEqual(statedWeights(ORIGINAL), { build: 'original', says: weightsSay(ORIGINAL) });
    assert.deepEqual(statedWeights(DERIVED), { build: 'derived', says: weightsSay(DERIVED) });
    assert.equal(statedWeights(ORIGINAL)?.says, 'original: huggingface.co/meta-llama/Llama-3.3-70B-Instruct at 6f6073b, sha256 aaaaaaaa…beef, files root c0ffee00…f00d, llama3.3 license');
    assert.equal(statedWeights({ source: 'huggingface.co/Qwen/Qwen3-32B' })?.says, weightsSay({ source: 'huggingface.co/Qwen/Qwen3-32B' }));
  });

  it('shows nothing for a model whose node states nothing', () => {
    for (const w of [undefined, null, {}, { source: '' }, { source: 7 }, 'huggingface.co/x', []]) assert.equal(statedWeights(w), null);
  });

  it('counts, over a model\'s nodes, the ones that state the original weights, a derived build, or nothing', () => {
    const o = statedWeights(ORIGINAL), d = statedWeights(DERIVED);
    assert.equal(weightsSummary([{ weights: o }, { weights: o }, { weights: d }, { weights: null }, { weights: null }, { weights: null }]), '2 nodes state the original weights · 1 node states a build derived from them · 3 nodes state nothing');
    assert.equal(weightsSummary([{ weights: o }]), '1 node states the original weights');
    assert.equal(weightsSummary([{ weights: d }, { weights: d }, { weights: null }]), '2 nodes state a build derived from them · 1 node states nothing');
    assert.equal(weightsSummary([{ weights: null }, { weights: null }]), null);
    assert.equal(weightsSummary([]), null);
  });
});
