import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noPrivateJobsLine, privateOnlySpendLine, tasksReport } from '../src/spend.ts';

test('under orrery spend --private, a line says the bill holds the private jobs alone, and how many had answers', () => {
  assert.equal(privateOnlySpendLine(8, 8, '24h'), "Only the answers of jobs kept private: 8 of the 8 private jobs in this router's book had answers in the last 24h.");
  assert.equal(privateOnlySpendLine(0, 1, '7d'), "Only the answers of jobs kept private: 0 of the 1 private job in this router's book had answers in the last 7d.");
  assert.equal(privateOnlySpendLine(0, 0, '7d'), '');
});

test('with no private job in the book it says how to keep one, the same words orrery tasks --private uses', () => {
  assert.equal(noPrivateJobsLine(3), "None of the 3 jobs in this router's book are private. Keep a job private with orrery run --private, orrery agent --private, x-orrery-task-private: 1, or an API key ending /private.");
  assert.equal(noPrivateJobsLine(0), "No jobs in this router's book yet, so none is private. Keep a job private with orrery run --private, orrery agent --private, x-orrery-task-private: 1, or an API key ending /private.");
  assert.deepEqual(tasksReport([{ name: 'notes', budget: 50000n, spent: 20n, answers: 2, sealed: 0, private: false }], true), [noPrivateJobsLine(1)]);
});
