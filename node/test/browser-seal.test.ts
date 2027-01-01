import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { askSite } from '../src/ask.ts';
import { costOf } from '../src/pricing.ts';
import { firstWordMs, whileItReads } from '../src/reading.ts';
import { decrypt, encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, padRequest, sealRequest, wireMessage, type SealedBox } from '../src/seal.ts';
import { fetchWithTimeout } from '../src/sse.ts';
import { Alone, askSealed, requestFitting, wordsOf, type Past } from '../../web/src/lib/asksealed.ts';
import { attach, withFile, type Attached } from '../../web/src/lib/attach.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { ORRERY_FACTS } from '../../web/src/lib/facts.ts';
import type { LiveEvent } from '../../web/src/lib/live.ts';
import { shareSealed } from '../../web/src/lib/live.ts';
import { PHOTO_OUT, PRESS_OUT, SOUND_OUT } from '../../web/src/lib/newcomers.ts';
import { COPY_OUT, readOff } from '../../web/src/lib/photo.ts';
import { dueFor, isFile, isPicture, LONGEST, passOn, OURS_CAP_UNITS, readSealed, sealable, SEALED_CAP_UNITS, whoListens, type Passer, type Tools } from '../../web/src/lib/passon.ts';
import { requestOf } from '../../web/src/lib/hear.ts';
import { BOX_CHARS, charsOf, LONG_BYTES, PHOTO_BYTES, QUESTION_BYTES, sealTo, signedByNode } from '../../web/src/lib/sealbox.ts';

// A question typed on the site is sealed in the visitor's browser to the node that answers. The site carries the box,
// pays for the answer and cannot open either. The node here is a stand-in that opens and seals with a node's own code.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const QUESTION = 'Why is my neighbour\u2019s basement a data center?', WORDS = ['Because ', 'it has ', 'a spare ', 'graphics card.'];
const PRICE = { input: 600_000, output: 2_000_000 };
const servers: Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });

type How = 'busy' | 'answers' | 'model refused' | 'in the clear' | 'goes silent' | 'stops early' | 'model down' | 'no room' | 'thinks only' | 'another key' | 'lost the channel' | 'hides its bill' | 'cannot use tools' | 'wants more behind it';
type Owes = { requestId: string; model: string; inputTokens: number; outputTokens: number; cost: bigint; owedAfter: bigint };

/** A node on this computer: signed wire key, a running total per channel, sealed frames, a bill. */
async function standIn(name: string, o: { how?: How; /** What it wants behind a question before it starts. */ need?: string; tokensIn?: number; /** Why it says the answer ended. */ finish?: string; tokensOut?: number; charge?: (listed: bigint) => bigint; price?: typeof PRICE; maxOutput?: number; context?: number; readsMs?: number; older?: boolean; words?: string[]; models?: string[] } = {}) {
  const nodeKey = Keypair.generate(), wire = { ...newEnclaveKey(), mlkem: o.older ? undefined : mlkemKey() }, address = Keypair.generate().publicKey.toBase58();
  const n = { name, address, how: o.how ?? 'answers' as How, need: o.need, owed: 0n, paid: 0n, open: [] as Owes[], asked: [] as Record<string, unknown>[], raw: [] as string[], keysRead: 0, looks: 0, channels: new Set<string>() };
  const price = o.price ?? PRICE;
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const json = (status: number, v: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
    const url = new URL(req.url!, 'http://node');
    if (url.pathname === '/v1/wire') { n.keysRead += 1; return json(200, { key: hex(wire.publicKey), sig: hex(signerOf(nodeKey)(wireMessage(wire.publicKey))), ...(wire.mlkem ? { mlkem: wire.mlkem.ek.toString('base64'), mlkemSig: hex(signerOf(nodeKey)(mlkemMessage(wire.publicKey, wire.mlkem.ek))) } : {}) }); }
    if (url.pathname === '/health') { n.looks += 1; return json(200, { ok: true }); }
    if (url.pathname === '/orrery/channel') return n.how === 'hides its bill' ? json(500, {}) : json(200, { voucher: null, paid: String(n.paid), owed: String(n.owed) });
    if (url.pathname === '/orrery/voucher') { n.paid = BigInt((JSON.parse(body) as { voucher: string }).voucher); n.open = n.open.filter((u) => u.owedAfter > n.paid); return json(200, {}); }
    n.raw.push(body);
    const channel = String(req.headers['x-orrery-channel']);
    if (n.how === 'another key') return json(409, { error: { code: 'wire_key', message: 'another key' } });
    let opened: { plaintext: Buffer; key: Buffer };
    try { opened = openRequest(wire, JSON.parse(body) as SealedBox); } catch { return json(409, { error: { code: 'wire_key', message: 'another key' } }); }
    if (n.how === 'lost the channel' && !channel.endsWith('2')) return json(404, { error: { code: 'unknown_channel', message: 'gone' } });
    n.channels.add(channel);
    if (req.headers['x-orrery-voucher']) n.paid = BigInt(String(req.headers['x-orrery-voucher']));
    n.open = n.open.filter((u) => u.owedAfter > n.paid);
    if (n.paid < n.owed) return json(402, { error: { code: 'payment_required', message: 'not paid', unpaid: n.open.map((u) => ({ ...u, cost: String(u.cost), owedAfter: String(u.owedAfter) })) } });
    if (n.how === 'wants more behind it') { if (!n.need) n.how = 'answers'; return json(402, { error: { code: 'channel_exhausted', message: 'not enough deposit left for this request', owed: String(n.owed), ...(n.need ? { need: n.need } : {}) } }); }
    if (n.how === 'cannot use tools') return json(502, { error: { code: 'tools_not_supported', message: 'this model cannot use tools on this node' } });
    if (n.how === 'busy') return json(503, { error: { code: 'busy', message: 'the model server is busy' } });
    if (n.how === 'model refused') return json(502, { error: { code: 'upstream_error', message: 'upstream answered 500' } });
    if (n.how === 'no room') return json(400, { error: { code: 'context_length_exceeded', message: 'the model server refused the prompt as longer than it serves' } });
    if (n.how === 'model down') return json(502, { error: { code: 'upstream', message: 'the model server is off' } });
    const asked = JSON.parse(opened.plaintext.toString('utf8')) as Record<string, unknown>;
    n.asked.push(asked);
    // One that reads for a minute does not keep the tests waiting for it once they are done.
    if (o.readsMs) await new Promise((go) => setTimeout(go, o.readsMs).unref());
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const box = (v: unknown) => encrypt(opened.key, padFrame(JSON.stringify(v))).toString('base64');
    const words = n.how === 'thinks only' ? [] : o.words ?? WORDS;
    if (n.how === 'in the clear') return res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Hello' } }] })}\n\ndata: [DONE]\n\n`);
    // One frame carries one chunk, the next a list of them, the way a node with an even beat sends them; one is cut in two.
    res.write(`data: ${box({ choices: [{ delta: { role: 'assistant', content: words[0] ?? '' } }] })}\n\n`);
    if (n.how === 'goes silent') return;
    if (n.how === 'stops early') return res.end();
    const rest = `data: ${box([...words.slice(1).map((content) => ({ choices: [{ delta: { content } }] })), ...(o.finish ? [{ choices: [{ delta: {}, finish_reason: o.finish }] }] : [])])}\n\n`;
    res.write(rest.slice(0, 40));
    await new Promise((go) => setTimeout(go, 5));
    res.write(rest.slice(40));
    const inputTokens = o.tokensIn ?? 671, outputTokens = o.tokensOut ?? 27, listed = costOf(price, inputTokens, outputTokens), cost = o.charge?.(listed) ?? listed;
    n.owed += cost;
    if (cost > 0n) n.open.push({ requestId: `r${n.asked.length}`, model: String(asked.model), inputTokens, outputTokens, cost, owedAfter: n.owed });
    res.end(`event: orrery\ndata: ${box({ inputTokens, outputTokens, cost: String(cost) })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  servers.push(server);
  const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const entry = { address, wire: new Uint8Array(wire.publicKey), account: { registeredAt: BigInt(Math.floor(Date.now() / 1000) - 86_400), endpoint, nodeKey: { toBytes: () => nodeKey.publicKey.toBytes() } }, manifest: { name, models: (o.models ?? ['muse']).map((id) => ({ id, price, maxOutput: o.maxOutput ?? 2048, ...(o.context ? { context: o.context } : {}) })) } };
  return Object.assign(n, { entry, wireKey: wire, nodeKey, off: () => { server.closeAllConnections(); server.close(); } });
}
type StandIn = Awaited<ReturnType<typeof standIn>>;

/** The site: its router's books, everything it logged, and everything it sent anyone. */
function site(nodes: StandIn[], team: string[] = [], silentMs = 300, turnedAway?: (address: string, model: string) => void) {
  const map = new Map<string, { channel: string; cumulative: bigint; voucher: string | null; deposit: bigint }>(), logged: string[] = [], sent: string[] = [], told: LiveEvent[] = [];
  const marks: string[] = [], waits: number[] = [], needs: bigint[] = [];
  let opened = 0, lane: Promise<unknown> = Promise.resolve();
  const d: Passer = {
    router: { trips: [], inLane: (a, fn) => { const go = () => fn(a), p = lane.then(go, go); lane = p.catch(() => undefined); return p; }, stats: { ok: (a) => void marks.push(`ok ${a}`), fail: (a) => void marks.push(`fail ${a}`) } },
    channels: {
      ensure: async (a, need) => { needs.push(need); if (!map.has(a)) map.set(a, { channel: `channel${++opened}`, cumulative: 0n, voucher: null, deposit: 200_000n }); return map.get(a)!; },
      forget: (a) => void map.delete(a),
      settle: (a, r) => { const c = map.get(a)!; c.cumulative += r.cost; c.voucher = String(c.cumulative); return c.voucher; },
      todaySpent: () => [...map.values()].reduce((x, c) => x + c.cumulative, 0n),
    },
    registry: { usable: () => nodes.map((n) => n.entry), entries: new Map(nodes.map((n) => [n.address, n.entry])), noteRequest: (a, ok) => void marks.push(`${ok ? 'heard' : 'missed'} ${a}`), refreshWire: async () => {} },
  };
  const tools: Tools = {
    sealRequest: (key, text, tag) => sealRequest(Buffer.from(key), Buffer.from(text), tag), padRequest: (text) => padRequest(Buffer.from(text)), costOf: costOf as unknown as Tools['costOf'],
    firstWordMs, whileItReads: (ask, w) => (waits.push(w.mostMs), whileItReads(ask, { ...w, firstMs: 60, everyMs: 40 })),
    fetchNode: (url, init) => { sent.push(`${url} ${JSON.stringify(init?.headers ?? {})} ${String(init?.body ?? '')}`); return fetchWithTimeout(url, init); },
    log: (l) => void logged.push(l),
  };
  const seen: string[] = [], outcomes: string[] = [];
  /** What the page's fetch reaches: the route's two branches, without its limits. */
  const get = async (_url: string, init: { body: string }): Promise<Response> => {
    seen.push(init.body);
    const body = JSON.parse(init.body) as { to?: string | null; node?: string; not?: string[]; bytes?: number; sealed?: unknown; more?: unknown };
    if ('to' in body) return Response.json({ nodes: await sealable(d, tools, body.to ?? null, { team, models: ['muse'], nowMs: Date.now(), coolingUntil: () => 0, ...(body.node ? { only: body.node } : {}), not: body.not, ...(body.bytes ? { bytes: body.bytes } : {}) }), longest: LONGEST });
    const s = readSealed(body.sealed);
    if (!s) return Response.json({ error: 'That is not a sealed question.' }, { status: 400 });
    return new Response(new ReadableStream<Uint8Array>({
      async start(out) {
        outcomes.push(await passOn(d, tools, s, (e) => { told.push(e); out.enqueue(new TextEncoder().encode(`${JSON.stringify(e)}\n`)); }, { team, silentMs, more: body.more === true, turnedAway }));
        out.close();
      },
    }));
  };
  return { d, tools, map, logged, sent, told, seen, marks, waits, needs, outcomes, get };
}
const ask = async (s: ReturnType<typeof site>, q = QUESTION, model: string | null = null, past?: Past, file?: Attached, not?: string[]) => {
  const events: LiveEvent[] = [];
  const error = await askSealed(q, model, (e) => void events.push(e), s.get, past, file, not).then(() => null, (e: Error) => e.message);
  // The page starts over when it asks another node, and so does this.
  let text = '';
  for (const e of events) if (e.t === 'asking') text = ''; else if (e.t === 'text') text += e.d;
  return { events, error, text, paid: events.find((e) => e.t === 'paid') };
};

describe('a box sealed in a browser', () => {
  it('opens with the node\u2019s own code, holds what was asked, and is as long whatever was asked', async () => {
    const node = newEnclaveKey(), nodeKey = Keypair.generate();
    const to = { key: hex(node.publicKey), sig: hex(signerOf(nodeKey)(wireMessage(node.publicKey))), node: hex(nodeKey.publicKey.toBytes()) };
    const lengths = new Set<number>();
    for (const q of ['?', QUESTION, '\u{1F511}'.repeat(200), '"'.repeat(400), '\ud55c'.repeat(400)]) {
      const request = { model: 'muse', stream: true, max_tokens: PRESS_OUT, messages: [{ role: 'system', content: ORRERY_FACTS }, { role: 'user', content: q }] };
      const s = await sealTo(to, request);
      lengths.add(s.box.length);
      const opened = openRequest(node, s);
      assert.equal(opened.plaintext.length, QUESTION_BYTES);
      assert.deepEqual(JSON.parse(opened.plaintext.toString('utf8')), request);
      assert.equal(await s.open(encrypt(opened.key, padFrame('{"a":1}')).toString('base64')).then((t) => t.trim()), '{"a":1}');
      const bent = encrypt(opened.key, Buffer.from('words'));
      bent[14] ^= 1;
      await assert.rejects(s.open(bent.toString('base64')));
    }
    assert.deepEqual([...lengths], [BOX_CHARS]);
    const [a, b] = [await sealTo(to, { q: 1 }), await sealTo(to, { q: 1 })];
    assert.notEqual(a.epk, b.epk, 'a new key for every question');
    assert.notEqual(a.box, b.box);
    await assert.rejects(sealTo(to, { q: 'x'.repeat(QUESTION_BYTES) }), /too long/);
  });

  it('is not made for a key its node did not sign', async () => {
    const mine = newEnclaveKey(), nodeKey = Keypair.generate(), other = Keypair.generate();
    const good = { key: hex(mine.publicKey), sig: hex(signerOf(nodeKey)(wireMessage(mine.publicKey))), node: hex(nodeKey.publicKey.toBytes()) };
    assert.equal(signedByNode(good), true);
    for (const bad of [{ ...good, node: hex(other.publicKey.toBytes()) }, { ...good, key: hex(newEnclaveKey().publicKey) }, { ...good, sig: hex(signerOf(nodeKey)(mine.publicKey)) }, { ...good, sig: '' }, { ...good, key: good.key.slice(2) }, { ...good, node: 'zz' }]) {
      assert.equal(signedByNode(bad), false);
      await assert.rejects(sealTo(bad, {}), /not signed by the node/);
    }
  });

  it('is taken by the site at its three sizes only, a question, a question with a file and a photo', () => {
    const of = (bytes: number) => ({ to: 'node', model: 'muse', epk: Buffer.alloc(32, 1).toString('base64'), box: Buffer.alloc(bytes + 28, 7).toString('base64') });
    const ok = of(QUESTION_BYTES), file = of(LONGEST.question), photo = of(PHOTO_BYTES);
    assert.deepEqual(readSealed({ ...ok, prompt: 'read me' }), ok, 'and nothing beside it is kept');
    const kem = Buffer.alloc(1088, 5).toString('base64');
    assert.deepEqual(readSealed({ ...ok, kem }), { ...ok, kem }, 'with what was sent to the second key');
    for (const bad of ['', null, 5, kem.slice(4), `${kem}AAAA`, `!${kem.slice(1)}`]) assert.equal(readSealed({ ...ok, kem: bad }), null);
    assert.deepEqual([readSealed(file), isFile(file), isFile(ok), file.box.length], [file, true, false, charsOf(16_384)]);
    assert.deepEqual([readSealed(photo), isFile(photo), isPicture(photo), isPicture(file), photo.box.length], [photo, true, true, false, charsOf(524_288)]);
    for (const bytes of [1_024, 8_192, 16_383 + 3, 65_536, 262_144, 524_291]) assert.equal(readSealed(of(bytes)), null, `${bytes} bytes`);
    for (const bad of [null, 'x', {}, { ...ok, box: ok.box.slice(4) }, { ...ok, box: `${ok.box}AAAA` }, { ...ok, box: `${ok.box.slice(1)}!` }, { ...ok, epk: 'AAAA' }, { ...ok, to: 4 }, { ...ok, model: undefined }]) assert.equal(readSealed(bad), null);
  });

  it('comes back as a chunk or a list of them', () => {
    const c = (content?: string | null) => ({ choices: [{ delta: { content } }] });
    assert.equal(wordsOf(JSON.stringify(c('Hi'))), 'Hi');
    assert.equal(wordsOf(JSON.stringify([c('Hi'), c(null), c(' there'), { choices: [] }, {}])), 'Hi there');
  });
});

describe('a sealed question on the site', () => {
  it('is answered, paid for at the listed price, and never seen by the site', async () => {
    const node = await standIn('Basement'), s = site([node]);
    const r = await ask(s);
    assert.equal(r.error, null);
    assert.equal(r.text, WORDS.join(''));
    assert.deepEqual(r.events.filter((e) => e.t !== 'text').map((e) => e.t), ['asking', 'reading', 'node', 'paid']);
    assert.deepEqual((node.asked[0].messages as { content: string }[])[1], { role: 'user', content: QUESTION });
    assert.equal(node.asked[0].max_tokens, PRESS_OUT);
    const listed = costOf(PRICE, 671, 27);
    assert.equal(node.owed, listed);
    assert.equal(s.map.get(node.address)!.cumulative, listed);
    assert.ok(r.paid?.t === 'paid' && r.paid.cost === '0.000457' && r.paid.sealed === 'browser' && r.paid.outside && r.paid.card === null);
    assert.deepEqual(s.marks, [`ok ${node.address}`, `heard ${node.address}`]);
    assert.equal(s.d.router.trips.length, 1);
    // The node is told how it is paid and how to answer, never who asked: these are all the headers there are.
    const headers = new Set(s.sent.flatMap((x) => Object.keys(JSON.parse(x.slice(x.indexOf(' ') + 1, x.indexOf('}') + 1)) as object)));
    assert.deepEqual([...headers].filter((h) => !['content-type', 'x-orrery-channel', 'x-orrery-voucher', 'x-orrery-frame-ms'].includes(h)), []);
    // Everything that passed through the site or stayed there.
    const site_ = [...s.seen, ...s.sent, ...s.logged, JSON.stringify(s.told), JSON.stringify(s.d.router.trips)].join('\n');
    for (const secret of [QUESTION, 'basement', 'neighbour', ...WORDS.map((w) => w.trim()), 'Answer plainly']) assert.equal(site_.includes(secret), false, secret);
    assert.ok(s.told.filter((e) => e.t === 'box').length === 2 && !s.told.some((e) => e.t === 'text'));
  });
  it('goes sealed to both keys of a node, and to the one an older node has', async () => {
    for (const older of [false, true]) {
      const node = await standIn('Basement', { older }), s = site([node]), r = await ask(s);
      assert.deepEqual([r.error, r.text], [null, WORDS.join('')]);
      assert.deepEqual(r.events.flatMap((e) => (e.t === 'reading' ? [e.both] : [])), [!older], 'and the page is told which it was');
      const asked = node.raw.map((b) => JSON.parse(b) as SealedBox);
      assert.deepEqual(asked.filter((b) => b.kem).length, older ? 0 : 1, 'the question; what the site asks about the bill holds nothing of it');
    }
  });

  it('settles as it goes: ten in a row, and an answer left open before them is signed for first', async () => {
    const node = await standIn('Basement'), s = site([node]);
    node.owed = 500n;
    node.open.push({ requestId: 'old', model: 'muse', inputTokens: 500, outputTokens: 100, cost: 500n, owedAfter: 500n });
    for (let i = 0; i < 10; i++) assert.equal((await ask(s)).text, WORDS.join(''));
    assert.equal(node.owed, 500n + 10n * costOf(PRICE, 671, 27));
    assert.equal(s.map.get(node.address)!.cumulative, node.owed);
    assert.equal(node.asked.length, 10, 'no question was asked twice');
  });

  it('says which model a node\u2019s model server turned away, and says it for nothing else', async () => {
    const said: string[] = [], hear = (address: string, model: string) => void said.push(`${address} ${model}`);
    const off = await standIn('Off', { how: 'model refused' }), up = await standIn('Up');
    const s = site([off, up], [up.address], 300, hear), r = await ask(s);
    assert.equal(r.error, null);
    assert.deepEqual([s.outcomes, said], [['refused', 'answered'], [`${off.address} muse`]]);
    assert.deepEqual(s.marks.filter((m) => m.endsWith(off.address)), [], 'nothing is held against the node');
    for (const how of ['model down', 'another key', 'in the clear', 'goes silent'] as const) await ask(site([await standIn('Other', { how })], [], 60, hear));
    assert.equal(said.length, 1);
    const full = await standIn('Full', { how: 'no room' });
    await ask(site([full], [], 60, hear));
    assert.deepEqual(said.slice(1), [`${full.address} muse`], 'one that is too long for it counts too');
  });

  it('is sealed again to the next node when one does not take it, and a refusal is not held against the node', async () => {
    const down = await standIn('Down', { how: 'model down' }), up = await standIn('Up');
    down.entry.account.registeredAt += 100n;
    const s = site([down, up]);
    const r = await ask(s);
    assert.equal(r.error, null);
    assert.equal(r.text, WORDS.join(''));
    assert.deepEqual(r.events.flatMap((e) => (e.t === 'asking' ? [e.name] : [])), ['Down', 'Up']);
    assert.deepEqual(s.outcomes, ['refused', 'answered']);
    assert.ok(!s.marks.some((m) => m.includes(down.address)));
    assert.ok(s.logged.some((l) => l.includes('Down turned a sealed question away (upstream)')));
    const boxes = s.seen.map((b) => (JSON.parse(b) as { sealed?: { box: string; epk: string } }).sealed).filter((x) => !!x);
    assert.equal(boxes.length, 2);
    assert.notEqual(boxes[0].epk, boxes[1].epk);
    assert.throws(() => openRequest(up.wireKey, boxes[0]), 'the first box opens for the first node only');
  });

  it('is told the visitor when nobody answers, in words, and a node that breaks off is noted', async () => {
    for (const [how, outcome, says] of [['in the clear', 'missed', /did not answer/], ['goes silent', 'missed', /broke off/], ['stops early', 'missed', /broke off/], ['another key', 'refused', /did not take/], ['busy', 'refused', /^Only is too busy for muse right now\.$/], ['thinks only', 'answered', /whole budget thinking/]] as const) {
      const node = await standIn('Only', { how }), s = site([node]);
      const r = await ask(s);
      assert.match(r.error ?? '', says, how);
      assert.deepEqual(s.outcomes, [outcome], how);
      assert.equal(s.marks.includes(`fail ${node.address}`), outcome === 'missed', how);
      if (how === 'in the clear') assert.ok(!JSON.stringify(s.told).includes('Hello'), 'words in the clear are not handed on');
    }
    const gone = await standIn('Gone'), s = site([gone]);
    gone.off();
    assert.match((await ask(s)).error ?? '', /No node that takes a sealed question is up/);
  });

  it('goes on over a fresh channel when the node let the old one go', async () => {
    const node = await standIn('Basement', { how: 'lost the channel' }), s = site([node]);
    const r = await ask(s);
    assert.equal(r.text, WORDS.join(''));
    assert.deepEqual([...node.channels], ['channel2']);
  });

  it('shows an answer whose bill could not be read, says so, and signs for it before the next one', async () => {
    const node = await standIn('Basement', { how: 'hides its bill' }), s = site([node]);
    const r = await ask(s);
    assert.equal(r.text, WORDS.join(''));
    assert.ok(r.paid?.t === 'paid' && r.paid.cost === null);
    assert.equal(s.map.get(node.address)!.cumulative, 0n);
    const kept = () => (s.d.router.trips as { inputTokens: number; outputTokens: number; cost: string }[]).map((t) => [t.inputTokens, t.outputTokens, t.cost]), one = `0.${String(costOf(PRICE, 671, 27)).padStart(6, '0')}`;
    assert.deepEqual(kept(), [[0, 0, '0.000000']]);
    node.how = 'answers';
    assert.ok((await ask(s)).paid);
    assert.equal(s.map.get(node.address)!.cumulative, node.owed);
    assert.equal(node.asked.length, 2);
    // What was written down for the first answer without its bill has its numbers now, and the second has its own.
    assert.deepEqual(kept(), [[671, 27, one], [671, 27, one]]);
    assert.match(src('app/api/try/route.ts'), /trips\.filter\(\(t\) => t\.outputTokens > 0\)\.slice\(-12\)/, 'until then it is not in the list of last answers');
  });
});

describe('what the site signs for a question it cannot read', () => {
  it('is the listed price when a node asks for more, and nothing when a node asks for nothing', async () => {
    const greedy = await standIn('Greedy', { charge: (c) => c * 9n }), s = site([greedy]);
    assert.equal((await ask(s)).text, WORDS.join(''));
    assert.equal(s.map.get(greedy.address)!.cumulative, costOf(PRICE, 671, 27));
    const free = await standIn('Free', { charge: () => 0n }), f = site([free]);
    const r = await ask(f);
    assert.ok(r.paid?.t === 'paid' && r.paid.cost === '0.000000');
    assert.equal(f.map.get(free.address)!.cumulative, 0n);
  });

  it('stays under a cent an answer, and an answer past what the page asks for is told apart', async () => {
    const node = await standIn('Long', { tokensOut: 9_000, maxOutput: 100_000 }), s = site([node]);
    assert.equal((await ask(s)).text, WORDS.join(''));
    assert.deepEqual(s.outcomes, ['over']);
    assert.ok(node.owed > SEALED_CAP_UNITS);
    assert.equal(s.map.get(node.address)!.cumulative, SEALED_CAP_UNITS);
    // What is still open is signed for on the next try, never more than is owed.
    await ask(s);
    assert.ok(s.map.get(node.address)!.cumulative <= node.owed);
  });

  it('may come to two cents for its own node, which also has the largest models, and to no more', async () => {
    const dear = { input: 1_800_000, output: 9_000_000 }, ours = await standIn('Ours', { price: dear, tokensOut: 9_000, maxOutput: 16_384 }), theirs = await standIn('Theirs', { price: dear }), s = site([ours, theirs], [ours.address]);
    assert.equal((await ask(s, QUESTION, 'muse')).text, WORDS.join(''));
    assert.equal(theirs.asked.length + theirs.keysRead, 0, 'at that price nobody else is asked');
    assert.ok(ours.owed > OURS_CAP_UNITS);
    assert.equal(s.map.get(ours.address)!.cumulative, OURS_CAP_UNITS);
    const fair = await standIn('Fair', { price: dear, tokensOut: 1_000, maxOutput: 16_384 }), f = site([fair], [fair.address]);
    assert.equal((await ask(f, QUESTION, 'muse')).error, null);
    assert.equal(f.map.get(fair.address)!.cumulative, costOf(dear, 671, 1_000), 'an ordinary answer is paid in full');
    assert.ok(costOf(dear, 671, 1_000) > SEALED_CAP_UNITS / 2n);
  });

  it('stops at the day\u2019s fifty cents', async () => {
    const node = await standIn('Basement'), s = site([node]);
    s.map.set('elsewhere', { channel: 'c', cumulative: 499_000n, voucher: null, deposit: 0n });
    assert.match((await ask(s)).error ?? '', /spent its \$0\.50/);
    assert.equal(node.asked.length, 0);
  });

  it('pays from the purse it is handed, and asks that one what is left', async () => {
    const node = await standIn('Basement'), s = site([node]), paid: bigint[] = [];
    s.map.set('elsewhere', { channel: 'c', cumulative: 499_000n, voucher: null, deposit: 0n });
    await ask(s);
    const sealed = readSealed((JSON.parse(s.seen.at(-1)!) as { sealed: unknown }).sealed)!, purse = { spent: () => paid.reduce((x, c) => x + c, 0n), cap: 50_000n, over: 'That purse is empty.', paid: (c: bigint) => void paid.push(c) };
    assert.equal(await passOn(s.d, s.tools, sealed, () => undefined, { team: [], purse }), 'answered');
    assert.deepEqual(paid, [s.map.get(node.address)!.cumulative], 'what was signed to the node is what the purse was told');
    const events: LiveEvent[] = [];
    assert.equal(await passOn(s.d, s.tools, sealed, (e) => void events.push(e), { team: [], purse: { ...purse, cap: paid[0] } }), 'refused');
    assert.deepEqual(events, [{ t: 'error', error: 'That purse is empty.' }]);
    assert.equal(node.asked.length, 1);
  });
});

describe('the nodes a question can be sealed to', () => {
  const o = { models: ['muse'], nowMs: Date.now(), coolingUntil: () => 0 };
  it('are the ones other people run first, asked for their key right then', async () => {
    const ours = await standIn('Ours'), theirs = await standIn('Theirs'), off = await standIn('Off'), old = await standIn('Old');
    off.off();
    const s = site([ours, off, { ...old, entry: { ...old.entry, wire: null as never } }, theirs], [ours.address]);
    for (const model of [null, 'muse']) assert.deepEqual((await sealable(s.d, s.tools, model, { ...o, team: [ours.address] })).map((n) => [n.name, n.outside]), [['Theirs', true], ['Ours', false]]);
    assert.ok(theirs.keysRead > 0);
    assert.equal(old.keysRead, 0);
    assert.deepEqual(await sealable(s.d, s.tools, 'nothing', { ...o, team: [] }), []);
    assert.deepEqual((await sealable(s.d, s.tools, null, { ...o, team: [ours.address], coolingUntil: (a) => (a === theirs.address ? Date.now() + 60_000 : 0) })).map((n) => n.name), ['Ours']);
  });

  it('are asked in turn when several serve the same model, and the one whose turn it is can be made ready before', async () => {
    const attic = await standIn('Attic'), cellar = await standIn('Cellar'), ours = await standIn('Ours'), s = site([ours, attic, cellar], [ours.address]), all = { ...o, team: [ours.address] };
    const names = async () => (await sealable(s.d, s.tools, 'muse', all)).map((n) => n.name), next = (not: string[] = [], model: string | null = 'muse') => dueFor(s.d, model, { ...all, not })?.name ?? null;
    s.d.router.trips.push({ at: Date.now(), provider: attic.address, model: 'muse', ttftMs: 1_200 });
    assert.deepEqual([await names(), next()], [['Cellar', 'Attic', 'Ours'], 'Cellar']);
    s.d.router.trips.push(...[1, 2].map(() => ({ at: Date.now(), provider: cellar.address, model: 'muse', ttftMs: 1_200 })));
    assert.deepEqual([await names(), next()], [['Attic', 'Cellar', 'Ours'], 'Attic'], 'the first on the list is the one to have ready');
    s.d.router.trips.push({ at: Date.now(), provider: attic.address, model: 'muse', ttftMs: 9_000, woke: true });
    assert.equal(next(), 'Attic', 'being made ready is not a turn');
    assert.deepEqual([next([attic.address]), next([attic.address], null), next([attic.address, cellar.address]), next([], 'nothing')], ['Cellar', 'Cellar', null, null], 'our own node keeps its models ready, so there is nobody to wake');
    assert.deepEqual(dueFor(s.d, null, all), { address: attic.address, model: 'muse', name: 'Attic' });
    const keys = attic.keysRead + cellar.keysRead;
    next();
    assert.equal(attic.keysRead + cellar.keysRead, keys, 'and nobody is asked for a key to find that out');
  });

  it('says on the list which model cannot use tools, learns it from a refusal, and holds nothing against the node', async () => {
    const porch = await standIn('Porch', { how: 'cannot use tools' }), attic = await standIn('Attic'), s = site([porch, attic]), o = { models: ['muse'], nowMs: Date.now(), coolingUntil: () => 0, team: [] };
    const said = async () => Object.fromEntries((await sealable(s.d, s.tools, 'muse', o)).map((n) => [n.name, n.tools]));
    assert.deepEqual(await said(), { Porch: undefined, Attic: undefined });
    const to = (await sealable(s.d, s.tools, 'muse', o)).find((n) => n.name === 'Porch')!, box = await sealTo(to, { model: 'muse', stream: true, messages: [{ role: 'user', content: 'hi' }], tools: [{ type: 'function' }] }), told: LiveEvent[] = [];
    assert.equal(await passOn(s.d, s.tools, { to: porch.address, model: 'muse', epk: box.epk, kem: box.kem, box: box.box }, (e) => void told.push(e), { team: [] }), 'refused');
    // On a busy computer it may be said before that that the node is still reading.
    assert.deepEqual(told.filter((e) => e.t !== 'reading'), [{ t: 'error', error: 'muse cannot use tools on Porch.', went: true }]);
    assert.deepEqual(await said(), { Porch: false, Attic: undefined });
    assert.deepEqual([s.marks, s.d.channels.todaySpent()], [[], 0n]);
  });
});

describe('a question with a file in it', () => {
  const FILE = Array.from({ length: 180 }, (_, i) => `Clause ${i + 1}. The tenant of the lighthouse keeps the lamp lit until dawn.`).join('\n');
  const asking = `${FILE}\n\nWho keeps the lamp lit?`;
  /** Asks the way a terminal, a program and an agent do (node/src/ask.ts), with the listing's own key. */
  const send = async (s: ReturnType<typeof site>, nodes: StandIn[], question = asking) => {
    const said: string[] = [];
    const r = await askSite({ site: new URL('https://site.example'), get: s.get, listedKey: async (a) => nodes.find((n) => n.address === a)!.nodeKey.publicKey.toBytes(), question, on: (e) => void said.push(e.t) }).then((x) => ({ ...x, error: '' }), (e: Error) => ({ answer: '', error: e.message, node: null, cost: null }));
    return { ...r, said };
  };

  it('goes to the node whole in the larger box, is paid for, and is nowhere in what the site held', async () => {
    const node = await standIn('Basement', { context: 32_768 }), s = site([node]);
    const r = await send(s, [node]);
    assert.equal(r.error, '');
    assert.equal(r.answer, WORDS.join(''));
    assert.ok((node.asked[0].messages as { content: string }[]).at(-1)!.content.includes(FILE), 'the node read every clause');
    const boxes = s.seen.flatMap((b) => { const x = (JSON.parse(b) as { sealed?: { box: string } }).sealed; return x ? [x.box.length] : []; });
    assert.deepEqual(boxes, [charsOf(16_384)]);
    assert.equal(s.map.get(node.address)!.cumulative, costOf(PRICE, 671, 27));
    const held = [...s.seen, ...s.sent, ...s.logged, JSON.stringify(s.told)].join('\n');
    for (const secret of ['lighthouse', 'Clause 1', 'the lamp', 'graphics']) assert.equal(held.includes(secret), false, secret);
  });

  it('is asked from the page the same way: the file is sealed in the visitor\u2019s browser, and so is every question after it', async () => {
    const small = await standIn('Small', { context: 4_096 }), node = await standIn('Basement', { context: 32_768 }), s = site([small, node]), file = await attach('lease.txt', Buffer.from(FILE.slice(0, 11_000)));
    const r = await ask(s, 'Who keeps the lamp lit?', null, undefined, file), next = await ask(s, 'And until when?', 'muse', { node: node.address, turns: [{ q: 'Who keeps the lamp lit?', a: r.text, file }] });
    assert.deepEqual([r.error, r.text, next.error], [null, WORDS.join(''), null]);
    const read = node.asked.map((a) => (a.messages as { role: string; content: string }[]).slice(1).map((m) => m.content));
    assert.deepEqual(read, [[withFile('Who keeps the lamp lit?', file)], [withFile('Who keeps the lamp lit?', file), r.text, 'And until when?']]);
    assert.deepEqual(JSON.parse(s.seen[0]), { to: null, bytes: 16_384 }, 'the site is told that there is a file, and not its name');
    const boxes = s.seen.flatMap((b) => { const x = (JSON.parse(b) as { sealed?: { box: string } }).sealed; return x ? [x.box.length] : []; });
    assert.deepEqual(boxes, [charsOf(16_384), charsOf(16_384)]);
    assert.equal(small.raw.length, 0, 'a model with no room for all of it is not asked');
    const held = [...s.seen, ...s.sent, ...s.logged, JSON.stringify(s.told)].join('\n');
    for (const secret of ['lighthouse', 'lease.txt', 'Clause 1', 'the lamp', 'until when']) assert.equal(held.includes(secret), false, secret);
  });

  it('keeps the names and numbers in it on this side of the seal, and the answer has them back', async () => {
    const said = ['**Per', 'son A** owes $8,000 to Com', 'pany A. Write to Person', ' B at [em', 'ail 1]', ', as Person'], node = await standIn('Basement', { context: 32_768, words: said }), s = site([node]);
    const file = keepBack(await attach('Priya Raman offer.txt', Buffer.from('Between Kestrel Labs Inc. and PRIYA RAMAN. A bonus of $8,000 is repaid if Raman leaves. Notice goes to Grace Holloway, grace@kestrel.example.')));
    const r = await ask(s, 'What does Priya owe?', null, undefined, file);
    assert.deepEqual([r.error, r.text], [null, '**Priya Raman** owes $8,000 to Kestrel Labs Inc. Write to Grace Holloway at grace@kestrel.example, as Person']);
    const next = await ask(s, 'And Kestrel?', 'muse', { node: node.address, turns: [{ q: 'What does Priya owe?', a: r.text, file }] });
    assert.equal(next.error, null);
    const read = node.asked.map((a) => (a.messages as { content: string }[]).map((m) => m.content));
    assert.equal(read[0][1], 'What does Person A owe?\n\nThe file I am reading:\nBetween Company A and Person A. A bonus of $8,000 is repaid if Person A leaves. Notice goes to Person B, [email 1].');
    assert.match(read[0][0], /stand-ins such as Company A put in their place/);
    assert.deepEqual(read[1].slice(1), [read[0][1], '**Person A** owes $8,000 to Company A Write to Person B at [email 1], as Person', 'And Company A?'], 'what was said before goes back as it came');
    for (const secret of ['Priya', 'PRIYA', 'Raman', 'Kestrel', 'Holloway', 'grace@']) assert.equal(JSON.stringify([read, s.seen, s.sent, s.logged, s.told]).includes(secret), false, secret);
  });

  it('is not cut to fit a model with less room, not even by the page', async () => {
    const small = await standIn('Small', { context: 4_096 }), s = site([small]);
    const r = await ask(s, 'And until when?', 'muse', { node: small.address, turns: [{ q: 'Who?', a: 'The tenant.', file: await attach('lease.txt', Buffer.from(FILE.slice(0, 11_000))) }] });
    assert.match(r.error ?? '', /^Small has no room for all of it\. A follow-up goes to no other computer/);
    assert.equal(small.raw.length, 0);
  });

  it('waits while the node reads, looks whether it is still there, and lets go of one that is not', async () => {
    const slow = await standIn('Slow', { context: 32_768, readsMs: 260 }), s = site([slow]);
    const r = await send(s, [slow]);
    assert.equal(r.answer, WORDS.join(''), r.error);
    assert.ok(slow.looks >= 2 && s.told.filter((e) => e.t === 'reading').length === slow.looks, `${slow.looks} looks`);
    assert.equal(s.told.findIndex((e) => e.t === 'node') > s.told.findIndex((e) => e.t === 'reading'), true);
    const gone = await standIn('Gone', { context: 32_768, readsMs: 60_000 }), g = site([gone]);
    const going = send(g, [gone]);
    while (!gone.asked.length) await new Promise((go) => setTimeout(go, 5));
    gone.off();
    assert.match((await going).error, /Gone did not answer/);
    assert.deepEqual(g.outcomes, ['missed']);
  });

  it('and so is a typed question: a computer at home that reads for a while is asked whether it is there, not hung up on', async () => {
    const slow = await standIn('Slow', { readsMs: 260 }), s = site([slow]), r = await ask(s);
    assert.deepEqual([r.error, r.text], [null, WORDS.join('')]);
    assert.ok(slow.looks >= 2, `${slow.looks} looks`);
    assert.deepEqual(s.waits, [firstWordMs(Math.ceil(QUESTION_BYTES / 3.5))]);
    assert.ok(s.waits[0] > 60_000);
    assert.deepEqual([s.outcomes, s.marks.some((m) => m.startsWith('missed'))], [['answered'], false]);
    // The page says that it is being read as soon as the box is out, before the node says anything.
    assert.deepEqual(r.events.slice(0, 2).map((e) => e.t), ['asking', 'reading']);
    const next = await ask(s, 'And who pays for the power?', 'muse', { node: slow.address, turns: [{ q: QUESTION, a: r.text }] });
    assert.deepEqual([next.error, s.waits.length, s.waits[1]], [null, 2, s.waits[0]], 'a follow-up has no other computer to go to');
    const gone = await standIn('Gone', { readsMs: 60_000 }), g = site([gone]), going = ask(g);
    while (!gone.asked.length) await new Promise((go) => setTimeout(go, 5));
    gone.off();
    assert.match((await going).error ?? '', /Gone did not answer/);
  });

  it('a typed question that could go to another computer waits for the first one no longer than it did', async () => {
    const down = await standIn('Down', { how: 'model down' }), up = await standIn('Up'), s = site([down, up]), r = await ask(s, QUESTION, 'muse');
    assert.equal(r.error, null);
    assert.deepEqual(s.waits, [25_000, firstWordMs(Math.ceil(QUESTION_BYTES / 3.5))]);
    const said = s.seen.map((b) => JSON.parse(b) as { sealed?: unknown; more?: unknown }).filter((b) => b.sealed);
    assert.deepEqual(said.map((b) => b.more), [true, undefined]);
    // A file takes minutes to read wherever it goes, so the first computer gets the time it needs all the same.
    const one = await standIn('One', { context: 32_768, how: 'model down' }), two = await standIn('Two', { context: 32_768 }), f = site([one, two]);
    assert.equal((await ask(f, 'Can I leave early?', 'muse', undefined, await attach('lease.txt', Buffer.from(FILE.slice(0, 11_000))))).error, null);
    const long = firstWordMs(Math.ceil(LONGEST.question / 3.5));
    assert.deepEqual([f.waits, long > 180_000], [[long, long], true]);
    assert.match(src('app/api/try/route.ts'), /return sealed\(req, body\.sealed, body\.pass, body\.more, body\.set, undefined, body\.and\);/);
    assert.match(src('app/api/try/route.ts'), /more: more === true,/);
  });

  it('is offered a model with room for all of it first, then other people\u2019s, then the one whose turn it is', async () => {
    const small = await standIn('Small', { context: 4_096 }), ours = await standIn('Ours', { context: 32_768 }), theirs = await standIn('Theirs', { context: 32_768 }), busy = await standIn('Busy', { context: 32_768 }), dear = await standIn('Dear', { price: { input: 3_000_000, output: 2_000_000 } });
    const s = site([small, ours, busy, theirs, dear], [ours.address]), o = { models: ['muse'], nowMs: Date.now(), coolingUntil: () => 0, team: [ours.address] };
    s.d.router.trips.push({ at: Date.now(), provider: busy.address });
    const names = async (more: object) => (await sealable(s.d, s.tools, 'muse', { ...o, ...more })).map((n) => n.name);
    assert.deepEqual(await names({ bytes: 9_000 }), ['Theirs', 'Busy', 'Ours']);
    // Asked twice, and still its turn: the other one took nine seconds to begin the one time it was asked.
    const before = s.d.router.trips.splice(0);
    s.d.router.trips.push({ at: Date.now(), provider: busy.address, ttftMs: 9_000 }, ...[1, 2].map(() => ({ at: Date.now(), provider: theirs.address, ttftMs: 1_200 })));
    assert.deepEqual(await names({ bytes: 9_000 }), ['Theirs', 'Busy', 'Ours']);
    s.d.router.trips.splice(0, 3, ...before);
    assert.deepEqual(await names({ bytes: 9_000, only: small.address }), ['Small'], 'a follow-up goes on where it began, room or not');
    assert.deepEqual((await sealable(s.d, s.tools, null, { ...o, bytes: 16_384 })).map((n) => n.context), [32_768, 32_768, 32_768]);
    assert.deepEqual(await names({ bytes: 9_000, only: dear.address }), [], 'a file this site would not pay for in full is not carried');
    assert.ok((await names({})).includes('Small'), 'a typed question still goes to any of them');
    // Even a box sealed to it anyway is not carried.
    const box = await sealTo({ key: hex(dear.wireKey.publicKey), sig: hex(signerOf(dear.nodeKey)(wireMessage(dear.wireKey.publicKey))), node: hex(dear.nodeKey.publicKey.toBytes()) }, {});
    const said: LiveEvent[] = [];
    assert.equal(await passOn(s.d, s.tools, { to: dear.address, model: 'muse', epk: box.epk, box: Buffer.alloc(16_384 + 28, 7).toString('base64') }, (e) => void said.push(e), { team: [] }), 'refused');
    assert.equal(dear.raw.length, 0);
  });

  it('costs this site a cent at the most', async () => {
    const node = await standIn('Greedy', { context: 32_768, tokensOut: 9_000, maxOutput: 100_000 }), s = site([node]);
    await send(s, [node]);
    assert.ok(node.owed > SEALED_CAP_UNITS);
    assert.equal(s.map.get(node.address)!.cumulative, SEALED_CAP_UNITS);
  });

  it('leaves room for questions somebody types, and the list says how long one can be', () => {
    const route = src('app/api/try/route.ts'), branch = route.slice(route.indexOf('async function sealed('), route.indexOf('const cooling = '));
    assert.match(route, /const FILES_AT_ONCE = 2;/);
    assert.ok(Number(/const AT_ONCE = (\d+);/.exec(route)?.[1]) > 2);
    assert.ok(branch.indexOf('files >= FILES_AT_ONCE') < branch.indexOf('allow(ip, cost)'), 'a file turned away is not one of the five');
    assert.equal(branch.match(/files -= 1/g)?.length, 1);
    assert.equal(branch.slice(branch.indexOf('files += 1')).match(/\bleave\(\);/g)?.length, 3, 'its place is given back when it is turned away, told a price, or answered');
    assert.equal(route.match(/longest: LONGEST/g)?.length, 2);
    assert.deepEqual({ ...LONGEST }, { question: 16_384, answer: PRESS_OUT });
  });
});

describe('a follow-up', () => {
  const turns = [{ q: 'Who heats the pool next door?', a: 'A graphics card does, by accident.' }];

  it('brings what was said before to the computer that heard it, inside the seal, in a box as long as any other', async () => {
    const other = await standIn('Other'), heard = await standIn('Heard'), s = site([other, heard]);
    const first = await ask(s, QUESTION, 'muse'), r = await ask(s, 'And who pays for that?', 'muse', { node: heard.address, turns });
    assert.equal(first.error, null);
    assert.equal(r.error, null);
    assert.equal(r.text, WORDS.join(''));
    assert.deepEqual((heard.asked.at(-1)!.messages as { role: string; content: string }[]).slice(1), [
      { role: 'user', content: turns[0].q }, { role: 'assistant', content: turns[0].a }, { role: 'user', content: 'And who pays for that?' },
    ]);
    const boxes = s.seen.flatMap((b) => { const x = (JSON.parse(b) as { sealed?: { box: string } }).sealed; return x ? [x.box.length] : []; });
    assert.deepEqual(boxes, [BOX_CHARS, BOX_CHARS], 'its length does not say that there was a question before it');
    const held = [...s.seen, ...s.sent, ...s.logged, JSON.stringify(s.told)].join('\n');
    for (const secret of ['the pool', 'by accident', 'who pays']) assert.equal(held.includes(secret), false, secret);
  });

  it('brings a long answer back whole: more talk than the smaller box holds goes in the larger one', async () => {
    const heard = await standIn('Heard'), s = site([heard]), answer = 'word '.repeat(PRESS_OUT).trim(), said = [{ q: 'Tell me all of it?', a: answer }];
    const r = await ask(s, 'And in one line?', 'muse', { node: heard.address, turns: said });
    assert.equal(r.error, null);
    assert.deepEqual((heard.asked[0].messages as { content: string }[]).map((m) => m.content).slice(1), ['Tell me all of it?', answer, 'And in one line?']);
    const boxes = s.seen.flatMap((b) => { const x = (JSON.parse(b) as { sealed?: { box: string } }).sealed; return x ? [x.box.length] : []; });
    assert.deepEqual(boxes, [charsOf(LONG_BYTES)], 'as long as a question with a file in it, and as any other long talk');
    assert.equal([...s.sent, ...s.logged, JSON.stringify(s.told)].join('\n').includes('word word'), false);
  });

  it('loses its oldest words, and not the question, on a model with less room than the talk takes', async () => {
    const small = await standIn('Small', { context: 4_096 }), s = site([small]), long = Array.from({ length: 6 }, (_, i) => ({ q: `Question ${i}?`, a: `${i} `.padEnd(2_500, 'word ') }));
    const r = await ask(s, 'The last one?', 'muse', { node: small.address, turns: long });
    assert.equal(r.error, null);
    const said = (small.asked[0].messages as { content: string }[]).map((m) => m.content);
    assert.equal(said.at(-1), 'The last one?');
    assert.equal(said.at(-2), long.at(-1)!.a);
    assert.ok(said.length > 3 && said.length < 14, `${said.length} messages`);
    assert.ok(new TextEncoder().encode(JSON.stringify(small.asked[0])).length <= (4_096 - PRESS_OUT) * 3, 'what it was sent leaves room for the longest answer');
  });

  it('goes to nobody when that computer is off, and says so', async () => {
    const other = await standIn('Other'), gone = await standIn('Gone'), s = site([other, gone]);
    gone.off();
    const r = await ask(s, 'And who pays for that?', 'muse', { node: gone.address, turns });
    assert.match(r.error ?? '', /^The computer that heard the rest is not answering right now\. A follow-up goes to no other computer, so nothing else was asked\.$/);
    assert.equal(other.raw.length, 0);
    assert.equal(s.seen.some((b) => b.includes('sealed')), false, 'nothing was sealed to anyone');
    const quiet = await standIn('Quiet', { how: 'model down' }), t = site([other, quiet]);
    assert.match((await ask(t, 'And then?', 'muse', { node: quiet.address, turns })).error ?? '', /^Quiet did not take the question\. A follow-up goes to no other computer/);
    assert.equal(other.raw.length, 0, 'nor when it turns the question away');
  });

  it('lets go of the oldest words first when they do not all fit', () => {
    const long = Array.from({ length: 12 }, (_, i) => ({ q: `Question ${i}?`, a: `${i} `.padEnd(500, 'word ') }));
    const r = requestFitting(QUESTION_BYTES, 'muse', 'The last one?', long);
    const kept = r.messages.slice(1, -1), size = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
    assert.ok(size(r) <= QUESTION_BYTES && kept.length >= 8 && kept.length % 2 === 0, `${kept.length / 2} turns kept`);
    assert.equal(kept.at(-1)!.content, long.at(-1)!.a);
    assert.equal(r.messages.at(-1)!.content, 'The last one?');
    assert.deepEqual(requestFitting(QUESTION_BYTES, 'muse', 'Only one?', []).messages.length, 2);
    // One answer longer than the box: its beginning stays, and what was asked before it.
    const cut = requestFitting(QUESTION_BYTES, 'muse', 'And then?', [{ q: 'Tell me all of it?', a: 'word '.repeat(2_000) }]).messages.map((m) => m.content);
    assert.deepEqual([cut.length, cut[1], cut[3]], [4, 'Tell me all of it?', 'And then?']);
    assert.ok(cut[2].startsWith('word word') && cut[2].length > 1_000 && cut[2].length < QUESTION_BYTES);
  });
});

describe('the same question, asked of another computer', () => {
  it('is sealed again, to one that has not answered it, and the first hears nothing of it', async () => {
    const one = await standIn('One'), two = await standIn('Two'), s = site([one, two]);
    const first = await ask(s), by = (first.paid as { provider: { address: string } }).provider.address;
    const [heard, rest] = by === one.address ? [one, two] : [two, one], keys = heard.keysRead;
    const again = await ask(s, QUESTION, null, undefined, undefined, [heard.address]);
    assert.equal(again.error, null);
    assert.equal((again.paid as { provider: { address: string } }).provider.address, rest.address);
    assert.deepEqual([heard.asked.length, rest.asked.length, heard.keysRead], [1, 1, keys], 'the first one is not even asked for its key');
    const boxes = s.seen.flatMap((b) => { const x = (JSON.parse(b) as { sealed?: { box: string } }).sealed; return x ? [x.box] : []; });
    assert.equal(new Set(boxes).size, 2, 'two boxes, each to its own key');
    assert.throws(() => openRequest(heard.wireKey, (JSON.parse(s.seen.at(-1)!) as { sealed: { epk: string; box: string } }).sealed), 'and the first cannot open the second');
    assert.equal([...s.seen, ...s.sent, ...s.logged, JSON.stringify(s.told)].join('\n').includes('basement'), false);
  });

  it('brings its file along, in the larger box', async () => {
    const one = await standIn('One'), two = await standIn('Two'), s = site([one, two]), file = await attach('lease.txt', new TextEncoder().encode('Clause 1. The goat stays outside.'));
    const r = await ask(s, 'Where is the goat?', null, undefined, file, [one.address]);
    assert.equal(r.error, null);
    assert.equal((two.asked[0].messages as { content: string }[]).at(-1)!.content, withFile('Where is the goat?', file));
    assert.equal((JSON.parse(s.seen.at(-1)!) as { sealed: { box: string } }).sealed.box.length, charsOf(LONG_BYTES));
  });

  it('goes to nobody when everybody has answered, and says so', async () => {
    const one = await standIn('One'), two = await standIn('Two'), s = site([one, two]);
    const r = await ask(s, QUESTION, null, undefined, undefined, [one.address, two.address]);
    assert.equal(r.error, 'No other computer that takes a sealed question is up right now.');
    assert.deepEqual([one.raw.length, two.raw.length], [0, 0]);
  });

  it('never goes back to one that answered, whatever the site offers', async () => {
    const one = await standIn('One'), s = site([one]), deaf = { ...s, get: (url: string, init: { body: string }) => s.get(url, { body: init.body.replace(/"not":\[[^\]]*\]/, '"not":[]') }) };
    const r = await ask(deaf, QUESTION, null, undefined, undefined, [one.address]);
    assert.equal(r.error, 'No other computer that takes a sealed question is up right now.');
    assert.equal(one.raw.length, 0);
  });

  it('is one press beside the answer on both pages, and only until the talk goes on', () => {
    const use = src('components/useAsk.ts'), route = src('app/api/try/route.ts');
    assert.match(use, /const other = \(\) => \(run\?\.paid && !run\.before\.length \? send\(run\.q, null, null, run\)/, 'a talk is not handed to a computer that has not heard it');
    assert.match(use, /setRun\(\(x\) => from \?\? again \?\? /, 'an answer already there stays when nobody else has one');
    for (const page of ['components/AskBar.tsx', 'components/TryBox.tsx']) {
      assert.match(src(page), page.endsWith('TryBox.tsx') ? /!run\.before\.length && !start && !run\.opened && <button type="button" className="other" disabled=\{busy\} onClick=\{\(\) => void other\(\)\}>Ask another computer/ : /!run\.before\.length && <button type="button" className="other" disabled=\{busy\} onClick=\{\(\) => void other\(\)\}>Ask another computer/, page);
      assert.equal(src(page).match(/<Also answers=\{run\.also\} asked=\{(?:t|run)\} vouched=\{run\.vouched\} \/>/g)?.length, 2, `${page}: under the first question, before and after a follow-up`);
    }
    assert.match(src('components/AskBar.tsx'), /run\?\.also\.length \? 'Each computer you asked opened its own copy, and none of them can see who asked\.' : <>Only that computer could open/, 'two computers have read it, and the line under the answer says so');
    assert.match(route, /d\.registry\.usable\(\)\.map\(\(n\) => n\.address\)\.filter\(\(a\) => answered\.includes\(a\)\)/, 'only listed addresses are kept in the key');
    assert.match(route, /if \(now - v\.at > 10_000\) listed\.delete\(k\);/);
  });
});

describe('a talk whose computer is gone', () => {
  const turns = [{ q: 'Can I leave my lease early?', a: 'Often, for a fee.' }];
  it('stops there, and goes on with another one only when whoever asks says so', async () => {
    const gone = await standIn('Gone'), here = await standIn('Here'), s = site([gone, here]);
    s.d.registry.usable = () => [here.entry];
    let stopped: unknown;
    await askSealed('And the fee?', 'muse', () => undefined, s.get, { node: gone.address, turns }).catch((e: unknown) => { stopped = e; });
    assert.ok(stopped instanceof Alone);
    assert.equal(here.raw.length, 0, 'nobody was asked');
    const r = await ask(s, 'And the fee?', null, { node: null, turns }, undefined, [gone.address]);
    assert.deepEqual([r.error, r.text, (r.paid as { provider: { name: string } }).provider.name], [null, WORDS.join(''), 'Here']);
    // It has heard none of it, so what was said goes along, in the same seal.
    assert.deepEqual((here.asked[0]!.messages as { content: string }[]).slice(1).map((m) => m.content), [turns[0]!.q, turns[0]!.a, 'And the fee?']);
    assert.ok(!s.seen.join('').includes('lease'), 'and this site sees none of it');
  });

  it('does not come back to the one that is gone, whatever the site offers', async () => {
    const gone = await standIn('Gone'), s = site([gone]);
    const r = await ask(s, 'And the fee?', null, { node: null, turns }, undefined, [gone.address]);
    assert.match(r.error ?? '', /^No other computer that takes a sealed question is up right now\.$/);
  });
});

describe('the pages', () => {
  it('ask through the seal, and nothing they send carries the words', () => {
    const use = src('components/useAsk.ts');
    assert.match(use, /await askSealed\(q\.trim\(\), model, /);
    assert.match(use, /past = from\?\.paid \? \{ node: over \? null : from\.paid\.provider\.address, turns: /, 'a follow-up names the computer that answered, until whoever asks lets another one take over');
    assert.match(src('app/api/try/route.ts'), /if \(only !== null && !d\.registry\.usable\(\)\.find\(\(n\) => n\.address === only\)/, 'and the site offers that one or none');
    assert.doesNotMatch(use, /prompt:/);
    assert.doesNotMatch(src('lib/asksealed.ts').replace(/\{ role: 'user', content: question \}/, ''), /content: question/, 'the question goes into the seal and nowhere else');
  });

  it('hold the same limits for a sealed question', () => {
    const route = src('app/api/try/route.ts');
    const branch = route.slice(route.indexOf('async function sealed('), route.indexOf('const cooling = '));
    assert.match(branch, /: allow\(ip, cost\);/);
    assert.ok(branch.indexOf('allow(ip, cost)') < branch.indexOf('passOn('));
    assert.match(branch, /if \(how === 'over'\) past\.set\(held, Date\.now\(\)\);/);
  });

  it('share an answer without anything its node could match to the question', () => {
    const post = (outside: boolean) => new URL(shareSealed(outside)).searchParams;
    assert.equal(post(true).get('text'), 'I asked a stranger\u2019s computer a question on @OrreryNode. My browser locked it first, so the site couldn\u2019t read it, and that computer never learned who asked.\n\nSolana kept the payment and none of the words.');
    assert.match(post(false).get('text')!, /^I asked a computer a question on @OrreryNode\./);
    assert.equal(post(true).get('url'), 'https://orrerynode.com/onchain');
    assert.equal(shareSealed.length, 1, 'it is told whether a stranger answered, and nothing else about the answer');
    for (const outside of [true, false]) assert.doesNotMatch(post(outside).get('text')!, /[$\d]/, 'no price, no count, no time');
    for (const [file, call] of [['components/TryBox.tsx', 'shareSealed(run.paid.outside)'], ['components/AskBar.tsx', 'shareSealed(paid.outside)']] as const) {
      assert.ok(src(file).includes(call), file);
      assert.ok(src(file).includes('{SHARE_LEAVES_OUT}'), `${file} says what the post leaves out`);
    }
  });

  it('say that the node which answers does read it', () => {
    assert.match(src('components/AskBar.tsx'), /Sealed in this browser to the computer that answers, which reads it without seeing who asked\. This site can&apos;t read it\./);
    assert.match(src('app/try/page.tsx'), /k: 'Seal', v: /);
    assert.match(src('app/try/page.tsx'), /That computer reads your question without seeing who asked/);
  });
});

it('a node\u2019s reply under a browser\u2019s seal is the reply under a router\u2019s', () => {
  const node = newEnclaveKey(), r = sealRequest(node.publicKey, padRequest(Buffer.from('{}')), 'wire');
  const opened = openRequest(node, JSON.parse(r.body) as { epk: string; box: string });
  assert.equal(decrypt(r.key, encrypt(opened.key, Buffer.from('x'))).toString(), 'x');
});

describe('a photo of a paper', () => {
  const PAGE = ['Riverside Hospital\n', 'CT scan, head   $2,140.00\n', 'CT scan, head   $2,140.00'];
  const SEES = { price: { input: 50_000, output: 350_000 }, words: PAGE };
  const picture = (n: number) => `data:image/jpeg;base64,${'QUJD'.repeat(n)}`;
  const read = (s: ReturnType<typeof site>, p: string, stop?: AbortSignal, get = s.get, saw: string[] = []) => { const on: string[] = []; return readOff(p, (e) => void on.push(`${e.name}: ${e.text}`), get, stop, saw).then((r) => ({ ...r, on, error: '' }), (e: Error) => ({ text: '', on, error: e.message, saw, model: '', outside: false })); };

  it('is read by one computer, paid for by the site, and never seen by it', async () => {
    const node = await standIn('Porch', { ...SEES, models: ['qwen4-35b-a3b'] }), s = site([node]), small = picture(400), large = picture(120_000);
    const r = await read(s, small);
    assert.deepEqual([r.error, r.text, r.model, r.saw, r.outside], ['', PAGE.join(''), 'qwen4-35b-a3b', ['Porch'], true]);
    assert.deepEqual([r.on[0], r.on.at(-1)], ['Porch: ', `Porch: ${PAGE.join('')}`], 'and the words are there as they come');
    const [asked] = node.asked as { model: string; max_tokens: number; messages: { role: string; content: { type: string; text?: string; image_url?: { url: string } }[] }[] }[];
    assert.deepEqual([asked!.model, asked!.max_tokens, asked!.messages], ['qwen4-35b-a3b', PHOTO_OUT, [{ role: 'user', content: [{ type: 'text', text: COPY_OUT }, { type: 'image_url', image_url: { url: small } }] }]]);
    assert.equal((await read(s, large)).error, '');
    const boxes = s.seen.map((b) => JSON.parse(b) as { sealed?: { box: string } }).flatMap((b) => (b.sealed ? [b.sealed.box.length] : []));
    assert.deepEqual(boxes, [charsOf(PHOTO_BYTES), charsOf(PHOTO_BYTES)], 'a small photo and a large one are the same to whoever carries them');
    for (const said of [...s.seen, ...s.sent, ...s.logged, JSON.stringify(s.told)]) assert.ok(!said.includes('QUJDQUJD') && !said.includes('Riverside') && !said.includes('2,140'), said.slice(0, 80));
    assert.deepEqual(s.outcomes, ['answered', 'answered']);
    assert.ok(node.paid > 0n);
  });

  it('goes only to a model that can see, and to the cheaper of two on one computer first', async () => {
    const blind = await standIn('Attic', { ...SEES, models: ['gpt-oss-120b', 'llama-3.3-70b'] }), both = await standIn('Porch', { ...SEES, models: ['deepseek-v4.1-flash', 'gpt-oss-120b', 'qwen4-35b-a3b'] });
    both.entry.manifest.models[0]!.price = { input: 170_000, output: 550_000 };
    const s = site([blind, both]), o = { models: [], nowMs: Date.now(), coolingUntil: () => 0, team: [] as string[] };
    assert.deepEqual((await sealable(s.d, s.tools, null, { ...o, bytes: PHOTO_BYTES })).map((n) => [n.name, n.model]), [['Porch', 'qwen4-35b-a3b'], ['Porch', 'deepseek-v4.1-flash']]);
    assert.deepEqual((await sealable(s.d, s.tools, null, { ...o, bytes: PHOTO_BYTES - 1 })).map((n) => n.name).sort(), ['Attic', 'Porch'], 'any other long question goes where it always did');
    const none = await read(site([blind]), picture(400));
    assert.match(none.error, /^No computer that can read a photo is up right now\./);
    assert.equal(blind.asked.length, 0);
  });

  it('goes past a model that listens, and a recording goes to nothing else', async () => {
    const eye = await standIn('Porch', { ...SEES, models: ['qwen4-35b-a3b', 'gpt-oss-120b'] }), ear = await standIn('Cellar', { ...SEES, models: ['mimo-v2.6-flash'], words: ['Can he ', 'do that?'] }), ours = await standIn('Seed', { ...SEES, models: ['mimo-v2.6-flash'] });
    const s = site([eye, ear, ours], [ours.address]), o = { models: [], nowMs: Date.now(), coolingUntil: () => 0, team: [ours.address], bytes: PHOTO_BYTES }, names = async (more: object) => (await sealable(s.d, s.tools, null, { ...o, ...more })).map((n) => n.name);
    assert.deepEqual([await names({}), await names({ sound: true })], [['Porch'], ['Cellar', 'Seed']], 'other people\u2019s before the team\u2019s');
    assert.deepEqual(await names({ sound: true, blind: (a: string) => a === ear.address }), ['Seed']);
    assert.deepEqual([whoListens(s.d, o), whoListens(s.d, { ...o, blind: () => true }), whoListens(site([eye]).d, o)], [{ address: ear.address, model: 'mimo-v2.6-flash', name: 'Cellar', outside: true }, null, null]);
    const to = (await sealable(s.d, s.tools, null, { ...o, sound: true }))[0]!, box = await sealTo(to, requestOf('mimo-v2.6-flash', 'QUJDQUJD'), PHOTO_BYTES), got: string[] = [];
    assert.equal(await passOn(s.d, s.tools, readSealed({ to: to.address, model: to.model, epk: box.epk, kem: box.kem, box: box.box })!, (e) => void got.push(e.t), { team: [ours.address] }), 'answered');
    assert.deepEqual([ear.asked.length, eye.asked.length, ours.asked.length, got.at(-1)], [1, 0, 0, 'paid']);
    assert.deepEqual(s.waits, [30_000], 'somebody is waiting to read it, so nobody has minutes for it, as for a photo');
  });

  it('is no reason to turn a recording\u2019s sender away when a node counts it as text, and one that asks for an essay is', async () => {
    const say = async (o: object) => {
      const ear = await standIn('Cellar', { ...SEES, models: ['mimo-v2.6-flash'], ...o }), s = site([ear]), got: LiveEvent[] = [];
      const to = (await sealable(s.d, s.tools, null, { models: [], nowMs: Date.now(), coolingUntil: () => 0, team: [], bytes: PHOTO_BYTES, sound: true }))[0]!, box = await sealTo(to, requestOf('mimo-v2.6-flash', 'QUJDQUJD'), PHOTO_BYTES);
      return { how: await passOn(s.d, s.tools, readSealed({ to: to.address, model: to.model, epk: box.epk, kem: box.kem, box: box.box })!, (e) => void got.push(e), { team: [] }), got, s, ear };
    };
    assert.deepEqual([(await say({ tokensIn: 128_000 })).how, (await say({ tokensOut: SOUND_OUT + 50 })).how, (await say({ tokensOut: SOUND_OUT + 51 })).how], ['long', 'answered', 'over'], 'the first was paid as many, and is counted as many');
    const no = await say({ how: 'no room' });
    assert.deepEqual([no.how, no.got.at(-1)], ['refused', { t: 'error', error: 'Cellar did not take the recording.', went: true }]);
    // Such a node also wants to see more behind it than one answer may cost here. It gets that once, and is paid the same.
    const more = await say({ how: 'wants more behind it' });
    assert.deepEqual([more.how, more.s.needs, more.ear.asked.length], ['answered', [SEALED_CAP_UNITS, SEALED_CAP_UNITS * 3n], 1]);
    // One that says how much gets that, once. One that wants more than three times what an answer may cost gets nothing.
    const said = await say({ how: 'wants more behind it', need: '12345' }), lots = await say({ how: 'wants more behind it', need: String(SEALED_CAP_UNITS * 3n + 1n) });
    assert.deepEqual([said.s.needs, said.how, said.ear.asked.length], [[SEALED_CAP_UNITS, 12_345n], 'refused', 0]);
    assert.deepEqual([lots.s.needs, lots.how], [[SEALED_CAP_UNITS], 'refused']);
  });

  it('puts nothing more behind a photo or a typed question, which can go to another computer', async () => {
    for (const bytes of [PHOTO_BYTES, QUESTION_BYTES]) {
      const n = await standIn('Porch', { ...SEES, models: ['qwen4-35b-a3b', 'gpt-oss-120b'], how: 'wants more behind it' }), s = site([n]), got: LiveEvent[] = [];
      const to = (await sealable(s.d, s.tools, null, { models: bytes === PHOTO_BYTES ? [] : ['gpt-oss-120b'], nowMs: Date.now(), coolingUntil: () => 0, team: [], bytes }))[0]!, box = await sealTo(to, { model: to.model, messages: [{ role: 'user', content: 'Hello' }], max_tokens: 20 }, bytes);
      assert.equal(await passOn(s.d, s.tools, readSealed({ to: to.address, model: to.model, epk: box.epk, kem: box.kem, box: box.box })!, (e) => void got.push(e), { team: [] }), 'refused');
      assert.deepEqual([s.needs.length, n.asked.length], [1, 0], `${bytes}`);
    }
  });

  it('is not sent to a model that would cost more than this site pays for one answer', async () => {
    const large = await standIn('Hall', { price: { input: 1_750_000, output: 5_500_000 }, models: ['glm-5.4'] }), s = site([large], [large.address]);
    assert.deepEqual(await sealable(s.d, s.tools, null, { models: [], nowMs: Date.now(), coolingUntil: () => 0, team: [large.address], bytes: PHOTO_BYTES }), []);
  });

  it('goes on to the next model when the first server turns pictures away, which is left out for photos and for nothing else', async () => {
    const away: string[] = [], deaf = await standIn('Porch', { ...SEES, how: 'model refused', models: ['qwen4-35b-a3b'] }), good = await standIn('Hall', { ...SEES, models: ['qwen4-35b-a3b'] });
    const s = site([deaf, good], [good.address], 300, (address) => void away.push(address)), o = { models: ['qwen4-35b-a3b'], nowMs: Date.now(), coolingUntil: () => 0, team: [good.address] };
    assert.deepEqual([await read(s, picture(400)).then((r) => [r.text, r.saw]), s.outcomes], [[PAGE.join(''), ['Porch', 'Hall']], ['refused', 'answered']]);
    assert.deepEqual(away, [deaf.address], 'and the site looks into it with a picture of its own');
    const names = async (more: object = {}) => (await sealable(s.d, s.tools, null, { ...o, ...more })).map((n) => n.name), blind = (a: string) => a === deaf.address;
    assert.deepEqual(await names({ bytes: PHOTO_BYTES }), ['Porch', 'Hall'], 'which alone decides: a visitor who seals a broken photo takes nothing off the page');
    assert.deepEqual(await names({ bytes: PHOTO_BYTES, blind }), ['Hall']);
    assert.deepEqual(await names({ blind }), ['Porch', 'Hall'], 'a typed question still goes there first');
  });

  it('says so when there was nothing on it, or nobody answered', async () => {
    const node = await standIn('Porch', { ...SEES, words: ['NOTHING'], models: ['qwen4-35b-a3b'] }), slow = await standIn('Porch', { ...SEES, how: 'goes silent', models: ['qwen4-35b-a3b'] });
    assert.match((await read(site([node]), picture(400))).error, /^No writing was found in that photo\./);
    assert.equal((await read(site([slow]), picture(400))).error, 'The answer broke off.');
  });

  it('may be answered at more length than a question, and at no more than that', async () => {
    for (const [tokensOut, how] of [[PRESS_OUT + 900, 'answered'], [PHOTO_OUT + 51, 'over']] as const) {
      const node = await standIn('Porch', { ...SEES, tokensOut, models: ['qwen4-35b-a3b'] }), s = site([node]);
      await read(s, picture(400));
      assert.deepEqual(s.outcomes, [how]);
    }
  });

  it('is held to what a photo is: half a megabyte of words in its box is paid once, and that address waits a day', async () => {
    const node = await standIn('Porch', { ...SEES, tokensIn: 131_000, models: ['qwen4-35b-a3b'] }), s = site([node]);
    await read(s, picture(400));
    assert.deepEqual(s.outcomes, ['over']);
    for (let i = 0; i < 100 && node.paid < node.owed; i++) await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual([node.paid, node.owed], [node.owed, costOf(SEES.price, 131_000, 27)], 'and nothing of it is left for the next visitor to wait on');
    assert.deepEqual([await read(s, picture(400)).then((r) => r.error), s.outcomes], ['', ['over', 'over']]);
  });

  it('names every computer that saw it, the one that broke off too', async () => {
    const broke = await standIn('Porch', { ...SEES, how: 'stops early', models: ['qwen4-35b-a3b'] }), good = await standIn('Hall', { ...SEES, models: ['qwen4-35b-a3b'] }), s = site([broke, good], [good.address]);
    const r = await read(s, picture(400));
    assert.deepEqual([r.error, r.text, r.saw, s.outcomes], ['', PAGE.join(''), ['Porch', 'Hall'], ['missed', 'answered']]);
    const line = async (went?: true) => { const only = site([good], [good.address]); let first = true; return (await read(only, picture(400), undefined, async (url, init) => { const b = JSON.parse(init.body) as { sealed?: unknown }; if (!b.sealed) { const l = (await (await only.get(url, init)).json()) as { nodes: { name: string }[] }; return Response.json({ nodes: [{ ...l.nodes[0]!, name: 'Porch' }, l.nodes[0]!] }); } if (!first) return only.get(url, init); first = false; return new Response(`${JSON.stringify({ t: 'error', error: 'no', ...(went ? { went } : {}) })}\n`); })).saw; };
    assert.deepEqual([await line(), await line(true)], [['Hall'], ['Porch', 'Hall']], 'and not one the photo never got to, because others were before it');
  });

  it('is not half a paper that passes for a whole one', async () => {
    for (const [finish, error] of [['stop', ''], ['length', 'There is more writing on that page than can be read at once. Take it in two photos, the upper half and the lower half, and add both together.']] as const) assert.equal((await read(site([await standIn('Porch', { ...SEES, finish, models: ['qwen4-35b-a3b'] })]), picture(400))).error, error);
  });

  it('names whoever got it in an earlier try that came to nothing, or was stopped halfway', async () => {
    const quiet = await standIn('Porch', { ...SEES, how: 'goes silent', models: ['qwen4-35b-a3b'] }), good = await standIn('Hall', { ...SEES, models: ['qwen4-35b-a3b'] }), saw: string[] = [];
    assert.equal((await read(site([quiet]), picture(400), undefined, undefined, saw)).error, 'The answer broke off.');
    assert.deepEqual(saw, ['Porch']);
    assert.deepEqual((await read(site([good], [good.address]), picture(400), undefined, undefined, saw)).saw, ['Porch', 'Hall']);
    const only = site([good], [good.address]), stop = new AbortController(), half: string[] = [];
    await read(only, picture(400), stop.signal, async (url, init) => { if (init.body.includes('"sealed"')) { stop.abort(); throw new DOMException('stopped', 'AbortError'); } return only.get(url, init); }, half);
    assert.deepEqual(half, ['Hall'], 'it was on its way, and nobody can say that it did not arrive');
    const none: string[] = [];
    await read(only, picture(400), undefined, async (url, init) => (init.body.includes('"sealed"') ? Response.json({ error: 'Five questions in ten minutes.' }, { status: 429 }) : only.get(url, init)), none);
    assert.deepEqual(none, [], 'what the site turned down went no further');
  });

  it('does not leave any more once somebody pressed stop, whichever computer was next', async () => {
    const one = await standIn('Porch', { ...SEES, how: 'stops early', models: ['qwen4-35b-a3b'] }), two = await standIn('Hall', { ...SEES, models: ['qwen4-35b-a3b'] });
    for (const [after, asked] of [[1, 0], [2, 1]] as const) {
      const s = site([one, two], [two.address]), stop = new AbortController();
      let n = 0;
      const r = await read(s, picture(400), stop.signal, async (url, init) => { const got = await s.get(url, init); if (++n === after) stop.abort(); return got; });
      assert.notEqual(r.error, '');
      assert.deepEqual([r.text, s.seen.filter((b) => b.includes('"sealed"')).length], ['', asked], `after ${after}`);
    }
    assert.equal(two.asked.length, 0);
    const sheet = src('components/PhotoSheet.tsx');
    assert.match(sheet, /return \(\) => \{ there\.current = false; going\.current\?\.abort\(\); \};/);
    assert.match(sheet, /\(url, init\) => fetch\(url, init\), signal, saw\.current\)/);
  });

  it('is taken from the page and not from a program, which has a router for that', () => {
    const route = src('app/api/try/route.ts');
    assert.match(route, /if \(isPicture\(s\) && !page\(req\)\) return json\(400, /);
    assert.ok(route.indexOf('if (isPicture(s) && !page(req))') < route.indexOf('allow(ip, cost)'), 'before anything is counted');
  });
});
