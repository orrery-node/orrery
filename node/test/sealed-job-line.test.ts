import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobSealedLine, sealedToolText } from '../src/spend.ts';

const NOW = 1_800_000_000_000;
const DAY = 24 * 3600_000;
const trip = (ago: number, sealed: boolean, model = 'gpt-oss-120b', providerName = 'Vault Nine') => ({ at: NOW - ago, sealed, model, providerName });

test('a job whose every answer went sealed says so, in the plural and for one answer', () => {
  assert.equal(jobSealedLine([trip(1, true), trip(2, true), trip(3, true), trip(4, true)], 'docs-note', 30 * DAY, NOW), 'all 4 answers of docs-note went sealed to an enclave this router verified');
  assert.equal(jobSealedLine([trip(1, true)], 'docs-note', 30 * DAY, NOW), 'the one answer of docs-note went sealed to an enclave this router verified');
});

test('a job that stepped out of the enclave says how many did not, and which model at which node answered them, most first', () => {
  const trips = [trip(1, true), trip(2, true), trip(3, true), trip(4, false, 'llama-3.3-70b', 'Ironbridge Compute'), trip(5, false, 'llama-3.3-70b', 'Ironbridge Compute'), trip(6, false, 'deepseek-v3', 'Orrery Seed')];
  assert.equal(jobSealedLine(trips, 'docs-note', 30 * DAY, NOW), '3 of the 6 answers of docs-note went sealed to an enclave this router verified; not sealed: llama-3.3-70b at Ironbridge Compute (2), deepseek-v3 at Orrery Seed (1)');
});

test('a job with no sealed answer still names where its answers went; one answer reads as one', () => {
  assert.equal(jobSealedLine([trip(1, false), trip(2, false)], 'plain', 30 * DAY, NOW), '0 of the 2 answers of plain went sealed to an enclave this router verified; not sealed: gpt-oss-120b at Vault Nine (2)');
  assert.equal(jobSealedLine([trip(1, false)], 'plain', 30 * DAY, NOW), 'the one answer of plain was not sealed to an enclave: gpt-oss-120b at Vault Nine (1)');
});

test('only answers inside the window count, and a job with none in it gives no line', () => {
  assert.equal(jobSealedLine([trip(1, true), trip(2 * DAY, false)], 'docs-note', DAY, NOW), 'the one answer of docs-note went sealed to an enclave this router verified');
  assert.equal(jobSealedLine([trip(2 * DAY, true)], 'docs-note', DAY, NOW), '');
  assert.equal(jobSealedLine([], 'docs-note', DAY, NOW), '');
});

test('more than four places a job went unsealed are cut to four and a count of the rest; ties go by name', () => {
  const trips = ['a', 'b', 'c', 'd', 'e', 'f'].map((m, i) => trip(i + 1, false, `m-${m}`, 'Node'));
  assert.equal(jobSealedLine([trip(0, true), ...trips], 'wide', 30 * DAY, NOW), '1 of the 7 answers of wide went sealed to an enclave this router verified; not sealed: m-a at Node (1), m-b at Node (1), m-c at Node (1), m-d at Node (1), and 2 more');
});

test('the sealed tool ends with the line the router serves for the job, after its rows and after the note on rows left out', () => {
  const enclave = { kind: 'Intel TDX + NVIDIA CC', image: '32634f5dadd915411ed3c3fd2977fb34', verdict: 'TDX quote checked against Intel roots' };
  const rows = [{ at: NOW - 1, model: 'gpt-oss-120b', node: 'Vault Nine', enclave }];
  const line = '1 of the 2 answers of docs-note went sealed to an enclave this router verified; not sealed: llama-3.3-70b at Ironbridge Compute (1)';
  const out = sealedToolText({ answers: 3, rows, line }, '30d', 'docs-note').split('\n');
  assert.equal(out[0], 'sealed answers of docs-note, last 30d · what this router verified before it encrypted each prompt');
  assert.equal(out[2], 'the latest 1 of 3; orrery sealed --task docs-note --since 30d lists them all');
  assert.equal(out[3], line);
  assert.equal(out.length, 4);
  const none = sealedToolText({ answers: 0, rows: [], line: '0 of the 2 answers of plain went sealed to an enclave this router verified; not sealed: gpt-oss-120b at Vault Nine (2)' }, '30d', 'plain');
  assert.equal(none, 'No sealed answers for plain in the last 30d. Ask its models with :private, or give the agent tool private: true, to keep a job on nodes whose enclave this router verified.\n0 of the 2 answers of plain went sealed to an enclave this router verified; not sealed: gpt-oss-120b at Vault Nine (2)');
});

test('a router that serves no line (an older one, or no task asked) leaves the sealed tool as it was', () => {
  const none = sealedToolText({ answers: 0, rows: [] }, '30d', 'plain');
  assert.equal(none, 'No sealed answers for plain in the last 30d. Ask its models with :private, or give the agent tool private: true, to keep a job on nodes whose enclave this router verified.');
  assert.equal(sealedToolText({ answers: 0, rows: [], line: 'stray' }, '30d'), 'No sealed answers in the last 30d. Add :private to a model name to ask only nodes whose enclave this router verified.');
});
