import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { jobSealedHtml } from '../src/router/console.ts';

const VAULT = '010444b390170dd50500027dd4c21310';
const OTHER = 'a3f2b1c4d5e6f708192a3b4c5d6e7f80';
const row = (image: string, fromPin?: boolean) => ({ at: Date.UTC(2026, 11, 15, 7, 24), model: 'llama-3.3-70b', node: 'Vault Nine', enclave: { kind: 'Intel TDX + NVIDIA CC', image, verdict: 'verified' }, ...(fromPin === undefined ? {} : { fromPin }) });

test('a pinned job\'s sealed answers in the console say, row by row, whether each came from the pinned image', () => {
  const html = jobSealedHtml('rehearsal-pinned-job', { answers: 2, pinned: [VAULT], rows: [row(VAULT, true), row(OTHER, false)] });
  assert.ok(html.includes(`<th>verdict</th><th title="whether the answer came from an enclave that booted the image this job is pinned to: ${VAULT}">from the pinned image</th></tr>`));
  const cells = [...html.matchAll(/<td>verified<\/td>(<td[^>]*>[a-z]+<\/td>)<\/tr>/g)].map((m) => m[1]);
  assert.deepEqual(cells, ['<td class=go>yes</td>', '<td>no</td>']);
  const two = jobSealedHtml('two-builds', { answers: 1, pinned: [OTHER, VAULT], rows: [row(VAULT, true)] });
  assert.ok(two.includes(`one of the images this job is pinned to: ${OTHER}, ${VAULT}">from the pinned image</th>`));
});

test('a job not pinned, or pins that are not hex, reads as before, with six columns', () => {
  const plain = jobSealedHtml('docs-note', { answers: 1, rows: [row(VAULT)] });
  assert.ok(!plain.includes('from the pinned image'));
  assert.equal((plain.match(/<th>/g) ?? []).length, 6);
  for (const pinned of [[], ['vault-nine'], ['<b>x</b>'], 'not a list'] as unknown[]) assert.equal(jobSealedHtml('docs-note', { answers: 1, pinned: pinned as string[], rows: [row(VAULT)] }), plain);
});

test('the panel runs the same when the console inlines its source', () => {
  const inlined = runInNewContext(`(${jobSealedHtml.toString()})(n, r)`, { n: 'rehearsal-pinned-job', r: { answers: 1, pinned: [VAULT], rows: [row(VAULT, true)] } }) as string;
  assert.equal(inlined, jobSealedHtml('rehearsal-pinned-job', { answers: 1, pinned: [VAULT], rows: [row(VAULT, true)] }));
});
