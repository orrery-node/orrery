import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holdersOnlyNote } from '../src/holder.ts';

describe('orrery models on models kept for $OREY holders', () => {
  it('says at how many of the nodes that serve a model it is kept for holders', () => {
    assert.equal(holdersOnlyNote(1, 1), '  \u00b7 for $OREY holders only (its node keeps it for them)');
    assert.equal(holdersOnlyNote(2, 2), '  \u00b7 for $OREY holders only (all 2 nodes keep it for them)');
    assert.equal(holdersOnlyNote(1, 3), '  \u00b7 kept for $OREY holders at 1 of 3 nodes');
    assert.equal(holdersOnlyNote(0, 3), '');
  });
});
