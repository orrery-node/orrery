import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LEASE, SAID } from '../../web/src/data/lease.ts';
import { hold, pieces, type Held } from '../../web/src/lib/check.ts';
import { worked } from './work.ts';

const TODAY = new Date('2026-12-28T12:00:00Z'), IN = 'in the contract';
const held = (answer: string, file = LEASE): Held[] => hold(answer, file, IN, file, TODAY);
const drawn = (answer: string, file = LEASE): string => pieces(answer, held(answer, file)).map((p) => (p.held ? (p.held.holds ? `{${p.text}}` : `<${p.text}>`) : p.text)).join('');

test('the answer the page opens with gets two things right and four wrong, in the order it says them', () => {
  const all = held(SAID);
  assert.deepEqual(all.map((h) => [h.kind, h.holds]), [['quote', false], ['date', true], ['date', false], ['amount', false], ['amount', true], ['clause', false]]);
  const [quote, , december, deposit, , clause] = all;
  assert.deepEqual(quote.file?.filter((w) => w.other).map((w) => w.say), ['twenty-four']);
  assert.match(december.says, /59 days before January 31, 2028, and not 60/);
  assert.equal(deposit.says, 'isn\u2019t in the contract. $2,140 is');
  assert.equal(clause.says, 'isn\u2019t in the contract');
});

test('every one of them is found where the answer has it, and the pieces put together are the answer', () => {
  const all = held(SAID);
  assert.ok(all.every((h) => h.at.length === 1), JSON.stringify(all.map((h) => [h.said, h.at])));
  for (const h of all) for (const [a, b] of h.at) assert.ok(h.said.toLowerCase().includes(SAID.slice(a, b).toLowerCase()), `${h.said} / ${SAID.slice(a, b)}`);
  assert.equal(pieces(SAID, all).map((p) => p.text).join(''), SAID);
  assert.equal(pieces(SAID, all).filter((p) => p.held).length, 6);
});

test('put right word by word, the answer has nothing left that does not match', () => {
  const steps: [string, string][] = [['twelve hours\'', 'twenty-four hours\''], ['December 3, 2027', 'December 2, 2027'], ['$2,410', '$2,140'], ['Clause 14.2', 'Clause 11.2']];
  let now = SAID;
  for (const [i, [a, b]] of steps.entries()) {
    assert.equal(held(now).filter((h) => !h.holds).length, 4 - i);
    assert.ok(now.includes(a));
    now = now.replace(a, b);
  }
  assert.deepEqual(held(now).filter((h) => !h.holds), []);
});

test('an amount written twice is marked twice and counted once, and never inside a longer one', () => {
  assert.equal(drawn('The fee is $85, and $85 it stays. Not $850.'), 'The fee is {$85}, and {$85} it stays. Not <$850>.');
  assert.equal(held('The fee is $85, and $85 it stays.').length, 1);
});

test('a clause the contract does not have is marked with the word before it, and in a list by its number', () => {
  assert.equal(drawn('See clause 14.2 and section 2.1.'), 'See <clause 14.2> and section 2.1.');
  assert.equal(drawn('See clauses 2.1, 14.2 and 15.1.'), 'See clauses 2.1, <14.2> and <15.1>.');
});

test('what stands inside a quote is settled with the quote', () => {
  const quote = LEASE.split('\n').map((l) => l.trim()).find((l) => l.startsWith('2.1 '))!.slice(4);
  const all = held(`It says \u201c${quote.replace(/\.$/, '')}\u201d.`);
  assert.deepEqual(all.map((h) => [h.kind, h.holds]), [['quote', true]]);
  // The same amount outside it is another matter.
  assert.deepEqual(held(`It says \u201c${quote.replace(/\.$/, '')}\u201d. So you pay $2,140.`).map((h) => h.kind), ['quote', 'amount']);
});

test('the other amount is only named when there is one it can be', () => {
  const says = (answer: string, file: string): string => held(answer, file)[0].says;
  assert.equal(says('You owe $1,320.', 'Rent $1,230. Deposit $4,000.'), 'isn\u2019t in the contract. $1,230 is');
  assert.equal(says('You owe $1,330.', 'Rent $1,230. Deposit $4,000.'), 'isn\u2019t in the contract. $1,230 is');
  assert.match(says('You owe $1,320.', 'Rent $1,230. Deposit $1,302.'), /could not be found/);
  assert.match(says('You owe $9,875.', 'Rent $1,230. Deposit $4,000.'), /could not be found/);
  assert.match(says('You owe $7.', 'Rent $9. Deposit $4,000.'), /could not be found/);
});

test('an amount that is a sum of what the file has is worked out, and says how', () => {
  const [first, year] = held('You pay $4,280 before you move in, the first rent and the deposit. A year of rent is $25,680.');
  assert.deepEqual([first.holds, year.holds], [true, true]);
  assert.match(year.says, /12 times \$2,140|12 \u00d7 \$2,140/);
  assert.equal(held('A year of rent is $25,860.')[0].holds, false);
});

test('a deadline that is right by one way of counting and a day late by the other needs a second look', () => {
  assert.deepEqual(held('Tell them in writing by December 3, 2027.').map((h) => [h.holds, h.says]), [[false, 'is 60 days before February 1, 2028 (12 months after February 1, 2027), and a day late if it ends on January 31, 2028']]);
  assert.deepEqual(held('Tell them in writing by December 2, 2027.').map((h) => h.holds), [true]);
});

test('an answer with nothing to look up, or no words at all, gives nothing', () => {
  for (const s of ['', '   ', 'Yes, you can keep a cat.', 'They have to give you notice before they come in.']) assert.deepEqual(held(s), [], s);
  assert.deepEqual(pieces('', []), []);
  assert.deepEqual(pieces('Yes.', []), [{ text: 'Yes.' }]);
});

test('quotes over a line break and in a quoted line are marked whole', () => {
  const line = 'The Tenant may keep one cat or one dog of up to thirty pounds';
  assert.equal(drawn(`It says "The Tenant may keep one cat\nor one dog of up to thirty pounds".`), `It says "{The Tenant may keep one cat\nor one dog of up to thirty pounds}".`);
  assert.equal(drawn(`The lease:\n\n> ${line}`), `The lease:\n\n> {${line}}`);
});

test('typing in a long answer about a long file stays quick', () => {
  const file = Array.from({ length: 400 }, (_, i) => `${i + 1}.1 Item ${i} costs $${1000 + i * 7} and is due on March ${1 + (i % 28)}, 2027, ${20 + (i % 40)} days after it is billed.`).join('\n');
  const answer = Array.from({ length: 40 }, (_, i) => `Item ${i} is $${1000 + i * 7}, due "on March ${1 + (i % 28)}, 2027, ${20 + (i % 40)} days after", and clause ${i + 1}.1 says so.`).join('\n');
  held(answer, file);
  const t0 = worked();
  held(answer, file);
  const ms = worked() - t0;
  assert.ok(ms < 1500, `${ms} ms`);
});

test('nothing on the page can send anything', () => {
  const read = (p: string): string => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
  for (const p of ['lib/check.ts', 'components/Against.tsx', 'app/check/page.tsx', 'data/lease.ts']) assert.doesNotMatch(read(p), /\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|action=/, p);
  const page = read('components/Against.tsx');
  assert.match(page, /import\('@\/lib\/papers'\)/);
  assert.match(page, /import\('@\/lib\/mail'\)/);
});
