import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderListedModelsNote } from '../src/quote.ts';

describe('orrery models beside a model where this wallet gets no $OREY holder price', () => {
  it('says what holders get there, at how many nodes', () => {
    assert.equal(holderListedModelsNote({ nodes: 2, best_off: 3500 }), '  \u00b7 $OREY holders: up to \u221235% at 2 nodes');
    assert.equal(holderListedModelsNote({ nodes: 1, best_off: 2000 }), '  \u00b7 $OREY holders: up to \u221220% at 1 node');
  });

  it('says nothing without a sane holder price', () => {
    assert.equal(holderListedModelsNote(undefined), '');
    assert.equal(holderListedModelsNote({ nodes: 0, best_off: 3500 }), '');
    assert.equal(holderListedModelsNote({ nodes: 1, best_off: -5 }), '');
    assert.equal(holderListedModelsNote({ nodes: 1, best_off: 10_000 }), '');
  });
});
