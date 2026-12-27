import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { NotRead, pagesSize, pagesWithin, Shelf, shelfText, withPages } from '../src/shelf.ts';

// `orrery mcp --files <folder>`: which files an agent may put into a question, and what it learns by trying the others.
const home = mkdtempSync(join(tmpdir(), 'orrery-shelf-')), root = join(home, 'papers');
after(() => rmSync(home, { recursive: true, force: true }));
mkdirSync(join(root, 'leases', '.drafts'), { recursive: true });
mkdirSync(join(root, 'node_modules', 'left-pad'), { recursive: true });
mkdirSync(join(root, 'empty'));
writeFileSync(join(home, 'secret.txt'), 'The safe opens with 4417.');
writeFileSync(join(root, 'leases', 'lighthouse.txt'), 'Tenant: Ada Marsh\r\nRent: 940 a month\r\nNotice: 90 days\r\n');
writeFileSync(join(root, 'leases', '.drafts', 'old.txt'), 'Rent: 800 a month');
writeFileSync(join(root, '.env'), 'TOKEN=abc');
writeFileSync(join(root, 'node_modules', 'left-pad', 'index.js'), 'x');
writeFileSync(join(root, 'photo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 1]));
writeFileSync(join(root, 'latin.txt'), Buffer.from([0x63, 0x61, 0x66, 0xe9]));
writeFileSync(join(root, 'blank.txt'), ' \n');
writeFileSync(join(root, 'book.txt'), 'a'.repeat(1024 * 1024 + 1));
symlinkSync(join(home, 'secret.txt'), join(root, 'way-out.txt'));
symlinkSync(join(root, 'leases', 'lighthouse.txt'), join(root, 'lease.txt'));
const shelf = new Shelf(root);

describe('the folder an agent may ask about without reading it', () => {
  it('lists names and sizes, and leaves out what starts with a dot, packages and links', () => {
    const { files, more } = shelf.list();
    assert.deepEqual([files.map((f) => f.name), more], [['blank.txt', 'book.txt', 'latin.txt', 'leases/lighthouse.txt', 'photo.png'], 0]);
    const said = shelfText({ files, more });
    assert.match(said, /^blank\.txt {2}· {2}2 bytes\nbook\.txt {2}· {2}1\.0 MB\n/);
    assert.doesNotMatch(said, /Ada|940|TOKEN|secret|drafts/);
    assert.equal(shelfText(new Shelf(join(root, 'empty')).list()), 'the folder this server was given has no files yet');
  });

  it('reads a file for the question, whole or a part of it', async () => {
    assert.deepEqual(await shelf.read(['leases/lighthouse.txt']), [{ name: 'leases/lighthouse.txt', text: 'Tenant: Ada Marsh\nRent: 940 a month\nNotice: 90 days\n' }]);
    assert.deepEqual(await shelf.read('./leases/lighthouse.txt', '2-2'), [{ name: 'leases/lighthouse.txt, lines 2 to 2 of 4', text: 'Rent: 940 a month' }]);
    assert.equal((await shelf.read(join(root, 'leases', 'lighthouse.txt')))[0].name, 'leases/lighthouse.txt', 'its whole path does too');
    assert.match((await shelf.read('lease.txt'))[0].text, /Ada Marsh/, 'a link that stays in the folder is followed');
    assert.equal(withPages('How much is the rent?', await shelf.read('leases/lighthouse.txt', '2-3')), 'How much is the rent?\n\n--- leases/lighthouse.txt, lines 2 to 3 of 4 ---\nRent: 940 a month\nNotice: 90 days');
  });

  it('holds a contract that came back against the version before it, and puts what was changed on top', async () => {
    const dir = mkdtempSync(join(home, 'two-')), was = ['EMPLOYMENT AGREEMENT', '1. Pay. The Company pays $98,000 a year.', '2. Bonus. A bonus of $8,000 is repaid if the Employee leaves within a year.', '3. Notice. Either side gives two weeks\u2019 notice in writing.', '4. Clients. The Employee keeps the names of clients to himself.', '5. Picture. The Company asks before it shows a picture of the Employee.'].join('\n\n');
    const now = was.replace('within a year', 'within five years').replace('two weeks', 'three months'), at = new Shelf(dir);
    for (const [name, text] of [['offer.txt', was], ['offer-back.txt', now], ['shopping.txt', 'Milk, eggs and bread.\n']]) writeFileSync(join(dir, name), text);
    const [page, ...more] = await at.read(['offer-back.txt'], undefined, 'offer.txt');
    assert.deepEqual([page.name, page.was, more.length], ['offer-back.txt', 'offer.txt', 0]);
    assert.match(page.text, /^This contract was sent a second time with changes\. 2 clauses are different from the version before:\n- Clause 2 was changed\.\n {2}Before: [^\n]*within a year\.\n {2}Now: [^\n]*within five years\.\n- Clause 3 was changed\./);
    assert.ok(page.text.endsWith(`The contract as it is now:\n${now}`));
    assert.equal(page.found, '2 clauses of offer-back.txt are different from offer.txt. This computer compared them word by word and put what was changed on top of the file');
    assert.match((await at.read('offer.txt', undefined, 'offer.txt'))[0].found!, /^nothing in offer\.txt is different from offer\.txt\./);
    const refused = async (...a: Parameters<Shelf['read']>) => { try { await at.read(...a); return 'read'; } catch (e) { return e instanceof NotRead ? e.message : `other: ${(e as Error).message}`; } };
    assert.equal(await refused('offer.txt', undefined, 'shopping.txt'), 'shopping.txt and offer.txt do not look like two versions of one contract. Name both in files to ask about them side by side');
    assert.equal(await refused('offer.txt', undefined, '../secret.txt'), 'there is no file ../secret.txt in the folder this server was given. The files tool lists them');
    for (const a of [[['offer.txt', 'offer-back.txt'], undefined, 'offer.txt'], ['offer.txt', '1-2', 'offer.txt'], ['offer.txt', undefined, 7], ['offer.txt', undefined, ' ']] as const) assert.match(await refused(a[0], a[1], a[2]), /^was takes the name of one file/);
  });

  it('answers alike for a file that is not there and for one that may not be read', async () => {
    const tried = ['../secret.txt', join(home, 'secret.txt'), 'way-out.txt', '.env', 'leases/.drafts/old.txt', 'leases', '.', 'nothing.txt', '../nothing.txt', 'leases/../../secret.txt'];
    for (const name of tried) await assert.rejects(shelf.read(name), (e: Error) => e instanceof NotRead && e.message === `there is no file ${name} in the folder this server was given. The files tool lists them`, name);
  });

  it('says what else keeps a file out', async () => {
    const said = async (names: unknown, lines?: unknown) => { try { await shelf.read(names, lines); return 'read'; } catch (e) { return e instanceof NotRead ? e.message : `other: ${(e as Error).message}`; } };
    assert.equal(await said('photo.png'), 'photo.png is not a text file. Save its words as text first');
    assert.equal(await said('latin.txt'), 'latin.txt is not a text file. Save its words as text first');
    assert.equal(await said('blank.txt'), 'blank.txt is empty');
    assert.match(await said('book.txt'), /^book\.txt is 1,048,577 bytes, and a file up to 1,048,576 is read/);
    assert.match(await said([]), /^files takes the names of files/);
    assert.match(await said([7]), /^files takes the names of files/);
    assert.match(await said(undefined, '1-2'), /^files takes the names of files/);
    assert.equal(await said(Array.from({ length: 9 }, () => 'lease.txt')), 'one question takes 8 files at the most');
    for (const l of ['0-3', '5-2', 'all', '3']) assert.equal(await said('lease.txt', l), 'lines takes a first and a last line, e.g. 1-80', l);
    assert.equal(await said(['lease.txt', 'lease.txt'], '1-2'), 'lines goes with one file');
    assert.equal(await said('lease.txt', '9-12'), 'lease.txt has 4 lines');
  });

  it('reads a contract that is a PDF or a Word file by its words', async () => {
    for (const f of ['chrome.pdf', 'word.docx']) copyFileSync(new URL(`./fixtures/papers/${f}`, import.meta.url), join(root, 'empty', f));
    const papers = new Shelf(join(root, 'empty'));
    for (const f of ['chrome.pdf', 'word.docx']) assert.match((await papers.read(f))[0].text, /3\. LATE RENT\. Rent that arrives after the fifth of the month carries a charge of \$75/, f);
    const [some] = await papers.read('word.docx', '1-3');
    assert.match(some.name, /^word\.docx, lines 1 to 3 of \d+$/);
    writeFileSync(join(root, 'empty', 'broken.pdf'), '%PDF-1.7\nnothing in it');
    await assert.rejects(papers.read('broken.pdf'), (e: Error) => e instanceof NotRead && /^broken\.pdf .+\. Save its words as text first$/.test(e.message));
    for (const f of ['chrome.pdf', 'word.docx', 'broken.pdf']) rmSync(join(root, 'empty', f));
  });

  it('gives of files that are too long the parts closest to the question, and leaves short ones whole', () => {
    const long = { name: 'big.txt', text: Array.from({ length: 700 }, (_, i) => (i === 400 ? `${i}. PETS. One dog of up to ten kilograms is allowed.` : `${i}. UPKEEP. Item ${i} of the list is looked after by the side named beside it, whoever that is.`)).join('\n\n') }, short = { name: 'note.txt', text: 'The dog is called Biscuit.' };
    const { pages, said } = pagesWithin('May I keep a dog?', [long, short, long], 12_000);
    assert.ok(pagesSize(pages) <= 12_000 && pagesSize(pages) > 10_500, `${pagesSize(pages)} bytes`);
    assert.deepEqual([pages[1], pages[0], pages[0].name], [short, pages[2], 'big.txt, the parts of it closest to the question. [\u2026] stands where something was left out']);
    assert.ok(pages[0].text.includes('400. PETS'));
    assert.match(said[0], new RegExp(`^big\\.txt: 1,\\d{3} of ${long.text.split(/\s+/).length.toLocaleString('en-US')} words went along, the parts closest to the question$`));
    assert.deepEqual(pagesWithin('May I keep a dog?', [short], 12_000), { pages: [short], said: [] });
  });

  it('starts on a folder only', () => {
    assert.throws(() => new Shelf(join(home, 'nowhere')), /^Error: --files takes a folder, and there is none at /);
    assert.throws(() => new Shelf(join(home, 'secret.txt')), /is a file\. Name the folder it is in$/);
  });
});
