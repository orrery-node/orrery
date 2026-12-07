import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { couldTodayTile } from '../src/router/console.ts';

describe('the router console summary for a router without the $OREY holder price', () => {
  it('says what holder prices would have taken off today\'s answers paid at list price', () => {
    assert.deepEqual(couldTodayTile({ couldToday: { answers: 1, usd: '0.000004' } }), ['up to $0.000004', 'off one answer today at its $OREY holder price']);
    assert.deepEqual(couldTodayTile({ couldToday: { answers: 1200, usd: '0.48' } }), ['up to $0.48', 'off 1,200 answers today at their $OREY holder prices']);
  });

  it('gives way to what holding took off when the router got a holder price today, and says nothing without a sane amount', () => {
    assert.equal(couldTodayTile({ heldToday: { answers: 2 }, couldToday: { answers: 1, usd: '0.000004' } }), null);
    assert.equal(couldTodayTile({}), null);
    assert.equal(couldTodayTile({ couldToday: { answers: 0, usd: '0.000004' } }), null);
    assert.equal(couldTodayTile({ couldToday: { answers: 1, usd: '<b>1</b>' } }), null);
    assert.equal(couldTodayTile({ couldToday: { answers: 1, usd: '0' } }), null);
  });

  it('runs on its own, as the page inlines it', () => {
    const inlined = new Function(`return (${couldTodayTile.toString()})`)() as typeof couldTodayTile;
    assert.deepEqual(inlined({ couldToday: { answers: 3, usd: '0.000012' } }), ['up to $0.000012', 'off 3 answers today at their $OREY holder prices']);
  });
});
