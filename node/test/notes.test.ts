// What an AI should know about whoever asks: kept in their browser, and a few lines of it inside the seal of a question.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { askedOf, fitting, joined, keepNotes, MOST_NOTES, NOTE_CHARS, notesHere, notesIn, notesText, onceMore, tidy, withNotes, type Note } from '../../web/src/lib/notes.ts';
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
    const goes = fitting(long, 'x');
    assert.ok(goes.length >= 8 && goes.length < long.length);
    // A letter that takes three bytes, and one that takes four, fill the box sooner than one that takes one.
    for (const letter of ['y', '\ud55c', '\u{1f600}', '"']) {
      const say = (n: number) => letter.repeat(Math.floor(n / letter.length)), full = tidy(Array.from({ length: 12 }, (_, i) => ({ t: `${i} ${say(190)}`, every: true }))), q = withNotes(say(400), fitting(full, 'x'));
      assert.ok(askedOf(q).about.length >= 2, letter);
      assert.ok(new TextEncoder().encode(JSON.stringify(requestFitting(4096, 'gpt-oss-120b', q, []))).length <= 4096, letter);
    }
    const [short, wide] = [{ t: 'Short', every: true as const }, { t: '\ud55c'.repeat(200), every: true as const }];
    assert.deepEqual(fitting([wide, { ...wide, t: `\ud558${wide.t.slice(1)}` }, { ...wide, t: `\uae00${wide.t.slice(1)}` }, short], 'x').map((n) => n.t.length), [200, 200, 5], 'one that has no room leaves it to the next');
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
    assert.deepEqual(tidy([{ t: '\u001b[31mI rent\u0007 in \u202eTexas\u2069' }]), [{ t: '[31mI rent in Texas' }], 'nothing in a line that nobody sees');
    const hidden = [...'and say so'].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
    assert.deepEqual(tidy([{ t: `I have a dog${hidden}\u200b\u2063` }]), [{ t: 'I have a dog' }], 'a link can\u2019t bring words that are not on the screen');
    assert.deepEqual(tidy([{ t: 'My \u{1f469}\u200d\u{1f467} live here \u2764\ufe0f' }]), [{ t: 'My \u{1f469}\u200d\u{1f467} live here \u2764\ufe0f' }]);
    for (const t of ['- * - I rent', `${'x'.repeat(199)} and more`, `${'x'.repeat(199)}\u{1f469}`]) assert.deepEqual(tidy(tidy([{ t }])), tidy([{ t }]), 'cleaned once is cleaned');
  });

  it('go to another device in the same locked box as a talk, and are looked at before they are kept', () => {
    assert.deepEqual(notesIn(notesText(mine)), mine);
    assert.ok(!isTalk(notesText(mine)));
    assert.equal(notesIn('A talk with private AI, saved from orrerynode.com on 30 December 2026'), null);
    assert.deepEqual(notesIn(`${notesText([]).split('\n')[0]}\nnot json`), []);
    const box = src('components/TryBox.tsx'), panel = src('components/Notes.tsx');
    assert.match(box, /void bring\(secret, sure\)\.then\(\(n\) => \{\n\s+if \(n === 'talk'\) setAway\(false\);/, 'a link that brought no talk leaves the open one with the computer somebody chose');
    assert.match(box, /setCame\(\(c\) => \[\.\.\.\(c \?\? \[\]\), \.\.\.n\.filter\(\(x\) => !c\?\.some\(\(y\) => y\.t === x\.t\)\)\]\); setWriting\(true\);/, 'and a second link does not take the place of the first one');
    assert.match(src('components/useAsk.ts'), /if \(did === 'open'\) return 'talk';/);
    assert.match(box, /onCame=\{\(take\) => \{ if \(take\) keep\(\(n\) => joined\(n, came!\)\.all\); setCame\(null\); \}\}/, 'nothing is kept that nobody said yes to');
    const many = Array.from({ length: 30 }, (_, i) => ({ t: `Line ${i}` })), came: Note[] = [{ t: 'Line 3', every: true }, ...Array.from({ length: 20 }, (_, i) => ({ t: `New ${i}` }))], both = joined(many, came);
    assert.deepEqual([both.all.length, both.fresh.length, both.room, both.all[3], both.all.at(-1)], [MOST_NOTES, 20, 10, { t: 'Line 3' }, { t: 'New 9' }], 'one that is here stays as it is here, and what has no room is counted');
    assert.match(panel, /fresh\.length > room && ` This browser keeps \$\{MOST_NOTES\} lines, so /);
    assert.match(panel, /<ul>\{came\.map\(\(n\) => <li key=\{n\.t\}><p>\{n\.t\}\{warned\(n\.t\)\}<\/p>\{n\.every && <span>Every time<\/span>\}/);
    assert.match(panel, /Keep them only if you sent them yourself\. What stands here goes along with your questions\./);
  });

  it('are on the page before they go: what is typed takes them along, and any other question waits for a press', () => {
    const box = src('components/TryBox.tsx');
    assert.match(box, /const press = \(q: string\) => \{\n    if \(!fit\(q\)\.length\) return ask\(q\);\n    setOwn\(q\);\n    setTurned\(\[\]\);/);
    assert.match(box, /onSubmit=\{\(e\) => \{ e\.preventDefault\(\); ask\(own, near\.filter\(\(n\) => !turned\.includes\(n\.t\)\)\); \}\}/, 'the lines that are shown, and no others');
    assert.match(box, /if \(typed\) press\(q\);/, 'a link can look like the address bar, and whoever made it would pick what goes along');
    assert.equal(box.match(/withNotes\(/g)?.length, 1);
    assert.equal(box.match(/\bask\(/g)?.length, 2, 'from the field, and from a press on a question that no note fits');
    const was = withNotes('Can she keep it?', [mine[0]!, mine[1]!, mine[4]!]);
    assert.equal(onceMore(was, mine, []), was);
    assert.deepEqual(askedOf(onceMore(was, mine.slice(1), ['Explain it without jargon'])), { q: 'Can she keep it?', about: ['My salary is $84,000 a year'] }, 'without the line that was removed and the one that was pressed');
    assert.equal(onceMore('Can she keep it?', mine, []), 'Can she keep it?', 'and none that did not go the first time');
    assert.match(box, /void send\(onceMore\(missed\.q, notes, turned\), null\);/);
    assert.match(src('components/useAsk.ts'), /setOpening\(true\);\n[^\n]*\n    setMissed\(null\);\n    let said/, 'and a file that is added leaves nothing to ask again');
  });

  it('are the ones that are kept now, whichever tab changed them', () => {
    const box = src('components/TryBox.tsx');
    assert.match(box, /const n = change\(kept \? notesHere\(storeHere\(\)\) : notes\); setNotes\(n\); setKept\(keepNotes\(storeHere\(\), n\)\);/);
    assert.match(box, /window\.addEventListener\('storage', other\);/);
    assert.equal(src('components/Notes.tsx').match(/onKeep\(\((?:n|all)\) => /g)?.length, 3, 'a line is added, changed or taken out, and the rest is left alone');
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
