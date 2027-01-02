import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deflateSync, gzipSync } from 'node:zlib';
import { had, heard, known, NOT_A_RECORDING, piece, registered, sentence, state, summed, took, TOO_SHORT, type Trail } from '../../web/src/lib/heard.ts';
import { sampleHeard } from '../../web/src/lib/sampleheard.ts';

const SAID = 'My walrus Bartholomew misplaced 4417 umbrellas', T0 = Date.parse('2027-01-02T12:00:00.000Z');
type Sent = { url: string; at?: number; body?: string; encoding?: string; headers?: { name: string; value: string }[]; bodySize?: number; method?: string; sockets?: object[] };
const har = (sent: Sent[], title = 'https://chat.parley.example/') => JSON.stringify({ log: { version: '1.2', pages: [{ title }], entries: sent.map((s) => ({ startedDateTime: new Date(T0 + (s.at ?? 0)).toISOString(), request: { url: s.url, method: s.method ?? (s.body === undefined && s.bodySize === undefined ? 'GET' : 'POST'), headers: s.headers ?? [], bodySize: s.bodySize ?? (s.body?.length ?? 0), ...(s.body === undefined ? {} : { postData: { mimeType: 'x', text: s.body, ...(s.encoding ? { encoding: s.encoding } : {}) } }) }, response: { content: { text: SAID } }, ...(s.sockets ? { _webSocketMessages: s.sockets } : {}) })) } });
const of = (t: Trail, host: string) => t.hosts.find((h) => h.host === host)!;
const got = async (s: Omit<Sent, 'url'> & { url?: string }) => { const t = await heard(har([{ url: 'https://else.example/x', ...s }]), SAID), h = of(t, 'else.example'); return { ...h, state: state(h, t.words) }; };

describe('who was sent a sentence', () => {
  it('finds it in a body, in an address and in a header, however it is written', async () => {
    const json = JSON.stringify({ messages: [{ content: SAID }] });
    for (const [name, s, how] of [
      ['a body', { body: json }, 'plain'],
      ['JSON inside JSON', { body: JSON.stringify({ e: JSON.stringify({ deeper: json }) }) }, 'plain'],
      ['letters as numbers', { body: `{"q":"${[...SAID].map((c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).join('')}"}` }, 'plain'],
      ['an address', { url: `https://else.example/c?dt=${encodeURIComponent(SAID)}` }, 'plain'],
      ['an address with pluses', { url: `https://else.example/c?q=${SAID.replaceAll(' ', '+')}` }, 'plain'],
      ['a form', { body: `a=1&text=${encodeURIComponent(encodeURIComponent(SAID))}` }, 'plain'],
      ['a header', { headers: [{ name: 'X-Page', value: `title ${SAID}` }] }, 'plain'],
      ['base64', { body: `data=${Buffer.from(json).toString('base64')}` }, 'base64'],
      ['base64 in base64', { body: Buffer.from(JSON.stringify({ d: Buffer.from(json).toString('base64url') })).toString('base64') }, 'base64'],
      ['wide letters', { body: `x:${Buffer.from(SAID, 'utf16le').toString('base64')}` }, 'base64'],
      ['hexadecimal', { body: `{"h":"${Buffer.from(SAID).toString('hex')}"}` }, 'hex'],
      ['gzip in base64', { body: `{"p":"${gzipSync(json).toString('base64')}"}` }, 'packed'],
      ['zlib', { body: deflateSync(json).toString('base64'), encoding: 'base64' }, 'packed'],
      ['gzip as it is', { body: gzipSync(json).toString('latin1') }, 'packed'],
      ['capitals', { body: SAID.toUpperCase() }, 'plain'],
    ] as [string, Parameters<typeof got>[0], string][]) { const h = await got(s); assert.equal(h.state, 'all', name); assert.equal(h.got[0].how, how, name); }
  });
  it('finds it in what goes over an open line, and not in what comes back', async () => {
    const t = (T0 + 900) / 1000;
    const sent = await got({ sockets: [{ type: 'send', time: t, opcode: 1, data: `42["say","${SAID}"]` }] }); assert.deepEqual([sent.state, sent.got[0].place, sent.got[0].at], ['all', 'socket', 900]);
    assert.equal((await got({ sockets: [{ type: 'send', time: t, opcode: 2, data: gzipSync(SAID).toString('base64') }] })).state, 'all');
    assert.equal((await got({ sockets: [{ type: 'receive', time: t, opcode: 1, data: SAID }] })).state, 'none');
    assert.equal((await got({})).state, 'none', 'the answer of every request here says the sentence, and that is not sending it');
  });
  it('says when the beginning of it went before the whole did', async () => {
    const t = await heard(har([{ url: 'https://chat.parley.example/' }, { url: 'https://chat.parley.example/draft', at: 2100, body: '{"draft":"My walrus Barth"}' }, { url: 'https://chat.parley.example/draft', at: 3000, body: '{"draft":"My walrus Bartholomew mis"}' }, { url: 'https://chat.parley.example/say', at: 6400, body: SAID }]), SAID);
    assert.deepEqual(t.early, { host: 'chat.parley.example', said: 'my walrus barth', before: 4300 });
    const after = await heard(har([{ url: 'https://a.example/say', at: 100, body: SAID }, { url: 'https://a.example/title', at: 900, body: 'My walrus Bartho' }]), SAID);
    assert.equal(after.early, null, 'a piece of it after the whole is a title, and no typing');
  });
  it('doesn\u2019t call something clean that it can\u2019t read', async () => {
    const noise = Buffer.from(Array.from({ length: 900 }, (_, i) => (i * 7919 + (i >> 3) * 104729) % 251));
    assert.equal((await got({ body: `{"box":"${noise.toString('base64')}"}` })).state, 'unread');
    assert.equal((await got({ body: noise.toString('base64'), encoding: 'base64' })).state, 'unread');
    assert.equal((await got({ bodySize: 800, method: 'POST' })).state, 'unread', 'a body the browser left out of the file');
    assert.equal(summed(await heard(har([{ url: 'https://a.example/', body: '{"ok":1}' }]), SAID)).says, 'Nobody got your words');
    assert.equal((await got({ body: '{"id":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b","ok":true}' })).state, 'none', 'a number for a visit is no place for words');
  });
  it('takes no other sentence for it, and says how much there was of it', async () => {
    assert.equal((await got({ body: 'My walrus is fine. 4417 things, umbrellas too' })).state, 'none');
    const some = await got({ body: '{"title":"Bartholomew misplaced 4417"}' }); assert.equal(some.state, 'some'); assert.equal(some.got[0].chars, 'bartholomew misplaced 4417'.length);
    assert.equal(piece('nothing here', SAID.toLowerCase()), null);
  });
  it('tells the page\u2019s own addresses from the others, and names the ones many pages call', async () => {
    const t = await heard(har([{ url: 'https://chat.parley.example/' }, { url: 'https://cdn.parley.example/a.js' }, { url: 'https://o1.ingest.sentry.io/api/1/envelope/', body: '{}' }, { url: 'https://elsewhere.example/' }]), SAID);
    assert.deepEqual(t.hosts.map((h) => [h.host, h.own, h.is?.of]).sort(), [['cdn.parley.example', true, undefined], ['chat.parley.example', true, undefined], ['elsewhere.example', false, undefined], ['o1.ingest.sentry.io', false, 'Sentry']]);
    assert.equal(registered('chat.shop.co.uk'), 'shop.co.uk'); assert.equal(registered('a.b.parley.example'), 'parley.example'); assert.equal(registered('127.0.0.1'), '127.0.0.1');
    assert.equal(known('notsentry.io'), undefined); assert.equal(known('www.google-analytics.com')?.of, 'Google Analytics');
  });
  it('says which addresses were sent an email address, and never shows the whole of it', async () => {
    const h = await got({ body: '{"user":"rosalind.fenn@nightjar.example"}' }); assert.deepEqual(h.mails, ['r\u2026@n\u2026.example']);
  });
  it('asks for a recording when it is handed something else, and for a sentence long enough to be that one', async () => {
    for (const bad of ['', 'hello', '{}', '{"log":{"entries":[]}}', '[1]', '{"log":{"entries":[{"request":{"url":"data:text/plain,hi"}},null]}}']) await assert.rejects(heard(bad, SAID), { message: NOT_A_RECORDING });
    await assert.rejects(heard(har([{ url: 'https://a.example/' }]), 'hi there'), { message: TOO_SHORT });
  });
  it('makes up a sentence nobody has typed, of plain letters only', () => {
    const many = new Set(Array.from({ length: 300 }, () => sentence())); assert.ok(many.size > 280);
    for (const s of many) assert.match(s, /^[A-Z][a-z]* [a-z]+ [A-Z][a-z]+ [a-z]+ [1-9]\d{3} [a-z]+$/);
  });
  it('asks nobody: nothing in it opens a connection', async () => {
    const src = (await import('node:fs')).readFileSync(new URL('../../web/src/lib/heard.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\bfetch\(|XMLHttpRequest|WebSocket\(|sendBeacon|import\(/);
  });
});

describe('the two recordings the page shows', () => {
  it('ours is a real one, holds the sentence nowhere, and called nobody else', async () => {
    const { readFileSync } = await import('node:fs'), file = readFileSync(new URL('../../web/public/orrerynode.har', import.meta.url), 'utf8'), t = await heard(file, SAID);
    assert.equal(t.site, 'orrerynode.com'); assert.deepEqual(t.hosts.map((h) => h.host), ['orrerynode.com']); assert.ok(t.calls > 60);
    assert.deepEqual([t.hosts[0].got.length, t.hosts[0].unread, state(t.hosts[0], t.words)], [0, 1, 'unread']); assert.equal(summed(t).says, 'Your words weren\u2019t found', 'a box is in there that can\u2019t be read, ours or not'); assert.equal(t.early, null);
    assert.ok(!/walrus|umbrellas/i.test(file), 'not even in the file'); assert.match(file, /"sealed\\":\{\\"to/);
    assert.doesNotMatch(file, /serverIPAddress|[Cc]ookie|(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/, 'no internet address and no cookie is published with it');
  });
  it('the made-up one shows each of the things this can find', async () => {
    const t = await heard(sampleHeard(SAID), SAID), s = summed(t), is = (host: string) => had(of(t, host), t.words);
    assert.deepEqual(s.got.map((h) => h.host).sort(), ['chat.parley.example', 'events.tallyhouse.example', 'replay.glasscase.example']); assert.deepEqual(s.part.map((h) => h.host), ['px.brightpost.example']);
    assert.equal(s.says, '4 addresses got your words'); assert.equal(t.early?.host, 'chat.parley.example'); assert.equal(t.early?.before, 6700); assert.ok(SAID.toLowerCase().startsWith(t.early!.said));
    assert.equal(is('events.tallyhouse.example'), 'All of it, written in base64'); assert.match(is('px.brightpost.example'), /^\u201cmy walrus bartholomew .*\u201d inside the web address$/); assert.equal(is('errors.lanternwatch.example'), 'None of it'); assert.equal(is('replay.glasscase.example'), 'All of it, and 4 pieces before');
    assert.deepEqual(of(t, 'events.tallyhouse.example').mails, ['r\u2026@n\u2026.example']);
    for (const h of t.hosts) { assert.equal(h.beats.length, h.calls); assert.ok(h.host.endsWith('.example'), 'no real company stands in a made-up recording'); }
  });
  it('says how long something took in words', () => { assert.deepEqual([400, 1000, 11_879, 61_000, 130_000].map(took), ['less than a second', '1 second', '12 seconds', '1 minute', '2 minutes']); });
});

describe('the page /heard', () => {
  it('reads our own file when it is built, offers the same file, and says what it can\u2019t see', async () => {
    const { readFileSync } = await import('node:fs'), src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8'), page = src('app/heard/page.tsx'), box = src('components/HeardBox.tsx');
    assert.match(page, /join\(process\.cwd\(\), 'public\/orrerynode\.har'\)/); assert.match(page, /href="\/orrerynode\.har" download/); assert.ok(page.includes(`const SAID = '${SAID}'`)); assert.match(page, /dynamic = 'force-static'/);
    assert.match(page, /stands in no recording/); assert.match(page, /Keep the file to yourself/); assert.match(page, /doesn&apos;t call it clean/);
    assert.doesNotMatch(box, /\bfetch\(|\/api\//, 'what somebody drops goes nowhere');
    assert.match(src('app/private/page.tsx'), /href="\/heard"/);
  });
});
