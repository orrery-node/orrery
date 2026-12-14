import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateJobsSealedLine, sealedToolText } from '../src/spend.ts';

const rows = (tasks: (string | undefined)[]) => tasks.map((task) => ({ task }));

test('the line orrery sealed ends with names the private jobs its sealed answers came from, most first, and is empty when none did', () => {
  const priv = new Set(['audit-7', 'nightly-review', 'a', 'b', 'c']);
  assert.equal(privateJobsSealedLine(rows(['audit-7', 'notes', 'nightly-review', 'audit-7', undefined]), priv),
    '3 of these 5 came from 2 private jobs, where an answer no verified enclave can give is refused: audit-7 (2), nightly-review (1)');
  assert.equal(privateJobsSealedLine(rows(['audit-7']), priv), 'The one answer came from a private job, where an answer no verified enclave can give is refused: audit-7 (1)');
  assert.equal(privateJobsSealedLine(rows(['audit-7', 'audit-7']), priv), 'All 2 came from a private job, where an answer no verified enclave can give is refused: audit-7 (2)');
  assert.equal(privateJobsSealedLine(rows(['notes', undefined]), priv), '');
  assert.equal(privateJobsSealedLine(rows(['a', 'a', 'b', 'c', 'audit-7', 'nightly-review', 'x']), priv),
    '6 of these 7 came from 5 private jobs, where an answer no verified enclave can give is refused: a (2), audit-7 (1), b (1), c (1), and 1 more');
});

test('the sealed tool ends with the router\'s line on private jobs for the whole router, and leaves it off for one job', () => {
  const enclave = { kind: 'Intel TDX + NVIDIA CC', verdict: 'verified', image: 'a'.repeat(64) } as never;
  const j = { answers: 1, rows: [{ at: Date.UTC(2026, 11, 13, 23, 30), model: 'qwen3-32b', node: 'Vault Nine', enclave }], privateJobs: { answers: 1, jobs: 1, line: 'The one answer came from a private job, where an answer no verified enclave can give is refused: audit-7 (1)' } };
  assert.equal(sealedToolText(j, '30d').split('\n').pop(), j.privateJobs.line);
  assert.ok(!sealedToolText(j, '30d', 'audit-7').includes('private job'));
  assert.equal(sealedToolText({ answers: 1, rows: j.rows }, '30d').split('\n').length, 2);
});
