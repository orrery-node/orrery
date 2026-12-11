import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { weightsStatedLine } from '../src/manifest.ts';
import { weightsCheckLine } from '../src/provider/check.ts';
import { providerConsolePage, type OwnStatus } from '../src/provider/console.ts';

const META = 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct';
const AWQ = 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq';

describe('provider status and the node console say what the price list states of the weights', () => {
  const original = [{ id: 'llama-3.3-70b', weights: { source: META, license: 'llama3.3' } }, { id: 'qwen3-32b' }];
  const derived = [{ id: 'llama-3.3-70b', weights: { source: AWQ, derivedFrom: META } }];
  const none = [{ id: 'qwen3-32b' }, { id: 'kokoro-82m' }];

  it('one line in the words provider check uses, with how many models state weights and how many do not', () => {
    const o = weightsStatedLine(original)!;
    assert.deepEqual([o.stated, o.none], [1, 1]);
    assert.equal(o.line, `llama-3.3-70b, original: ${META}, llama3.3 license — :open and :original asks reach it. Every answer from it carries this in x-orrery-weights. qwen3-32b states none, so those asks skip it`);
    assert.equal(weightsStatedLine(derived)!.line, `llama-3.3-70b, derived from ${META}: ${AWQ} — :open asks reach it, :original ones go to nodes that state the original. Every answer from it carries this in x-orrery-weights`);
    const n = weightsStatedLine(none)!;
    assert.deepEqual([n.stated, n.none], [0, 2]);
    assert.ok(n.line.startsWith('no model here states its weights (qwen3-32b, kokoro-82m), so :open and :original asks never reach this node.'));
    assert.equal(weightsStatedLine([]), null);
    assert.equal(weightsStatedLine([{ id: 'x', weights: { source: 'no' } }])!.stated, 0);
  });

  it('provider check says exactly the same', () => {
    for (const models of [original, derived, none]) {
      const w = weightsStatedLine(models)!;
      assert.deepEqual(weightsCheckLine(models), { ok: w.stated ? true : null, what: 'weights', detail: w.line });
    }
    assert.equal(weightsCheckLine([]), null);
  });

  it('the console has a place for it beside the nodes it names, filled from the status the node serves', () => {
    const page = providerConsolePage();
    assert.ok(page.includes('<p class="lede" id="knows" hidden></p><p class="lede" id="weights" hidden></p>'));
    assert.ok(page.includes("const wl=s.weights&&s.weights.line?'Weights: '+s.weights.line+'.':'',we=document.getElementById('weights');we.textContent=wl;we.hidden=!wl;"));
    const s: Pick<OwnStatus, 'weights'> = { weights: weightsStatedLine(original) };
    assert.equal(s.weights?.stated, 1);
  });
});
