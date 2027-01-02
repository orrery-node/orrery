// A file that is not for a question is known for what it is, and handed to the page that reads it (web/src/lib/belongs.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import { belongs, hand, handed } from '../../web/src/lib/belongs.ts';
import { heard } from '../../web/src/lib/heard.ts';
import { readExport } from '../../web/src/lib/history.ts';

const web = (p: string) => new URL(`../../web/${p}`, import.meta.url), src = (p: string) => readFileSync(web(`src/${p}`), 'utf8');
function zip(files: [string, string][]): Blob {
  const parts: Buffer[] = [], list: Buffer[] = []; let at = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text), body = deflateRawSync(raw), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc32(raw), 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, body); list.push(c, n); at += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(list), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return new Blob([new Uint8Array(Buffer.concat([...parts, dir, e]))]);
}
const at = async (x: string | Blob) => (await belongs(typeof x === 'string' ? new Blob([x]) : x))?.at ?? null;

test('all the talks with an AI go to the page that counts them, zipped or not', async () => {
  const sample = readFileSync(web('public/samples/chatgpt-export.json'), 'utf8');
  assert.equal(await at(sample), '/history');
  assert.equal(await at(`\ufeff${sample}`), '/history');
  assert.equal(await at(zip([['chat.html', '<html>'], ['conversations.json', sample]])), '/history');
  assert.equal(await at(zip([['chatgpt/conversations-000.json', sample], ['user.json', '{}']])), '/history');
  assert.equal(await at('[{"uuid":"u","name":"Boiler","summary":"","account":{"uuid":"a"},"chat_messages":[{"sender":"human"}]}]'), '/history', 'and the one from Claude');
  assert.ok((await readExport(new Blob([sample]))).length > 60, 'the page it goes to reads the very file');
});

test('a browser\u2019s recording goes to the page that reads recordings', async () => {
  const har = readFileSync(web('public/orrerynode.har'), 'utf8');
  assert.equal(await at(har), '/heard');
  assert.equal(await at('{\n  "log": {\n    "version": "1.2",'), '/heard');
  assert.ok((await heard(har, 'My walrus Bartholomew misplaced 4417 umbrellas')).calls > 60);
});

test('everything else stays with the question', async () => {
  for (const [what, x] of Object.entries({
    words: 'Dear tenant,\nthe log of our talks', empty: '', settings: '{ "log": "debug", "mapping": {} }', rows: '[{"id": 1, "name": "mapping"}]', code: 'const mapping = [{ "log": {} }]',
    contract: zip([['[Content_Types].xml', '<Types/>'], ['word/document.xml', '<w:document/>']]), chat: zip([['_chat.txt', '[01/02/2026, 10:00:00] Tess: hi']]), cut: new Blob(['PK\u0003\u0004 and no end']),
  })) assert.equal(await at(x).catch(() => null), null, what);
});

test('it is handed over once, in this tab, and only to the page it is for', () => {
  const f = new File(['x'], 'x.zip');
  hand('/history', f);
  assert.equal(handed('/history'), f);
  assert.equal(handed('/history'), null, 'a second look finds nothing');
  hand('/history', f);
  assert.equal(handed('/heard'), null);
  assert.equal(handed('/history'), null, 'and whoever went somewhere else is not surprised by it later');
  assert.doesNotMatch(src('lib/belongs.ts'), /fetch\(|localStorage|sessionStorage|indexedDB/, 'kept in the page and nowhere else');
});

test('the question boxes say where it goes, and the two pages take it up', () => {
  const use = src('components/useAsk.ts');
  assert.match(use, /const its = onPage \? null : await import\('@\/lib\/belongs'\)/, 'not in a box on somebody else\u2019s website');
  assert.match(use, /place: place && error === place\.says \? place : null/, 'the way there goes when what it says does');
  for (const f of ['AskBar', 'TryBox']) assert.match(src(`components/${f}.tsx`), /\{place && (?:<> )?<OpenThere place=\{place\}/, f);
  assert.match(src('components/ToldBox.tsx'), /const f = handed\('\/history'\); if \(f\) void read\(f\);/);
  assert.match(src('components/HeardBox.tsx'), /const f = handed\('\/heard'\); if \(f\) void add\(f, had_ \|\| said\);/);
});
