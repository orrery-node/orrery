import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobsListPrivateLine } from '../src/spend.ts';

test('when the list holds every job, the line is the one under orrery spend --by task', () => {
  assert.equal(jobsListPrivateLine(3, 12, 12), '3 of these 12 jobs are private, marked so above: every answer of them goes sealed to an enclave this router verified, or is refused.');
  assert.equal(jobsListPrivateLine(1, 1, 20), 'The one job here is private: every answer of it goes sealed to an enclave this router verified, or is refused.');
});

test('when the list holds only the newest jobs, it says how many it holds and where every one is', () => {
  assert.equal(jobsListPrivateLine(8, 18, 10), "8 of the 18 jobs in this router's book are private; the newest 10 are listed above, and orrery tasks lists every one with its mark. Every answer of a private job goes sealed to an enclave this router verified, or is refused.");
  assert.equal(jobsListPrivateLine(1, 25, 20), "1 of the 25 jobs in this router's book is private; the newest 20 are listed above, and orrery tasks lists every one with its mark. Every answer of a private job goes sealed to an enclave this router verified, or is refused.");
});

test('no private job, or counts that do not add up, give no line', () => {
  assert.equal(jobsListPrivateLine(0, 12, 12), '');
  assert.equal(jobsListPrivateLine(5, 3, 3), '');
  assert.equal(jobsListPrivateLine(Number.NaN, 3, 3), '');
});
