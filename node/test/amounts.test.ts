// The amounts of money in an answer, looked up in the file it is about by the computer of whoever asked (amounts.ts): under
// an answer on the site, in the terminal and for an agent. No model is asked.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { lookedLine, lookedWords, lookUp, moneyIn } from '../src/amounts.ts';

const web = (p: string): string => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const written = (t: string): string[] => moneyIn(t).map((m) => m.written);
/** What each amount of an answer is, by the way it is written there. */
const is = (answer: string, file: string, went = file, asked = '') => Object.fromEntries((lookUp(answer, file, went, asked)?.amounts ?? []).map((a) => [a.written, typeof a.is === 'object' && a.is ? `${a.is.sum}${a.is.rounded ? ', rounded' : ''}` : a.is]));

const BILL = ['CT ABDOMEN PELVIS 74177 5,860.00', 'CT ABDOMEN PELVIS 74177 5,860.00', 'ROOM AND BOARD 2,980.00', 'EMERGENCY VISIT 99285 3,412.00', 'GLUCOSE 84.00', 'Balance due 4,950.00'].join('\n');
const FOUND = 'Left to pay: $4,950.00.\nWorth asking about, $9,606.00 together:\n- CT ABDOMEN PELVIS, $5,860.00: there twice\n- ROOM AND BOARD, $2,980.00\n- GLUCOSE, $84.00\nAnd not in that sum:\n- EMERGENCY VISIT, $3,412.00';

describe('the amounts of money in an answer', () => {
  it('are read the way people and models write them, and what is no amount is left alone', () => {
    assert.deepEqual(written('**$13,018.00** in all, $84 and \u20ac1.204,50, 1.204,50 \u20ac, USD 1,200, 300 dollars, 12\u00a0500,00 EUR and US$5.'), ['$13,018.00', '$84', '\u20ac1.204,50', '1.204,50 \u20ac', 'USD 1,200', '300 dollars', '12\u00a0500,00 EUR', 'US$5']);
    assert.deepEqual(written('Code 74177 on 12/04/2026, 45% of 3 days, $5 million, $20k, $____ and $0.00.'), []);
    assert.equal(lookUp('Ask for the itemized one.', BILL, BILL, ''), null);
  });

  it('are found in the file however the file writes them, and a rounder way to say one counts as there', () => {
    assert.deepEqual(is('Pay $4,950 now. The room was 2.980,00 \u20ac a day.', BILL), { '$4,950': null, '2.980,00 \u20ac': null });
    assert.deepEqual(is('About $19 a month, close to $5,900.', 'STREAMLY 18.99\nCT 5,860.00'), { '$19': null, '$5,900': null });
    assert.deepEqual(is('About $17 a month, close to $6,000.', 'STREAMLY 18.99\nCT 5,860.00'), { '$17': 'unknown', '$6,000': 'unknown' });
  });

  it('are worked out when there is one way to get to them, and what nobody can trace is said first', () => {
    const answer = 'Total amount disputed: $13,018.00. I paid $4,950.00. Two scans came to $11,720.00. Together I question $9,606.00. A fee of $77.00 is not explained.';
    assert.deepEqual(is(answer, BILL, FOUND), { '$13,018.00': '$9,606.00 + $3,412.00', '$4,950.00': null, '$11,720.00': '2 \u00d7 $5,860.00', '$9,606.00': 'found', '$77.00': 'unknown' });
    const { head, lines } = lookedWords(lookUp(answer, BILL, FOUND, '')!, 'on the bill', 'your browser');
    assert.equal(head, '4 of the 5 amounts in this answer aren\u2019t on the bill');
    assert.deepEqual(lines.map((l) => `${l.written} ${l.says}`), ['$77.00 could not be found or worked out. Check it before you use it', '$13,018.00 is $9,606.00 + $3,412.00', '$11,720.00 is 2 \u00d7 $5,860.00', '$9,606.00 was worked out by your browser before you asked']);
  });

  it('that are a difference, a year of a monthly charge or the total of the list beside them say so', () => {
    const three = 'A 15.49\nB 9.99\nC 17.00\nD 100.00';
    assert.deepEqual(is('It went up by $3.50.', 'was $15.49, is $18.99'), { '$3.50': '$18.99 \u2212 $15.49' });
    assert.deepEqual(is('Cancel A ($15.49), B ($9.99) and C ($17.00). That is $42.48 a month, or $509.76 a year.', three), { '$15.49': null, '$9.99': null, '$17.00': null, '$42.48': 'the 3 amounts before it, added up', '$509.76': '12 \u00d7 $42.48' });
    assert.deepEqual(is('You save $42.48: $15.49, $9.99 and $17.00.', three), { '$42.48': 'the 3 amounts after it, added up', '$15.49': null, '$9.99': null, '$17.00': null });
    assert.deepEqual(is('That is $6,278 a year.', 'Rent share 523.15'), { '$6,278': '12 \u00d7 $523.15, rounded' });
  });

  it('that the model added up wrong are not explained away', () => {
    assert.deepEqual(is('Cancel A ($15.49), B ($9.99) and C ($17.00). That is $43.48 a month.', 'A 15.49\nB 9.99\nC 17.00'), { '$15.49': null, '$9.99': null, '$17.00': null, '$43.48': 'unknown' });
    // Two ways to the same sum say nothing about which one it was.
    assert.equal(is('In all $30.00.', '10.00 20.00 15.00')['$30.00'], 'unknown');
    // A sum that is there by chance is no way to get to an amount nobody added up. Said as a sum, it is one.
    assert.deepEqual(is('Late fees are usually $50.', 'POTASSIUM 96.00\nGLOVES 46.00'), { '$50': 'unknown' });
    assert.deepEqual(is('Potassium is $50 more.', 'POTASSIUM 96.00\nGLOVES 46.00'), { '$50': '$96 \u2212 $46' });
  });

  it('that nobody added up are hardly ever taken for a sum, however many amounts the file has', () => {
    let seed = 7;
    const next = (most: number) => (seed = (seed * 48271) % 2147483647) % most, usd = (c: number) => `$${(c / 100).toFixed(2)}`;
    for (const [many, step] of [[12, 1], [40, 1], [40, 100], [120, 1]] as const) {
      const file = Array.from({ length: many }, () => usd((1 + next(4_000)) * step)).join('\n');
      let taken = 0, asked = 0;
      for (let n = 0; n < 400; n++) {
        const w = usd((1 + next(6_000)) * step), as = is(`A fee is usually ${w}.`, file)[w];
        if (as === null) continue;
        asked++;
        if (as !== 'unknown') taken++;
      }
      assert.ok(taken / asked < 0.05, `${many} amounts in steps of ${step} cents: ${taken} of ${asked}`);
    }
  });

  it('that come from the question are said to', () => {
    assert.deepEqual(is('With the $750 you mention you still owe $4,950.00.', BILL, BILL, 'I paid 750 already. What is left?'), { '$750': 'asked', '$4,950.00': null });
  });

  it('come out as plain sentences, one line of them in a terminal', () => {
    const line = (a: string) => lookedLine(lookUp(a, BILL, FOUND, '')!, 'on the bill', 'this computer');
    assert.equal(line('$5,860.00 twice is $11,720.00.'), '1 of the 2 amounts in this answer isn\u2019t on the bill. $11,720.00 is 2 \u00d7 $5,860.00');
    assert.equal(line('$84.00.'), 'The one amount in this answer is on the bill. Whether it is the right one, this computer can\u2019t tell');
    assert.equal(line('$84.00 and $4,950.00.'), 'Both amounts in this answer are on the bill. Whether they are the right ones, this computer can\u2019t tell');
    assert.equal(line('$1.11 and $2.22.'), 'None of the 2 amounts in this answer is on the bill. $1.11 could not be found or worked out. Check it before you use it. $2.22 could not be found or worked out. Check it before you use it');
    assert.match(line('$1.11 $2.23 $3.35 $4.47 $5.59 $6.71 $7.83 $8.95.'), /\. And 2 more$/);
  });

  it('take no time on a long file', () => {
    const long = Array.from({ length: 40_000 }, (_, i) => `12/04/2026 PAYMENT ${i} ${(i * 1.37).toFixed(2)}`).join('\n'), t0 = performance.now();
    lookUp(Array.from({ length: 200 }, (_, i) => `$${(i * 3.11 + 0.5).toFixed(2)}`).join(' '), long, long, '');
    assert.ok(performance.now() - t0 < 3_000);
  });

  it('are looked up under every finished answer about a file, by the page itself', () => {
    assert.equal(web('lib/amounts.ts'), readFileSync(new URL('../src/amounts.ts', import.meta.url), 'utf8'), 'the browser and the terminal look up alike');
    for (const f of ['lib/amounts.ts', 'components/LookedUp.tsx']) assert.doesNotMatch(web(f), /fetch\(|localStorage|sessionStorage|sendBeacon/, f);
    assert.ok(web('components/TryBox.tsx').includes('{run.paid && <LookedUp answer={run.text} turns={[...run.before, run]} />}'));
    assert.ok(web('components/AskBar.tsx').includes('{paid && <LookedUp answer={run.text} turns={[...run.before, run]} />}'));
    assert.ok(web('components/Also.tsx').includes('<LookedUp answer={text} turns={[asked]} />'));
    assert.ok(web('components/LookedUp.tsx').includes('if (!files.length) return [null, null];'));
  });
});
