import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { attachWords, employersToo, labsOf, leaving, questionsFor, resumeOf, statementOf, wentWith, withFile } from '../../web/src/lib/attach.ts';
import { findPrivate } from '../../web/src/lib/findprivate.ts';
import { RESUME_QUESTIONS } from '../../web/src/lib/questions.ts';
import { employersIn, lasted, resumeIn, resumeText, sayLong, sayMonth } from '../../web/src/lib/resume.ts';
import { standIns } from '../../web/src/lib/veil.ts';

const NOW = new Date('2027-01-02T12:00:00Z');
const ONE = `Marisol Vandermeer
418 Juniper Street, Apt 6, Columbus, OH 43206
(614) 555-0142 marisol.vandermeer@example.com

Summary
Restaurant manager with eleven years on the floor and in the office.

Experience

General Manager, Copperline Kitchen LLC March 2025 to now
Reports to the owner, Desmond Achterberg

Assistant General Manager, Harrow & Finch Inc. June 2021 to August 2023
Opened the second location on budget

Floor Manager, Harrow & Finch Inc. May 2018 to June 2021
Moved the whole room to takeout in eight days in March 2020

Server, The Lantern Room September 2015 to May 2018

Education

Hospitality management, 2013 to 2015. Degree not finished.

References

Desmond Achterberg, (614) 555-0177 Wilhelmina Strand, wstrand@example.com`;

describe('the dates of a résumé', () => {
  it('finds where nothing is listed, and counts whole months with nothing in them', () => {
    const r = resumeIn(ONE, NOW)!;
    assert.equal(r.stays.length, 5);
    assert.deepEqual(r.gaps.map((g) => [g.months, sayMonth(g.from), sayMonth(g.to), g.after, g.before]), [[18, 'September 2023', 'February 2025', 'Assistant General Manager, Harrow & Finch Inc.', 'General Manager, Copperline Kitchen LLC']]);
    assert.deepEqual(r.short, []);
    assert.equal(r.stays.at(-1)!.what, 'Hospitality management', 'the words before the dates, and not the sentence after them');
  });
  it('holds the years it speaks of against the ones in it', () => {
    const r = resumeIn(ONE, NOW)!;
    assert.deepEqual(r.says, { years: 11, words: 'eleven years' });
    // 32, 37, 26 and 22 months.
    assert.equal(r.worked, 117);
    assert.equal(sayLong(r.worked), '9 years and 9 months');
    assert.equal(resumeIn(ONE.replace('eleven years', 'ten years'), NOW)!.says, undefined, 'under a year over is how people round');
    assert.equal(resumeIn(ONE.replace('eleven years on', 'a son eleven years old and time on'), NOW)!.says, undefined);
  });
  it('reads dates the ways people write them', () => {
    const of = (d: string) => resumeIn(`Work experience\nCook, Inn One ${d}\nBaker, Inn Two Jan 2010 - Feb 2012\nSkills\nBread`, NOW)?.stays.find((s) => /Cook/.test(s.what));
    for (const d of ['Mar 2015 - Apr 2017', 'March 2015 \u2013 April 2017', '03/2015 \u2014 04/2017', '2015-03 to 2017-04', "Mar. '15 until Apr. '17", 'Mar 15 - Apr 17', '3/2015-4/2017']) assert.deepEqual([of(d)?.from, of(d)?.to], [2015 * 12 + 2, 2017 * 12 + 3], d);
    assert.equal(of('May 2024 - Present')?.now, true);
    assert.equal(of('since May 2024')?.now, true);
    assert.equal(of('Mar 2018 - Apr 2017'), undefined, 'backwards');
    assert.equal(of('served 2015 to 2400 guests'), undefined, 'a count of guests is no year');
  });
  it('makes a gap between bare years as short as it can have been, and says so', () => {
    const r = resumeIn('Employment history\nCook, Inn One\n2018 - present\nBaker, Inn Two\n2012 - 2015\nEducation\nNone', NOW)!;
    assert.deepEqual(r.gaps.map((g) => [g.months, g.least]), [[24, true]]);
    assert.deepEqual(r.stays.map((s) => s.what), ['Cook, Inn One', 'Baker, Inn Two'], 'the dates stand alone, so the line above is the name');
    assert.equal(resumeIn('Experience\nCook 2016 - now\nBaker 2012 - 2015\nSkills\nBread', NOW)!.gaps.length, 0);
  });
  it('sees a gap that is still open, a school that fills one, and a job that ended within a year', () => {
    const open = resumeIn('Experience\nCook, Inn One Feb 2020 - Jun 2026\nBaker, Inn Two Mar 2019 - Dec 2019\nSkills\nBread', NOW)!;
    assert.deepEqual(open.gaps.map((g) => [g.months, g.before]), [[6, undefined]]);
    assert.match(resumeText(open), /Nothing is listed for 6 months, July 2026 to today, after Cook, Inn One\./);
    assert.deepEqual(open.short.map((s) => [s.what, lasted(s)]), [['Baker, Inn Two', '9 months']]);
    const filled = resumeIn('Experience\nCook, Inn One Feb 2020 - now\nBaker, Inn Two Mar 2014 - Aug 2017\nEducation\nCooking school Sep 2017 - Jan 2020', NOW)!;
    assert.deepEqual(filled.gaps, []);
    assert.match(resumeText(filled), /No gap of three months or more/);
  });
  it('counts two jobs at a time once', () => {
    const r = resumeIn('Experience\nCook Jan 2020 - Jan 2022\nDriver Jan 2021 - Jan 2023\nSkills\nBread', NOW)!;
    assert.equal(r.worked, 36);
  });
  it('takes nothing else for one', () => {
    for (const t of ['The lease runs from March 2025 to February 2026.\nExperience\nnone', 'Experience the sea\nJan 2020 - Jan 2022\nMar 2022 - May 2023', `Skills\nBread\nSummary\nA page with March 2020 to May 2021 and June 2021 to July 2022 in it`, 'x'.repeat(50_000)]) assert.equal(resumeIn(t, NOW), null, t.slice(0, 40));
  });
});

describe('a résumé that goes with a question', () => {
  const plain = attachWords('cv.pdf', ONE), file = employersToo({ ...plain, hidden: standIns(findPrivate(ONE), ONE) }), gone = leaving(file);
  it('is known for one, and is nothing else', () => {
    assert.ok(resumeOf(file));
    assert.equal(labsOf(file), null);
    assert.equal(statementOf(file), null);
    assert.equal(resumeOf({ ...file, chat: true }), null);
    assert.equal(questionsFor(file), RESUME_QUESTIONS);
  });
  it('goes without a name, and without the people who would speak for somebody', () => {
    const q = RESUME_QUESTIONS[0], went = wentWith(file, q);
    for (const w of ['Marisol', 'Vandermeer', 'Juniper', '555-0142', 'example.com', 'Achterberg', 'Copperline', 'Harrow', 'Lantern', 'Wilhelmina', 'Strand', '555-0177', 'References']) assert.ok(!went.includes(w), w);
    assert.match(went, /^Worked out from its dates by the computer of the person it is about, with no AI\./);
    assert.match(went, /Nothing is listed for 18 months, September 2023 to February 2025, after Assistant General Manager, Company B and before General Manager, Company A\./);
    assert.match(went, /The jobs in it add up to/);
    assert.match(went, /takeout in eight days/);
    assert.match(withFile(q, gone), /\n\nMy r\u00e9sum\u00e9:\nWorked out/);
  });
  it('keeps back a place that nothing but its line gives away, and never the job', () => {
    assert.deepEqual(employersIn(resumeIn(ONE, NOW)!), ['Copperline Kitchen LLC', 'Harrow & Finch Inc.', 'The Lantern Room']);
    assert.deepEqual(file.hidden!.filter((h) => h.kind === 'company').map((h) => [h.as, h.show]), [['Company A', 'Copperline Kitchen LLC'], ['Company B', 'Harrow & Finch Inc.'], ['Company C', 'The Lantern Room']]);
    assert.match(wentWith(file, 'x'), /Server, Company C September 2015 to May 2018/);
    const of = (l: string) => employersIn(resumeIn(`Experience\n${l} Jan 2020 - now\nCook, Inn One Jan 2018 - Dec 2019\nSkills\nBread`, NOW)!)[0];
    assert.deepEqual(['Blue Heron | Line Cook |', 'Nurse at Saint Orla', 'Brickyard, Senior Engineer, Austin, TX', 'Head Chef \u2014 Oslo House'].map(of), ['Blue Heron', 'Saint Orla', 'Brickyard', 'Oslo House']);
    assert.equal(of('Painting, sculpture'), 'Inn One', 'with no job on the line nobody can say which part is the firm');
    assert.equal(employersToo(attachWords('a', 'A lease, signed')).hidden, undefined);
  });
  it('keeps what was found on top when it is too long to go whole', () => {
    const long = attachWords('cv.pdf', ONE.replace('Opened the second', `${'Kept the walk-in cooler stocked for the weekend. '.repeat(500)}Opened the second`)), went = wentWith(long, 'Who ran the takeout?');
    assert.ok(new TextEncoder().encode(went).length < 14_000);
    assert.match(went, /^Worked out from its dates/);
    assert.ok(!went.includes('Wilhelmina'));
  });
  it('leaves a line that says references come on request where it is', () => {
    const r = resumeIn(ONE.replace(/References[\s\S]*$/, 'References\n\nOn request'), NOW)!;
    assert.equal(r.others, undefined);
    assert.match(r.body, /On request/);
  });
});

const src = (p: string): string => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
describe('the page about a résumé', () => {
  it('has the box that asks for one, a made-up one, and says what stays', () => {
    const page = src('app/resume/page.tsx'), box = src('components/TryBox.tsx'), kept = src('components/KeptBack.tsx'), add = src('components/Attach.tsx');
    assert.match(page, /<TryBox resume \/>/);
    assert.match(box, /resume && !file \? \(\s*<AddResume/);
    assert.match(add, /sampleResume\(\)/);
    assert.match(kept, /<Dates r=\{resume\}/);
    assert.match(page, /References/);
  });
  it('asks the model to go by the months that were counted', () => {
    assert.match(src('lib/asksealed.ts'), /const ABOUT_A_RESUME = '[^']*use them as they stand/);
  });
});
