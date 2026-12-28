import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { labsOf, leaving, partFor, statementOf, wentWith, withFile, type Attached } from '../../web/src/lib/attach.ts';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { lookUpDaysOf } from '../../web/src/lib/days.ts';
import { Folder, heldTo } from '../../web/src/lib/folder.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { dropped, papersFrom, picked, type Named } from '../../web/src/lib/papersin.ts';
import { SAMPLE_PAPERS } from '../../web/src/lib/samplefolder.ts';
import { size } from '../../web/src/lib/closest.ts';
import { papersIn } from '../src/shelf.ts';

const root = fileURLToPath(new URL('../../web/', import.meta.url)), web = (f: string) => readFileSync(join(root, 'src', f), 'utf8');
const SAMPLE = join(root, 'public/samples/folder');
const file = (name: string, text: string | Buffer) => new File([text as never], name.split('/').at(-1)!);
const named = (files: Record<string, string>): Named[] => Object.entries(files).map(([name, text]) => ({ name, file: file(name, text) }));
/** What a browser hands over for a folder that is dropped, in pieces of two. */
const entry = (name: string, inside: Record<string, unknown> | string): FileSystemEntry => (typeof inside === 'string'
  ? { name, isFile: true, isDirectory: false, file: (ok: (f: File) => void) => ok(file(name, inside)) }
  : { name, isFile: false, isDirectory: true, createReader: () => { const all = Object.entries(inside).map(([n, x]) => entry(n, x as string)); return { readEntries: (ok: (e: FileSystemEntry[]) => void) => ok(all.splice(0, 2)) }; } }) as never;
const item = (e: FileSystemEntry | null, f: File | null = null) => ({ webkitGetAsEntry: () => e, getAsFile: () => f });

describe('a folder in the browser', () => {
  it('has the names its files have in it, whether it was picked or dropped, and nothing hidden', async () => {
    const f = Object.assign(file('gym.pdf', 'x'), {}); Object.defineProperty(f, 'webkitRelativePath', { value: 'papers/older/gym.pdf' });
    assert.deepEqual(picked([f, file('one.txt', 'x')]).map((x) => x.name), ['older/gym.pdf', 'one.txt']);
    const got = await dropped([item(entry('papers', { 'a.txt': 'a', 'b.txt': 'b', older: { 'c.txt': 'c', '.git': { d: 'd' } }, 'e.txt': 'e', '.env': 'KEY=1', node_modules: { x: 'x' } }))]);
    assert.deepEqual(got.map((x) => x.name), ['a.txt', 'b.txt', 'older/c.txt', 'e.txt']);
    assert.deepEqual((await dropped([item(entry('papers', { 'a.txt': 'a' })), item(entry('b.txt', 'b')), item(null, file('c.txt', 'c'))])).map((x) => x.name), ['papers/a.txt', 'b.txt', 'c.txt']);
  });

  it('is read once, says what it left out, and takes another one beside it', async () => {
    const far: string[] = [], one = await papersFrom(named({ 'b.txt': 'The second one.', 'a.md': 'The first one.', 'copy.txt': 'The second one.\n', 'photo.jpg': 'x', '.env': 'KEY=1', 'node_modules/r.md': 'x', 'empty.txt': ' ', 'scan.pdf': '%PDF-1.4\nnothing' }), undefined, (n, of) => far.push(`${n}/${of}`));
    assert.deepEqual(one.docs, [{ name: 'a.md', text: 'The first one.' }, { name: 'b.txt', text: 'The second one.' }]);
    assert.deepEqual([one.same, one.other, one.without.map((w) => w.split(' ')[0]), far.at(-1)], [1, 1, ['empty.txt', 'scan.pdf'], '5/5']);
    const two = await papersFrom(named({ 'a.md': 'Another first one.', 'c.txt': 'The third one.' }), one);
    assert.deepEqual(two.docs.map((d) => d.name), ['a.md', 'b.txt', 'a.md (2)', 'c.txt']);
    await assert.rejects(papersFrom(named(Object.fromEntries(Array.from({ length: 2_001 }, (_, i) => [`${i}.txt`, 'x'])))), /That is 2,001 files, and up to 2,000 can be read here/);
  });

  it('gives a question the parts that were picked for it, with stand-ins for the names, and nothing about what they are called', () => {
    const f = new Folder([{ name: 'Marlow gym.pdf', text: 'Tidewater Gym\nThe membership of Jordan Marlow, jordan@example.com, renews on its own on March 3, 2027.' }, { name: 'van.pdf', text: 'The van comes back clean.' }]);
    const found = f.find('Which of these renew on their own?', 11_000), att: Attached = keepBack({ name: 'folder', text: found.text, folder: true as const });
    assert.deepEqual([found.went.map((w) => [w.name, w.at]), f.sizes()], [[['Marlow gym.pdf', [0]]], [1, 1]]);
    assert.ok(withFile('Which renew?', leaving(att)).startsWith('Which renew?\n\nParts of my files:\n[1]\nTidewater Gym'));
    assert.doesNotMatch(wentWith(att, 'Which renew?'), /Jordan|Marlow|example\.com|\.pdf/);
    const r = requestFitting(16_384, 'muse', 'And when?', [{ q: 'Which renew?', a: 'The gym [1].' }], att), all = JSON.stringify(r);
    assert.match(r.messages[0].content, /each file under a number in brackets.*put its number in brackets, like \[2\].*stand-ins such as Person A/);
    assert.ok(all.includes('The gym [1].') && r.messages.length === 4 && !/Jordan|Marlow/.test(all));
  });

  it('takes the parts as they are: a bill, a statement or a blood test among them is not read a second time', () => {
    const bank = readFileSync(join(root, 'public/samples/bank-statement.csv'), 'utf8'), att: Attached = { name: 'folder', text: `[1]\n${bank}`, folder: true };
    assert.ok(statementOf({ name: 'x', text: bank }) && statementOf(att) === null && labsOf(att) === null);
    assert.equal(partFor('What could I cancel?', att), att.text);
  });

  it('keeps to the box that is sealed, with a question, a talk and what the model is told', () => {
    const long = new Folder(Array.from({ length: 40 }, (_, i) => ({ name: `${i}.pdf`, text: Array.from({ length: 12 }, (_, k) => `${k + 1}. Firm ${i} renews this plan every year in month ${k + 1}, and asks for thirty days' notice in writing when it is to end, sent to the office it names.`).join('\n\n') })));
    const found = long.find('Which of these renew?', 11_000), text = found.text, turns = [{ q: 'x'.repeat(400), a: 'y'.repeat(2_400) }];
    assert.ok(size(text) > 9_000 && size(text) <= 11_000);
    assert.ok(new TextEncoder().encode(JSON.stringify(requestFitting(16_384, 'm'.repeat(40), 'z'.repeat(400), turns, { name: 'folder', text, folder: true }))).length <= 16_384);
    assert.ok(JSON.stringify(requestFitting(16_384, 'm'.repeat(40), 'z'.repeat(400), turns, { name: 'folder', text, folder: true })).includes(JSON.stringify(text).slice(1, -1)), 'all of the parts go');
  });
});

describe('the folder that is made up', () => {
  it('is all there, reads the same in the browser and in the terminal, and every firm in it is found by its question', async () => {
    const there = (readdirSync(SAMPLE, { recursive: true }) as string[]).filter((f) => /\.\w+$/.test(f)).map((f) => f.split('\\').join('/'));
    assert.deepEqual([...SAMPLE_PAPERS].sort(), there.sort());
    const page = await papersFrom(SAMPLE_PAPERS.map((name) => ({ name, file: file(name, readFileSync(join(SAMPLE, name))) }))), term = await papersIn(SAMPLE);
    assert.deepEqual([page.docs.length, page.without, page.other], [SAMPLE_PAPERS.length, [], 0]);
    assert.deepEqual(page.docs.map((d) => d.name).sort(), term.docs.map((d) => d.name).sort());
    const f = new Folder(page.docs), went = (q: string) => f.find(q, 11_000).went.map((w) => w.name);
    const renew = f.find('Which of these renew on their own, and by when do I have to say no?', 11_000);
    for (const name of ['home/lease.pdf', 'home/renters-insurance.pdf', 'subscriptions/gym.pdf', 'subscriptions/phone-plan.pdf', 'subscriptions/storage-unit.pdf', 'home/internet.pdf', 'subscriptions/lingoloop-receipt.txt']) assert.ok(renew.went.some((w) => w.name === name), name);
    for (const says of ['It renews for another twelve months', 'It renews for twelve more', 'It continues for another year each time', 'renews every year on January 19']) assert.ok(renew.text.replace(/\s+/g, ' ').includes(says), says);
    for (const name of ['home/lease.pdf', 'home/internet.pdf', 'home/electricity-november.pdf', 'home/renters-insurance.pdf', 'subscriptions/gym.pdf', 'subscriptions/phone-plan.pdf', 'subscriptions/storage-unit.pdf']) assert.ok(went('What do I pay every month, and to whom?').includes(name), name);
    // An answer to it, line by line: every day in it is in the file it names or can be got to from there.
    const no = (name: string) => renew.went.find((w) => w.name.includes(name))!.n, held = heldTo([`- Gym: the first term is over on March 3, 2027, so your letter has to be there by February 1, 2027 [${no('gym')}].`, `- Language app: it renews on January 19. Turn renewal off by January 18 [${no('lingo')}].`, `- Insurance: another year from September 1, 2027, unless you write by August 2, 2027 [${no('insurance')}].`, `- Lease: it ends on August 31, 2027 [${no('lease')}].`].join('\n'), renew.went, renew.went, (w) => page.docs[w.doc].text);
    assert.deepEqual(lookUpDaysOf(held.lines, held.files, 'Which renew?')!.days.filter((d) => d.is === 'unknown').map((d) => d.written), []);
    assert.deepEqual(lookUpDaysOf(heldTo(`Write by February 14, 2027 [${no('gym')}].`, renew.went, renew.went, (w) => page.docs[w.doc].text).lines, held.files, '')!.days.map((d) => d.is), ['unknown']);
    assert.equal(went('When does the heater get fixed?')[0], 'letters/landlord.eml');
    assert.ok(f.find('How do I get out of the gym?', 11_000).text.includes('your cancellation in writing') && went('How do I get out of the gym?')[0] === 'subscriptions/gym.pdf' && went('Is my bicycle insured in a shared hallway?')[0] === 'home/renters-insurance.pdf');
  });
});

describe('the page about a folder', () => {
  it('opens files in the browser, uploads none of them, and stores nothing', () => {
    for (const f of ['lib/papersin.ts', 'components/PaperMap.tsx', 'components/FolderBox.tsx']) assert.doesNotMatch(web(f), /localStorage|sessionStorage|indexedDB|FormData|sendBeacon/, f);
    for (const f of ['lib/papersin.ts', 'components/PaperMap.tsx']) assert.doesNotMatch(web(f), /fetch\(/, f);
    assert.deepEqual([...web('components/FolderBox.tsx').matchAll(/fetch\(([^)]*)\)/g)].map((m) => m[1]), ['url, init']);
    assert.ok(existsSync(join(root, 'src/app/folder/page.tsx')) && web('app/uses/page.tsx').includes('href="/folder"') && web('app/docs/page.tsx').includes('href="/folder"'));
  });
});
