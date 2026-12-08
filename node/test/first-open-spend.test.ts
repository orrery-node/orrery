import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { appendTrip, firstOpenAnswers, firstOpenLine, heldOnly, holderLines, readTrips } from '../src/spend.ts';

const now = Date.parse('2026-12-08T12:00:00Z');
const trip = (o: Record<string, unknown>) => ({ at: now - 60_000, model: 'qwen3-8b-dawn', provider: 'Dawn1111', providerName: 'Dawn Works', inputTokens: 12, outputTokens: 30, cost: '0.000010', ...o });

describe('answers from a node while it was open to $OREY holders first, in the router log', () => {
  it('keeps until when on the answer and counts it apart from the models nodes keep for holders', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'first-open-')), 'trips.jsonl');
    appendTrip(log, trip({ holdersOnly: true, firstUntil: '2026-12-08T14:00:00.000Z' }));
    appendTrip(log, trip({ model: 'gemma-3-27b-early', holdersOnly: true }));
    appendTrip(log, trip({ model: 'qwen3-8b' }));
    appendTrip(log, trip({ at: now - 3 * 86_400_000, holdersOnly: true, firstUntil: '2026-12-05T14:00:00.000Z' }));
    const trips = readTrips(log);
    assert.equal(trips[0].firstUntil, '2026-12-08T14:00:00.000Z');
    assert.equal(trips[1].firstUntil, undefined);
    assert.equal(firstOpenAnswers(trips, 86_400_000, now), 1);
    assert.equal(heldOnly(trips, 86_400_000, now), 1);
    assert.equal(firstOpenAnswers(trips, 7 * 86_400_000, now), 2);
    assert.ok(holderLines(trips, 86_400_000, now).includes('One of these answers came from a node while it was open to $OREY holders first.'));
  });

  it('says it in one line, and nothing when there were none', () => {
    assert.equal(firstOpenLine(1), 'One of these answers came from a node while it was open to $OREY holders first.');
    assert.equal(firstOpenLine(3), '3 of these answers came from nodes while they were open to $OREY holders first.');
    assert.equal(firstOpenLine(0), '');
  });

  it('keeps no until-when on an answer that was not from a node kept for holders', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'first-open-')), 'trips.jsonl');
    appendTrip(log, trip({ firstUntil: '2026-12-08T14:00:00.000Z' }));
    assert.equal(readTrips(log)[0].firstUntil, undefined);
    assert.equal(firstOpenAnswers(readTrips(log), 86_400_000, now), 0);
  });
});
