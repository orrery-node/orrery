import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tripTiebreakCap } from '../src/router/console.ts';

describe('the router console on a node asked first for its operator\'s $OREY', () => {
  it('marks the request whose node won a tie on its operator\'s $OREY, and nothing else', () => {
    assert.equal(tripTiebreakCap({ operatorTiebreak: true }), ' <span class=cap>won the tie on its operator\u2019s $OREY</span>');
    assert.equal(tripTiebreakCap({}), '');
    assert.equal(tripTiebreakCap({ operatorTiebreak: false }), '');
  });

  it('works inlined in the page, on its own', () => {
    const inlined = new Function('t', `return (${tripTiebreakCap.toString()})(t);`) as (t: unknown) => string;
    assert.equal(inlined({ operatorTiebreak: true }), tripTiebreakCap({ operatorTiebreak: true }));
  });
});
