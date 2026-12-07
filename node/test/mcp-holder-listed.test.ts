import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderListedModelText } from '../src/mcp.ts';

describe('the models tool of orrery mcp for a wallet without the $OREY holder price on a model', () => {
  it('says what holders get there, at how many nodes', () => {
    assert.equal(holderListedModelText({ nodes: 1, best_off: 3500 }), '  \u00b7  $OREY holders: up to \u221235% at 1 node');
    assert.equal(holderListedModelText({ nodes: 3, best_off: 2050 }), '  \u00b7  $OREY holders: up to \u221220.5% at 3 nodes');
  });

  it('says nothing when no node lists a sane holder price', () => {
    assert.equal(holderListedModelText(undefined), '');
    assert.equal(holderListedModelText({ nodes: 0, best_off: 3500 }), '');
    assert.equal(holderListedModelText({ nodes: 1, best_off: 0 }), '');
    assert.equal(holderListedModelText({ nodes: 1, best_off: 10_000 }), '');
    assert.equal(holderListedModelText({ nodes: 1, best_off: 12.5 }), '');
  });
});
