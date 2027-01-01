import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { ASKS, DAY_USD, limitsAt, nextDay, PAID_USD, Programs, PROGRAMS_CAP, PROGRAMS_USD, waitSeconds } from '../../web/src/lib/free.ts';
import { LLMS_TXT } from '../../web/src/lib/llms.ts';
import { DAY_CAP, LONGEST } from '../../web/src/lib/passon.ts';

// What orrerynode.com gives away. The numbers a program reads, the ones the pages print and the ones the route keeps to
// are the same, and programs leave a part of each day to whoever opens the page.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8'), route = src('app/api/try/route.ts'), docs = src('app/docs/page.tsx');
const NOON = Date.UTC(2026, 11, 27, 12), TOMORROW = Date.UTC(2026, 11, 28);
const wallet = () => {
  let units = 0n;
  const purse = { spent: () => units, cap: DAY_CAP, over: 'the day is spent', paid: () => undefined };
  return { purse, signs: (n: bigint) => { units += n; } };
};

describe('what programs can use up of a day', () => {
  it('ends before the day does, and the rest is there for whoever opens the page', () => {
    const all = wallet(), programs = new Programs(() => NOON), theirs = programs.purse(all.purse);
    assert.ok(PROGRAMS_CAP < DAY_CAP && PROGRAMS_CAP * 2n >= DAY_CAP);
    assert.ok(theirs.spent() + PROGRAMS_CAP <= theirs.cap, 'a new day has room for all of it');
    theirs.paid(PROGRAMS_CAP); all.signs(PROGRAMS_CAP);
    assert.equal(programs.spent(), PROGRAMS_CAP);
    assert.ok(theirs.spent() + 1n > theirs.cap, 'not one unit more for a program');
    assert.match(theirs.over, /^Programs have used up what this site pays for them today\. It starts again at 00:00 UTC\./);
    assert.equal(all.purse.cap - all.purse.spent(), DAY_CAP - PROGRAMS_CAP, 'and a page still has its part');
  });

  it('is less when pages have used more than theirs, and then says that the day is spent', () => {
    const all = wallet(), programs = new Programs(() => NOON), theirs = programs.purse(all.purse);
    all.signs(DAY_CAP - 5_000n);
    assert.equal(theirs.cap - theirs.spent(), 5_000n);
    assert.equal(theirs.over, 'the day is spent');
  });

  it('starts again at midnight, UTC', () => {
    let now = TOMORROW - 1;
    const all = wallet(), programs = new Programs(() => now), theirs = programs.purse(all.purse);
    theirs.paid(PROGRAMS_CAP);
    assert.equal(programs.spent(), PROGRAMS_CAP);
    now = TOMORROW;
    assert.equal(programs.spent(), 0n);
    theirs.paid(7n);
    assert.equal(programs.spent(), 7n);
    assert.deepEqual([nextDay(TOMORROW - 1), nextDay(TOMORROW)], [TOMORROW, TOMORROW + 86_400_000]);
  });

  it('is asked of every question that comes from a program, and of none that comes from a page or with a holder\u2019s pass', () => {
    assert.match(route, /all = box \? onPages\.purse\(programs\.purse\(everybody\)\) : drawn \? pictures\.purse\(everybody\) : voice \? spoken\.purse\(everybody, ip\) : page\(req\) \? everybody : programs\.purse\(everybody\), purse = !drawn && large\(d, s\.model, s\.to\) \? largest\.purse\(all\) : all;/);
    assert.match(route, /purse: pass === undefined \? purse : club!\.purse\(\)/);
    assert.match(route, /if \(\(!page\(req\) \|\| box\) && pass === undefined && purse\.spent\(\) \+ capFor\(s\.to, TEAM_NODES\) > purse\.cap\) \{/);
  });
});

describe('a program that asks too soon', () => {
  it('is told the seconds until its oldest question no longer counts', () => {
    const ten = ASKS.minutes * 60_000;
    assert.equal(waitSeconds([NOON - ten + 4_200, NOON - 1_000], NOON), 5);
    assert.equal(waitSeconds([NOON], NOON), 600);
    assert.equal(waitSeconds([NOON - ten], NOON), 1, 'never zero: that would be asked again at once');
    assert.equal(waitSeconds([], NOON), 600);
  });

  it('gets them in every 429 of the route', () => {
    assert.match(route, /const later = \(error: string, seconds: number\) => json\(429, \{ error \}, \{ 'retry-after': String\(seconds\) \}\);/);
    assert.doesNotMatch(route.replace(/const later = [^\n]+/, ''), /json\(429/, 'none without');
  });
});

describe('the limits in numbers', () => {
  it('are the ones the route keeps to', () => {
    const l = limitsAt(NOON, 12_345n);
    // What the page that sells keys says of one answer, in words: around 2,500 in and 700 out.
    const key = readFileSync(new URL('../../web/src/app/key/page.tsx', import.meta.url), 'utf8');
    assert.match(key, /<dt>\{IN\} in, \{OUT\} out<\/dt>/);
    assert.deepEqual([l.questionBytes, l.answerTokens], [16_384, 1_000]);
    assert.match(key, /around 2,500 words[^<]*around 700,/);
    assert.deepEqual(l, {
      questions: 5, minutes: 10, per: 'address', questionBytes: 16_384, answerTokens: 1_000,
      programs: { cap: '0.300000', spentToday: '0.012345' }, dayStartsAgain: '2026-12-28T00:00:00.000Z', says: 'https://orrerynode.com/docs#free',
    });
    assert.deepEqual([l.questionBytes, l.answerTokens], [LONGEST.question, LONGEST.answer]);
    assert.match(route, /limits: limitsAt\(Date\.now\(\), programs\.spent\(\)\)/);
  });

  it('are on the docs page and in llms.txt, taken from the same place', () => {
    assert.deepEqual([DAY_USD, PROGRAMS_USD], ['$0.50', '$0.30']);
    const part = docs.slice(docs.indexOf('<h3 id="free">'), docs.indexOf('<H2 id="install"'));
    assert.equal(PAID_USD, '$0.02');
    for (const x of ['href="#paid"', '<h3 id="paid">', '{PAID_USD} an answer', 'No answer, no charge', 'is not told who paid']) assert.ok(part.includes(x), x);
    assert.match(LLMS_TXT, /Past the free questions, \$0\.02 an answer: https:\/\/orrerynode\.com\/docs#paid\./);
    for (const x of ['{ASKS.questions} every {ASKS.minutes} minutes', '{LONGEST.question / 1024} KB', "{LONGEST.answer.toLocaleString('en-US')} tokens", '{DAY_USD}', '{PROGRAMS_USD}', 'Retry-After', '/api/try']) assert.ok(part.includes(x), x);
    for (const id of ['python', 'javascript', 'website']) assert.ok(part.includes(`href="#${id}"`) && docs.includes(`id="${id}"`), id);
    assert.match(LLMS_TXT, /pays for 5 questions every 10 minutes from one address, each up to 16 KB, and answers of up to 1,000 tokens\. Programs may ask too: https:\/\/orrerynode\.com\/docs#free/);
  });
});
