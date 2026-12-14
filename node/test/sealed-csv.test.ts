import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sealedCsv, sealedCsvName, type LoggedTrip } from '../src/spend.ts';

const AT = Date.parse('2026-12-14T20:20:16.500Z');
const IMAGE = 'a3f1c09e5b7d2e4f6a8b0c1d3e5f7a9b1c3d5e7f9a1b3c5d7e9f1a3b5c7d9e1f';
const row = (over: Partial<LoggedTrip>) => ({ at: AT, task: 'rehearsal-private-job', model: 'qwen3-32b', providerName: 'Vault Nine', enclave: { kind: 'Intel TDX + NVIDIA CC', image: IMAGE, verdict: 'verified' }, ...over }) as LoggedTrip;

test('one row for each sealed answer, the image measurement whole', () => {
  const csv = sealedCsv([row({}), row({ at: AT - 60_000, model: 'deepseek-v3' })]).split('\n');
  assert.equal(csv[0], 'at_utc,task,model,node,enclave,image,verdict');
  assert.equal(csv[1], `2026-12-14T20:20:16.500Z,rehearsal-private-job,qwen3-32b,Vault Nine,Intel TDX + NVIDIA CC,${IMAGE},verified`);
  assert.equal(csv[2].split(',')[2], 'deepseek-v3');
  assert.equal(csv.length, 3);
});

test('an answer with no job leaves the cell empty, and a cell with a comma or a quote is quoted', () => {
  const csv = sealedCsv([row({ task: undefined, enclave: { kind: 'AMD SEV-SNP', image: IMAGE, verdict: 'verified, debug off' }, providerName: 'Rack "B"' })]).split('\n');
  assert.equal(csv[1], `2026-12-14T20:20:16.500Z,,qwen3-32b,"Rack ""B""",AMD SEV-SNP,${IMAGE},"verified, debug off"`);
});

test('the file is named for the job when it is one job\'s', () => {
  assert.equal(sealedCsvName(), 'orrery-sealed.csv');
  assert.equal(sealedCsvName('rehearsal-private-job'), 'orrery-sealed-rehearsal-private-job.csv');
  assert.equal(sealedCsvName('orrery:docs-note'), 'orrery-sealed-orrery-docs-note.csv');
});
