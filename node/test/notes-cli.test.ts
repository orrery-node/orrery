// `orrery notes`, and the lines of it that go along with a question from a terminal.
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fetched, leave, linkOf, secretIn } from '../src/moved.ts';
import { notesIn, notesText } from '../src/notes.ts';
import { along, notesOf, ownNotes, pastMost, textWith } from '../src/ownnotes.ts';
import { talkOf } from '../src/talk.ts';
import { at, network, open, run, skip, words } from './talknet.ts';

const src = (p: string) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');
/** A home of its own for each test, with these lines in it. */
const homeWith = (name: string, text?: string) => { mkdirSync(at(name)); if (text !== undefined) writeFileSync(at(`${name}/notes.txt`), text); return { sh: `ORRERY_HOME="${at(name)}"`, file: at(`${name}/notes.txt`) }; };
const LINES = 'I rent an apartment in Texas\n* Explain it without jargon\nI take lisinopril for blood pressure\n';
const flat = (s: string) => s.replace(/\s+/g, ' ');
const lastOf = (net: Awaited<ReturnType<typeof network>>, n = 0) => words(net.nodes[n]!.read.at(-1)!).at(-1)!;

describe('orrery notes', () => {
  it('keeps a line for each thing in one file, for its owner alone', { skip }, async () => {
    const h = homeWith('keeps'), none = await run(`${h.sh} $O notes`);
    assert.deepEqual([none.code, /^No notes yet\. Write down once what an AI should know about you:/.test(none.out)], [0, true]);
    assert.equal(existsSync(h.file), false);
    assert.equal((await run(`${h.sh} $O notes add "I rent an apartment in Texas"`)).code, 0);
    const two = await run(`${h.sh} $O notes add "Explain it without jargon" --every`);
    assert.equal(two.out, '1. I rent an apartment in Texas\n2. Explain it without jargon (every time)\n'.replace('jargon (', 'jargon  ('));
    assert.equal(statSync(h.file).mode & 0o777, 0o600);
    assert.match(readFileSync(h.file, 'utf8'), /^# What an AI should know about you, a line for each thing\. It stays on this computer\.\n#[^\n]+\nI rent an apartment in Texas\n\* Explain it without jargon\n$/);
    const name = await run(`${h.sh} $O notes add "My name is Priya Raman"`);
    assert.match(flat(name.err), /"Priya Raman" would tell the computer that answers who you are\. Leave it out if you can\./);
    const out = JSON.parse((await run(`${h.sh} $O notes remove 3 --json`)).out) as { notes: { t: string }[] };
    assert.deepEqual(out.notes.map((n) => n.t), ['I rent an apartment in Texas', 'Explain it without jargon']);
    for (const [line, why] of [['remove 9', /which one\?/], ['add', /what should it know\?/], [`add "${'x'.repeat(201)}"`, /up to 200 characters, and this one has 201/], ['forget', /takes add, remove or for/], ['--phone', /--phone needs the site that holds the locked notes/]] as const) {
      const r = await run(`${h.sh} $O notes ${line}`);
      assert.notEqual(r.code, 0, line);
      assert.match(flat(r.err), why);
    }
  });

  it('leaves what somebody wrote into that file by hand where it is', () => {
    const mine = '# home\nI rent in Texas\n\n# health\n  - I take lisinopril\n* No jargon\n', notes = notesOf(mine);
    assert.deepEqual(notes, [{ t: 'I rent in Texas' }, { t: 'I take lisinopril' }, { t: 'No jargon', every: true }]);
    assert.equal(textWith(mine, notes), mine);
    assert.equal(textWith(mine, [...notes, { t: 'I have a dog' }]), `${mine}I have a dog\n`);
    assert.equal(textWith(mine, notes.slice(1)), mine.replace('I rent in Texas\n', ''));
    assert.equal(textWith(mine, [{ ...notes[0]!, every: true }, ...notes.slice(1)]), mine.replace('I rent', '* I rent'));
    const long = Array.from({ length: 60 }, (_, i) => `Line ${i}\n`).join('');
    assert.equal(textWith(long, notesOf(long).slice(1)), long.replace('Line 0\n', ''), 'also what is past the most that go anywhere');
    assert.throws(() => ownNotes(at('.')), /could not be opened, and your notes are in it\. ask --no-notes goes without them/);
    assert.deepEqual([pastMost(long), pastMost(mine)], [20, 0]);
  });

  it('writes nothing that reads as something else the next time', () => {
    const odd = [{ t: '#1 fan of short answers' }, { t: '*Plain* words' }, { t: '*Plain* words, always', every: true as const }, { t: '**Never** a table' }], text = textWith('', odd);
    assert.deepEqual(notesOf(text), odd);
    assert.equal(textWith(text, notesOf(text)), text);
    assert.deepEqual(notesOf('*Explain it\n**Bold** as it is\n'), [{ t: 'Explain it', every: true }, { t: '**Bold** as it is' }], 'a star without a space means the same');
    const twice = 'I rent\n* I rent\nI have a dog\n';
    assert.equal(textWith(twice, notesOf(twice)), twice, 'a line that is there twice stays, too');
    assert.equal(textWith(twice, notesOf(twice).slice(0, 1)), 'I rent\n* I rent\n');
    assert.equal(textWith(twice, [{ t: 'I rent' }]), 'I rent\nI rent\n');
    const windows = '\ufeff# mine\r\nI rent\r\n';
    assert.equal(textWith(windows, [...notesOf(windows), { t: 'I have a dog' }]), `${windows}I have a dog\r\n`);
    // What is past the 200 letters of a line that go is still what somebody wrote.
    const end = `${'x'.repeat(199)} I am allergic to penicillin`;
    assert.equal(textWith(`${end}\n`, [...notesOf(end), { t: 'I have a dog' }]), `${end}\nI have a dog\n`);
    assert.equal(textWith(`- ${end}\n`, [{ ...notesOf(end)[0]!, every: true }]), `* - ${end}\n`);
    assert.equal(textWith(`* ${end}\n`, notesOf(end)), `${end}\n`);
    assert.equal(textWith('* #1 fan\n', [{ t: '#1 fan' }]), '- #1 fan\n');
    writeFileSync(at('latin.txt'), Buffer.from([0x49, 0x20, 0x72, 0xe9, 0x0a]));
    assert.throws(() => ownNotes(at('latin.txt')), /is not saved as UTF-8, so its letters can't be told apart/);
  });

  it('writes through a link to where the file is kept', { skip }, async () => {
    const h = homeWith('linked');
    writeFileSync(at('dotfiles.txt'), 'I rent\n');
    symlinkSync(at('dotfiles.txt'), h.file);
    assert.equal((await run(`${h.sh} $O notes add "I have a dog"`)).code, 0);
    assert.deepEqual([readFileSync(at('dotfiles.txt'), 'utf8'), lstatSync(h.file).isSymbolicLink()], ['I rent\nI have a dog\n', true]);
  });

  it('shows which lines would go with a question, and sends nothing', { skip }, async () => {
    const h = homeWith('shows', LINES), r = await run(`${h.sh} $O notes for "Can my landlord keep my deposit?"`);
    assert.equal(r.out, 'Can my landlord keep my deposit?\n\nAbout me:\n- Explain it without jargon\n- I rent an apartment in Texas\n');
    assert.match(flat(r.err), /“Explain it without jargon”, “I rent an apartment in Texas” go along, 1 stays here\. Nothing was sent\./);
    assert.equal(along(notesOf('I have a dog\n'), 'Write a haiku').says, 'nothing in your notes has to do with this, so none goes along');
    const every = Array.from({ length: 12 }, (_, i) => ({ t: `${String.fromCharCode(97 + i)} ${'x'.repeat(197)}`, every: true as const }));
    assert.match(along(every, 'Write a haiku').says, /\u201d go along, 4 stay here\. 4 of those are for every question, and this one has no room left$/);
  });
});

describe('a question from a terminal', () => {
  it('takes along the lines that have to do with it when it is told to, inside the seal, and says which', { skip }, async () => {
    const h = homeWith('goes', LINES), net = await network(['Porch Node', 'Hall'], open), r = await run(`${h.sh} $O ask --notes ${net.by} "Can my landlord keep my deposit?"`);
    assert.equal(r.code, 0, r.err);
    assert.equal(lastOf(net), 'Can my landlord keep my deposit?\n\nAbout me:\n- Explain it without jargon\n- I rent an apartment in Texas');
    assert.match(flat(r.err), /notes “Explain it without jargon”, “I rent an apartment in Texas” go along, 1 stays here/);
    assert.ok(flat(r.err).indexOf('go along') < flat(r.err).indexOf('Porch Node'), 'before the question leaves');
    for (const carried of [...net.held, ...net.waited]) assert.ok(!/Texas|jargon|lisinopril/.test(carried), 'and the site reads none of it');
    const json = JSON.parse((await run(`${h.sh} $O ask --notes --json ${net.by} "Can my landlord keep my deposit?"`)).out) as { notes: string[] };
    assert.deepEqual(json.notes, ['Explain it without jargon', 'I rent an apartment in Texas']);
    assert.match(flat((await run(`${h.sh} $O ask --notes --json ${net.by} "Can my landlord keep my deposit?"`)).err), /notes \u201cExplain it without jargon\u201d, \u201cI rent an apartment in Texas\u201d go along/, 'a program is told before they leave as well');
  });

  it('goes without them from a program that did not ask for them, with a paper, and with --no-notes', { skip }, async () => {
    const h = homeWith('without', LINES), net = await network(['Porch Node'], open);
    for (const line of ['', '--no-notes ']) {
      const r = await run(`${h.sh} $O ask ${line}${net.by} "Can my landlord keep my deposit?"`);
      assert.deepEqual([r.code, lastOf(net), /go along/.test(r.err)], [0, 'Can my landlord keep my deposit?', false], r.err);
    }
    writeFileSync(at('lease.txt'), 'The tenant pays $1,850 on the first of each month.\nThe landlord keeps the deposit for 30 days.\n');
    const paper = await run(`${h.sh} $O ask ${net.by} "Can my landlord keep my deposit?" < lease.txt`);
    assert.equal(paper.code, 0, paper.err);
    assert.ok(!JSON.stringify(net.nodes[0]!.read.at(-1)).includes('Texas'));
    const both = await run(`${h.sh} $O ask --notes ${net.by} "Can my landlord keep my deposit?" < lease.txt`), none = await run(`${homeWith('empty').sh} $O ask --notes ${net.by} "Hi"`);
    assert.match(flat(both.err), /--notes goes with a question on its own/);
    assert.match(flat(none.err), /there are no notes on this computer yet/);
    // By themselves only where somebody typed the question, reads the answer and reads which ones go.
    assert.match(src('src/cli.ts'), /typedHere = !has\('json'\) && !!process\.stdin\.isTTY && \(has\('look'\) \|\| \(!!process\.stdout\.isTTY && !!process\.stderr\.isTTY\)\);/);
    assert.match(src('src/cli.ts'), /const own = alone && !has\('no-notes'\) && !has\('link'\) && \(has\('notes'\) \|\| typedHere\) \? ownNotes\(\) : \[\];/);
    assert.match(src('src/cli.ts'), /if \(stayed\) said\('notes', 'stay here, since the answer goes into a file\./, 'and it is said where somebody would miss them');
    const before = net.nodes[0]!.read.length, whole = await run(`${h.sh} $O ask --notes ${net.by} < lease.txt`);
    assert.match(flat(whole.err), /goes without your notes, and so does whatever comes in a pipe/, 'a paper on its own is no question of theirs');
    assert.equal(net.nodes[0]!.read.length, before);
  });

  it('is shown whole by --look, with the lines under it and the names out of both', { skip }, async () => {
    const h = homeWith('looks', `${LINES}My landlord is Priya Raman\n`), r = await run(`${h.sh} $O ask --look --notes "Can my landlord keep my deposit?"`);
    assert.deepEqual([r.code, r.out], [0, 'Can my landlord keep my deposit?\n\nAbout me:\n- Explain it without jargon\n- My landlord is Priya Raman\n- I rent an apartment in Texas\n'], r.err);
    assert.match(flat(r.err), /go along, 1 stays here\. Nothing was sent\./);
    const k = await run(`${h.sh} $O ask --look --notes --keep-names "Can my landlord keep my deposit?"`);
    assert.equal(k.code, 0, k.err);
    assert.ok(k.out.includes('- My landlord is ') && !/Priya|Raman/.test(k.out), k.out);
    assert.match(flat(k.err), /Priya Raman.*Nothing was sent\. It can miss a name/);
  });

  it('keeps them in the talk, and a follow-up adds none', { skip }, async () => {
    const h = homeWith('talk', LINES), net = await network(['Porch Node'], open);
    await run(`${h.sh} $O ask --notes --talk rent.txt ${net.by} "Can my landlord keep my deposit?"`);
    const next = await run(`${h.sh} $O ask --talk rent.txt ${net.by} "And if the apartment was damaged?"`);
    assert.equal(next.code, 0, next.err);
    assert.equal(lastOf(net), 'And if the apartment was damaged?');
    assert.deepEqual(talkOf(readFileSync(at('rent.txt'), 'utf8'))!.turns.map((t) => t.q.includes('About me:')), [true, false]);
  });
});

describe('notes on their way between a terminal and a browser', () => {
  it('leave locked, by a link that works once', { skip }, async () => {
    const h = homeWith('leaves', LINES), net = await network(['Porch Node'], open), r = await run(`${h.sh} $O notes --phone --json ${net.by}`), { link } = JSON.parse(r.out) as { link: string };
    assert.ok(net.waited.length === 1 && !net.waited[0]!.includes('Texas'));
    assert.deepEqual(notesIn(await fetched(secretIn(new URL(link).hash), { site: net.site })), ownNotes(h.file), 'as the page on /try reads them');
    assert.equal((await run(`${homeWith('nothing').sh} $O notes --phone ${net.by}`)).code, 1);
  });

  it('are shown before they are kept, so a link is not used up where nobody could look at them', { skip }, async () => {
    const h = homeWith('comes', LINES), net = await network(['Porch Node'], open), link = linkOf((await leave(notesText([{ t: 'I have a dog' }]), { site: net.site })).secret, net.site), waited = net.waited.length;
    const r = await run(`${h.sh} $O notes '${link}'`);
    assert.notEqual(r.code, 0);
    assert.match(flat(r.err), /opened at a terminal, where you see them before they are kept\. The link was not used/);
    assert.equal(net.waited.length, waited);
    const wrong = await run(`${h.sh} $O ask --talk '${link}' ${net.by} "And now?"`);
    assert.notEqual(wrong.code, 0);
    assert.match(flat(wrong.err), /that link had notes, and no talk\. It is used up, and nothing was kept: make a new one where the notes are, and open it with .* notes '<link>'/);
    assert.match(src('src/cli.ts'), /if \(!yes\) return console\.log\('Nothing was kept\.'\);\n[^\n]+\n\s+keepNotes\(joined\(ownNotes\(\), came\)\.all\);/, 'what another window wrote meanwhile stays');
    assert.match(src('src/cli.ts'), /if \(!canKeep\(\)\) throw new Error\([^\n]+so the link was not used`\);\n\s+const came = await fromDevice\(link, process\.cwd\(\)\);\n\s+if \('notes' in came\) return takeNotes\(came\.notes\);/);
  });
});

it('a page and a terminal pick the lines by the same rule', () => assert.equal(src('src/notes.ts'), src('../web/src/lib/notes.ts')));
