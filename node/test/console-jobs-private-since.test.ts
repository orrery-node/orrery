import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { consolePage, jobRows } from '../src/router/console.ts';
import { privateSinceCell } from '../src/spend.ts';

const AT = Date.parse('2026-12-14T12:21:26Z');
const job = { name: 'docs-note', budget: '0.050000', spent: '0.000012', left: '0.049988', answers: 3, sealed: 2, private: true, firstAt: AT - 60_000, privateAt: AT };

test('with Private only pressed, a private job\'s tag is followed by since when it is private, as orrery tasks --private says', () => {
  const late = jobRows([job], '', true);
  assert.ok(late.startsWith('<tr><td>docs-note <span class=privtag'));
  assert.ok(late.includes('>private</span> <span class=dim>since 2026-12-14 12:21:26 UTC</span></td>'));
  assert.equal(privateSinceCell({ ...job, private: true }), 'private since 2026-12-14 12:21:26 UTC');
  const start = jobRows([{ ...job, firstAt: AT }], '', true);
  assert.ok(start.includes('>private</span> <span class=dim>from the start</span></td>'));
  assert.ok(!jobRows([{ ...job, privateAt: undefined }], '', true).includes('class=dim'));
  assert.ok(!jobRows([{ ...job, private: false }], '', true).includes('class=dim'));
});

test('released, the table is as before', () => {
  assert.equal(jobRows([job]), jobRows([job], '', false));
  assert.ok(!jobRows([job]).includes('class=dim'));
  assert.ok(jobRows([job]).startsWith('<tr><td>docs-note <span class=privtag title="every answer of this job goes sealed to an enclave this router verified, or is refused">private</span></td>'));
});

test('the console draws the since text only while Private only is pressed', () => {
  const page = consolePage();
  const decl = (name: string) => { const at = page.indexOf(`const ${name}=`); assert.ok(at >= 0, name); return page.slice(at, page.indexOf(';\nconst ', at + 1) + 1); };
  const fnAt = page.indexOf('function drawJobs(){');
  const draw = page.slice(fnAt, page.indexOf('\n', fnAt));
  const els: Record<string, { innerHTML: string; hidden: boolean; textContent: string }> = {};
  const document = { getElementById: (id: string) => (els[id] ??= { innerHTML: '', hidden: true, textContent: '' }) };
  const tasks = [{ name: 'plain', budget: '0.050000', spent: '0.000010', left: '0.049990', answers: 1 }, job];
  const run = (only: boolean) => runInNewContext(`${decl('jobRows')}${decl('privateJobsLine')}${decl('jobsListPrivateLine')}${decl('privateOnlyJobsLine')}var selJob='',jobPrivOnly=${only},jobBook=book;${draw}drawJobs();`, { document, book: { tasks } });
  run(true);
  assert.ok(els.jobs.innerHTML.includes('<span class=dim>since 2026-12-14 12:21:26 UTC</span>'));
  run(false);
  assert.ok(!els.jobs.innerHTML.includes('class=dim>since'));
});
