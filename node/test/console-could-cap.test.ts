import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tripCouldCap } from '../src/router/console.ts';

describe('the router console on a request paid at list price at a node that lists a $OREY holder price', () => {
  it('says beside it the node\'s top holder discount and what it would have taken off, in grey', () => {
    assert.equal(tripCouldCap({ couldOff: 3500, couldSave: '0.000004' }), ' <span class=dim>holder price here −35%: up to $0.000004 off</span>');
    assert.equal(tripCouldCap({ off: 0, couldOff: 1250, couldSave: '0.0021' }), ' <span class=dim>holder price here −12.5%: up to $0.0021 off</span>');
  });

  it('says nothing for an answer that had the holder price, a node with none, or values that are not sane', () => {
    assert.equal(tripCouldCap({ off: 2000, couldOff: 3500, couldSave: '0.000004' }), '');
    assert.equal(tripCouldCap({}), '');
    assert.equal(tripCouldCap({ couldOff: 3500 }), '');
    assert.equal(tripCouldCap({ couldOff: 10000, couldSave: '0.000004' }), '');
    assert.equal(tripCouldCap({ couldOff: 3500, couldSave: '<b>1</b>' }), '');
    assert.equal(tripCouldCap({ couldOff: 3500, couldSave: '0' }), '');
  });

  it('runs on its own, as the page inlines it', () => {
    const inlined = new Function(`return (${tripCouldCap.toString()})`)() as typeof tripCouldCap;
    assert.equal(inlined({ couldOff: 3500, couldSave: '0.000004' }), ' <span class=dim>holder price here −35%: up to $0.000004 off</span>');
  });
});
