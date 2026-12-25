import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { attach, FILE_BYTES, lengthOf, PASTE_CHARS, PASTED, withFile } from '../../web/src/lib/attach.ts';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { ORRERY_FACTS } from '../../web/src/lib/facts.ts';
import { PRESS_OUT } from '../../web/src/lib/newcomers.ts';
import { LONG_BYTES } from '../../web/src/lib/sealbox.ts';

// A visitor adds a text file to a question on the site: picked, dropped anywhere on the page, or pasted.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const bytes = (s: string) => new TextEncoder().encode(s);
const size = (v: unknown) => bytes(JSON.stringify(v)).length;

describe('a file beside a question', () => {
  it('is read as text in the browser, the way Windows writes it too', () => {
    assert.deepEqual(attach('lease.txt', bytes('  1. The rent is $1,860.\n\n')), { name: 'lease.txt', text: '1. The rent is $1,860.' });
    assert.equal(attach('a.txt', bytes('\ufeffna\u00efve \ud55c\uae00')).text, 'na\u00efve \ud55c\uae00', 'no mark left in front');
    const le = Uint8Array.from([0xff, 0xfe, ...Buffer.from('The rent', 'utf16le')]), be = Uint8Array.from(Buffer.from(le).swap16());
    assert.deepEqual([attach('le.txt', le).text, attach('be.txt', be).text], ['The rent', 'The rent']);
  });

  it('is turned away in words when it is no text, empty or too long, and says what to do', () => {
    assert.throws(() => attach('lease.pdf', bytes('%PDF-1.7 words')), /^Error: lease\.pdf is a PDF, and only plain text can go along\. Copy the words out of it and paste them here\.$/);
    for (const raw of [Uint8Array.from([0x50, 0x4b, 3, 4, 0xe9, 0]), Uint8Array.from([0x89, 0x50, 0x4e, 0x47]), bytes('a\0b')]) assert.throws(() => attach('x.docx', raw), /x\.docx isn\u2019t plain text\. Copy the words out of it and paste them here\./);
    for (const none of ['', ' \n\t ']) assert.throws(() => attach('new.txt', bytes(none)), /new\.txt is empty\./);
    assert.throws(() => attach('book.txt', bytes('word '.repeat(4_390))), /book\.txt is 22 KB, and a question from this page carries 13 KB of text\. Paste the part you\u2019re asking about\./);
    assert.equal(attach('full.txt', bytes('x'.repeat(FILE_BYTES - 2))).text.length, FILE_BYTES - 2);
    assert.throws(() => attach('quotes.txt', bytes('"'.repeat(FILE_BYTES / 2))), /13 KB of text/, 'measured the way it is sent, where a quote is two bytes');
  });

  it('is shown by its length in words, or in characters where words have no spaces between them', () => {
    assert.deepEqual([lengthOf('one'), lengthOf('to  be\nor'), lengthOf('w '.repeat(1_633)), lengthOf('\u6771'.repeat(1_200)), lengthOf('https://orrerynode.com')], ['1 word', '3 words', '1,633 words', '1,200 characters', '22 characters']);
  });

  it('goes under its name after the question, and a question alone is left as it was', () => {
    assert.equal(withFile('Can they?', { name: 'lease.txt', text: '1. No.' }), 'Can they?\n\nlease.txt:\n1. No.');
    assert.deepEqual([withFile('Can they?'), withFile('Can they?', null)], ['Can they?', 'Can they?']);
  });
});

describe('what is sealed with a file in it', () => {
  const file = { name: 'lease.txt', text: 'x'.repeat(FILE_BYTES - 2) }, q = '\ud55c'.repeat(400);
  const fit = (question: string, turns: Parameters<typeof requestFitting>[3], f?: typeof file) => requestFitting(LONG_BYTES, 'gpt-oss-120b', question, turns, f);
  const said = (r: ReturnType<typeof fit>) => r.messages.map((m) => m.content);

  it('fits its box with the longest file and the longest question typed, and asks for an answer out of the text', () => {
    const r = fit(q, [], file);
    assert.ok(size(r) <= LONG_BYTES, `${size(r)} bytes`);
    assert.equal(said(r)[1], withFile(q, file));
    assert.match(said(r)[0], /from the text that comes with the question\. When the answer is not in it, say so\./);
    assert.equal(said(fit(q, []))[0], ORRERY_FACTS, 'a typed question brings what it always did');
  });

  it('keeps the file through a long conversation about it, and lets other words go first', () => {
    const answer = 'word '.repeat(PRESS_OUT), talk = Array.from({ length: 6 }, (_, i) => ({ q: `Question ${i}?`, a: `${i} ${answer}` }));
    const r = fit('And the last one?', [{ q: 'First?', a: answer, file: { ...file, text: 'x'.repeat(9_000) } }, ...talk]);
    assert.ok(size(r) <= LONG_BYTES);
    assert.ok(said(r)[1].endsWith('x'.repeat(9_000)));
    assert.deepEqual([said(r)[2], said(r).at(-1)], [answer, 'And the last one?']);
    assert.equal(said(r).at(-2), talk.at(-1)!.a, 'the newest answer stays longest');
    const full = fit(q, [{ q, a: answer, file }]);
    assert.ok(size(full) <= LONG_BYTES, 'a file as long as they come, after an answer as long as they come');
    assert.equal(said(full)[1], withFile(q, file));
    assert.ok(answer.startsWith(said(full)[2]) && said(full)[2].length > 0, 'the end of the answer went, and nothing of the file');
  });
});

describe('the two boxes that take a file', () => {
  const use = src('components/useAsk.ts'), bar = src('components/AskBar.tsx'), box = src('components/TryBox.tsx');

  it('take one that is picked, dropped anywhere on the page or pasted, and offer questions about it', () => {
    for (const page of [bar, box]) {
      assert.match(page, /<AddFile onFile=\{addFile\} disabled=\{off \|\| busy\} \/>/);
      assert.match(page, /<FileName file=\{file\} onRemove=\{removeFile\} \/>/);
      assert.match(page, /onPaste=\{(talking \? undefined : )?paste\}/);
      assert.match(page, /FILE_QUESTIONS/);
    }
    assert.match(bar, /else if \(file\) void ask\(q \|\| ABOUT_IT\);/, 'one press is enough for a file too');
    for (const e of ['dragover', 'drop']) assert.match(use, new RegExp(`window\\.addEventListener\\('${e}', `));
    assert.ok(PASTE_CHARS === Number(/maxLength=\{(\d+)\}/.exec(bar)?.[1]) && PASTED.length > 0, 'a paste the field would cut off is taken for a file');
  });

  it('say who reads it, names in it included', () => {
    assert.match(bar, /It does see any names written in the file\./);
    assert.match(box, /The computer that answers reads it, any names in it included\. This site can&apos;t\./);
  });

  it('send nothing of it but the seal, and give the file back when nobody answered', () => {
    assert.match(use, /\(url, init\) => fetch\(url, init\), past, along\);/);
    assert.equal(use.match(/fetch\(/g)?.length, 2, 'the status and the question');
    assert.ok(use.indexOf('if (!settled) throw') < use.indexOf('setFile(null);\n      return true;'), 'let go only after an answer');
    assert.doesNotMatch(src('components/Attach.tsx') + src('lib/attach.ts'), /fetch|FormData|localStorage|sessionStorage/);
  });
});
