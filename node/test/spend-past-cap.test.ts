import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

describe('orrery spend counts the answers a node let this wallet in for past its per-wallet cap, for holding $OREY', () => {
  it('logs the number with the answer, counts them in the window and says it with the other holder lines', async () => {
    const { appendTrip, holderLines, pastCapAnswers, pastCapLine, readTrips } = await import('../src/spend.ts');
    const path = join(mkdtempSync(join(tmpdir(), 'orrery-past-cap-')), 'trips.jsonl');
    const now = Date.now();
    const trip = (at: number, pastCap?: number) => ({ at, model: 'llama-rate-8b', provider: 'p', providerName: 'Rate Lab', inputTokens: 4, outputTokens: 2, cost: '0.000002', off: 3500, ...(pastCap ? { pastCap } : {}) });
    appendTrip(path, trip(now - 3_000));
    appendTrip(path, trip(now - 2_000, 2));
    appendTrip(path, trip(now - 1_000, 2));
    appendTrip(path, trip(now - 3 * 86_400_000, 60));
    assert.equal(JSON.parse(readFileSync(path, 'utf8').trim().split('\n')[1]).pastCap, 2);
    const trips = readTrips(path);
    assert.equal(pastCapAnswers(trips, 86_400_000, now), 2);
    assert.equal(pastCapAnswers(trips, 7 * 86_400_000, now), 3);
    assert.equal(pastCapLine(2), '2 of these answers came from nodes that let you in past the requests a minute they take from other wallets, for holding $OREY.');
    assert.equal(pastCapLine(1), 'One of these answers came from a node that let you in past the requests a minute it takes from other wallets, for holding $OREY.');
    assert.equal(pastCapLine(0), '');
    assert.ok(holderLines(trips, 86_400_000, now).includes(pastCapLine(2)));
  });
});
