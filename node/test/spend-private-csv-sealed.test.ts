import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sealedByKey, spendCsv, summarize, type LoggedTrip } from '../src/spend.ts';

const NOW = Date.parse('2026-12-14T18:00:00Z');
const trip = (task: string, sealed: boolean, ago: number, cost = '0.000006') =>
  ({ at: NOW - ago, model: 'llama-3.3-70b', provider: 'p', providerName: 'Vault Nine', inputTokens: 10, outputTokens: 8, cost, task, ...(sealed ? { sealed: true, seal: 'enclave' } : { seal: 'wire' }) }) as unknown as LoggedTrip;

const trips = [
  trip('nightly-review', false, 60_000), trip('nightly-review', true, 50_000, '0.000004'), trip('nightly-review', true, 40_000, '0.000008'),
  trip('audit-7', true, 30_000), trip('audit-7', true, 9 * 86_400_000),
];
const WEEK = 7 * 86_400_000;

test('the private jobs\' CSV ends each row with how many of its answers went sealed, in the window', () => {
  const sealed = sealedByKey(trips, 'task', WEEK, NOW);
  assert.deepEqual([...sealed.entries()].sort(), [['audit-7', 1], ['nightly-review', 2]]);
  const { rows } = summarize(trips, 'task', WEEK, NOW);
  assert.equal(spendCsv(rows, 'task', sealed), 'task,answers,input_tokens,output_tokens,paid_usdc,sealed_answers\nnightly-review,3,30,24,0.000018,2\naudit-7,1,10,8,0.000006,1');
});

test('a row with no sealed answer says 0, and the whole bill keeps its columns', () => {
  const plain = [trip('plain-job', false, 1000)];
  const { rows } = summarize(plain, 'task', WEEK, NOW);
  assert.equal(spendCsv(rows, 'task', sealedByKey(plain, 'task', WEEK, NOW)), 'task,answers,input_tokens,output_tokens,paid_usdc,sealed_answers\nplain-job,1,10,8,0.000006,0');
  assert.equal(spendCsv(rows, 'task'), 'task,answers,input_tokens,output_tokens,paid_usdc\nplain-job,1,10,8,0.000006');
});

test('keyed as the rows are, by any grouping', () => {
  const byModel = sealedByKey(trips, 'model', WEEK, NOW);
  assert.deepEqual([...byModel.entries()], [['llama-3.3-70b', 3]]);
  assert.equal(spendCsv(summarize(trips, 'model', WEEK, NOW).rows, 'model', byModel).split('\n')[1], 'llama-3.3-70b,4,40,32,0.000024,3');
});
