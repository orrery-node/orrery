import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { couldLogNote } from '../src/spend.ts';

describe('the router line for an answer paid at list price at a node that lists a $OREY holder price', () => {
  it('ends with the node\'s top holder discount and what it would have taken off', () => {
    assert.equal(couldLogNote(3500, '0.000004'), '  holder price here −35%: up to $0.000004 off');
    assert.equal(couldLogNote(1250, '0.0021'), '  holder price here −12.5%: up to $0.0021 off');
  });

  it('adds nothing for a discount or an amount that is not sane', () => {
    assert.equal(couldLogNote(0, '0.000004'), '');
    assert.equal(couldLogNote(10_000, '0.000004'), '');
    assert.equal(couldLogNote(35.5, '0.000004'), '');
    assert.equal(couldLogNote(3500, '0'), '');
    assert.equal(couldLogNote(3500, ''), '');
    assert.equal(couldLogNote(3500, '1e-6'), '');
  });
});
