import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateSpendLine } from '../src/spend.ts';

test('a job of one answer that went sealed is named as one answer, and the command lists it', () => {
  assert.equal(privateSpendLine({ answers: 1, units: 4n }, { answers: 1 }, 'claude-repo-1213'),
    'The one answer went to an enclave this router verified, $0.000004 (orrery sealed --task claude-repo-1213 lists it).');
  assert.equal(privateSpendLine({ answers: 1, units: 4n }, { answers: 1 }), 'The one answer went to an enclave this router verified, $0.000004 (orrery sealed lists it).');
});

test('when every answer went sealed the line says all of them, and what they cost in all', () => {
  assert.equal(privateSpendLine({ answers: 12, units: 480n }, { answers: 12 }), 'All 12 answers went to an enclave this router verified, $0.000480 in all (orrery sealed lists them).');
});

test('a mix still says how many of how many, and one sealed answer among several is listed as it', () => {
  assert.equal(privateSpendLine({ answers: 1, units: 10n }, { answers: 3 }, 'docs-note'),
    '1 of these 3 answers went to an enclave this router verified, $0.000010 of the total (orrery sealed --task docs-note lists it).');
  assert.equal(privateSpendLine({ answers: 2, units: 96n }, { answers: 3 }),
    '2 of these 3 answers went to an enclave this router verified, $0.000096 of the total (orrery sealed lists them).');
});
