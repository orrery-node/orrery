// What an AI should know about whoever asks: kept in their browser, and a few lines of it inside the seal of a question.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { askedOf, fitting, keepNotes, MOST_NOTES, NOTE_CHARS, notesHere, notesIn, notesText, tidy, withNotes, type Note } from '../../web/src/lib/notes.ts';
import { isTalk } from '../../web/src/lib/talk.ts';

const src = (p: string) => readFileSync(fileURLToPath(new URL(`../../web/src/${p}`, import.meta.url)), 'utf8');
const store = (was: Record<string, string> = {}) => ({ was, getItem: (k: string) => was[k] ?? null, setItem: (k: string, v: string) => void (was[k] = v), removeItem: (k: string) => void delete was[k] });
const mine: Note[] = [
  { t: 'I rent an apartment in Texas' }, { t: 'My salary is $84,000 a year' }, { t: 'I have a dog, a beagle' }, { t: 'I take lisinopril for blood pressure' },
  { t: 'Explain it without jargon', every: true }, { t: 'I speak German at home' }, { t: 'My car is a 2019 Honda Civic' },
];
const went = (q: string) => fitting(mine, q).map((n) => n.t);

describe('notes about whoever asks', () => {
  it('go with the questions they have to do with, and one that is for every question goes with every one', () => {
    assert.deepEqual(went('Can my landlord keep my deposit?'), ['Explain it without jargon', 'I rent an apartment in Texas']);
    assert.deepEqual(went('Is my salary fair for a nurse?'), ['Explain it without jargon', 'My salary is $84,000 a year']);
    assert.deepEqual(went('What does a high potassium in my blood test mean?'), ['Explain it without jargon', 'I take lisinopril for blood pressure']);
    assert.deepEqual(went('Write a haiku about the sea'), ['Explain it without jargon'], 'and the rest stays where it is');
    assert.deepEqual(fitting([], 'anything'), []);
  });

  it('are a few at a time, however many there are, and leave room for the question', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ t: `My apartment number ${i} has a view` }));
    assert.equal(fitting(many, 'Which apartment is best?').length, 4);
    const long = tidy(Array.from({ length: 12 }, (_, i) => ({ t: `${i} ${'word '.repeat(60)}`, every: true })));
    assert.ok(long.every((n) => n.t.length <= NOTE_CHARS));
    const goes = fitting(long, 'x'), q = withNotes('y'.repeat(400), goes);
    assert.ok(goes.length >= 4 && q.length < 1_450);
    assert.ok(new TextEncoder().encode(JSON.stringify(requestFitting(4096, 'gpt-oss-120b', q, []))).length <= 4096);
  });

  it('stand under the question as it goes, and come apart again to be shown', () => {
    const q = withNotes(' Can she keep it? ', [{ t: 'I rent in Texas' }, { t: 'My lease - signed in May - ends soon' }]);
    assert.equal(q, 'Can she keep it?\n\nAbout me:\n- I rent in Texas\n- My lease - signed in May - ends soon');
    assert.deepEqual(askedOf(q), { q: 'Can she keep it?', about: ['I rent in Texas', 'My lease - signed in May - ends soon'] });
    assert.deepEqual(askedOf('Can she keep it?'), { q: 'Can she keep it?', about: [] });
    assert.equal(withNotes(' as typed ', []), ' as typed ');
    const said = JSON.stringify(requestFitting(4096, 'gpt-oss-120b', q, []));
    assert.ok(said.includes('I rent in Texas'));
  });

  it('are kept in this browser alone, each once, and gone when the last one is removed', () => {
    const s = store();
    assert.ok(keepNotes(s, mine));
    assert.deepEqual(Object.keys(s.was), ['orrery-notes']);
    assert.deepEqual(notesHere(s), mine);
    assert.ok(keepNotes(s, []));
    assert.deepEqual(s.was, {});
    assert.deepEqual([notesHere(null), notesHere(store({ 'orrery-notes': '{broken' })), notesHere(store({ 'orrery-notes': '{"a":1}' }))], [[], [], []]);
    assert.equal(keepNotes(null, mine), false);
    assert.equal(keepNotes({ ...store(), setItem: () => { throw new Error('full'); } }, mine), false);
    assert.deepEqual(tidy([{ t: '  - I  rent\n' }, { t: 'I rent', every: true }, { t: '' }, null, { t: 7 }, { t: 'x', every: 'yes' }]), [{ t: 'I rent', every: true }, { t: 'x' }]);
    assert.equal(tidy(Array.from({ length: 90 }, (_, i) => ({ t: `n${i}` }))).length, MOST_NOTES);
  });

  it('go to another device in the same locked box as a talk, and are looked at before they are kept', () => {
    assert.deepEqual(notesIn(notesText(mine)), mine);
    assert.ok(!isTalk(notesText(mine)));
    assert.equal(notesIn('A talk with private AI, saved from orrerynode.com on 30 December 2026'), null);
    assert.deepEqual(notesIn(`${notesText([]).split('\n')[0]}\nnot json`), []);
    const box = src('components/TryBox.tsx'), panel = src('components/Notes.tsx');
    assert.match(box, /void bring\(secret, sure\)\.then\(\(n\) => \{ if \(n\) \{ setCame\(n\); setWriting\(true\); \} \}\)/);
    assert.match(box, /onCame=\{\(take\) => \{ if \(take\) keep\(tidy\(\[\.\.\.notes, \.\.\.came!\]\)\); setCame\(null\); \}\}/, 'nothing is kept that nobody said yes to');
    assert.match(panel, /Keep them only if you sent them yourself\. What stands here goes along with your questions\./);
  });

  it('stay out of a question about a paper and out of a picture, and the page says who reads them', () => {
    const box = src('components/TryBox.tsx'), panel = src('components/Notes.tsx');
    assert.match(box, /const noted = !quiet && !file && !start,/);
    assert.match(src('components/SavePicture.tsx'), /onePicture\(askedOf\(run\.q\)\.q,/);
    assert.match(src('lib/asksealed.ts'), /factsFor\)\(askedOf\(question\)\.q,/, 'what this site says about itself is picked by the question');
    assert.match(panel, /orrerynode\.com never gets these lines: they leave inside the sealed question\. The computer that answers reads the ones that go along, and is not told who you are\. The same line in two questions can show it that one person asked both\./);
    for (const f of ['lib/notes.ts', 'components/Notes.tsx', 'components/Asked.tsx']) assert.doesNotMatch(src(f), /fetch\(|sendBeacon|https?:/, f);
  });
});
