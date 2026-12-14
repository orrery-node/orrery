import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobSealedHtml } from '../src/router/console.ts';

const enclave = { kind: 'Intel TDX + NVIDIA CC', image: '32634f5dadd915411ed3c3fd2977fb34', verdict: 'TDX quote checked against Intel roots' };
const row = { at: Date.UTC(2026, 11, 14, 22, 20), model: 'gpt-oss-120b', node: 'Vault Nine', enclave };

test('an opened job downloads its sealed answers as the file orrery sealed --task --csv gives, named for the job', () => {
  const html = jobSealedHtml('docs-note', { answers: 1, rows: [row] });
  assert.ok(html.includes('<p class="csvget"><a class="check" href="/orrery/sealed?task=docs-note&amp;format=csv" download="orrery-sealed-docs-note.csv">Download as CSV</a><span>each image measurement whole · orrery sealed <i>--task</i> docs-note <i>--csv</i> gives the same file</span></p><div class="wrap"><table>'));
  assert.ok(html.startsWith('<p class="lede">docs-note: 1 answer sealed'));
});

test('a job name outside letters and digits is encoded in the link and made safe in the file name', () => {
  const html = jobSealedHtml('orrery:docs note&<x>', { answers: 1, rows: [row] });
  assert.ok(html.includes('href="/orrery/sealed?task=orrery%3Adocs%20note%26%3Cx%3E&amp;format=csv" download="orrery-sealed-orrery-docs-note--x-.csv"'));
  assert.ok(html.includes('orrery sealed <i>--task</i> orrery:docs note&amp;&lt;x&gt; <i>--csv</i> gives the same file'));
});

test('past the latest rows the table shows, the file has all of them; with none sealed there is nothing to download', () => {
  assert.ok(jobSealedHtml('big-job', { answers: 250, rows: [row] }).includes('<span>all 250 answers, each image measurement whole'));
  assert.ok(!jobSealedHtml('plain', { answers: 0, rows: [] }).includes('Download as CSV'));
});
