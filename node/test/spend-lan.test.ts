import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendTrip, lanSpend, lanSpendLine, readTrips } from '../src/spend.ts';
import { spendText } from '../src/mcp.ts';

const trip = (at: number, cost: string, lan = false) => ({ at, model: 'm', provider: 'p', providerName: 'P', inputTokens: 10, outputTokens: 5, cost, ...(lan ? { lan: true } : {}) }) as never;

describe('what part of the bill came from nodes on this network', () => {
  it('counts the answers from nodes on this network in the window and what they cost, and says it under the total', () => {
    const now = Date.parse('2026-11-28T23:00:00Z');
    const trips = [trip(now - 60_000, '0.000030', true), trip(now - 120_000, '0.000020'), trip(now - 180_000, '0.000022', true), trip(now - 3 * 86_400_000, '0.001000', true)];
    const p = lanSpend(trips, 86_400_000, now);
    assert.deepEqual(p, { answers: 2, units: 52n });
    assert.equal(lanSpendLine(p, { answers: 3 }), '2 of these 3 answers came from nodes on this network, $0.000052 of the total.');
    assert.equal(lanSpendLine({ answers: 1, units: 7n }, { answers: 1 }), '1 of these 1 answer came from nodes on this network, $0.000007 of the total.');
  });

  it('says nothing when no answer came from this network', () => {
    assert.equal(lanSpendLine({ answers: 0, units: 0n }, { answers: 5 }), '');
    assert.deepEqual(lanSpend([], 86_400_000), { answers: 0, units: 0n });
  });

  it('the spend tool in orrery mcp says it under the total, after the enclave line', () => {
    const t = spendText({ since: '7d', by: 'model', rows: [{ key: 'gpt-oss-120b', answers: 3, usd: '0.000072' }], total: { key: 'total', answers: 3, usd: '0.000072' }, private: { answers: 1, line: 'P' }, lan: { answers: 2, line: '2 of these 3 answers came from nodes on this network, $0.000052 of the total.' } });
    const lines = t.split('\n');
    assert.equal(lines.at(-1), '2 of these 3 answers came from nodes on this network, $0.000052 of the total.');
    assert.equal(lines.at(-2), 'P');
    assert.ok(!spendText({ since: '7d', by: 'model', rows: [{ key: 'm', answers: 1, usd: '0.000001' }], total: { key: 'total', answers: 1, usd: '0.000001' }, lan: { answers: 0, line: '' } }).includes('this network'));
  });

  it('the trip log keeps which answers came from this network, so orrery spend can read them back', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'orrery-lan-')), 'trips.jsonl');
    const now = Date.now();
    appendTrip(path, trip(now, '0.000030', true));
    appendTrip(path, trip(now, '0.000020'));
    const back = readTrips(path);
    assert.deepEqual(back.map((t) => !!t.lan), [true, false]);
    assert.deepEqual(lanSpend(back, 86_400_000, now + 1), { answers: 1, units: 30n });
  });
});

