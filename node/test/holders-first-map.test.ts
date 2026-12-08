import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holdersFirstSummary } from '../src/holder.ts';
import { holdersFirstMapSentence } from '../src/router/console.ts';

const dawn = { name: 'Dawn Works', address: 'Dawn1111', holdersFirst: { until: '2026-12-08T14:00:00.000Z', youGetIn: true } };
const brook = { name: null, address: 'Brook2222xyz', holdersFirst: { until: '2026-12-09T09:05:00.000Z', youGetIn: false } };
const kept = { name: 'Beacon Lanes', address: 'Beac3333', holdersOnly: { models: ['gemma-3-27b-early'], youGetIn: true } };

describe('nodes on the map open to $OREY holders first', () => {
  it('orrery doctor names them, until when, and where the wallet gets in', () => {
    assert.equal(holdersFirstSummary([dawn, kept]), 'Dawn Works until 8 Dec 14:00 UTC; your wallet gets in at it');
    assert.equal(holdersFirstSummary([dawn, brook]), 'Dawn Works until 8 Dec 14:00 UTC, Brook222 until 9 Dec 09:05 UTC; your wallet gets in at 1 of them');
    assert.equal(holdersFirstSummary([brook]), 'Brook222 until 9 Dec 09:05 UTC; your wallet does not get in yet');
    assert.equal(holdersFirstSummary([kept]), '');
    assert.equal(holdersFirstSummary(undefined), '');
  });

  it('orrery providers says it beside each such node', async () => {
    const { holdersFirstNodeText } = await import('../src/holder.ts');
    assert.equal(holdersFirstNodeText(dawn.holdersFirst), 'open to $OREY holders first until 8 Dec 14:00 UTC, your wallet gets in  ');
    assert.equal(holdersFirstNodeText(brook.holdersFirst), 'open to $OREY holders first until 9 Dec 09:05 UTC, not open to your wallet yet  ');
    assert.equal(holdersFirstNodeText(undefined), '');
    assert.equal(holdersFirstNodeText({ until: 'soon', youGetIn: true }), '');
  });

  it('the router console says the same in a sentence', () => {
    assert.equal(holdersFirstMapSentence({ providers: [dawn, kept] }), 'Open to $OREY holders first on the map: Dawn Works until 8 Dec 14:00 UTC; this wallet gets in at it.');
    assert.equal(holdersFirstMapSentence({ providers: [{ ...dawn, holdersFirst: { ...dawn.holdersFirst, youGetIn: false } }] }), 'Open to $OREY holders first on the map: Dawn Works until 8 Dec 14:00 UTC; this wallet does not get in yet.');
    assert.equal(holdersFirstMapSentence({ providers: [kept] }), '');
  });

  it('the router console marks each such node on its own row in the list of nodes', async () => {
    const { holdersFirstCap } = await import('../src/router/console.ts');
    assert.equal(holdersFirstCap(dawn), ' <span class=cap>open to $OREY holders first until 8 Dec 14:00 UTC, your wallet gets in</span>');
    assert.equal(holdersFirstCap(brook), ' <span class=cap>open to $OREY holders first until 9 Dec 09:05 UTC, not open to your wallet yet</span>');
    assert.equal(holdersFirstCap({}), '');
    assert.equal(holdersFirstCap({ holdersFirst: { until: 'soon', youGetIn: true } }), '');
  });
});
