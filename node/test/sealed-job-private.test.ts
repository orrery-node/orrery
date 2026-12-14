import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobSealedLine } from '../src/spend.ts';

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 14);
const trip = (ago: number, sealed: boolean) => ({ at: NOW - ago, sealed, model: 'qwen3-32b', providerName: 'Vault Nine' });
const PRIVATE = '; the job is private, so an answer no verified enclave can give is refused';

test('the last line of orrery sealed --task says a job kept private is private', () => {
  assert.equal(jobSealedLine([trip(1, true), trip(2, true)], 'audit-7', DAY, NOW, true), `all 2 answers of audit-7 went sealed to an enclave this router verified${PRIVATE}`);
  assert.equal(jobSealedLine([trip(1, true)], 'audit-7', DAY, NOW, true), `the one answer of audit-7 went sealed to an enclave this router verified${PRIVATE}`);
  assert.equal(jobSealedLine([trip(1, true), trip(2, false)], 'audit-7', DAY, NOW, true), `1 of the 2 answers of audit-7 went sealed to an enclave this router verified; not sealed: qwen3-32b at Vault Nine (1)${PRIVATE}`);
});

test('a plain job, and a private job with no answers in the window, read as before', () => {
  assert.equal(jobSealedLine([trip(1, true)], 'notes', DAY, NOW), 'the one answer of notes went sealed to an enclave this router verified');
  assert.equal(jobSealedLine([trip(1, true)], 'notes', DAY, NOW, false), 'the one answer of notes went sealed to an enclave this router verified');
  assert.equal(jobSealedLine([trip(2 * DAY, true)], 'audit-7', DAY, NOW, true), '');
});
