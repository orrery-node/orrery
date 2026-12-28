// What an answer puts in quotation marks, looked up in the file it is about by the computer of whoever asked (quotes.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { lookUpQuotes, quotedLine, quotedWords, VERSIONS } from '../src/quotes.ts';
import { worked } from './work.ts';

const web = (p: string): string => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const LEASE = `RESIDENTIAL LEASE AGREEMENT

1. Term
1.1 The lease begins on March 1, 2027 and ends on February 28, 2028.
1.2 It renews by itself for another year unless the Tenant gives written
notice at least sixty days before the end of the term.

2. Rent
2.1 The rent is $1,850 a month, due on the first day of each month.
2.2 A late fee of $75 is added when the rent is more than five days late.

3. Deposit
3.1 The Tenant pays a deposit of $1,850 before moving in.
3.2 The Landlord may keep any part of the deposit that is needed to clean the
apartment to the Landlord\u2019s satisfaction.

4. Repairs
4.1 The Tenant shall pay for repairs under $200.`;
const is = (answer: string, file = LEASE) => (lookUpQuotes(answer, file)?.quotes ?? []).map((q) => (typeof q.is === 'object' ? q.is.file : q.is));

describe('what an answer quotes from a file', () => {
  it('is there word for word, however the lines were broken and whatever marks it is put in', () => {
    assert.deepEqual(is('Clause 1.2 says "It renews by itself for another year unless the Tenant gives written notice at least sixty days before the end of the term."'), ['there']);
    assert.deepEqual(is('It says \u201cto clean the apartment to the Landlord\'s satisfaction\u201d.'), ['there']);
    assert.deepEqual(is('As it reads: \u00aba late fee of $75 is added\u00bb'), ['there']);
    assert.deepEqual(is('The lease states:\n\n> The Landlord may keep any part of the deposit that is needed\n> to clean the apartment\n\nSo ask.'), ['there']);
  });

  it('may leave words out or put some in, when it says so', () => {
    assert.deepEqual(is('It says "It renews by itself \u2026 unless the Tenant gives written notice" and "The [renter] pays a deposit of $1,850 [\u2026] before moving in".'), ['there', 'there']);
    assert.notDeepEqual(is('It says "The Tenant gives written notice \u2026 renews by itself for another year".'), ['there'], 'in the order the file has them');
  });

  it('is shown beside what the file says when a word of it is another one', () => {
    assert.deepEqual(is('Clause 1.2 says "unless the Tenant gives written notice at least thirty days before the end of the term".'), ['unless the Tenant gives written notice at least sixty days before the end of the term']);
    const { head, lines } = quotedWords(lookUpQuotes('It says "a late fee of $95 is added when the rent is more than five days late" and "due on the first day of each month".', LEASE)!, 'in the contract');
    assert.equal(head, '1 of the 2 quotes in this answer isn\u2019t in the contract word for word');
    assert.deepEqual(lines, [{ said: 'a late fee of $95 is added when the rent is more than five days late', says: 'There it says \u201cA late fee of $75 is added when the rent is more than five days late\u201d', file: [{ say: 'A late fee of', other: false }, { say: '$75', other: true }, { say: 'is added when the rent is more than five days late', other: false }] }]);
  });

  it('is shown whole when the answer left a word out or put one in', () => {
    assert.deepEqual(is('It says "a late fee is added when the rent is more than five days late".'), ['A late fee of $75 is added when the rent is more than five days late']);
    assert.deepEqual(is('It says "The Tenant shall always pay for all repairs under $200".'), ['The Tenant shall pay for repairs under $200']);
    assert.deepEqual(is('It says "pay interest at 15 percent a year".', 'Loan\n\nYou pay interest at 1.5 percent a year.'), ['pay interest at 1.5 percent a year'], '1.5 is not 15');
  });

  it('is there when a page ends in the middle of it', () => {
    const paper = `${LEASE.replace('unless the Tenant gives written\n', 'unless the Tenant gives written\nMaple Court Lease\nPage 1 of 3\n')}\n\nMaple Court Lease\nPage 2 of 3\n\nMaple Court Lease\nPage 3 of 3`;
    assert.deepEqual(is('It says "unless the Tenant gives written notice at least sixty days".', paper), ['there']);
  });

  it('is what stands inside the marks, and not what stands between two of them', () => {
    assert.deepEqual(is('Clause 2 says the "Rent" is the amount that the tenant sends every month to the "Landlord" by bank.'), []);
    assert.deepEqual(is('Clause 1.2 says "at least sixty days before the end of the term" and clause 2.1 says "due on the first day of each month".'), ['there', 'there']);
  });

  it('in an answer for a program is only what the program calls a quote', () => {
    assert.deepEqual(is('{"clause": "3.2", "summary": "you may lose a good part of the deposit for cleaning"}'), []);
    assert.deepEqual(is('{"clause": "3.2", "quote": "the deposit is paid back within thirty working days"}'), ['nowhere']);
  });

  it('is no mistake when it is a line this computer wrote on top of the file', () => {
    const answer = 'The bill says "billed on the same day as the panel it belongs to".';
    assert.deepEqual(is(answer, 'GLUCOSE (82947) $84.00'), ['nowhere']);
    assert.equal(lookUpQuotes(answer, 'GLUCOSE (82947) $84.00', 'GLUCOSE (82947), $84.00: billed on the same day as the panel it belongs to'), null);
  });

  it('is nowhere when the answer says it is the file\u2019s and nothing there is like it', () => {
    assert.deepEqual(is('Clause 3.2 states that "the Landlord must return the full deposit within fourteen days".'), ['nowhere']);
    assert.deepEqual(is('Clause 3 lets you ask for more time, and the lease says "the Landlord will agree to a payment plan on request".'), ['nowhere']);
    assert.deepEqual(is('Watch this: "pets are not allowed anywhere in the building" (clause 4.1).'), ['nowhere']);
  });

  it('is left alone when it is a reply to send, a name or a term', () => {
    assert.deepEqual(is('To the landlord:\n"I would like to talk about how the deposit is handled when I move out next spring."'), []);
    assert.deepEqual(is('Your letter could say "Please confirm in writing that normal wear is not charged to me".'), []);
    assert.deepEqual(is('Ask them to change clause 3.2 to "normal wear is never taken out of what you get back".'), []);
    assert.deepEqual(is('This is called "normal wear and tear" and "a deposit".'), []);
    assert.equal(lookUpQuotes('No quotes here, only a summary of the lease.', LEASE), null);
  });

  it('comes with the clauses the contract does not have, and no section of a law is taken for one', () => {
    const named = (a: string) => lookUpQuotes(a, LEASE)?.clauses ?? [];
    assert.deepEqual(named('See clause 1.2, section 3 and \u00a7 2.1.'), []);
    assert.deepEqual(named('See clause 5.3 and section 12.'), ['5.3', '12']);
    assert.deepEqual(named('Clauses 1.2, 2.4 and 3.2 matter.'), ['2.4']);
    assert.deepEqual(named('Section 1950.5 of the California Civil Code and Section 8 of the Housing Act apply.'), []);
    assert.deepEqual(lookUpQuotes('See section 12.', 'An email about section 3. Nothing to sign.')?.clauses ?? [], [], 'only a contract that numbers its clauses');
  });

  it('may be from the older of two versions', () => {
    const both = `${LEASE}\n${LEASE.replace('sixty', 'ninety')}`, line = (a: string) => quotedLine(lookUpQuotes(a, both)!, VERSIONS);
    assert.equal(line('It says "at least ninety days before the end of the term".'), 'The one quote in this answer is in one of the two versions, word for word');
    assert.match(line('Clause 1.2 says "at least ten days before the end of the term". See clause 8.'), /^The quote in this answer isn\u2019t in either version word for word\. .+ and there is no such clause in either version$/);
  });

  it('comes out as plain sentences', () => {
    const line = (a: string) => quotedLine(lookUpQuotes(a, LEASE)!, 'in the contract');
    assert.equal(line('It says "due on the first day of each month".'), 'The one quote in this answer is in the contract, word for word');
    assert.equal(line('It says "due on the first day of each month" and "The Tenant shall pay for repairs under $200".'), 'Both quotes in this answer are in the contract, word for word');
    assert.equal(line('Clause 3.2 states "the Landlord must return the full deposit within fourteen days". See clause 9.'), 'The quote in this answer isn\u2019t in the contract word for word. \u201cthe Landlord must return the full deposit within fourteen days\u201d: nothing like it is there. The answer names clause 9, and there is no such clause in the contract');
  });

  it('is looked up with the same code in the terminal and on the site, and nothing in it can send', () => {
    for (const f of ['quotes.ts', 'clauses.ts', 'versions.ts']) assert.equal(web(`lib/${f}`), readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), f);
    assert.doesNotMatch(web('lib/quotes.ts') + web('components/LookedUp.tsx'), /fetch\(|localStorage|sessionStorage|sendBeacon/);
  });

  it('takes no time in a long file', () => {
    const long = Array.from({ length: 6_000 }, (_, i) => `${(i % 40) + 1}. The party of part ${i} shall give notice within ${i % 90} days of the event named here.`).join('\n'), t0 = worked();
    lookUpQuotes(Array.from({ length: 30 }, (_, i) => `It says "The party of part ${i * 7} shall give notice after ${i} days of the event named".`).join(' '), `LEASE AGREEMENT\n${long}`);
    assert.ok(worked() - t0 < 4_000);
  });
});
