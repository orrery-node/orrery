import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { Keypair, type Connection } from '@solana/web3.js';
import { ACCOUNT } from '../src/chain/program.ts';
import { canonical, checkManifest, manifestHash } from '../src/manifest.ts';
import { Registry } from '../src/router/registry.ts';
import { boardRows, inOrder, modelBoard, type BoardEntry } from '../../web/src/lib/board.ts';
import { genesisRows, type RegEntry } from '../../web/src/lib/genesis-rows.ts';
import { called } from '../../web/src/lib/called.ts';
import { asSeen, notAnswering, type Looked } from '../../web/src/lib/seen.ts';
import { monitorAnswer, standing } from '../../web/src/lib/standing.ts';

// A node that was off when the list was read, and what a page may say about one meanwhile.
const servers: Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });
const text = (s: string) => { const b = Buffer.alloc(4); b.writeUInt32LE(s.length); return Buffer.concat([b, Buffer.from(s)]); };

/** A listed node behind an address that answers for it while it is gone. */
async function listed() {
  const wallet = Keypair.generate().publicKey, key = Keypair.generate().publicKey, address = Keypair.generate().publicKey;
  const list = canonical(checkManifest({ v: 1, name: 'Miner', authority: wallet.toBase58(), nodeKey: key.toBase58(), models: [{ id: 'llama3.2-3b', context: 4096, maxOutput: 1024, price: { input: 500_000, output: 1_000_000 } }] }));
  const now = { off: true, model: 'up', moved: false }, asked: string[] = [];
  const s = createServer((req, res) => {
    asked.push(req.url!);
    if (now.off) return void res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: 'door_closed', message: 'this node is\u001b[31m not connected right now' } }));
    if (req.url === '/v1/manifest') return void res.end(now.moved ? '{}' : list);
    if (req.url === '/health') return void res.end(JSON.stringify({ ok: true, upstream: now.model }));
    res.writeHead(404).end('{}');
  });
  servers.push(s);
  await new Promise<void>((up) => s.listen(0, '127.0.0.1', up));
  const data = Buffer.concat([Buffer.from(ACCOUNT.Provider), wallet.toBuffer(), key.toBuffer(), text(`http://127.0.0.1:${(s.address() as AddressInfo).port}`), manifestHash(Buffer.from(list)), Buffer.alloc(4), Buffer.from([1]), Buffer.alloc(300)]);
  let reads = 0;
  const conn = { getProgramAccounts: async () => (reads++, [{ pubkey: address, account: { data } }]) } as unknown as Connection;
  const reg = new Registry(conn, { allowDev: false, measurements: [] });
  await reg.refresh();
  return { reg, now, asked, address: address.toBase58(), reads: () => reads };
}

describe('a node that was off when the list was read', () => {
  it('is used again as soon as it answers, without another reading of Solana', async () => {
    const t = await listed();
    assert.equal(t.reg.usable().length, 0);
    assert.deepEqual(await t.reg.lookAgain(), [], 'still off');
    t.now.off = false;
    assert.deepEqual(await t.reg.lookAgain(), [t.address]);
    assert.deepEqual([t.reg.usable().map((e) => e.manifest!.name), t.reg.offers('llama3.2-3b').length, t.reads()], [['Miner'], 1, 1]);
    const n = t.asked.length;
    assert.deepEqual([await t.reg.lookAgain(), t.asked.length], [[], n], 'one that is there is left alone');
  });

  it('says what the address answered in its place, in one plain line', async () => {
    const t = await listed();
    assert.equal(t.reg.entries.get(t.address)!.problem, 'not answering: its address says 503 (this node is [31m not connected right now)');
    Object.assign(t.now, { off: false, moved: true });
    await t.reg.lookAgain();
    assert.equal(t.reg.entries.get(t.address)!.problem, 'manifest does not match the hash on chain', 'another price list than the one it is listed with is still that');
  });

  it('does not undo a reading of the list that came in between', async () => {
    const t = await listed(), later = { ...t.reg.entries.get(t.address)! };
    t.now.off = false;
    const looking = t.reg.lookAgain();
    t.reg.entries.set(t.address, later);
    assert.deepEqual(await looking, []);
    assert.equal(t.reg.entries.get(t.address), later);
  });

  it('keeps since when its model server does not answer, and forgets it once it does', async (c) => {
    // A clock that is never twice at the same place, as on a busy machine.
    const clock = Date.now;
    let ticks = 0;
    c.mock.method(Date, 'now', () => clock() + ticks++);
    const t = await listed();
    Object.assign(t.now, { off: false, model: 'down' });
    await t.reg.lookAgain();
    const e = () => t.reg.entries.get(t.address)!;
    await t.reg.checkHealth();
    const since = e().downAt!;
    assert.ok(e().upstream === 'down' && since > 0 && e().askedAt! >= since);
    await new Promise((r) => setTimeout(r, 5));
    await t.reg.checkHealth();
    assert.equal(e().downAt, since);
    t.now.model = 'up';
    await t.reg.checkHealth();
    assert.deepEqual([e().downAt, e().upstream], [undefined, 'up']);
    t.now.off = true;
    await t.reg.checkHealth();
    assert.ok(e().unansweredAt! <= e().askedAt!);
  });

  it('is looked for by a router that reads the list seldom, and such a one is the site\u2019s and the desk\u2019s', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /if \(\(this\.o\.refreshSecs \?\? DEFAULT_REFRESH_SECS\) > LOOK_AGAIN_SECS\) \{\s+this\.lookTimer = setInterval\(\(\) => void this\.o\.registry\.lookAgain\(\)/);
    assert.match(server, /if \(this\.lookTimer\) clearInterval\(this\.lookTimer\);/);
  });
});

const HOUR = 3_600_000, now = Date.UTC(2027, 0, 1, 12), read = now - HOUR / 2;
const entry = (address: string, more: Partial<BoardEntry> = {}): BoardEntry => ({
  address, manifest: { name: `Node ${address}`, models: [{ id: 'one', context: 4096, price: { input: 1, output: 2 } }, { id: 'two', context: 4096, price: { input: 1, output: 2 } }] },
  problem: null, checkedAt: read, account: { registeredAt: BigInt((now - 48 * HOUR) / 1000), settled: 0n, active: true }, ...more,
});
const seen = (e: BoardEntry, more: Partial<Looked>): [string, Looked] => [e.address, { address: e.address, manifest: e.manifest, problem: null, checkedAt: read, askedAt: now - 9_000, ...more }];

describe('what a page says about a node', () => {
  const rows = (listed: BoardEntry[], router: [string, Looked][]) => {
    const entries = asSeen(listed as unknown as RegEntry[], new Map(router));
    return { entries, rows: genesisRows(entries, null, now, []) };
  };
  const of = (listed: BoardEntry[], router: [string, Looked][], address: string) => {
    const g = rows(listed, router);
    return standing(g.rows, address, null, now, notAnswering(g.entries.find((e) => e.address === address)!, []))!;
  };

  it('is the later of the two looks at it', () => {
    const [a, b] = [entry('A'), entry('B', { problem: 'fetch failed', manifest: null })], since = now - 600_000;
    const off = of([a], [seen(a, { unansweredAt: since })], 'A');
    assert.deepEqual([off.state, off.name, off.offSince, off.checkedAt, off.often], ['off', 'Node A', since, now - 9_000, true]);
    assert.equal(of([a], [seen(a, { manifest: null, problem: 'not answering: its address says 503' })], 'A').name, 'Node A', 'it keeps its name');
    const back = of([b], [seen(b, { manifest: entry('B').manifest as RegEntry['manifest'] })], 'B');
    assert.deepEqual([back.state, back.name], ['on', 'Node B']);
    assert.equal(of([a], [seen(a, { unansweredAt: since, askedAt: read - 1, checkedAt: read - 1 })], 'A').state, 'on', 'an older look changes nothing');
    assert.deepEqual([of([a], [], 'A').state, of([a], [], 'A').often], ['on', undefined]);
  });

  it('goes on calling a node that is off what it last called itself', () => {
    const names = new Map([['W', 'Written down']]), gone = { manifest: null, problem: 'fetch failed' };
    const call = (...e: BoardEntry[]) => genesisRows(called(e as unknown as RegEntry[], names), null, now, []).map((r) => r.name);
    assert.deepEqual(call(entry('A'), entry('W', gone), entry('NobodyKnows', gone)), ['Node A', 'Nobo\u2026nows', 'Written down']);
    assert.deepEqual(call(entry('A', gone)), ['Node A']);
    assert.deepEqual(call(entry('W')), ['Node W']);
    assert.deepEqual(call(entry('W', gone)), ['Node W'], 'the newer name wins');
  });

  it('tells its operator that the model server behind it does not answer, as the node itself says', () => {
    const a = entry('A'), since = now - 900_000, s = of([a], [seen(a, { upstream: 'down', downAt: since })], 'A');
    assert.deepEqual([s.state, s.turned], ['on', { models: ['one', 'two'], all: true, since, down: true }]);
    assert.equal(monitorAnswer(s, true).status, 503);
    assert.deepEqual(notAnswering({ ...(a as unknown as RegEntry), upstream: 'down', unansweredAt: since }, []), [], 'one that is off has nothing to say about it');
    const turned = [{ model: 'two', since }];
    assert.deepEqual(notAnswering(a as unknown as RegEntry, turned), turned);
  });

  it('counts no node as answering on /network whose models do not, and offers none of them as a model of the network', () => {
    const all = [entry('A'), entry('B'), entry('C')], away = new Map([['A', ['one', 'two']], ['B', ['two']]]);
    const b = boardRows(all, [], now, new Map(), [], away);
    assert.deepEqual(b.map((r) => [r.address, r.live, r.mute ?? false, r.models.map((m) => m.away ?? false)]), [['A', true, true, [true, true]], ['B', true, false, [false, true]], ['C', true, false, [false, false]]]);
    assert.deepEqual(modelBoard(b).map((m) => [m.id, m.nodes]), [['one', 2], ['two', 1]]);
    assert.deepEqual(inOrder(b, 'newest').map((r) => r.address), ['B', 'C', 'A']);
    assert.deepEqual(inOrder(b, 'newest', 'two').map((r) => r.address), ['C', 'A', 'B']);
    const table = readFileSync(new URL('../../web/src/components/NetworkBoard.tsx', import.meta.url), 'utf8');
    assert.match(table, /its model is not answering right now/);
  });
});
