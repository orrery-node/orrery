import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tripPlaceCap } from '../src/router/console.ts';

describe('the router console on a place a busy node keeps between the steps of a job', () => {
  it('marks the answer whose node keeps the place for the next step, and for how long', () => {
    assert.equal(tripPlaceCap({ placeHeld: 10 }), ' <span class=cap>place kept 10 s for the next step</span>');
  });

  it('marks the step that went back into the place, and both when it is kept again', () => {
    assert.equal(tripPlaceCap({ placeResumed: true }), ' <span class=go>back in the place kept since its last step</span>');
    assert.equal(tripPlaceCap({ placeResumed: true, placeHeld: 30 }), ' <span class=go>back in the place kept since its last step</span> <span class=cap>place kept 30 s for the next step</span>');
  });

  it('says nothing for a request with no place kept, or a hold it could not mean', () => {
    assert.equal(tripPlaceCap({}), '');
    assert.equal(tripPlaceCap({ placeHeld: 0, placeResumed: false }), '');
    assert.equal(tripPlaceCap({ placeHeld: 61 }), '');
    assert.equal(tripPlaceCap({ placeHeld: 2.5 }), '');
  });

  it('works inlined in the page, on its own', () => {
    const inlined = new Function('t', `return (${tripPlaceCap.toString()})(t);`) as (t: unknown) => string;
    assert.equal(inlined({ placeHeld: 10 }), tripPlaceCap({ placeHeld: 10 }));
  });
});
