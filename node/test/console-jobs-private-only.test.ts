import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { noPrivateJobsLine, privateOnlyJobsLine, tasksReport } from '../src/spend.ts';
import { consolePage } from '../src/router/console.ts';

const job = (name: string, priv: boolean) => ({ name, budget: 50_000n, spent: 4n, answers: 1, sealed: priv ? 1 : 0, private: priv });

test('with Private only pressed, the line under the Jobs table says what orrery tasks --private ends with', () => {
  const book = [...Array.from({ length: 9 }, (_, i) => job(`plain-${i}`, false)), job('audit-7', true), job('nightly', true), job('docs', true)];
  const cli = tasksReport(book, true);
  assert.equal(privateOnlyJobsLine(3, 12, 3), cli[cli.length - 1]);
  assert.equal(privateOnlyJobsLine(3, 12, 3), "3 of the 12 jobs in this router's book are private, listed above: every answer of them goes sealed to an enclave this router verified, or is refused.");
  const one = tasksReport([job('a', false), job('b', true)], true);
  assert.equal(privateOnlyJobsLine(1, 2, 1), one[one.length - 1]);
});

test('when the table holds only the newest private jobs it says where every one is; with none, how to keep one private', () => {
  assert.equal(privateOnlyJobsLine(25, 40, 20), "25 of the 40 jobs in this router's book are private; the newest 20 are listed above, and orrery tasks --private lists every one. Every answer of them goes sealed to an enclave this router verified, or is refused.");
  assert.equal(privateOnlyJobsLine(0, 4, 0), noPrivateJobsLine(4));
  assert.equal(privateOnlyJobsLine(0, 1, 0), noPrivateJobsLine(1));
  assert.equal(privateOnlyJobsLine(5, 3, 3), '');
  assert.equal(privateOnlyJobsLine(1, 0, 0), '');
  assert.equal(privateOnlyJobsLine(Number.NaN, 3, 3), '');
});

test('the console carries the button and draws the Jobs table from its book, all jobs or only the private ones', () => {
  const page = consolePage();
  assert.ok(page.includes('<section id="jobsec" hidden><h2>Jobs</h2><button class="check" id="jobprivonly" type="button" aria-pressed="false"'));
  assert.ok(page.includes('<div class="wrap" id="jobswrap"><table>'));
  assert.ok(page.includes('#jobsec:not([hidden]){display:grid;'), 'the grid never overrides hidden');
  const decl = (name: string) => { const at = page.indexOf(`const ${name}=`); assert.ok(at >= 0, name); return page.slice(at, page.indexOf(';\nconst ', at + 1) + 1); };
  const fnAt = page.indexOf('function drawJobs(){');
  const draw = page.slice(fnAt, page.indexOf('\n', fnAt));
  const els: Record<string, { innerHTML: string; hidden: boolean; textContent: string }> = {};
  const document = { getElementById: (id: string) => (els[id] ??= { innerHTML: '', hidden: true, textContent: '' }) };
  const tasks = [
    { name: 'docs', budget: '0.010000', spent: '0.000000', left: '0.010000', answers: 0 },
    { name: 'audit-7', budget: '0.050000', spent: '0.000020', left: '0.049980', answers: 2, sealed: 2, private: true },
    { name: 'plain', budget: '0.050000', spent: '0.000010', left: '0.049990', answers: 1 },
  ];
  const run = (only: boolean, book: unknown) => runInNewContext(`${decl('jobRows')}${decl('privateJobsLine')}${decl('jobsListPrivateLine')}${decl('privateOnlyJobsLine')}var selJob='',jobPrivOnly=${only},jobBook=book;${draw}drawJobs();`, { document, book });
  run(true, { tasks });
  assert.equal(els.jobs.innerHTML.split('<tr>').length - 1, 1);
  assert.ok(els.jobs.innerHTML.startsWith('<tr><td>audit-7 <span class=privtag'));
  assert.equal(els.jobpriv.textContent, "1 of the 3 jobs in this router's book is private, listed above: every answer of it goes sealed to an enclave this router verified, or is refused.");
  assert.equal(els.jobsec.hidden, false);
  assert.equal(els.jobswrap.hidden, false);
  run(false, { tasks });
  assert.equal(els.jobs.innerHTML.split('<tr>').length - 1, 3);
  assert.equal(els.jobpriv.textContent, '1 of these 3 jobs is private, marked so above: every answer of it goes sealed to an enclave this router verified, or is refused.');
  run(true, { tasks: tasks.filter((t) => !t.private) });
  assert.equal(els.jobswrap.hidden, true, 'no empty table when no job is private');
  assert.equal(els.jobpriv.textContent, noPrivateJobsLine(2));
  assert.equal(els.jobsec.hidden, false);
});
