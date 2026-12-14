import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateSinceLine } from '../src/spend.ts';
import { spendText } from '../src/mcp.ts';

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const MARK = NOW - 60_000;
const trip = (task: string, at: number, sealed: boolean) => ({ task, at, sealed });

test('the bill of the private jobs says its answer not sealed came before its job was made private', () => {
  const made = new Map([['docs-note', MARK], ['audit-7', MARK - 9_000]]);
  const trips = [trip('docs-note', MARK - 5_000, false), trip('docs-note', MARK + 1_000, true), trip('audit-7', MARK, true)];
  assert.equal(privateSinceLine(trips, made, DAY, NOW), 'The one answer not sealed came before its job was made private: docs-note (1, made private at 2026-12-14 11:59:00 UTC); every answer of a private job since went sealed.');
  const two = [...trips, trip('audit-7', MARK - 20_000, false), trip('docs-note', MARK - 7_000, false)];
  assert.equal(privateSinceLine(two, made, DAY, NOW), 'The 3 answers not sealed came before their jobs were made private: docs-note (2, made private at 2026-12-14 11:59:00 UTC), audit-7 (1, made private at 2026-12-14 11:58:51 UTC); every answer of a private job since went sealed.');
});

test('an answer not sealed after the mark is named; all sealed, or a job with no time, gives no line', () => {
  const made = new Map([['docs-note', MARK]]);
  assert.equal(privateSinceLine([trip('docs-note', MARK + 5_000, false), trip('docs-note', MARK - 5_000, false)], made, DAY, NOW), '1 answer of private jobs was not sealed after the job was made private: docs-note (1).');
  assert.equal(privateSinceLine([trip('docs-note', MARK + 5_000, true)], made, DAY, NOW), '');
  assert.equal(privateSinceLine([trip('docs-note', MARK - 5_000, false), trip('old-job', MARK - 5_000, false)], made, DAY, NOW), '', 'one job without a time: no claim about them all');
  assert.equal(privateSinceLine([trip('docs-note', NOW - 2 * DAY, false)], made, DAY, NOW), '', 'outside the window');
});

test('the spend tool of orrery mcp puts the line under the sealed line of the private jobs\' bill', () => {
  const since = 'The one answer not sealed came before its job was made private: docs-note (1, made private at 2026-12-14 11:59:00 UTC); every answer of a private job since went sealed.';
  const t = spendText({ since: '7d', by: 'task', rows: [{ key: 'docs-note', answers: 2, usd: '0.000020', private: true }], total: { key: 'total', answers: 2, usd: '0.000020' }, private: { answers: 1, line: '1 of these 2 answers went to an enclave this router verified, $0.000010 of the total (orrery sealed lists them).' }, weights: { line: 'w' }, privateJobsOnly: { jobs: 1, withAnswers: 1, line: 'only', sinceLine: since } });
  assert.deepEqual(t.split('\n').slice(-3), ['1 of these 2 answers went to an enclave this router verified, $0.000010 of the total (orrery sealed lists them).', since, 'w']);
});
