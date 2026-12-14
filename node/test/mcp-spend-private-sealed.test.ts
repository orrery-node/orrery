import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spendText } from '../src/mcp.ts';

const total = { key: 'total', answers: 4, usd: '0.000024' };

test('the spend tool\'s rows of private jobs say how many of each job\'s answers went sealed, before the private tag', () => {
  const text = spendText({ since: '7d', by: 'task', rows: [{ key: 'nightly-review', answers: 3, usd: '0.000018', private: true, sealedAnswers: 2 }, { key: 'audit-7', answers: 1, usd: '0.000006', private: true, sealedAnswers: 1 }], total, privateJobsOnly: { jobs: 2, withAnswers: 2, line: 'Only the answers of jobs kept private: 2 of the 2 private jobs in this router\'s book had answers in the last 7d.' } }).split('\n');
  assert.equal(text[1], 'nightly-review  ·  3 answers  ·  $0.000018  ·  2 of 3 sealed  ·  private');
  assert.equal(text[2], 'audit-7  ·  1 answer  ·  $0.000006  ·  1 of 1 sealed  ·  private');
  assert.equal(text[3], 'total  ·  4 answers  ·  $0.000024');
});

test('a row the router sends without the count stays as it was, and a count of 0 is said', () => {
  const plain = spendText({ since: '7d', by: 'task', rows: [{ key: 'nightly-review', answers: 3, usd: '0.000018', private: true }], total }).split('\n');
  assert.equal(plain[1], 'nightly-review  ·  3 answers  ·  $0.000018  ·  private');
  const none = spendText({ since: '7d', by: 'task', rows: [{ key: 'late-job', answers: 1, usd: '0.000006', private: true, sealedAnswers: 0 }], total }).split('\n');
  assert.equal(none[1], 'late-job  ·  1 answer  ·  $0.000006  ·  0 of 1 sealed  ·  private');
});
