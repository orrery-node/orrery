// A node with no address of its own, reached through one that has: both ends as they run, over real sockets on this
// computer, with a stand-in for what is read on Solana.
import { strict as assert } from 'node:assert';
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { connect, createServer as createNetServer, type AddressInfo, type Socket } from 'node:net';
import { after, test } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { carryLines, Carry, type ListedAs } from '../src/provider/carry.ts';
import { throughLine, carrierUrl, SPARES, Through } from '../src/provider/through.ts';
import { addressThrough, DOOR_HEADER, DOOR_PATH, doorHeader, doorKey, doorMessage, doorPasses, DoorSocket, readDoorProof, throughPath } from '../src/wire-door.ts';
import type { Short } from '../src/provider/window.ts';

const closing: (() => void)[] = [];
after(() => closing.forEach((c) => c()));
const until = async (what: () => boolean, ms = 4_000) => {
  const t = Date.now();
  while (!what() && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 10));
  assert.ok(what(), 'did not happen in time');
};
const listen = async (s: Server) => {
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  closing.push(() => { s.close(); s.closeAllConnections(); });
  return (s.address() as AddressInfo).port;
};

async function carrier(o: { nodes?: number; gbPerDay?: number; listed?: (key: string, url: string) => ListedAs; now?: () => number } = {}) {
  const log: string[] = [];
  let carry: Carry;
  const server = createServer((req, res) => {
    const on = throughPath(req.url ?? '/');
    if (on) return void carry.pass(req, res, on.node, on.path);
    res.writeHead(404).end('{}');
  });
  const url = `http://127.0.0.1:${await listen(server)}`;
  const listed = new Map<string, ListedAs>();
  let reads = 0;
  carry = new Carry({ url, config: { ...(o.nodes ? { nodes: o.nodes } : {}), ...(o.gbPerDay ? { gbPerDay: o.gbPerDay } : {}) }, log: (l) => log.push(l), now: o.now, listedAs: async (l) => { reads++; return listed.get(l) ?? null; } });
  server.on('upgrade', (req, socket, head) => void carry.open(req, socket, head));
  closing.push(() => carry.close());
  return { url, carry, log, listed, reads: () => reads, server };
}

/** A node at home: a server bound to nothing outside, and its way out. */
function home(url: string, answer: (req: IncomingMessage, res: ServerResponse, body: string) => void, keys = { node: Keypair.generate(), listing: Keypair.generate().publicKey.toBase58() }) {
  const log: string[] = [], shorts: (Short | undefined)[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (b) => (body += b));
    req.on('end', () => answer(req, res, body));
  });
  const node = keys.node.publicKey.toBase58();
  const through = new Through({ carrier: url, listing: keys.listing, node, sign: signerOf(keys.node), server: () => server, log: (l, short) => { log.push(l); shorts.push(short); } });
  closing.push(() => through.stop());
  return { server, through, log, shorts, node, listing: keys.listing, keys, at: addressThrough(url, node) };
}
const list = (c: Awaited<ReturnType<typeof carrier>>, h: ReturnType<typeof home>) => c.listed.set(h.listing, { nodeKey: h.node, active: true, endpoint: h.at });

test('a node that nothing outside can reach answers through one that can, and never listens itself', async () => {
  const c = await carrier();
  const seen: IncomingMessage[] = [];
  const h = home(c.url, (req, res, body) => { seen.push(req); res.writeHead(200, { 'content-type': 'application/json', 'x-orrery-cost': '7' }).end(JSON.stringify({ path: req.url, body })); });
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  const r = await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': 'abc', 'x-forwarded-for': '203.0.113.9', 'user-agent': 'someone', cookie: 'a=b' }, body: '{"wire":1}' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-orrery-cost'), '7');
  assert.deepEqual(await r.json(), { path: '/v1/chat/completions', body: '{"wire":1}' });
  assert.equal(h.server.listening, false, 'the node at home opened no port');
  assert.ok(seen[0].socket instanceof DoorSocket);
  // Who asked stops at the carrier: no address, no client, no cookie.
  assert.deepEqual(Object.keys(seen[0].headers).filter((k) => !['host', 'connection'].includes(k)).sort(), ['accept', 'content-length', 'content-type', 'x-orrery-channel']);
  assert.equal(seen[0].socket.remoteAddress, undefined);
  await until(() => h.through.state().open === SPARES);
  assert.equal(h.through.state().carried, 1);
  await until(() => c.carry.status().nodes[0].answers === 1);
  assert.ok(c.carry.status().bytesToday > 0);
  assert.match(h.log[0], /carries this node: routers reach it at http:\/\/127\.0\.0\.1:\d+\/n\//);
});

test('the carrier marks where a node dialed in from, without saying where that is, and no node writes its own mark', async () => {
  const c = await carrier(), own = (_: IncomingMessage, res: ServerResponse) => void res.writeHead(200, { 'x-orrery-from': 'made-up-mark' }).end('{}');
  const one = home(c.url, own), two = home(c.url, own);
  const mark = async (h: typeof one) => (await fetch(`${h.at}/v1/wire`)).headers.get('x-orrery-from');
  for (const h of [one, two]) { list(c, h); h.through.start(); }
  await until(() => [one, two].every((h) => h.through.state().open === SPARES));
  const [a, b] = [await mark(one), await mark(two)];
  assert.match(a!, /^[A-Za-z0-9_-]{12}$/);
  assert.equal(a, b, 'both dialed in from this computer');
  assert.notEqual(a, 'made-up-mark');
  // The same secret gives the same mark after a restart, and another carrier gives another one.
  const of = (secret: Uint8Array, ip: string) => (new Carry({ url: c.url, secret, log: () => {}, listedAs: async () => null }) as unknown as { markOf(r: unknown): string; close(): void });
  const marks = [[1, '203.0.113.7'], [1, '203.0.113.7'], [1, '203.0.113.8'], [2, '203.0.113.7']].map(([s, ip]) => { const x = of(new Uint8Array(64).fill(s as number), ip as string), m = x.markOf({ socket: { remoteAddress: ip }, headers: {} }); x.close(); return m; });
  assert.equal(marks[0], marks[1]);
  assert.equal(new Set(marks).size, 3);
});

test('an answer streams through as it is written, and more requests than waiting connections all get one', async () => {
  const c = await carrier();
  const h = home(c.url, async (_req, res, body) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const w of ['one', 'two', 'three']) { res.write(`data: ${w} ${body}\n\n`); await new Promise((r) => setTimeout(r, 60)); }
    res.end();
  });
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  const t = Date.now();
  const r = await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: 'x' });
  const first = await r.body!.getReader().read();
  assert.equal(Buffer.from(first.value!).toString(), 'data: one x\n\n');
  assert.ok(Date.now() - t < 150, 'the first words came before the last were written');
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: String(i) }).then((x) => x.text())));
  many.forEach((m, i) => assert.equal(m, `data: one ${i}\n\ndata: two ${i}\n\ndata: three ${i}\n\n`));
});

test('what was sent before a connection closed is all there for a reader that comes to it later', async () => {
  const text = Buffer.alloc(10_000, 'orrery-'), server = createNetServer((s) => void new DoorSocket(s, false).end(text));
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  closing.push(() => server.close());
  const socket: Socket = connect((server.address() as AddressInfo).port, '127.0.0.1'), door = new DoorSocket(socket, true);
  await until(() => socket.destroyed);
  await new Promise((r) => setTimeout(r, 20));
  const got: Buffer[] = [];
  for await (const b of door) got.push(b as Buffer);
  assert.equal(Buffer.concat(got).length, text.length);
  assert.ok(Buffer.concat(got).equals(text));
  assert.ok(door.destroyed);
});

test('a connection that waits with nothing in it is gone as soon as the other end is', async () => {
  const server = createNetServer((s) => void setTimeout(() => s.destroy(), 20));
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  closing.push(() => server.close());
  const door = new DoorSocket(connect((server.address() as AddressInfo).port, '127.0.0.1'), true);
  await until(() => door.destroyed, 1_000);
});

test('three megabytes go in and come back whole', async () => {
  const c = await carrier();
  const h = home(c.url, (_req, res, body) => res.writeHead(200).end(body));
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open > 0);
  const big = Buffer.alloc(3 * 1024 * 1024, 'orrery-');
  const back = await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: big }).then((r) => r.arrayBuffer());
  assert.ok(Buffer.from(back).equals(big));
});

test('only what routers ask a node passes: not its console, not its books, not a page', async () => {
  assert.equal(doorPasses('GET', '/health'), true);
  assert.equal(doorPasses('POST', '/v1/chat/completions?x=1'), true);
  for (const [m, p] of [['GET', '/'], ['GET', '/orrery/status'], ['GET', '/orrery/earnings'], ['GET', '/orrery/payouts/check'], ['GET', '/index.html'], ['POST', '/health'], ['DELETE', '/v1/wire'], ['GET', '/v1/chat/completions']]) assert.equal(doorPasses(m, p), false, `${m} ${p}`);
  const c = await carrier();
  let asked = 0;
  const h = home(c.url, (_req, res) => { asked++; res.end('{}'); });
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open > 0);
  assert.equal((await fetch(`${h.at}/orrery/status`)).status, 404);
  assert.equal((await fetch(`${h.at}/`)).status, 404);
  assert.equal(asked, 0);
});

test('before it is on Solana a node gets its own checks and no work; a minute after it is, routers get through', async () => {
  let now = Date.now();
  const c = await carrier({ now: () => now });
  const h = home(c.url, (_req, res) => res.end('{}'));
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  assert.equal((await fetch(`${h.at}/health`)).status, 200);
  assert.equal((await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: '{}' })).status, 404);
  assert.equal(c.carry.status().nodes[0].listed, false);
  list(c, h);
  now += 61_000;
  // The next connection it opens is when the carrier looks again; that one is refused until the clocks agree.
  now -= 0;
  assert.equal((await fetch(`${h.at}/health`)).status, 200);
  await until(() => c.carry.status().nodes[0].listed);
  assert.equal((await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: '{}' })).status, 200);
  assert.ok(c.log.some((l) => /is on Solana now/.test(l)));
  assert.ok(c.reads() < 8, `${c.reads()} reads`);
});

test('the first router to ask a node that was just listed gets through, without waiting for the next look', async () => {
  let now = Date.now();
  const c = await carrier({ now: () => now });
  const h = home(c.url, (_req, res) => res.end('{}'));
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  const ask = () => fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: '{}' }).then((r) => r.status);
  now += 2_000;
  assert.equal(await ask(), 404);
  list(c, h);
  now += 2_000;
  assert.deepEqual(await Promise.all([ask(), ask(), ask()]), [200, 200, 200]);
  assert.equal(c.carry.status().nodes[0].listed, true);
  assert.ok(c.log.some((l) => /is on Solana now/.test(l)));
});

test('a router that asks in the same second the node was looked up waits that second out, and gets through', async () => {
  const c = await carrier();
  const h = home(c.url, (_req, res) => res.end('{}'));
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  const looked = c.reads();
  list(c, h);
  const ask = () => fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: '{}' }).then((r) => r.status);
  assert.deepEqual(await Promise.all([ask(), ask(), ask()]), [200, 200, 200]);
  assert.equal(c.reads(), looked + 1);
});

test('requests for a node that is not on Solana cannot spend the carrier\u2019s reads', async () => {
  let now = Date.now();
  const c = await carrier({ now: () => now });
  const h = home(c.url, (_req, res) => res.end('{}'));
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  const before = c.reads();
  for (let i = 0; i < 25; i++) {
    now += 1_100;
    assert.equal((await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: '{}' })).status, 404);
  }
  assert.ok(c.reads() - before <= 10, `${c.reads() - before} reads`);
});

const knock = (url: string, proof: string | null): Promise<{ status: number; code?: string }> => new Promise((ok, no) => {
  const u = new URL(url + DOOR_PATH);
  const r = request(u, { headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': doorKey(), ...(proof ? { [DOOR_HEADER]: proof } : {}) } });
  r.on('upgrade', (_x, s) => { s.destroy(); ok({ status: 101 }); });
  r.on('response', (x) => { let b = ''; x.on('data', (d) => (b += d)); x.on('end', () => ok({ status: x.statusCode!, code: JSON.parse(b).error.code })); });
  r.on('error', no);
  r.end();
});

test('nobody takes a node\u2019s place: another key, another carrier\u2019s proof, an old one and none are refused', async () => {
  const c = await carrier();
  const host = new URL(c.url).host;
  const [node, thief] = [Keypair.generate(), Keypair.generate()];
  const listing = Keypair.generate().publicKey.toBase58(), key = node.publicKey.toBase58();
  const proof = (by: Keypair, at: string, ms: number) => doorHeader({ listing, node: key, ms, sig: signerOf(by)(doorMessage(at, listing, key, ms)) });
  assert.deepEqual(await knock(c.url, proof(node, host, Date.now())), { status: 101 });
  assert.deepEqual(await knock(c.url, proof(thief, host, Date.now())), { status: 401, code: 'door_proof' });
  assert.deepEqual(await knock(c.url, proof(node, 'other.example.com', Date.now())), { status: 401, code: 'door_proof' });
  assert.deepEqual(await knock(c.url, proof(node, host, Date.now() - 200_000)), { status: 401, code: 'door_proof' });
  assert.deepEqual(await knock(c.url, null), { status: 401, code: 'door_proof' });
  assert.equal(readDoorProof('a.b.c.d'), null);
  assert.equal(readDoorProof(proof(node, host, Date.now()))!.node, key);
  // Listed, but at another address: not carried as that listing.
  c.listed.set(listing, { nodeKey: key, active: true, endpoint: 'https://elsewhere.example.com' });
  assert.equal(c.carry.status().nodes.find((n) => n.node === key)?.listed ?? false, false);
});

test('a full carrier lets a node on Solana in before one that is not, and says so to the other', async () => {
  const c = await carrier({ nodes: 1 });
  const a = home(c.url, (_q, r) => r.end('{}')), b = home(c.url, (_q, r) => r.end('{}')), d = home(c.url, (_q, r) => r.end('{}'));
  a.through.start();
  await until(() => a.through.state().open > 0);
  b.through.start();
  await until(() => b.through.state().refused !== null);
  assert.match(b.through.state().refused!, /carries 1 others already/);
  assert.match(b.log[0], /is not carrying this node: this node carries 1 others already; try another\. Trying again until it does/);
  b.through.stop();
  a.through.stop();
  list(c, d);
  d.through.start();
  await until(() => c.carry.status().nodes.some((n) => n.node === d.node && n.listed));
  assert.equal(c.carry.status().nodes.length, 1);
});

test('a carrier says how many more it takes before anyone dials in: fewer as nodes come, none once the day\u2019s bytes are spent', async () => {
  let ms = Date.now();
  const c = await carrier({ nodes: 2, gbPerDay: 0.00001, now: () => ms });
  assert.deepEqual(c.carry.room(), { carries: 0, max: 2, room: 2 });
  const h = home(c.url, (_, res) => res.end('x'.repeat(20_000)));
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  assert.deepEqual(c.carry.room(), { carries: 1, max: 2, room: 1 });
  await (await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: '{}' })).text();
  await until(() => c.carry.room().room === 0);
  // The next day it takes nodes again.
  ms += 25 * 3_600_000;
  assert.equal(c.carry.room().room, 1);
});

test('a carrier that goes away and comes back is found again by itself', async () => {
  const c = await carrier();
  const h = home(c.url, (_q, r) => r.end('{"ok":true}'));
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  // As a restart does: every connection cut, nobody listening for a while, then the same address again.
  const port = Number(new URL(c.url).port);
  c.carry.drop(h.node);
  await new Promise<void>((r) => { c.server.close(() => r()); c.server.closeAllConnections(); });
  await until(() => h.log.some((l) => /is not carrying this node: it (closed|refused) the connection/.test(l)));
  assert.equal(h.through.state().open, 0);
  assert.equal(h.through.state().since, null);
  await new Promise<void>((r) => c.server.listen(port, '127.0.0.1', r));
  await until(() => h.through.state().open === SPARES, 8_000);
  assert.equal((await fetch(`${h.at}/health`)).status, 200);
  // In a window the first time is said by the row of its way in; a loss is said whole, and so is that it is over.
  assert.equal(h.shorts[0], null);
  assert.equal(h.shorts[1], undefined);
  assert.deepEqual(h.shorts.at(-1), ['way in', `${new URL(c.url).host} carries this node again`]);
});

test('a request whose caller leaves is dropped at the node too, and a node that is not here is said to be away', async () => {
  const c = await carrier();
  let left = false;
  const h = home(c.url, (_q, r) => { r.writeHead(200); r.write('a'); r.on('close', () => (left = !r.writableFinished)); });
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open > 0);
  const stop = new AbortController();
  const r = await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: 'x', signal: stop.signal });
  await r.body!.getReader().read();
  stop.abort();
  await until(() => left);
  const nobody = await fetch(addressThrough(c.url, Keypair.generate().publicKey.toBase58()) + '/health');
  assert.equal(nobody.status, 503);
  assert.equal((await nobody.json() as { error: { code: string } }).error.code, 'door_closed');
});

test('bytes that are not the protocol close the connection and nothing else', async () => {
  const c = await carrier();
  const h = home(c.url, (_q, r) => r.end('{}'));
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  const raw = connect(Number(new URL(c.url).port), '127.0.0.1');
  raw.write(`GET ${DOOR_PATH} HTTP/1.1\r\nhost: x\r\nconnection: Upgrade\r\nupgrade: websocket\r\nsec-websocket-key: ${doorKey()}\r\n\r\n`);
  const said = await new Promise<string>((ok) => raw.once('data', (b) => ok(b.toString())));
  assert.match(said, /^HTTP\/1\.1 401 /);
  raw.destroy();
  assert.equal((await fetch(`${h.at}/health`)).status, 200);
});

test('an address through a carrier is one path under it, and a carrier\u2019s address is checked', () => {
  const k = Keypair.generate().publicKey.toBase58();
  assert.equal(addressThrough('https://a.example.com/', k), `https://a.example.com/n/${k}`);
  assert.ok(addressThrough('https://some-longer-node-name.onrender.com', k).length <= 120, 'fits a listing on Solana');
  assert.deepEqual(throughPath(`/n/${k}/v1/wire?x=1`), { node: k, path: '/v1/wire?x=1' });
  assert.equal(throughPath('/n/short/v1/wire'), null);
  assert.equal(throughPath('/v1/wire'), null);
  assert.equal(carrierUrl('https://a.example.com/'), 'https://a.example.com');
  assert.throws(() => carrierUrl('a.example.com'), /address of a node that carries others/);
  assert.throws(() => carrierUrl('ftp://a.example.com'), /http\(s\)/);
});

test('both nodes say in one line how the other is doing', () => {
  const t = { carrier: 'https://a.example.com', address: 'x', open: 4, since: 0, carried: 1, refused: null };
  assert.equal(throughLine(t), '  reached through       https://a.example.com, 4 connections open; 1 request came through since start');
  assert.equal(throughLine({ ...t, open: 0, refused: 'this node carries 16 others already; try another' }), '  reached through       https://a.example.com is not carrying this node: this node carries 16 others already; try another; it tries again by itself');
  assert.equal(throughLine({ ...t, open: 0 }), '  reached through       https://a.example.com is not carrying this node; it tries again by itself');
  const one = { node: 'n', listing: 'AAAAxxxxxxxxBBBB', listed: false, since: 0, open: 4, answers: 1, bytes: 2_048 };
  assert.deepEqual(carryLines({ nodes: [one, { ...one, listed: true, answers: 1_200, bytes: 3 * 1024 ** 2 }], max: 16, bytesToday: 3 * 1024 ** 2, bytesPerDay: 5 * 1024 ** 3 }), [
    '  carrying              2 of 16 nodes with no address of their own, 3.0 MB of 5.0 GB today',
    '    AAAA\u2026BBBB  1 answer, 2 KB, not on Solana yet',
    '    AAAA\u2026BBBB  1,200 answers, 3.0 MB',
  ]);
});

test('a node that is stopped says nothing about its way in and does not open it again', async () => {
  const c = await carrier();
  const h = home(c.url, (_req, res) => void res.end('{}'));
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  const said = h.log.length;
  h.through.stop();
  await until(() => h.through.state().open === 0);
  await new Promise((r) => setTimeout(r, 1_300));
  assert.deepEqual(h.log.slice(said), []);
  assert.equal(h.through.state().open, 0);
});

test('a node that carries others and is told to stop lets their answers through first, then their payment, and takes nothing new', async () => {
  const c = await carrier();
  const h = home(c.url, async (req, res) => {
    if (req.url === '/orrery/voucher') return void res.writeHead(200).end('{}');
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write('data: one\n\n');
    await new Promise((r) => setTimeout(r, 200));
    res.end('data: two\n\n');
  });
  list(c, h);
  h.through.start();
  await until(() => h.through.state().open === SPARES);
  assert.equal(c.carry.finishing(), false);
  const going = await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: 'x' });
  assert.equal(c.carry.passing(), 1);
  c.carry.leave();
  const late = await fetch(`${h.at}/v1/chat/completions`, { method: 'POST', body: 'y' });
  assert.equal(late.status, 503);
  assert.deepEqual(((await late.json()) as { error: unknown }).error, { code: 'door_closed', message: 'the node in front of this one is stopping' });
  assert.equal(await going.text(), 'data: one\n\ndata: two\n\n');
  await until(() => c.carry.passing() === 0);
  assert.equal(c.carry.finishing(), true, 'the router has not signed for it yet');
  assert.equal((await fetch(`${h.at}/orrery/voucher`, { method: 'POST', body: '{}' })).status, 200);
  await until(() => !c.carry.finishing(), 500);
  // A node that was not here before is sent on its way.
  const new_ = home(c.url, (_req, res) => void res.writeHead(200).end());
  list(c, new_);
  new_.through.start();
  await until(() => new_.log.length > 0);
  assert.match(new_.log[0], /this node is stopping; try another/);
});
