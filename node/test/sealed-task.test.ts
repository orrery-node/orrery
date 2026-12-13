import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateSpendLine, sealedReport, sealedTrips, type LoggedTrip } from '../src/spend.ts';

const enclave = { kind: 'Intel TDX + NVIDIA CC', image: '32634f5dadd915411ed3c3fd2977fb34', verdict: 'TDX quote checked against Intel roots' };
const trip = (at: number, task: string | undefined, sealed: boolean): LoggedTrip =>
  ({ at, model: 'gpt-oss-120b', provider: 'Vau1t', providerName: 'Vault Nine', inputTokens: 10, outputTokens: 4, cost: '0.000010', ...(task ? { task } : {}), ...(sealed ? { sealed: true, enclave } : {}) }) as unknown as LoggedTrip;

test('a job’s bill names the command that lists that job’s sealed answers alone', () => {
  assert.equal(privateSpendLine({ answers: 4, units: 33n }, { answers: 4 }, 'docs-note'),
    '4 of these 4 answers went to an enclave this router verified, $0.000033 of the total (orrery sealed --task docs-note lists them).');
});

test('the router-wide line is unchanged, and a name that is not a task name is never put in the command', () => {
  assert.equal(privateSpendLine({ answers: 2, units: 96n }, { answers: 3 }),
    '2 of these 3 answers went to an enclave this router verified, $0.000096 of the total (orrery sealed lists them).');
  assert.equal(privateSpendLine({ answers: 2, units: 96n }, { answers: 3 }, 'two words; rm'),
    '2 of these 3 answers went to an enclave this router verified, $0.000096 of the total (orrery sealed lists them).');
  assert.equal(privateSpendLine({ answers: 0, units: 0n }, { answers: 3 }, 'docs-note'), '');
});

test('orrery sealed --task lists one job’s sealed answers, newest first, under a header naming the job', () => {
  const trips = [trip(1_000, 'docs-note', true), trip(2_000, 'other', true), trip(3_000, 'docs-note', false), trip(4_000, 'docs-note', true)];
  const rows = sealedTrips(trips.filter((t) => t.task === 'docs-note'), Infinity, 5_000);
  const out = sealedReport(rows, '30d', 'docs-note');
  assert.equal(out[0], 'sealed answers of docs-note, last 30d · what this router verified before it encrypted each prompt');
  assert.equal(out.length, 3);
  assert.ok(out.slice(1).every((l) => l.includes('Vault Nine') && l.includes('Intel TDX + NVIDIA CC') && l.endsWith('TDX quote checked against Intel roots')));
  assert.ok(out[1].startsWith(new Date(4_000).toISOString().slice(0, 16).replace('T', ' ')));
});

test('a job with no sealed answer says how to keep a job private; the router-wide message is unchanged', () => {
  assert.deepEqual(sealedReport([], '30d', 'plain-job'),
    ['No sealed answers for plain-job in the last 30d. Ask its models with :private, or run orrery agent --private, to keep a job on nodes whose enclave this router verified.']);
  assert.deepEqual(sealedReport([], '30d'),
    ['No sealed answers in the last 30d. Add :private to a model name to ask only nodes whose enclave this router verified.']);
  assert.equal(sealedReport([trip(1_000, undefined, true)], '7d')[0], 'sealed answers, last 7d · what this router verified before it encrypted each prompt');
});
