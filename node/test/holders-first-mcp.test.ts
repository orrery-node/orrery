import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holdersFirstStatusText } from '../src/mcp.ts';

const dawn = { name: 'Dawn Works', address: 'Dawn1111', holdersFirst: { until: '2026-12-08T14:00:00.000Z', youGetIn: true } };
const brook = { name: null, address: 'Brook2222xyz', holdersFirst: { until: '2026-12-09T09:05:00.000Z', youGetIn: false } };
const kept = { name: 'Beacon Lanes', address: 'Beac3333', holdersOnly: { models: ['gemma-3-27b-early'], youGetIn: true } };

describe('the status tool of orrery mcp on nodes open to $OREY holders first', () => {
  it('names them, until when, and where the wallet gets in', () => {
    assert.equal(holdersFirstStatusText([dawn, kept]), 'open to $OREY holders first: Dawn Works until 8 Dec 14:00 UTC; your wallet gets in at it');
    assert.equal(holdersFirstStatusText([dawn, brook]), 'open to $OREY holders first: Dawn Works until 8 Dec 14:00 UTC, Brook222 until 9 Dec 09:05 UTC; your wallet gets in at 1 of them');
    assert.equal(holdersFirstStatusText([brook]), 'open to $OREY holders first: Brook222 until 9 Dec 09:05 UTC; your wallet does not get in yet');
  });
  it('says nothing when no node on the map is', () => {
    assert.equal(holdersFirstStatusText([kept, {}]), '');
    assert.equal(holdersFirstStatusText(undefined), '');
  });
});
