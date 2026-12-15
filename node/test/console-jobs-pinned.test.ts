import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { consolePage, jobRows } from '../src/router/console.ts';

const AT = Date.parse('2026-12-15T04:22:46Z');
const VAULT = 'e2041c7715ebfcb8a978e2c2f316be99';
const OTHER = 'a3f2b1c4d5e6f708192a3b4c5d6e7f80';
const pinned = { name: 'rehearsal-pinned-job', budget: '0.050000', spent: '0.000016', left: '0.049984', answers: 2, sealed: 2, private: true, firstAt: AT, privateAt: AT, images: [VAULT] };
const two = { name: 'two-builds', budget: '0.050000', spent: '0.000000', left: '0.050000', answers: 0, sealed: 0, private: true, firstAt: AT - 60_000, privateAt: AT, images: [OTHER, VAULT] };
const open = { name: 'docs-note', budget: '0.050000', spent: '0.000012', left: '0.049988', answers: 3, sealed: 2, private: true, firstAt: AT - 60_000, privateAt: AT };

const tagOf = (row: string) => row.slice(row.indexOf('<td>') + 4, row.indexOf('</td>'));

test('a pinned job says which images it is held to after its private tag, with or without Private only pressed', () => {
  for (const since of [false, true]) {
    const cell = tagOf(jobRows([pinned], '', since));
    assert.ok(cell.startsWith('rehearsal-pinned-job <span class=privtag'), cell);
    assert.ok(cell.endsWith(`<span class=dim title="every answer of this job comes from an enclave this router verified that booted this image: ${VAULT}">pinned to e2041c77…be99</span>`), cell);
    assert.equal(cell.includes('from the start'), since);
  }
  const both = tagOf(jobRows([two], '', true));
  assert.ok(both.endsWith(`booted one of these images: ${OTHER}, ${VAULT}">pinned to a3f2b1c4…7f80, e2041c77…be99</span>`), both);
  assert.ok(both.indexOf('since 2026-12-15 04:22:46 UTC') < both.indexOf('pinned to'));
});

test('a job not pinned, or not private, or with images that are not hex reads as before', () => {
  assert.equal(jobRows([open], '', true), jobRows([{ ...open, images: [] }], '', true));
  assert.ok(!jobRows([open], '', true).includes('pinned to'));
  assert.ok(!jobRows([{ ...pinned, private: false }], '', false).includes('pinned to'));
  assert.ok(!jobRows([{ ...pinned, images: ['<b>vault</b>'] }], '', false).includes('pinned to'));
  assert.ok(!jobRows([{ ...pinned, images: ['<b>vault</b>'] }], '', false).includes('<b>'));
});

test('the page inlines the same rows, so the console shows what jobRows gives', () => {
  const html = consolePage();
  const at = html.indexOf('const jobRows=');
  assert.ok(at > 0);
  const src = html.slice(at + 'const jobRows='.length, html.indexOf(';\nconst ', at + 1));
  assert.equal(runInNewContext(`(${src})(t, '', true)`, { t: [pinned, two, open] }), jobRows([pinned, two, open], '', true));
});
