import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tasksReport } from '../src/spend.ts';

const job = (name: string, priv: boolean, sealed = 0) => ({ name, budget: 50000n, spent: 20n, answers: 2, sealed, private: priv });

test('orrery tasks --private lists the private jobs alone and says how many of all the jobs they are', () => {
  assert.deepEqual(tasksReport([job('audit-7', true, 2), job('notes', false), job('nightly-review', true, 2)], true), [
    "private jobs in this router's book, newest first: spent of budget, left, answers, and how many went sealed to an enclave this router verified",
    'audit-7         $0.000020 of $0.050000  $0.049980 left  2 answers  2 sealed',
    'nightly-review  $0.000020 of $0.050000  $0.049980 left  2 answers  2 sealed',
    "2 of the 3 jobs in this router's book are private, listed above: every answer of them goes sealed to an enclave this router verified, or is refused.",
  ]);
  assert.equal(tasksReport([job('audit-7', true, 2), job('notes', false)], true).at(-1), "1 of the 2 jobs in this router's book is private, listed above: every answer of it goes sealed to an enclave this router verified, or is refused.");
});

test('with no private job it says how to keep one private, and the full list reads as before', () => {
  assert.deepEqual(tasksReport([job('notes', false)], true), ["None of the 1 job in this router's book is private. Keep a job private with orrery run --private, orrery agent --private, x-orrery-task-private: 1, or an API key ending /private."]);
  assert.equal(tasksReport([job('audit-7', true, 2), job('notes', false)]).at(1), 'audit-7  $0.000020 of $0.050000  $0.049980 left  2 answers  2 sealed  private');
  assert.match(tasksReport([], true)[0], /^No jobs in this router's book yet\./);
});
