import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { paidInsideLine, providerConsolePage } from '../src/provider/console.ts';

const here = join(import.meta.dirname, '..');

test('the count of answers paid inside the seal reads the same with every answer inside, some in headers, one, or none', () => {
  assert.equal(paidInsideLine({ answers: 12, inside: 12 }), '12 of 12 answers');
  assert.equal(paidInsideLine({ answers: 1, inside: 1 }), '1 of 1 answer');
  assert.equal(paidInsideLine({ answers: 12, inside: 9 }), '9 of 12 answers; the rest named their channel in headers your host can read (routers before 0.1.16)');
  assert.equal(paidInsideLine({ answers: 3, inside: 0 }), '0 of 3 answers; the rest named their channel in headers your host can read (routers before 0.1.16)');
  assert.equal(paidInsideLine({ answers: 0, inside: 0 }), '');
  assert.equal(paidInsideLine(undefined), '');
  assert.equal(paidInsideLine(null), '');
});

test('the node console carries the same function and shows the line under the day of earnings, hidden with no answers', () => {
  const page = providerConsolePage();
  assert.ok(page.includes('<p class="lede" id="sealedearn" hidden></p><p class="lede" id="paidinside" hidden></p>'), 'right under the private inference billed line');
  assert.ok(page.includes("const pi=paidInsideLine(e.paidInside),pie=document.getElementById('paidinside');pie.textContent=pi?'Paid inside the seal: '+pi+'.':'';pie.hidden=!pi;"));
  const at = page.indexOf('const paidInsideLine=');
  assert.ok(at > 0);
  const src = page.slice(at + 'const paidInsideLine='.length, page.indexOf(';\nconst ', at + 1));
  const run = (p: unknown) => runInNewContext(`(${src})(p)`, { p }) as string;
  for (const p of [{ answers: 12, inside: 12 }, { answers: 12, inside: 9 }, { answers: 1, inside: 1 }, { answers: 0, inside: 0 }, undefined]) assert.equal(run(p), paidInsideLine(p), JSON.stringify(p));
});

test('provider earnings prints the same words after "paid inside the seal: ", and 0 of 0 answers with none', () => {
  const cli = readFileSync(join(here, 'src/cli.ts'), 'utf8');
  assert.ok(cli.includes("console.log(`paid inside the seal: ${paidInsideLine(paid) || '0 of 0 answers'}`);"));
  assert.ok(!cli.includes("'; the rest named their channel in headers your host can read (routers before 0.1.16)'"), 'the sentence lives in one place');
});

test('/orrery/earnings gives the console the count it reads', () => {
  const node = readFileSync(join(here, 'src/provider/node.ts'), 'utf8');
  assert.ok(node.includes('paidInside: paidInside(served, windowMs(since))'));
});
