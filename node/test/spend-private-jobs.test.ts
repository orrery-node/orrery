import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { privateJobsLine } from '../src/spend.ts';
import { privateTaskNames } from '../src/router/tasks.ts';
import { spendText } from '../src/mcp.ts';

test('the line under a table by task counts the jobs kept private, and says nothing when none is', () => {
  assert.equal(privateJobsLine(0, 5), '');
  assert.equal(privateJobsLine(2, 9), '2 of these 9 jobs are private, marked so above: every answer of them goes sealed to an enclave this router verified, or is refused.');
  assert.equal(privateJobsLine(1, 4), '1 of these 4 jobs is private, marked so above: every answer of it goes sealed to an enclave this router verified, or is refused.');
  assert.equal(privateJobsLine(1, 1), 'The one job here is private: every answer of it goes sealed to an enclave this router verified, or is refused.');
  assert.equal(privateJobsLine(3, 3), 'All 3 jobs here are private: every answer of them goes sealed to an enclave this router verified, or is refused.');
});

test('the jobs kept private are read from the router\'s book on disk; a missing or broken book gives none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-book-'));
  const book = join(dir, 'tasks.json');
  writeFileSync(book, JSON.stringify({ 'audit-7': { budget: '50000', spent: '20', answers: 1, sealed: 1, firstAt: 1, lastAt: 2, private: true }, notes: { budget: '1000', spent: '10', answers: 1, sealed: 0, firstAt: 1, lastAt: 2 } }));
  assert.deepEqual([...privateTaskNames(book)], ['audit-7']);
  assert.equal(privateTaskNames(join(dir, 'none.json')).size, 0);
  writeFileSync(join(dir, 'bad.json'), '{not json');
  assert.equal(privateTaskNames(join(dir, 'bad.json')).size, 0);
});

test('the spend tool marks a private job\'s row and puts the count under the total; one job\'s bill leaves the count out', () => {
  const j = { since: '7d', by: 'task', rows: [{ key: 'audit-7', answers: 3, usd: '0.000060', private: true }, { key: 'notes', answers: 1, usd: '0.000010' }], total: { key: 'total', answers: 4, usd: '0.000070' }, privateJobs: { jobs: 1, line: privateJobsLine(1, 2) } };
  const lines = spendText(j).split('\n');
  assert.equal(lines[1], 'audit-7  ·  3 answers  ·  $0.000060  ·  private');
  assert.equal(lines[2], 'notes  ·  1 answer  ·  $0.000010');
  assert.equal(lines[3], 'total  ·  4 answers  ·  $0.000070');
  assert.equal(lines[4], '1 of these 2 jobs is private, marked so above: every answer of it goes sealed to an enclave this router verified, or is refused.');
  assert.ok(!spendText({ ...j, task: 'audit-7' }).includes('jobs is private'));
});
