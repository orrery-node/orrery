import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { attach, attachWords, FILE_BYTES, isLong, lengthOf, partFor, PASTE_CHARS, PASTED, questionsFor, withFile } from '../../web/src/lib/attach.ts';
import { FILE_QUESTIONS } from '../../web/src/lib/questions.ts';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { closest, LEFT_OUT, pieces } from '../../web/src/lib/closest.ts';
import { ORRERY_FACTS } from '../../web/src/lib/facts.ts';
import { PRESS_OUT } from '../../web/src/lib/newcomers.ts';
import { LONG_BYTES } from '../../web/src/lib/sealbox.ts';
import { worked } from './work.ts';

// A visitor adds a file to a question on the site: picked, dropped anywhere on the page, or pasted. What a PDF and a Word
// file say is in papers.test.ts.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const bytes = (s: string) => new TextEncoder().encode(s);
const size = (v: unknown) => bytes(JSON.stringify(v)).length;

describe('a file beside a question', () => {
  it('is read as text in the browser, the way Windows writes it too', async () => {
    assert.deepEqual(await attach('lease.txt', bytes('  1. The rent is $1,860.\n\n')), { name: 'lease.txt', text: '1. The rent is $1,860.' });
    assert.equal((await attach('a.txt', bytes('\ufeffna\u00efve \ud55c\uae00'))).text, 'na\u00efve \ud55c\uae00', 'no mark left in front');
    const le = Uint8Array.from([0xff, 0xfe, ...Buffer.from('The rent', 'utf16le')]), be = Uint8Array.from(Buffer.from(le).swap16());
    assert.deepEqual([(await attach('le.txt', le)).text, (await attach('be.txt', be)).text], ['The rent', 'The rent']);
  });

  it('is turned away in words when it holds none, and says what to do', async () => {
    for (const raw of [Uint8Array.from([0x50, 0x4b, 3, 4, 0xe9, 0]), Uint8Array.from([0x89, 0x50, 0x4e, 0x47]), bytes('a\0b')]) await assert.rejects(attach('x.docx', raw), /^Error: x\.docx isn\u2019t a kind of file that can be read here\. Paste the words you\u2019re asking about instead\.$/);
    for (const none of ['', ' \n\t ']) await assert.rejects(attach('new.txt', bytes(none)), /new\.txt is empty\./);
    await assert.rejects(attach('all.txt', bytes('word '.repeat(200_001))), /all\.txt holds more than a million letters, too many to look through here\. Paste the part you\u2019re asking about instead\./);
    await assert.rejects(attach('disk.txt', new Uint8Array(40_000_001)), /disk\.txt is larger than 40 MB/);
  });

  it('is shown by its length in words, or in characters where words have no spaces between them', () => {
    assert.deepEqual([lengthOf('one two three', 'one'), lengthOf('w '.repeat(8_204), 'w '.repeat(2_012))], ['1 of 3 words', '2,012 of 8,204 words']);
    assert.deepEqual([lengthOf('one'), lengthOf('to  be\nor'), lengthOf('w '.repeat(1_633)), lengthOf('\u6771'.repeat(1_200)), lengthOf('https://orrerynode.com')], ['1 word', '3 words', '1,633 words', '1,200 characters', '22 characters']);
  });

  it('goes after the question without its name, and a question alone is left as it was', () => {
    assert.equal(withFile('Can they?', { name: 'Priya Raman offer.txt', text: '1. No.' }), 'Can they?\n\nThe file I am reading:\n1. No.');
    assert.equal(withFile('Can they?', { name: PASTED, text: '1. No.' }), 'Can they?\n\nPasted text:\n1. No.');
    assert.deepEqual([withFile('Can they?'), withFile('Can they?', null)], ['Can they?', 'Can they?']);
  });
});

describe('a file longer than one question holds', () => {
  const clause = (i: number) => (i === 212 ? `${i}. LEAVING EARLY. The Tenant may end the lease before its last day by giving sixty days\u2019 notice and paying two months\u2019 rent.` : i === 57 ? `${i}. PETS. One dog of up to ten kilograms is allowed.` : `${i}. UPKEEP. Item ${i} of the list is looked after by the side that is named beside it, and a side that does not do so is told in writing.`);
  const lease = { name: 'lease.pdf', text: `RESIDENTIAL LEASE between Harbor Row Holdings and the Tenant.\n\n${Array.from({ length: 400 }, (_, i) => clause(i + 1)).join('\n\n')}` };

  it('goes by its parts closest to the question, in their order, with a mark where something was left out', () => {
    assert.equal(isLong(lease), true);
    for (const [q, wanted, other] of [['How do I get out of it early?', '212. LEAVING EARLY', '57. PETS'], ['Can I keep a dog?', '57. PETS', 'no such clause'], ['Is there a penalty if I quit?', '212. LEAVING EARLY', 'no such clause']]) {
      const part = closest(lease.text, q, 3_000), found = [...part.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
      assert.ok(size(part) - 2 <= 3_000 && size(part) > 2_300, `${size(part)} bytes`);
      assert.ok(part.startsWith('RESIDENTIAL LEASE') && part.includes(wanted) && !part.includes(other), q);
      assert.deepEqual(found, [...found].sort((a, b) => a - b));
      assert.ok(part.includes(`\n${LEFT_OUT}\n`) && part.endsWith(LEFT_OUT));
      for (const p of part.split(`\n${LEFT_OUT}`).map((x) => x.trim()).filter(Boolean)) assert.ok(lease.text.replace(/\n+/g, '\n').includes(p.replace(/\n+/g, '\n')), 'every part stands in the file as it is');
    }
  });

  it('goes by parts from all over when the question names nothing in it', () => {
    const found = [...closest(lease.text, 'Sum it up', 3_000).matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
    assert.ok([0, 100, 200, 300].every((from) => found.some((n) => n > from && n <= from + 100)), found.join(' '));
  });

  it('is cut into pieces that say something on their own, whatever it is written in', () => {
    for (const text of [lease.text, 'word '.repeat(4_000), `${'A sentence of the one long paragraph. '.repeat(300)}`, '\uacc4\uc57d\uc11c\uc758 \uc870\ud56d\uc785\ub2c8\ub2e4. '.repeat(900), 'x'.repeat(9_000), 'a\n'.repeat(3_000)]) {
      const cut = pieces(text);
      assert.ok(cut.length > 1 && cut.every((p) => p.length > 0 && p.length <= 1_200), `${cut.length} pieces, up to ${Math.max(...cut.map((p) => p.length))}`);
      assert.equal(cut.join('').replace(/\s/g, ''), text.replace(/\s/g, ''), 'and nothing is lost between them');
    }
    const korean = `${'\uc81c1\uc870 \ubaa9\uc801. \uc774 \uacc4\uc57d\uc740 \uc0ac\ubb34\uc2e4\uc744 \ube4c\ub9ac\ub294 \ub370 \uc4f4\ub2e4.\n\n'.repeat(200)}\uc81c77\uc870 \ubcf4\uc99d\uae08\uc740 \uc774\uc0ac\ud55c \ub4a4 \ub3cc\ub824\uc900\ub2e4.`;
    assert.ok(closest(korean, '\ubcf4\uc99d\uae08\uc744 \uc5b8\uc81c \ub3cc\ub824\ubc1b\ub098\uc694?', 2_000).includes('\uc81c77\uc870'));
    const t0 = worked();
    closest('Every word of it counts here. '.repeat(33_000), 'What counts?', FILE_BYTES);
    assert.ok(worked() - t0 < 4_000, 'a million letters take a moment and no more');
  });

  it('is looked through again for each question about it, and what was said stays beside it', () => {
    const first = requestFitting(LONG_BYTES, 'muse', 'Can I keep a dog?', [], lease), turns = [{ q: 'Can I keep a dog?', a: 'One, of up to ten kilograms.', file: lease }, { q: 'And how do I leave early?', a: 'With sixty days\u2019 notice.' }];
    assert.match(first.messages[0].content, /The text is the parts of a longer file closest to the question; \[\u2026\] stands where something was left out\.$/);
    assert.equal(first.messages[1].content, `Can I keep a dog?\n\nThe file I am reading:\n${partFor('Can I keep a dog?', lease)}`);
    assert.equal('reasoning_effort' in first, false);
    const next = requestFitting(LONG_BYTES, 'muse', 'What does that cost?', turns), said = next.messages.map((m) => m.content);
    assert.deepEqual(said.slice(1, 5), ['Can I keep a dog?', 'One, of up to ten kilograms.', 'And how do I leave early?', 'With sixty days\u2019 notice.']);
    assert.ok(said[5].startsWith('What does that cost?\n\nThe file I am reading:\n') && said[5].includes('212. LEAVING EARLY'), 'found by the question before it too');
    for (const r of [first, next]) assert.ok(size(r) <= LONG_BYTES && size(r) > 12_000, `${size(r)} bytes`);
    const answer = 'word '.repeat(PRESS_OUT), much = requestFitting(LONG_BYTES, 'muse', '\ud55c'.repeat(400), [{ q: 'First?', a: answer, file: lease }, ...Array.from({ length: 5 }, () => ({ q: 'More?', a: answer }))]);
    assert.ok(size(much) <= LONG_BYTES && size(much) > LONG_BYTES - 50, `${size(much)} bytes`);
    assert.equal(much.messages.length, 4, 'the last answer stays, as much of it as there is room for');
    assert.ok(much.messages[2].content.startsWith('word word') && much.messages[2].content.length < answer.length);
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
    assert.equal(said(r).at(-1), 'And the last one?');
    assert.ok(answer.startsWith(said(r)[2]) && said(r)[2].length > 0, 'of the answer that came with the file, as much as there is room for');
    assert.equal(said(r).at(-2), talk.at(-1)!.a.trim(), 'the newest answer stays longest');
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
      assert.match(page, /<AddFile onFiles=\{addFiles\} disabled=\{off \|\| busy\} \/>/);
      assert.match(page, /<FileName file=\{file\} onRemove=\{removeFile\} \/>/);
      assert.match(page, /onPaste=\{(talking \? undefined : )?paste\}/);
      assert.match(page, /questionsFor\(file\b/);
    }
    assert.equal(questionsFor(attachWords('a.txt', 'Some words.')), FILE_QUESTIONS);
    assert.match(bar, /else if \(file\) void ask\(q \|\| aboutIt\);/, 'one press is enough for a file too');
    for (const e of ['dragover', 'drop']) assert.match(use, new RegExp(`window\\.addEventListener\\('${e}', `));
    assert.ok(PASTE_CHARS === Number(/maxLength=\{(\d+)\}/.exec(bar)?.[1]) && PASTED.length > 0, 'a paste the field would cut off is taken for a file');
  });

  it('show what stays here and what goes in its place, before a question and after the answer', () => {
    for (const page of [bar, box]) {
      assert.match(page, /<KeptBack file=\{file\} onChange=\{keepBack\}/);
      assert.equal(page.match(/<WhatItRead file=/g)?.length, 2, 'with the question on the page and with the ones before it');
    }
    assert.match(bar, /Names and numbers found in \$\{file\.photo \? 'your photo go no further' : 'the file stay here'\}\./);
    assert.match(bar, /The parts closest to your question go along\./);
  });

  it('send nothing of it but the seal, and give the file back when nobody answered', () => {
    assert.match(use, /keys\.current!\.through\(book\.current!\.through\(plain\), plain\), past, along, not, await lines\?\.\(\)\);/, 'with a holder\u2019s pass beside the seal, when there is one, and a number of a key once the free questions are over');
    assert.match(use, /const plain = [^\n]* => fetch\(url, onPage \? \{ \.\.\.init, headers: \{ \.\.\.init\.headers, \[BOX_HEADER\]: '1' \} \} : init\);/, 'and a word that it is asked in a box on another website');
    assert.equal(use.match(/fetch\(/g)?.length, 2, 'the status and the question');
    assert.ok(use.indexOf('if (!settled) throw') < use.indexOf('setFile(null);\n      return true;'), 'let go only after an answer');
    assert.doesNotMatch(src('components/Attach.tsx') + src('lib/attach.ts') + src('lib/papers.ts') + src('lib/closest.ts'), /fetch|FormData|localStorage|sessionStorage/);
  });
});
