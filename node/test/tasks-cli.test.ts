import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readTaskBook } from '../src/router/tasks.ts';
import { tasksReport } from '../src/spend.ts';

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 14);
const job = (lastAt: number, extra: Record<string, unknown> = {}) => ({ budget: '50000', spent: '20', answers: 2, sealed: 2, firstAt: lastAt, lastAt, ...extra });

test('orrery tasks reads the router\'s book from disk, newest job first, leaving out jobs idle for a week', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-tasks-'));
  const path = join(dir, 'tasks.json');
  writeFileSync(path, JSON.stringify({ old: job(NOW - 8 * DAY), 'audit-7': job(NOW - DAY, { private: true }), notes: job(NOW - 60_000, { sealed: 0 }) }));
  assert.deepEqual(readTaskBook(path, NOW), [
    { name: 'notes', budget: 50000n, spent: 20n, answers: 2, sealed: 0, private: false },
    { name: 'audit-7', budget: 50000n, spent: 20n, answers: 2, sealed: 2, private: true },
  ]);
  writeFileSync(path, '{not json');
  assert.deepEqual(readTaskBook(path, NOW), []);
  assert.deepEqual(readTaskBook(join(dir, 'missing.json'), NOW), []);
});

test('the report marks private jobs at the end of their rows and counts them under the table', () => {
  const lines = tasksReport([
    { name: 'audit-7', budget: 50000n, spent: 20n, answers: 2, sealed: 2, private: true },
    { name: 'notes', budget: 10n, spent: 10n, answers: 1, sealed: 0, private: false },
  ]);
  assert.deepEqual(lines, [
    "jobs in this router's book, newest first: spent of budget, left, answers, and how many went sealed to an enclave this router verified",
    'audit-7  $0.000020 of $0.050000  $0.049980 left  2 answers  2 sealed  private',
    'notes    $0.000010 of $0.000010  spent           1 answer',
    '1 of these 2 jobs is private, marked so above: every answer of it goes sealed to an enclave this router verified, or is refused.',
  ]);
});

test('a book with no private job has no counting line, and an empty book says how a job starts', () => {
  assert.equal(tasksReport([{ name: 'notes', budget: 10n, spent: 1n, answers: 1, sealed: 0, private: false }]).length, 2);
  assert.match(tasksReport([])[0], /^No jobs in this router's book yet\. A job starts with the first request that names it: x-orrery-task with a budget, or orrery run\.$/);
});
