// The dates in an answer about a file, looked up and counted again by the computer of whoever asked (days.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { datedLine, datedWords, daysIn, lookUpDays } from '../src/days.ts';
import { pdfText } from '../src/papers.ts';
import { LEASE as WHOLE } from '../../web/src/data/lease.ts';
import { worked } from './work.ts';

const web = (p: string): string => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const NOW = new Date(2026, 11, 28);
/** What each date of an answer is, by the way it is written there. */
const is = (answer: string, file: string, asked = '') => Object.fromEntries((lookUpDays(answer, file, file, asked, NOW)?.days ?? []).map((d) => [d.written, typeof d.is === 'object' && d.is ? ('way' in d.is ? d.is.way : `OFF ${d.is.off}`) : d.is]));
const LEASE = 'APARTMENT LEASE\nsigned on January 11, 2027\n1.1 The lease begins on February 1, 2027 and runs for twelve months.\n1.2 It renews unless one side tells the other in writing, at least sixty days before the end.\n10.1 After the first six months the Tenant may end the lease.\n2.3 at least ninety days\u2019 notice of the new amount';
const JOB = 'The Employee starts work on March 15, 2027 ("the Start Date"). He repays it when he resigns before eighteen months have passed, within thirty days of the last day of work. The first ninety days are a trial period.';

describe('the dates in an answer', () => {
  it('are read the way people write them, and what is no date is left alone', () => {
    assert.deepEqual(daysIn('On March 3rd, 2027, Friday, 4 May 2027, the 5th of June, Sept. 9 and 2027-10-11, or 12/13/2027.').map((d) => d.written), ['March 3rd, 2027', '4 May 2027', '5th of June', 'Sept. 9', '2027-10-11', '12/13/2027']);
    assert.deepEqual(daysIn('In March 2027 you may 5 times pay $30 in May, 24/7, 10/12 of it, on day 3 of 1.21.0.'), []);
    assert.equal(lookUpDays('Tell them in writing.', LEASE, LEASE, '', NOW), null);
  });

  it('are found in the file however the file writes them', () => {
    const file = 'Signed 03/14/2027. Paid on 5 May 2027 and 2027-06-07. Every JAN 9 the fee is due.';
    assert.deepEqual(is('March 14, 2027, May 5, 2027, June 7 and January 9, 2028.', file), { 'March 14, 2027': null, 'May 5, 2027': null, 'June 7': null, 'January 9, 2028': null });
  });

  it('are not found in the number of a clause, in a range of pages or in a day the file writes with another year', () => {
    const file = 'Signed 4 May 2026. 14.3 On the last day of work. 14.4 After that. See pages 3-14. Paid on 9/12, and 03/15.';
    assert.deepEqual(is('March 14, 2028, April 14, 2028, May 4, 2029, September 12, 2027, March 15.', file), { 'March 14, 2028': 'unknown', 'April 14, 2028': 'unknown', 'May 4, 2029': 'unknown', 'September 12, 2027': null, 'March 15': null });
  });

  it('are counted from the dates and the lengths of time the file names', () => {
    assert.deepEqual(is('You may leave from August 1, 2027 on.', LEASE), { 'August 1, 2027': '6 months after February 1, 2027' });
    assert.deepEqual(is('The lease ends on January 31, 2028, so tell them by December 2, 2027.', LEASE), { 'January 31, 2028': 'the last day of 12 months from February 1, 2027', 'December 2, 2027': '60 days before January 31, 2028' });
    assert.deepEqual(is('Tell them by December 2, 2027.', LEASE), { 'December 2, 2027': '60 days before January 31, 2028 (the last day of 12 months from February 1, 2027)' });
    // A year from February 1 ends on January 31, and some count from February 1. Notice for the second comes a day late for the first.
    assert.deepEqual(is('Tell them by December 3, 2027.', LEASE), { 'December 3, 2027': '60 days before February 1, 2028 (12 months after February 1, 2027), and a day late if it ends on January 31, 2028' });
    assert.deepEqual(is('It ends on February 1, 2028. Tell them by December 3, 2027.', LEASE), { 'February 1, 2028': '12 months after February 1, 2027', 'December 3, 2027': '60 days before February 1, 2028' });
    assert.deepEqual(is('The trial ends on 12 June 2027, the other on September 15, 2028.', JOB), { '12 June 2027': 'the last day of 90 days from 15 March 2027', 'September 15, 2028': '18 months after March 15, 2027' });
    assert.deepEqual(is('It ends January 31.', LEASE), { 'January 31': 'the last day of 12 months from February 1, 2027' });
  });

  it('are counted by the line that is about the same, in a contract full of other lengths of time', async () => {
    const pdf = await pdfText(new Uint8Array(readFileSync(new URL('../../web/public/samples/job-offer.pdf', import.meta.url))));
    assert.deepEqual(is('Your trial period ends on June 12, 2027.', pdf, 'When does my trial end?'), { 'June 12, 2027': 'the last day of 90 days from March 15, 2027' });
    assert.deepEqual(is('Your last day is March 14, 2028. The signing payment is due by April 13, 2028.', pdf, 'I want to quit after exactly one year. What do I owe?'), { 'March 14, 2028': 'the last day of 1 year from March 15, 2027', 'April 13, 2028': '30 days after March 14, 2028' });
    assert.deepEqual(is('Send it by May 19, 2029.', pdf, 'By when?'), { 'May 19, 2029': 'unknown' });
  });

  it('are counted from the end only by what the contract counts from the end', () => {
    const end = 'January 31, 2028 (the last day of 12 months from February 1, 2027)';
    assert.deepEqual(is('Tell them no later than December 2, 2027.', WHOLE), { 'December 2, 2027': `60 days before ${end}` });
    assert.deepEqual(is('You get it back by March 1, 2028.', WHOLE), { 'March 1, 2028': `30 days after ${end}` });
    // Thirty days after the lease begins, when it says thirty days after it ends. Two months before the end, when it says sixty
    // days. And ninety, which is the notice of a new rent and is counted from no end.
    for (const a of ['You get your deposit back by March 2, 2027.', 'You get your deposit back by March 3, 2027.', 'Tell them no later than November 30, 2027.', 'Tell them no later than November 2, 2027.']) assert.deepEqual(Object.values(is(a, WHOLE)), ['unknown'], a);
    // Said beside the day, it is held to what was said.
    assert.deepEqual(is('That is ninety days before the end: November 2, 2027.', WHOLE), { 'November 2, 2027': `90 days before ${end}` });
    // The same length of time, once from the end and once from the beginning.
    const both = 'It begins on February 1, 2027 and runs for one year. The first thirty days are a trial. Thirty days after the end the key is due.';
    assert.deepEqual(is('The trial ends on March 2, 2027.', both), { 'March 2, 2027': 'the last day of 30 days from February 1, 2027' });
    assert.deepEqual(is('Bring the key by March 1, 2028.', both), { 'March 1, 2028': '30 days after January 31, 2028 (the last day of 1 year from February 1, 2027)' });
  });

  it('are counted from a date in the question too', () => {
    assert.deepEqual(is('Pay it back by April 13, 2028. Your last day is March 14, 2028.', JOB, 'My last day is March 14, 2028. By when do I pay?'), { 'April 13, 2028': '30 days after March 14, 2028', 'March 14, 2028': 'asked' });
    assert.deepEqual(is('Pay it back by 13 April 2028.', JOB, 'My last day is 14 March. By when?'), { '13 April 2028': '30 days after 14 March 2028' });
  });

  it('that were counted wrong come with the right count', () => {
    assert.deepEqual(is('Tell them by December 1, 2027, sixty days before the lease ends on January 31, 2028.', LEASE), { 'December 1, 2027': 'OFF 61 days before January 31, 2028, and not 60', 'January 31, 2028': 'the last day of 12 months from February 1, 2027' });
    // Also where it would be a month: the answer says thirty days.
    assert.deepEqual(is('Pay by April 14, 2028, thirty days after March 14, 2028.', JOB, 'My last day is March 14, 2028.'), { 'April 14, 2028': 'OFF 31 days after March 14, 2028, and not 30', 'March 14, 2028': 'asked' });
    assert.deepEqual(is('Pay by April 14, 2028, a month after March 14, 2028.', JOB, 'My last day is March 14, 2028.'), { 'April 14, 2028': '1 month after March 14, 2028', 'March 14, 2028': 'asked' });
    assert.deepEqual(is('Reply by May 19, 2029.', LEASE), { 'May 19, 2029': 'unknown' });
    assert.deepEqual(is('That is February 30, 2028, or April 31.', LEASE), { 'February 30, 2028': 'never', 'April 31': 'never' });
    assert.deepEqual(is('December 28, 2026', LEASE), { 'December 28, 2026': 'today' });
  });

  it('come with the weekday they fall on when the answer names another one', () => {
    const line = (a: string) => datedLine(lookUpDays(a, LEASE, LEASE, '', NOW)!, 'in the contract');
    assert.equal(line('It begins on Tuesday, February 1, 2027.'), 'The one date in this answer is in the contract. February 1, 2027 is a Monday, and not a Tuesday');
    assert.equal(line('It begins on February 1, 2027 (a Monday).'), 'The one date in this answer is in the contract');
    assert.equal(line('Tell them by Friday, December 2, 2027.'), 'The one date in this answer isn\u2019t in the contract. December 2, 2027 is 60 days before January 31, 2028 (the last day of 12 months from February 1, 2027). It is a Thursday, and not a Friday');
  });

  it('say first what to look at', () => {
    const { head, lines } = datedWords(lookUpDays('Signed January 11, 2027. Leave from August 1, 2027, reply by May 19, 2029, or by Friday, February 1, 2027.', LEASE, LEASE, '', NOW)!, 'in the contract');
    assert.equal(head, '2 of the 4 dates in this answer aren\u2019t in the contract');
    assert.deepEqual(lines.map((l) => l.written), ['February 1, 2027', 'May 19, 2029', 'August 1, 2027']);
    assert.equal(datedWords(lookUpDays('By May 19, 2029 or May 20, 2030.', LEASE, LEASE, '', NOW)!, 'in the contract').head, 'Neither of the 2 dates in this answer is in the contract');
  });

  it('that say nothing about the file are hardly ever counted to', () => {
    let seed = 5;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (const file of [LEASE, JOB, WHOLE]) {
      let hit = 0;
      for (let i = 0; i < 600; i++) {
        const w = new Date(Date.UTC(2027, 0, 1 + next(730))).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }), got = lookUpDays(`Do it by ${w}.`, file, file, '', NOW)!.days[0].is;
        if (typeof got === 'object' && got) hit++;
      }
      assert.ok(hit < 60, `${hit} of 600`);
    }
  });

  it('take no time on a long statement, and are not counted from a day on every line', () => {
    const long = Array.from({ length: 20_000 }, (_, i) => `${String((i % 12) + 1).padStart(2, '0')}/${String((i % 28) + 1).padStart(2, '0')}/2026,SHOP ${i},-${i}.10`).join('\n'), t0 = worked();
    assert.deepEqual(is(`${Array.from({ length: 30 }, (_, i) => `May ${(i % 28) + 1}, 2026`).join(', ')} and thirty days later, March 2, 2027.`, long)['March 2, 2027'], 'unknown');
    assert.ok(worked() - t0 < 2_000);
  });

  it('are looked up with the same code in the terminal and on the site, and nothing in it can send', () => {
    assert.equal(web('lib/days.ts'), readFileSync(new URL('../src/days.ts', import.meta.url), 'utf8'));
    assert.doesNotMatch(web('lib/days.ts'), /fetch\(|localStorage|sessionStorage|sendBeacon/);
    assert.ok(web('components/LookedUp.tsx').includes('lookUpDays(answer, text, went, asked)'));
  });
});
