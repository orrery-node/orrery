import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SEALED_ROW, sealedEarnedLines, sealedHeld, sealedHeldLine, sealedRows } from '../src/provider/sealed-books.ts';

const NOW = Date.parse('2026-12-20T06:00:00Z');
const trip = (minsAgo: number, o: { sealed?: boolean; off?: number; saved?: string } = {}) => ({
  at: NOW - minsAgo * 60_000, model: 'mistral-small-24b', provider: 'p', providerName: 'p', inputTokens: 100, outputTokens: 20, cost: '0.000010',
  ...(o.sealed ? { sealed: true } : {}), ...(o.off ? { off: o.off, saved: o.saved ?? '0.000005' } : {}),
});

describe('orrery provider earnings --by sealed: the holder price inside the seal', () => {
  it('counts only the sealed answers that went at the holder price, in the window', () => {
    const trips = [
      trip(5, { sealed: true, off: 3_500, saved: '0.000007' }),
      trip(10, { sealed: true, off: 2_000, saved: '0.000003' }),
      trip(15, { sealed: true }),
      trip(20, { off: 3_500, saved: '0.000009' }),
      trip(60 * 30, { sealed: true, off: 3_500, saved: '0.000100' }),
    ];
    assert.deepEqual(sealedHeld(trips, 24 * 3_600_000, NOW), { answers: 2, units: 10n, offs: [2_000, 3_500] });
  });

  it('says it in one line under the sealed line, or nothing when no sealed answer went at the holder price', () => {
    assert.equal(sealedHeldLine({ answers: 1, units: 7n, offs: [3_500] }, 1), 'that sealed answer went to a $OREY holder at 35% off, $0.000007 under your list prices: a sealed prompt gets the same holder price as a plain one');
    assert.equal(sealedHeldLine({ answers: 3, units: 12n, offs: [3_500] }, 3), 'all 3 sealed answers went to $OREY holders at 35% off, $0.000012 under your list prices: a sealed prompt gets the same holder price as a plain one');
    assert.equal(sealedHeldLine({ answers: 2, units: 10n, offs: [2_000, 3_500] }, 7), '2 of those 7 sealed answers went to $OREY holders at 20% to 35% off, $0.000010 under your list prices: a sealed prompt gets the same holder price as a plain one');
    assert.equal(sealedHeldLine({ answers: 0, units: 0n, offs: [] }, 7), null);
  });

  it('puts that line right after the sealed one in what earnings --by sealed prints', () => {
    const trips = [trip(5, { sealed: true, off: 3_500, saved: '0.000007' }), trip(10)];
    const { rows, total } = sealedRows(trips, 24 * 3_600_000, NOW - 3_600_000, NOW);
    const said = sealedEarnedLines({ name: 'Cinder Vault', since: '24h', inEnclave: true, rows, total, recordedFrom: NOW - 3_600_000, held: sealedHeld(trips, 24 * 3_600_000, NOW) });
    assert.ok(rows.some((r) => r.key === SEALED_ROW));
    assert.match(said[0], /^1 of the 2 answers in the last 24h came sealed/);
    assert.equal(said[1], 'that sealed answer went to a $OREY holder at 35% off, $0.000007 under your list prices: a sealed prompt gets the same holder price as a plain one');
    const without = sealedEarnedLines({ name: 'Cinder Vault', since: '24h', inEnclave: true, rows, total, recordedFrom: NOW - 3_600_000 });
    assert.equal(without.length, 1);
  });
});
