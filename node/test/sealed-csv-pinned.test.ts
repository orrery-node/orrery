import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bootedPinned, sealedCsv, type LoggedTrip } from '../src/spend.ts';

const AT = Date.parse('2026-12-15T07:24:10.000Z');
const VAULT = '010444b390170dd50500027dd4c21310';
const OTHER = 'a3f2b1c4d5e6f708192a3b4c5d6e7f80';
const row = (over: Partial<LoggedTrip>) => ({ at: AT, task: 'rehearsal-pinned-job', model: 'llama-3.3-70b', providerName: 'Vault Nine', enclave: { kind: 'Intel TDX + NVIDIA CC', image: VAULT, verdict: 'verified' }, ...over }) as LoggedTrip;
const HEAD = 'at_utc,task,model,node,enclave,image,verdict';

test('a pinned job\'s rows say what the job is held to, whole, and whether each answer came from it', () => {
  const csv = sealedCsv([row({}), row({ at: AT - 60_000, enclave: { kind: 'Intel TDX + NVIDIA CC', image: OTHER, verdict: 'verified' } })], new Map([['rehearsal-pinned-job', [VAULT]]])).split('\n');
  assert.equal(csv[0], `${HEAD},pinned_to,from_pin`);
  assert.equal(csv[1], `2026-12-15T07:24:10.000Z,rehearsal-pinned-job,llama-3.3-70b,Vault Nine,Intel TDX + NVIDIA CC,${VAULT},verified,${VAULT},yes`);
  assert.equal(csv[2], `2026-12-15T07:23:10.000Z,rehearsal-pinned-job,llama-3.3-70b,Vault Nine,Intel TDX + NVIDIA CC,${OTHER},verified,${VAULT},no`);
});

test('in a file with a pinned job, the rows of other jobs leave the two cells empty, and several images go space between', () => {
  const whole = `${VAULT}${'7c'.repeat(32)}`;
  const csv = sealedCsv([row({}), row({ task: 'docs-note' }), row({ task: undefined }), row({ task: 'two-builds', enclave: { kind: 'AMD SEV-SNP', image: OTHER, verdict: 'verified' } })],
    new Map([['rehearsal-pinned-job', [whole]], ['two-builds', [VAULT, OTHER]]])).split('\n');
  assert.ok(csv[1].endsWith(`,${whole},yes`));
  assert.ok(csv[2].endsWith(',verified,,'));
  assert.ok(csv[3].endsWith(',verified,,'));
  assert.ok(csv[4].endsWith(`,${VAULT} ${OTHER},yes`));
});

test('a file with no pinned job in it, or pins that are not hex, reads as before', () => {
  const plain = sealedCsv([row({})]);
  assert.equal(plain.split('\n')[0], HEAD);
  for (const pins of [new Map(), new Map([['docs-note', [VAULT]]]), new Map([['rehearsal-pinned-job', []]]), new Map([['rehearsal-pinned-job', ['vault-nine']]])]) assert.equal(sealedCsv([row({})], pins), plain);
});

test('an image matches a pin by the characters both have, and an image too short or missing never does', () => {
  assert.equal(bootedPinned(VAULT, [VAULT]), true);
  assert.equal(bootedPinned(VAULT.toUpperCase(), [VAULT]), true);
  assert.equal(bootedPinned(VAULT, [`${VAULT}${'7c'.repeat(32)}`]), true);
  assert.equal(bootedPinned(OTHER, [VAULT]), false);
  assert.equal(bootedPinned(VAULT.slice(0, 16), [VAULT]), false);
  assert.equal(bootedPinned('', [VAULT]), false);
});
