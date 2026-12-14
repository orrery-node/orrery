import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sealedByKey, sealedOfCell, summarize, type LoggedTrip } from '../src/spend.ts';

const NOW = Date.parse('2026-12-14T19:00:00Z');
const trip = (task: string, sealed: boolean, ago: number) =>
  ({ at: NOW - ago, model: 'llama-3.3-70b', provider: 'p', providerName: 'Vault Nine', inputTokens: 10, outputTokens: 8, cost: '0.000006', task, ...(sealed ? { sealed: true, seal: 'enclave' } : { seal: 'wire' }) }) as unknown as LoggedTrip;
const WEEK = 7 * 86_400_000;

test('a row of the private jobs\' bill says how many of its answers went sealed, out of its answers', () => {
  assert.equal(sealedOfCell(3, 2), '2 of 3 sealed');
  assert.equal(sealedOfCell(1, 0), '0 of 1 sealed');
});

test('the count on each row is the one the CSV gives that row, over the same window', () => {
  const trips = [trip('nightly-review', false, 60_000), trip('nightly-review', true, 50_000), trip('nightly-review', true, 40_000), trip('audit-7', false, 30_000), trip('audit-7', true, 9 * 86_400_000)];
  const sealed = sealedByKey(trips, 'task', WEEK, NOW);
  const cells = summarize(trips, 'task', WEEK, NOW).rows.map((r) => `${r.key} ${sealedOfCell(r.answers, sealed.get(r.key) ?? 0)}`);
  assert.deepEqual(cells, ['nightly-review 2 of 3 sealed', 'audit-7 0 of 1 sealed']);
});
