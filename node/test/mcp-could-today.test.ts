import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { couldTodayText } from '../src/mcp.ts';

describe('the status tool of orrery mcp on a router without the $OREY holder price', () => {
  it('says what holder prices would have taken off today\'s answers paid at list price', () => {
    assert.equal(couldTodayText(undefined, { answers: 1, usd: '0.000004' }), "holder price today: up to $0.000004 would have come off one of today's answers (UTC), at its node's $OREY holder price");
    assert.equal(couldTodayText({ answers: 0 }, { answers: 1200, usd: '0.48' }), "holder price today: up to $0.48 would have come off 1,200 of today's answers (UTC), at their nodes' $OREY holder prices");
  });

  it('gives way to what holding took off when the router got a holder price today, and says nothing without a sane amount', () => {
    assert.equal(couldTodayText({ answers: 2 }, { answers: 1, usd: '0.000004' }), '');
    assert.equal(couldTodayText(undefined, undefined), '');
    assert.equal(couldTodayText(undefined, { answers: 0, usd: '0.000004' }), '');
    assert.equal(couldTodayText(undefined, { answers: 1, usd: '1e-6' }), '');
    assert.equal(couldTodayText(undefined, { answers: 1, usd: '0.000000' }), '');
  });
});
