import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { attachWords, beside, employersToo, leaving, questionsFor, resumeOf, wentWith } from '../../web/src/lib/attach.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { apart, byLine, firmOf, JOB, jobIn, jobText, linesOf, stem, withJob } from '../../web/src/lib/jobad.ts';
import { JOB_QUESTIONS, RESUME_QUESTIONS } from '../../web/src/lib/questions.ts';
import { SAMPLE_JOB } from '../../web/src/lib/samplejob.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
const words = (j: ReturnType<typeof jobIn>) => j!.missing.map((m) => m.word);

const CV = `Ana Brandt
12 Quarry Lane, Dayton, OH 45402
ana.brandt@example.com

Summary
Backend engineer, 6 years

Experience
Backend Engineer, Northgate Ledger Inc. March 2021 to now
Event-driven services in Kotlin and Spring Boot on AWS. Ran Postgres and Redis. CI/CD with GitHub Actions, k8s manifests
Junior Developer, The Paper Crane January 2017 to June 2019
Reviewed code, wrote reports in Excel

Education
BSc computer science, 2013 to 2016

References
Ruth Okafor, (937) 555-0188`;

const AD = `Senior Backend Engineer
Lumenforge is hiring somebody to help us scale a payments platform.
Responsibilities:
\u2022 Design and run services in Go and Kotlin
\u2022 Own our PostgreSQL and Kafka infrastructure on AWS
Requirements:
\u2022 7+ years of professional engineering experience
\u2022 Experience with Kubernetes, Terraform and CI/CD
\u2022 You'll write Kafka consumers. Questions? jobs@lumenforge.example.com
Benefits
Dental, gym and a parking spot
Lumenforge is an equal opportunity employer.`;

describe('a job held against a r\u00e9sum\u00e9', () => {
  it('finds the words the job asks with that the r\u00e9sum\u00e9 does not have, the ones it says most often first', () => {
    const j = jobIn(AD, CV, firmOf(AD))!;
    assert.equal(words(j)[0], 'Kafka', 'said twice, and a name');
    assert.ok(words(j).includes('Terraform'));
    for (const has of ['Kotlin', 'PostgreSQL', 'AWS', 'Kubernetes', 'CI']) assert.ok(j.both.includes(has), `${has} is in both`);
    assert.equal(byLine(j)[0]!.line, 'Own our PostgreSQL and Kafka infrastructure on AWS');
  });
  it('leaves out what every job is written with, what they offer, who they are, and where to write to', () => {
    const all = [...words(jobIn(AD, CV, firmOf(AD))), ...jobIn(AD, CV, firmOf(AD))!.both].map((w) => w.toLowerCase());
    for (const no of ['experience', 'professional', 'dental', 'gym', 'parking', 'lumenforge', 'jobs', 'questions?', 'you\'ll', 'equal', 'opportunity', 'hiring']) assert.ok(!all.includes(no), no);
  });
  it('takes a line that starts with a word of a heading for a line', () => {
    assert.ok(linesOf(AD).includes('Experience with Kubernetes, Terraform and CI/CD'));
    assert.ok(linesOf('Requirements\nExperience with Epic and charting\nSkills & experience\nSpanish').includes('Experience with Epic and charting'));
    assert.deepEqual(linesOf('Requirements\nSpanish\nWhat we offer\nDental'), ['Spanish']);
  });
  it('holds the years it asks for against the years that are there', () => {
    assert.deepEqual(jobIn(AD, CV)!.wants, { years: 7, words: '7+ years' });
    assert.equal(jobIn(`${AD}\nOver the last 40 years our family has built bridges.`, CV)!.wants!.years, 7, 'their own years are none');
    assert.match(jobText(jobIn(AD, CV)!, '8 years'), /asks for \u201c7\+ years\u201d\. The jobs in the r\u00e9sum\u00e9 add up to 8 years\./);
  });
  it('knows a word by any of its endings, and a few by their other name', () => {
    for (const [a, b] of [['scheduling', 'scheduled'], ['engineering', 'engineers'], ['hire', 'hiring'], ['inventory', 'inventories'], ['planned', 'planning'], ['k8s', 'kubernetes'], ['postgres', 'postgresql'], ['certificate', 'certificates']] as const) assert.equal(stem(a), stem(b), `${a} and ${b}`);
    for (const [a, b] of [['java', 'javascript'], ['payroll', 'paying'], ['wine', 'window'], ['bar', 'barista']] as const) assert.notEqual(stem(a), stem(b), `${a} and ${b}`);
  });
  it('takes a letter for no job', () => {
    assert.equal(jobIn('Dear Ana, thanks for lunch on Tuesday. It was good to see you, and I hope the train home was on time this once.', CV), null);
    assert.equal(jobIn('', CV), null);
  });
  it('finds who the job is with', () => {
    assert.deepEqual(firmOf(AD), ['Lumenforge']);
    assert.deepEqual(firmOf(SAMPLE_JOB), ['Brackwater Oyster Hall']);
    assert.deepEqual(firmOf('Join St. Brannock Medical Center, a 300-bed hospital.'), ['St. Brannock Medical Center']);
    assert.deepEqual(firmOf('About us\nAbout the role\nWe are looking for a cook.\nThis is a great place.\nYou will report to the chef.'), []);
  });
});

describe('a r\u00e9sum\u00e9 with a job beside it', () => {
  const file = employersToo(keepBack(attachWords('cv.pdf', CV))), now = beside(file, AD)!, both = employersToo(keepBack(now, file.hidden));
  it('has other questions, and none of them without it', () => {
    assert.equal(questionsFor(file), RESUME_QUESTIONS);
    assert.equal(questionsFor(both), JOB_QUESTIONS);
    assert.equal(resumeOf(both)!.gaps.length, resumeOf(file)!.gaps.length, 'the dates are read off the r\u00e9sum\u00e9 alone');
  });
  it('sends both with what was found on top, and nobody by name: not them, not where they worked, not where they want to', () => {
    const went = wentWith(both, JOB_QUESTIONS[0]);
    assert.match(went, /^Worked out from its dates[\s\S]*The job asks for \u201c7\+ years\u201d[\s\S]*doesn\u2019t have: Kafka[\s\S]*What it says:\nPerson A[\s\S]*=== The job it is for ===\nSenior Backend Engineer/);
    for (const no of ['Ana', 'Brandt', 'Quarry', 'Northgate', 'Paper Crane', 'Lumenforge', 'Okafor', '555-0188']) assert.ok(!went.includes(no), `${no} stays`);
    assert.ok(!JSON.stringify(leaving(both)).includes('Lumenforge'));
    assert.equal(both.hidden!.find((h) => h.show === 'Lumenforge')!.kind, 'company');
  });
  it('calls a place a company, even one that reads like a name', () => {
    const oyster = employersToo(keepBack(beside(file, SAMPLE_JOB)!, file.hidden)), it = oyster.hidden!.filter((h) => h.show.includes('Brackwater'));
    assert.deepEqual(it.map((h) => h.kind), ['company']);
  });
  it('keeps what somebody kept back or sent by hand, and is the same file again when the job is taken away', () => {
    const sent = { ...file, hidden: file.hidden!.map((h) => (h.show.includes('Northgate') ? { ...h, go: true as const } : h)) }, two = employersToo(keepBack(beside(sent, AD)!, sent.hidden));
    assert.ok(wentWith(two, 'And?').includes('Northgate'), 'sent by hand before, sent now');
    const back = employersToo(keepBack(beside(both, null)!, both.hidden));
    assert.equal(back.text, CV); assert.ok(!back.hidden!.some((h) => h.show === 'Lumenforge')); assert.equal(questionsFor(back), RESUME_QUESTIONS);
    assert.equal(apart(withJob(withJob(CV, 'one'), 'two')).job, 'two', 'another takes the place of the first'); assert.equal(CV.includes(JOB), false);
  });
  it('takes nothing that is no posting, and no job beside something that is no r\u00e9sum\u00e9', () => {
    assert.equal(beside(file, 'See you on Tuesday, and bring the blue folder with you.'), null);
    assert.equal(beside(attachWords('a', 'A lease, signed.'), AD), null);
  });
});

describe('the panel for a job', () => {
  const panel = src('components/TheJob.tsx');
  it('compares here, says that it goes by words, and asks nobody to claim what is not so', () => {
    assert.doesNotMatch(panel + src('lib/jobad.ts') + src('lib/samplejob.ts'), /fetch\(|localStorage|sessionStorage|sendBeacon/);
    assert.match(panel, /with no AI, so it can&apos;t tell when two of them mean the same/);
    assert.match(panel, /Write in a word only if it&apos;s true of you/);
    assert.match(src('lib/asksealed.ts'), /never give them a skill or a year that the r\\u00e9sum\\u00e9 doesn\\u2019t/);
  });
  it('shows words of a made-up job that the made-up r\u00e9sum\u00e9 does not have', () => {
    const j = jobIn(SAMPLE_JOB, 'P&L, food cost, inventory, scheduling, wine list, restaurant')!;
    for (const w of ['Toast', 'ServSafe', 'payroll', 'labor cost']) assert.ok(words(j).includes(w), w);
  });
});
