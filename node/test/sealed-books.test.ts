import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendTrip, readTrips } from '../src/spend.ts';
import { markSealingSince, PLAIN_ROW, SEALED_ROW, sealedEarnedLines, sealedRows, sealingSince, UNRECORDED_ROW } from '../src/provider/sealed-books.ts';

const NOW = Date.parse('2026-12-16T02:00:00Z');
const trip = (minsAgo: number, cost: string, sealed?: boolean) => ({ at: NOW - minsAgo * 60_000, model: 'qwen3-32b', provider: 'p', providerName: 'p', inputTokens: 100, outputTokens: 20, cost, ...(sealed ? { sealed: true } : {}) });

describe('orrery provider earnings --by sealed', () => {
  it('keeps the time the node began logging sealing once, and reads it back', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sealing-since-'));
    assert.equal(sealingSince(dir), null);
    markSealingSince(dir, NOW - 3_600_000);
    markSealingSince(dir, NOW);
    assert.equal(sealingSince(dir), NOW - 3_600_000);
    assert.equal(readFileSync(join(dir, 'sealing-since'), 'utf8'), `${NOW - 3_600_000}\n`);
  });

  it('writes sealed on an answer that came sealed to the enclave, and nothing on one that did not', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'served-')), 'served.jsonl');
    appendTrip(path, trip(1, '0.000010', true));
    appendTrip(path, trip(1, '0.000010'));
    const lines = readFileSync(path, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
    assert.equal(lines[0].sealed, true);
    assert.equal('sealed' in lines[1], false);
    assert.deepEqual(readTrips(path).map((t) => !!t.sealed), [true, false]);
  });

  it('splits the window into sealed, not sealed and logged before, in that order, adding up to the total', () => {
    const from = NOW - 90 * 60_000;
    const trips = [trip(30, '0.000040', true), trip(20, '0.000040', true), trip(10, '0.000020'), trip(120, '0.000030'), trip(60 * 30, '0.500000', true)];
    const { rows, total } = sealedRows(trips, 24 * 3_600_000, from, NOW);
    assert.deepEqual(rows.map((r) => [r.key, r.answers, r.units]), [[SEALED_ROW, 2, 80n], [PLAIN_ROW, 1, 20n], [UNRECORDED_ROW, 1, 30n]]);
    assert.deepEqual([total.answers, total.units, total.inputTokens], [4, 130n, 400]);
    assert.deepEqual(sealedRows(trips, 24 * 3_600_000, null, NOW).rows.map((r) => [r.key, r.answers]), [[SEALED_ROW, 2], [UNRECORDED_ROW, 2]]);
  });

  it('says what share of the billing came sealed, and dates the answers logged before', () => {
    const from = NOW - 90 * 60_000;
    const { rows, total } = sealedRows([trip(30, '0.000040', true), trip(20, '0.000040', true), trip(10, '0.000020'), trip(120, '0.000030')], 24 * 3_600_000, from, NOW);
    assert.deepEqual(sealedEarnedLines({ name: 'Vault Nine', since: '24h', inEnclave: true, rows, total, recordedFrom: from }), [
      "2 of the 4 answers in the last 24h came sealed to this node's enclave key: $0.000080 of $0.000130 billed (61.5%), prompts only the enclave could read",
      '1 answer was logged before the node began logging sealing, 2026-12-16 00:30 UTC, and says neither',
    ]);
  });

  it('tells a node in an enclave with no sealed answers why, and a node in none that nothing comes sealed to it', () => {
    const { rows, total } = sealedRows([trip(10, '0.000020')], 24 * 3_600_000, NOW - 3_600_000, NOW);
    assert.deepEqual(sealedEarnedLines({ name: 'Vault Nine', since: '24h', inEnclave: true, rows, total, recordedFrom: NOW - 3_600_000 }), [
      "none of the 1 answer in the last 24h came sealed to this node's enclave key; a router seals a request only to an enclave whose hardware report it verified",
    ]);
    assert.deepEqual(sealedEarnedLines({ name: 'Ironbridge Compute', since: '24h', inEnclave: false, rows, total, recordedFrom: NOW - 3_600_000 }), [
      '"Ironbridge Compute" does not run in an enclave (no tee in its provider.json), so no request comes sealed to one: routers send a :private request only to a node whose enclave they verified',
    ]);
  });

  it('says so when the node has not started since it learned to log sealing', () => {
    const { rows, total } = sealedRows([trip(10, '0.000020'), trip(5, '0.000020')], 24 * 3_600_000, null, NOW);
    assert.equal(sealedEarnedLines({ name: 'Vault Nine', since: '24h', inEnclave: true, rows, total, recordedFrom: null })[1], 'the node has not started since it began logging sealing: once it does, each answer says whether it came sealed (2 answers so far say neither)');
  });
});
