// What somebody told another AI, read out of the file it gives them and counted (web/src/lib/history.ts, past.ts, toldcard.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import { attachWords, FILE_BYTES, isLong, leaving, partFor, questionsFor, withFile } from '../../web/src/lib/attach.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { countPast, inZip, objectsIn, readExport, SUBJECTS, talkFrom, wordsCounted } from '../../web/src/lib/history.ts';
import { endOf, isPast, pastText, type Past } from '../../web/src/lib/past.ts';
import { PAST_QUESTIONS } from '../../web/src/lib/questions.ts';
import { cardSays } from '../../web/src/lib/toldcard.ts';

const SAMPLE = readFileSync(new URL('../../web/public/samples/chatgpt-export.json', import.meta.url)), utc = () => 0;
const bytes = (s: string) => new TextEncoder().encode(s), size = (s: string) => bytes(JSON.stringify(s)).length;
const stream = (b: Uint8Array, step: number) => new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < b.length; i += step) c.enqueue(b.slice(i, i + step)); c.close(); } });
const all = async (s: AsyncIterable<string>) => { const out: string[] = []; for await (const x of s) out.push(x); return out; };

type Said = { who: string; text: unknown; at?: number; more?: object; type?: string; to?: string };
/** A talk the way ChatGPT writes one down: every message points at the one before it. */
function gpt(title: string, at: number, said: Said[], more: object = {}): object {
  const mapping: Record<string, object> = { root: { id: 'root', message: null, parent: null, children: [] } };
  said.forEach((s, i) => { mapping[`m${i}`] = { id: `m${i}`, parent: i ? `m${i - 1}` : 'root', children: [], message: { author: { role: s.who }, create_time: s.at ?? at + i, recipient: s.to ?? 'all', content: { content_type: s.type ?? 'text', parts: Array.isArray(s.text) ? s.text : [s.text] }, metadata: s.more ?? {} } }; });
  return { title, create_time: at, mapping, current_node: `m${said.length - 1}`, ...more };
}
function zip(files: [string, string, boolean?][]): Uint8Array {
  const parts: Buffer[] = [], list: Buffer[] = []; let at = 0;
  for (const [name, text, plain] of files) {
    const raw = Buffer.from(text), body = plain ? raw : deflateRawSync(raw), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(plain ? 0 : 8, 8); h.writeUInt16LE(n.length, 26); h.writeUInt16LE(4, 28);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(plain ? 0 : 8, 10); c.writeUInt32LE(crc32(raw), 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    // The room for extras differs between the two lists of a real zip, and here only the first has any.
    parts.push(h, n, Buffer.from([1, 2, 0, 0]), body); list.push(c, n); at += 30 + n.length + 4 + body.length;
  }
  const dir = Buffer.concat(list), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, dir, e]));
}

test('a list of talks is cut into talks, wherever the pieces it comes in are cut', async () => {
  const want = [{ a: 'a } in quotes { and \\" one \\\\', b: [{ c: '\u{1f600} \ud55c' }] }, {}, { d: { e: { f: '\u2019' } } }], b = bytes(`\ufeff [ ${want.map((w) => JSON.stringify(w)).join(' ,\n ')} ] `);
  for (let step = 1; step < 24; step++) assert.deepEqual((await all(objectsIn(stream(b, step)))).map((t) => JSON.parse(t)), want, `in pieces of ${step}`);
  assert.deepEqual(await all(objectsIn(stream(bytes('[{"a": 1}, {"b": '), 5))), ['{"a": 1}'], 'what is cut off is left out');
});

test('the talk is the branch it went on with, and only what two people would call said', () => {
  const t = gpt('  Rent \n again ', 1_767_225_600, [
    { who: 'system', text: 'You are ChatGPT' },
    { who: 'user', text: 'About me: tall', more: { is_visually_hidden_from_conversation: true } },
    { who: 'user', text: ['Look at this', { content_type: 'image_asset_pointer', asset_pointer: 'file-service://x' }, { content_type: 'audio_transcription', text: 'and listen' }], type: 'multimodal_text' },
    { who: 'assistant', text: 'print(1)', to: 'python' },
    { who: 'tool', text: '1' },
    { who: 'assistant', text: 'thinking', type: 'thoughts' },
    { who: 'assistant', text: 'One.' },
  ]) as { mapping: Record<string, { parent: string; message: unknown }> };
  // A second try at the same answer, that the talk didn't go on with.
  t.mapping.other = { ...t.mapping.m6, parent: 'm5', message: { author: { role: 'assistant' }, create_time: 1_767_299_999, content: { content_type: 'text', parts: ['Two.'] }, metadata: {} } };
  const p = talkFrom(t)!;
  assert.deepEqual([p.title, p.from, p.at], ['Rent again', 'ChatGPT', 1_767_225_600_000]);
  assert.deepEqual(p.lines.map((l) => [l.mine, l.text]), [[true, 'Look at this\nand listen'], [false, 'One.']]);
  assert.equal(talkFrom({ ...t, current_node: undefined })!.lines.at(-1)!.text, 'Two.', 'without a last message named, the newest one');
  const round = gpt('x', 5, [{ who: 'user', text: 'a' }]) as { mapping: Record<string, { parent: string }> };
  round.mapping.root.parent = 'm0';
  assert.equal(talkFrom(round)!.lines.length, 1, 'messages that point at each other in a ring end somewhere');
  assert.deepEqual([talkFrom(null), talkFrom([]), talkFrom({ id: 1 }), talkFrom({ mapping: {} }), talkFrom(gpt('x', 5, [{ who: 'assistant', text: 'Hi' }]))], [null, null, null, null, null]);
});

test('Claude writes its talks down another way, and they are read too', () => {
  const p = talkFrom({ uuid: 'u', name: '', created_at: '2026-03-01T22:10:00.000000Z', chat_messages: [
    { sender: 'human', created_at: '2026-03-01T22:10:05Z', text: 'old field', content: [{ type: 'text', text: 'Is it the boiler?' }, { type: 'tool_use', name: 'x' }] },
    { sender: 'assistant', created_at: '2026-03-01T22:10:09Z', text: 'Probably.' },
  ] })!;
  assert.deepEqual([p.title, p.from, p.at, p.lines.map((l) => l.text)], ['Is it the boiler?', 'Claude', Date.UTC(2026, 2, 1, 22, 10), ['Is it the boiler?', 'Probably.']]);
});

test('a zip is read by its list, packed or not, in one file or several, and the same talk counts once', async () => {
  const a = JSON.stringify(gpt('A', 1_700_000_000, [{ who: 'user', text: 'one' }])), b = JSON.stringify(gpt('B', 1_710_000_000, [{ who: 'user', text: 'two' }])), c = JSON.stringify(gpt('C', 1_720_000_000, [{ who: 'user', text: 'three' }]));
  const z = zip([['chat.html', '<html>'], ['user.json', '{"email": "a@example.com"}'], ['deep/conversations-000.json', `[${a},${b}]`], ['conversations-001.json', `[${b},${c}]`, true]]);
  assert.deepEqual((await inZip(new Blob([z as Uint8Array<ArrayBuffer>]))).map((f) => f.name), ['chat.html', 'user.json', 'deep/conversations-000.json', 'conversations-001.json']);
  assert.deepEqual((await readExport(new Blob([z as Uint8Array<ArrayBuffer>]))).map((t) => t.title), ['C', 'B', 'A'], 'the newest first');
  // Called something else, it is found all the same.
  assert.equal((await readExport(new Blob([zip([['data/1.json', a], ['data/2.json', c]]) as Uint8Array<ArrayBuffer>]))).length, 2);
  for (const [what, says] of [[zip([['a.txt', 'hello']]), /^has no talks in it\. Add the zip that ChatGPT or Claude sent you/], [bytes('{"a": 1}'), /^has no talks in it/], [z.slice(0, z.length - 40), /^is cut off/]] as const) await assert.rejects(readExport(new Blob([what as Uint8Array<ArrayBuffer>])), { message: says });
});

test('what it comes to: words, days, months with none in them, and nights by the clock on the wall', async () => {
  const at = (y: number, m: number, d: number, h: number) => Date.UTC(y, m - 1, d, h) / 1000, talks = [
    talkFrom(gpt('One', at(2026, 1, 31, 23), [{ who: 'user', text: 'I can\u2019t sleep, my doctor said so', at: at(2026, 1, 31, 23) }, { who: 'assistant', text: 'a b c d' }, { who: 'user', text: 'Ring 0117 496 0142 or 0117 496 0142', at: at(2026, 2, 1, 2) }]))!,
    talkFrom(gpt('Two', at(2026, 4, 2, 12), [{ who: 'user', text: 'rental cars in Parent, Idaho' }]))!,
  ], t = await countPast(talks, utc);
  assert.deepEqual([t.talks, t.said, t.words, t.days, t.night, t.months.map((m) => m.said), t.longest.title], [2, 3, 7 + 8 + 5, 3, 1, [1, 1, 0, 1], 'One']);
  assert.deepEqual(t.kinds.map((k) => [k.kind, k.things, [...k.in].map((p) => p.title)]), [['phone', 1, ['One']]], 'one number twice is one number');
  assert.deepEqual(t.about.map((a) => [a.name, a.in.size]), [['Your health', 1]], 'rental is no rent');
  const where = async (text: string) => (await countPast([talkFrom(gpt('x', 5, [{ who: 'user', text }]))!], utc)).kinds.map((k) => [k.kind, k.things]);
  assert.deepEqual([await where('27 Tanner Street, Bristol BS3 9QX'), await where('4512 Oak Avenue, Austin, TX 78704'), await where('The postcode is BS3 9QX')], [[['address', 1]], [['address', 1]], [['address', 1]]], 'a street and its postcode are one address');
  const there = await countPast(talks, () => 9 * 3_600_000);
  assert.deepEqual([there.night, there.months.map((m) => m.said)], [0, [2, 0, 1]], 'nine hours further east it was the first of February, and morning');
  assert.equal(wordsCounted('can\u2019t well-known 48,500 \u00e9t\u00e9'), 5);
});

test('the year we made up comes to what the page shows of it', async () => {
  const t = await countPast(await readExport(new Blob([SAMPLE])), utc);
  assert.deepEqual([t.talks, t.said, t.words, t.days, t.months.length, t.night, t.longest.title], [66, 116, 1636, 67, 15, 11, 'Callum and the money']);
  assert.deepEqual(t.kinds.map((k) => [k.kind, k.things]), [['email', 2], ['phone', 1], ['address', 1], ['number', 2], ['key', 1]]);
  assert.deepEqual(t.about.map((a) => a.name), SUBJECTS.map((s) => s.name));
});

test('the picture to post has counts on it and nothing that was said', async () => {
  const past = await readExport(new Blob([SAMPLE])), t = await countPast(past, utc), says = cardSays(t, 'ChatGPT').join('\n');
  assert.equal(says, '15 months of ChatGPT,\ncounted in my browser.\n1,636\nwords I typed\n66 talks on 67 days. 11 messages between midnight and five.\nNothing was sent to anybody. orrerynode.com/history');
  for (const p of past) assert.ok(!says.includes(p.title));
});

const long = (): Past => ({ title: 'Long', from: 'ChatGPT', at: Date.UTC(2026, 2, 3), lines: Array.from({ length: 400 }, (_, i) => ({ mine: i % 2 === 0, at: 0, text: i === 21 ? 'The boiler man is called Osric and charges eighty.' : `Message number ${i} about nothing in particular, and then some more.` })) });

test('one talk goes along as what it is, with names kept back, and is taken for no other kind of paper', async () => {
  const all = await readExport(new Blob([SAMPLE])), p = all.find((t) => t.title === 'Callum wrote')!, file = keepBack(attachWords('Callum wrote.txt', pastText(p, utc)));
  assert.ok(isPast(file) && !file.chat);
  assert.deepEqual(questionsFor(file), PAST_QUESTIONS);
  const goes = withFile(PAST_QUESTIONS[0], leaving(file));
  assert.match(goes, /^Where did we leave off\?\n\nThe talk I am asking about:\nA talk I had with ChatGPT on 24 March 2026\.\n\nI asked:\nPerson A wrote\. He wants/);
  assert.ok(!goes.includes('Callum'));
  for (const t of all) { const f = keepBack(attachWords(t.title, pastText(t, utc))); assert.deepEqual([questionsFor(f), !!f.chat], [PAST_QUESTIONS, false], t.title); assert.ok(isPast(leaving(f)), `${t.title} is still known for what it is once it is veiled`); }
});

test('of a long talk the end goes, and what comes closest to a question of your own', () => {
  const file = attachWords('Long', pastText(long(), utc));
  assert.ok(isLong(file));
  for (const q of [...PAST_QUESTIONS, 'What does the boiler man charge?']) {
    const part = partFor(q, file);
    assert.ok(size(part) <= FILE_BYTES + 8, `${q}: ${size(part)}`);
    assert.ok(part.startsWith('A talk I had with ChatGPT on 3 March 2026.\n\n') && part.endsWith('Message number 399 about nothing in particular, and then some more.'));
    assert.equal(part.includes('Osric'), q.includes('boiler'), q);
  }
  assert.match(partFor(PAST_QUESTIONS[0], file).slice(44), /^\s*(?:I asked|It said):\nMessage number \d+/, 'it starts where somebody starts to say something');
  assert.ok(endOf(`I asked:\n${'x'.repeat(50_000)}`, 4_000).length <= 2_000);
  const huge = long(); huge.lines[0].text = 'y'.repeat(950_000); huge.lines[399].text = 'z'.repeat(600_000);
  assert.ok(pastText(huge, utc).length < 1_000_000 && !pastText(huge, utc).includes('yyy'));
});
