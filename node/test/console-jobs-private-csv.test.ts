import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { consolePage } from '../src/router/console.ts';
import { spendCsvName } from '../src/spend.ts';

const AT = Date.parse('2026-12-14T15:33:51.578Z');
const priv = { name: 'nightly-review', budget: '0.050000', spent: '0.000018', left: '0.049982', answers: 3, sealed: 2, private: true, firstAt: AT - 47, privateAt: AT };
const plain = { name: 'plain', budget: '0.050000', spent: '0.000010', left: '0.049990', answers: 1 };

test('a spend CSV of the private jobs alone is named so, and the whole bill keeps its name', () => {
  assert.equal(spendCsvName('task', true), 'orrery-spend-private-by-task.csv');
  assert.equal(spendCsvName('task', false), 'orrery-spend-by-task.csv');
  assert.equal(spendCsvName('day', false), 'orrery-spend-by-day.csv');
});

test('the Jobs section carries the private jobs\' bill as a CSV link, the rows of orrery spend --private --by task --since 30d --csv', () => {
  const page = consolePage();
  assert.ok(page.includes('<p id="jobpriv" hidden></p><a class="check" id="jobscsv" href="/orrery/spend?by=task&amp;since=30d&amp;private=1&amp;format=csv" download="orrery-spend-private-by-task.csv"'));
  assert.ok(page.includes(' hidden>Download the private jobs&#39; bill, 30 days, as CSV</a><div id="jobsealed" hidden></div></section>'));
  assert.equal(page.match(/id="jobscsv"/g)?.length, 1);
});

test('the link shows only while Private only is pressed and the book holds a private job', () => {
  const page = consolePage();
  const decl = (name: string) => { const at = page.indexOf(`const ${name}=`); assert.ok(at >= 0, name); return page.slice(at, page.indexOf(';\nconst ', at + 1) + 1); };
  const fnAt = page.indexOf('function drawJobs(){');
  const draw = page.slice(fnAt, page.indexOf('\n', fnAt));
  const run = (only: boolean, tasks: unknown[]) => {
    const els: Record<string, { innerHTML: string; hidden: boolean; textContent: string }> = {};
    const document = { getElementById: (id: string) => (els[id] ??= { innerHTML: '', hidden: true, textContent: '' }) };
    runInNewContext(`${decl('jobRows')}${decl('privateJobsLine')}${decl('jobsListPrivateLine')}${decl('privateOnlyJobsLine')}var selJob='',jobPrivOnly=${only},jobBook=book;${draw}drawJobs();`, { document, book: { tasks } });
    return els.jobscsv.hidden;
  };
  assert.equal(run(true, [plain, priv]), false);
  assert.equal(run(false, [plain, priv]), true);
  assert.equal(run(true, [plain]), true);
});
