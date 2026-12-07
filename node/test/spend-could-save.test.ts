import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendTrip, couldSave, couldSaveLine, type LoggedTrip } from '../src/spend.ts';

const now = Date.UTC(2026, 11, 7, 6, 0);
const trip = (over: Partial<LoggedTrip>): LoggedTrip => ({ at: now - 60_000, model: 'gemma-3-27b', provider: 'p', providerName: 'Beacon Lanes', inputTokens: 10, outputTokens: 20, cost: '0.000013', ...over });

describe('what the $OREY holder price would have taken off answers paid in full', () => {
  it('counts only answers paid in full at a node that lists a holder price, inside the window', () => {
    const c = couldSave([
      trip({ couldOff: 3_500, couldSave: '0.000005' }),
      trip({ couldOff: 2_000, couldSave: '0.000002' }),
      trip({ off: 3_500, saved: '0.000005' }),
      trip({}),
      trip({ at: now - 8 * 86_400_000, couldOff: 3_500, couldSave: '0.000009' }),
    ], 7 * 86_400_000, now);
    assert.deepEqual(c, { answers: 2, units: 7n, off: 3_500 });
  });

  it('says it in one line, and nothing when there were none', () => {
    assert.equal(couldSaveLine({ answers: 1, units: 5n, off: 3_500 }), 'One of these answers was paid in full at a node that charges $OREY holders up to 35% less: up to $0.000005 off at its holder price.');
    assert.equal(couldSaveLine({ answers: 3, units: 412n, off: 3_500 }), '3 of these answers were paid in full at nodes that charge $OREY holders up to 35% less: up to $0.000412 off at their holder prices.');
    assert.equal(couldSaveLine({ answers: 0, units: 0n, off: 0 }), '');
  });

  it('keeps both numbers in the log of answers, and only together', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'could-')), 'trips.jsonl');
    appendTrip(path, trip({ couldOff: 3_500, couldSave: '0.000005' }));
    appendTrip(path, trip({ couldOff: 3_500 }));
    const [a, b] = readFileSync(path, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(a.couldOff, 3_500);
    assert.equal(a.couldSave, '0.000005');
    assert.equal(b.couldOff, undefined);
  });
});
