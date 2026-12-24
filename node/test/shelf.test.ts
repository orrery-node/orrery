import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { NotRead, Shelf, shelfText, withPages } from '../src/shelf.ts';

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

  it('reads a file for the question, whole or a part of it', () => {
    assert.deepEqual(shelf.read(['leases/lighthouse.txt']), [{ name: 'leases/lighthouse.txt', text: 'Tenant: Ada Marsh\nRent: 940 a month\nNotice: 90 days\n' }]);
    assert.deepEqual(shelf.read('./leases/lighthouse.txt', '2-2'), [{ name: 'leases/lighthouse.txt, lines 2 to 2 of 4', text: 'Rent: 940 a month' }]);
    assert.equal(shelf.read(join(root, 'leases', 'lighthouse.txt'))[0].name, 'leases/lighthouse.txt', 'its whole path does too');
    assert.match(shelf.read('lease.txt')[0].text, /Ada Marsh/, 'a link that stays in the folder is followed');
    assert.equal(withPages('How much is the rent?', shelf.read('leases/lighthouse.txt', '2-3')), 'How much is the rent?\n\n--- leases/lighthouse.txt, lines 2 to 3 of 4 ---\nRent: 940 a month\nNotice: 90 days');
  });

  it('answers alike for a file that is not there and for one that may not be read', () => {
    const tried = ['../secret.txt', join(home, 'secret.txt'), 'way-out.txt', '.env', 'leases/.drafts/old.txt', 'leases', '.', 'nothing.txt', '../nothing.txt', 'leases/../../secret.txt'];
    for (const name of tried) assert.throws(() => shelf.read(name), (e: Error) => e instanceof NotRead && e.message === `there is no file ${name} in the folder this server was given. The files tool lists them`, name);
  });

  it('says what else keeps a file out', () => {
    const said = (names: unknown, lines?: unknown) => { try { shelf.read(names, lines); return 'read'; } catch (e) { return e instanceof NotRead ? e.message : `other: ${(e as Error).message}`; } };
    assert.equal(said('photo.png'), 'photo.png is not a text file. Save its words as text first');
    assert.equal(said('latin.txt'), 'latin.txt is not a text file. Save its words as text first');
    assert.equal(said('blank.txt'), 'blank.txt is empty');
    assert.match(said('book.txt'), /^book\.txt is 1,048,577 bytes, and a file up to 1,048,576 is read/);
    assert.match(said([]), /^files takes the names of files/);
    assert.match(said([7]), /^files takes the names of files/);
    assert.match(said(undefined, '1-2'), /^files takes the names of files/);
    assert.equal(said(Array.from({ length: 9 }, () => 'lease.txt')), 'one question takes 8 files at the most');
    for (const l of ['0-3', '5-2', 'all', '3']) assert.equal(said('lease.txt', l), 'lines takes a first and a last line, e.g. 1-80', l);
    assert.equal(said(['lease.txt', 'lease.txt'], '1-2'), 'lines goes with one file');
    assert.equal(said('lease.txt', '9-12'), 'lease.txt has 4 lines');
  });

  it('starts on a folder only', () => {
    assert.throws(() => new Shelf(join(home, 'nowhere')), /^Error: --files takes a folder, and there is none at /);
    assert.throws(() => new Shelf(join(home, 'secret.txt')), /is a file\. Name the folder it is in$/);
  });
});
