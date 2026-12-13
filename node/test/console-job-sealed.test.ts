import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobRows, jobSealedHtml } from '../src/router/console.ts';

const job = { name: 'docs-note', budget: '0.050000', spent: '0.000033', left: '0.049967', answers: 4, sealed: 4 };
const enclave = { kind: 'Intel TDX + NVIDIA CC', image: '32634f5dadd915411ed3c3fd2977fb34', verdict: 'TDX quote checked against Intel roots' };

test('a job’s sealed count is a button that opens that job, and says when it is the one open', () => {
  assert.ok(jobRows([job]).endsWith('<td><button type=button class=sealedbtn data-sealed="docs-note" aria-expanded=false><span class=go>4 of 4</span></button></td></tr>'));
  assert.ok(jobRows([job], 'docs-note').includes('data-sealed="docs-note" aria-expanded=true>'));
  assert.ok(jobRows([{ ...job, name: 'a"b' }]).includes('data-sealed="a&quot;b"'));
  assert.ok(jobRows([{ ...job, sealed: 0 }]).endsWith('<td>4</td><td>—</td></tr>'));
});

test('the opened job lists its sealed answers, newest first as the router serves them, with the enclave for each', () => {
  const html = jobSealedHtml('docs-note', { answers: 2, rows: [{ at: Date.UTC(2026, 11, 13, 9, 5), model: 'gpt-oss-120b', node: 'Vault Nine', enclave }, { at: Date.UTC(2026, 11, 13, 9, 4), model: 'gpt-oss-120b', node: 'Vault Nine', enclave }] });
  assert.ok(html.startsWith('<p class="lede">docs-note: 2 answers sealed to an enclave this router verified before it encrypted the prompt · orrery sealed --task docs-note lists the same</p>'));
  assert.ok(html.includes('<tr><td>2026-12-13 09:05</td><td>gpt-oss-120b</td><td>Vault Nine</td><td class=go>Intel TDX + NVIDIA CC</td><td>32634f5dadd91541…</td><td>TDX quote checked against Intel roots</td></tr>'));
  assert.equal((html.match(/<tr><td>/g) ?? []).length, 2);
});

test('it says when only the latest are shown, when there are none, and keeps every value as text', () => {
  const one = { at: 0, model: '<b>m</b>', node: 'n', enclave: null };
  assert.ok(jobSealedHtml('big-job', { answers: 250, rows: [one] }).includes('250 answers sealed to an enclave this router verified before it encrypted the prompt, the latest 1 below'));
  assert.ok(jobSealedHtml('big-job', { answers: 1, rows: [one] }).includes('<td>&lt;b&gt;m&lt;/b&gt;</td><td>n</td><td class=go>enclave</td><td>…</td><td></td>'));
  assert.equal(jobSealedHtml('<x>', { answers: 0, rows: [] }), '<p class="lede">No sealed answers for &lt;x&gt; in the last 30 days.</p>');
});
