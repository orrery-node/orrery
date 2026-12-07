import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderNodeLines, placeResumedNodeLine } from '../src/spend.ts';
import { nodeHeldNote, nodePlaceCap } from '../src/provider/console.ts';

const now = Date.parse('2026-12-07T23:00:00Z');
const base = { model: 'm', provider: 'p', providerName: 'p', inputTokens: 1, outputTokens: 1, cost: '0.000010' };

describe('a node that keeps $OREY holders\' places between the steps of a job', () => {
  it('counts the answers that went back into one, under its earnings', () => {
    assert.equal(placeResumedNodeLine(1), 'One of these answers went to a $OREY holder back in a place this node kept for them between the steps of a job.');
    assert.equal(placeResumedNodeLine(2), '2 of these answers went to $OREY holders back in places this node kept for them between the steps of a job.');
    assert.equal(placeResumedNodeLine(0), '');
  });

  it('puts that line in orrery provider earnings --holder, after the slots kept for holders', () => {
    const trips = [
      { ...base, at: now - 3000, keptSlot: true },
      { ...base, at: now - 2000, placeResumed: true },
      { ...base, at: now - 1000, placeResumed: true },
      { ...base, at: now - 9 * 86_400_000, placeResumed: true },
    ];
    const lines = holderNodeLines(trips, 7 * 86_400_000, now);
    assert.equal(lines[lines.indexOf('One of these answers went to a $OREY holder from a slot this node keeps for holders, the rest full.') + 1], placeResumedNodeLine(2));
  });

  it('marks each such answer in the node console, and says the count under its earnings', () => {
    assert.equal(nodePlaceCap({ placeResumed: true }), ' <span class=go>back in its kept place</span>');
    assert.equal(nodePlaceCap({}), '');
    const line = placeResumedNodeLine(1);
    assert.ok(nodeHeldNote({ placeResumed: { answers: 1, line } }).includes(line));
    assert.equal(nodeHeldNote({ placeResumed: { answers: 0, line: '' } }), '');
  });
});
