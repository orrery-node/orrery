import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobSealedLine, pinnedSealedPart } from '../src/spend.ts';

const VAULT = 'e2041c7715ebfcb8a978e2c2f316be99';
const OTHER = 'a3f2b1c4d5e6f708192a3b4c5d6e7f80';
const NOW = Date.UTC(2026, 11, 15, 8, 0, 0);
const DAY = 86_400_000;
const at = (minAgo: number) => NOW - minAgo * 60_000;
const sealed = (minAgo: number, image = VAULT) => ({ at: at(minAgo), sealed: true, model: 'llama-3.3-70b', providerName: 'Vault Nine', enclave: { kind: 'AMD SEV-SNP', image, verdict: 'dev report accepted' } });
const open = (minAgo: number) => ({ at: at(minAgo), sealed: false, model: 'llama-3.3-70b', providerName: 'Open Node' });
const PRIV = 'the job is private, so an answer no verified enclave can give is refused';

test('a pinned job whose sealed answers all came from its image says so at the end of orrery sealed --task', () => {
  assert.equal(jobSealedLine([sealed(5), sealed(3)], 'rehearsal-pinned-job', DAY, NOW, true, undefined, [VAULT]),
    `all 2 answers of rehearsal-pinned-job went sealed to an enclave this router verified; ${PRIV}; pinned to e2041c77…be99, and all 2 of its sealed answers came from an enclave that booted that image`);
  assert.equal(jobSealedLine([sealed(5)], 'one-step', DAY, NOW, true, undefined, [VAULT]),
    `the one answer of one-step went sealed to an enclave this router verified; ${PRIV}; pinned to e2041c77…be99, and its one sealed answer came from an enclave that booted that image`);
  const whole = `${VAULT}${'7c'.repeat(32)}`;
  assert.ok(jobSealedLine([sealed(5), sealed(3)], 'whole-pin', DAY, NOW, true, undefined, [whole]).endsWith(`; pinned to e2041c77…7c7c, and all 2 of its sealed answers came from an enclave that booted that image`));
  assert.ok(jobSealedLine([sealed(5), sealed(3, OTHER)], 'two-builds', DAY, NOW, true, undefined, [OTHER, VAULT]).endsWith('; pinned to a3f2b1c4…7f80, e2041c77…be99, and all 2 of its sealed answers came from an enclave that booted one of those images'));
});

test('a pinned job with sealed answers from other images says how many came from its own and where the others came from', () => {
  assert.equal(jobSealedLine([sealed(9, OTHER), sealed(5), sealed(3)], 'moved-job', DAY, NOW, true, undefined, [VAULT]),
    `all 3 answers of moved-job went sealed to an enclave this router verified; ${PRIV}; pinned to e2041c77…be99, and 2 of its 3 sealed answers came from an enclave that booted that image; the other from a3f2b1c4…7f80 (1)`);
  assert.ok(pinnedSealedPart([sealed(9, OTHER), sealed(8, OTHER), sealed(7, ''), sealed(3)], [VAULT], DAY, NOW)
    .endsWith('1 of its 4 sealed answers came from an enclave that booted that image; the other 3 from a3f2b1c4…7f80 (2), an enclave that named no image (1)'));
});

test('a pinned job with no sealed answer in the window says none went sealed, and answers past the window do not count', () => {
  assert.equal(jobSealedLine([open(5)], 'cold-job', DAY, NOW, true, undefined, [VAULT]),
    `the one answer of cold-job was not sealed to an enclave: llama-3.3-70b at Open Node (1); ${PRIV}; pinned to e2041c77…be99, but none of its answers in the window went sealed`);
  assert.ok(jobSealedLine([sealed(3), { ...sealed(0, OTHER), at: NOW - 2 * DAY }], 'old-other', DAY, NOW, true, undefined, [VAULT]).endsWith('and its one sealed answer came from an enclave that booted that image'));
});

test('a job made private after an answer not sealed says when, then what its pin held', () => {
  const madePrivate = at(4);
  assert.equal(jobSealedLine([open(6), sealed(3), sealed(2)], 'late-private', DAY, NOW, true, madePrivate, [VAULT]),
    `2 of the 3 answers of late-private went sealed to an enclave this router verified; not sealed: llama-3.3-70b at Open Node (1); that one came before the job was made private at 2026-12-15 07:56:00 UTC, and every answer since went sealed; pinned to e2041c77…be99, and all 2 of its sealed answers came from an enclave that booted that image`);
});

test('a job not pinned, not private, with images that are not hex, or with no answers reads as before', () => {
  const plain = jobSealedLine([sealed(5), sealed(3)], 'docs-note', DAY, NOW, true);
  assert.equal(plain, `all 2 answers of docs-note went sealed to an enclave this router verified; ${PRIV}`);
  for (const odd of [undefined, [], ['vault-nine'], [VAULT.toUpperCase()], VAULT, [7]]) assert.equal(jobSealedLine([sealed(5), sealed(3)], 'docs-note', DAY, NOW, true, undefined, odd), plain);
  assert.equal(jobSealedLine([sealed(5), sealed(3)], 'open-job', DAY, NOW, false, undefined, [VAULT]), 'all 2 answers of open-job went sealed to an enclave this router verified');
  assert.equal(jobSealedLine([], 'empty-job', DAY, NOW, true, undefined, [VAULT]), '');
  assert.equal(pinnedSealedPart([sealed(5)], [], DAY, NOW), '');
});
