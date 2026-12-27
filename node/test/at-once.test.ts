import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import { ACCOUNT } from '../src/chain/program.ts';
import { decodeVoucher } from '../src/chain/voucher.ts';
import { Channels, PayerProblem, type ChannelState } from '../src/router/channels.ts';
import { atOnceFrom, Doors, doorTo, MOST_DOORS, nodeOf, numberOf, roomSaid, SIDE_BY_SIDE } from '../src/router/doors.ts';
import { Router } from '../src/router/server.ts';

const NODE = 'Node1111', soon = () => new Promise((go) => setTimeout(go, 5));
/** Something that ends when it is told to. */
const held = () => { let end!: () => void; const until = new Promise<void>((go) => (end = go)); return { until, end }; };

describe('the doors to a node', () => {
  it('are named after it, the first by its own address', () => {
    assert.deepEqual([1, 2, 16].map((n) => doorTo(NODE, n)), [NODE, `${NODE}#2`, `${NODE}#16`]);
    for (const n of [1, 2, 16]) assert.deepEqual([nodeOf(doorTo(NODE, n)), numberOf(doorTo(NODE, n))], [NODE, n]);
  });

  it('are given out lowest first, and whoever has waited longest gets the next one free', async () => {
    const d = new Doors(() => 2), got: string[] = [];
    const [one, two] = [await d.take(NODE), await d.take(NODE)];
    assert.deepEqual([one, two], [NODE, `${NODE}#2`]);
    assert.ok(d.full(NODE) && !d.full('another'));
    void d.take(NODE).then((x) => got.push(`third at ${x}`));
    void d.take(NODE).then((x) => got.push(`fourth at ${x}`));
    await soon();
    assert.deepEqual([got, d.count(NODE)], [[], { open: 2, waiting: 2 }]);
    d.leave(two);
    await soon();
    assert.deepEqual(got, [`third at ${NODE}#2`]);
    d.leave(one);
    await soon();
    assert.deepEqual(got, [`third at ${NODE}#2`, `fourth at ${NODE}`]);
    d.leave(two), d.leave(one), d.leave(one);
    assert.deepEqual(d.count(NODE), { open: 0, waiting: 0 });
    assert.equal(await d.take(NODE), NODE, 'one question after another stays at the first');
  });

  it('grow and shrink with what the node says, and nobody overtakes those in line', async () => {
    let most = 1;
    const d = new Doors(() => most), got: string[] = [];
    const first = await d.take(NODE);
    void d.take(NODE).then((x) => got.push(`second at ${x}`));
    most = 3;
    void d.take(NODE).then((x) => got.push(`third at ${x}`));
    await soon();
    assert.deepEqual(got, [`second at ${NODE}#2`, `third at ${NODE}#3`]);
    most = 1;
    void d.take(NODE).then((x) => got.push(`fourth at ${x}`));
    d.leave(`${NODE}#2`), d.leave(`${NODE}#3`);
    await soon();
    assert.equal(got.length, 2, 'the node has room for one again, and that one is in');
    d.leave(first);
    await soon();
    assert.equal(got[2], `fourth at ${NODE}`);
  });

  it('are as many as the node says it has room for, holders\u2019 slots left out, and one where it says nothing it could mean', () => {
    assert.deepEqual([{}, { slots: 1 }, { slots: 4 }, { slots: 4, holderSlots: 1 }, { slots: 2, holderSlots: 2 }, { slots: 900 }].map(roomSaid), [1, 1, 4, 3, 1, MOST_DOORS]);
    for (const slots of ['8', 2.5, -3, null, NaN]) assert.equal(roomSaid({ slots }), 1);
    assert.deepEqual([roomSaid({ atOnce: SIDE_BY_SIDE }), roomSaid({ slots: 2, atOnce: SIDE_BY_SIDE })], [8, 2], 'what the operator set comes before what the model server is known for');
  });

  it('are asked for with a whole number from 1 to 16', () => {
    assert.deepEqual([atOnceFrom(undefined), atOnceFrom('4'), atOnceFrom(16)], [1, 4, 16]);
    for (const bad of ['0', '17', '2.5', 'many', '']) assert.throws(() => atOnceFrom(bad), /^Error: --at-once is a whole number from 1 to 16/);
    assert.throws(() => atOnceFrom(0, 'atOnce'), /^Error: atOnce is a whole number/);
  });
});

// Solana as the payment book reads it, with channels that are open there already.
const USDC = Keypair.generate().publicKey, u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
const text = (s: string) => { const b = Buffer.alloc(4); b.writeUInt32LE(s.length); return Buffer.concat([b, Buffer.from(s)]); };
const servers: Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });

async function chain(open: number) {
  const wallet = Keypair.generate(), session = Keypair.generate(), node = Keypair.generate().publicKey, reads: string[] = [], asked: string[] = [];
  const s = createServer((req, res) => {
    asked.push(new URL(req.url!, 'http://node').searchParams.get('address') ?? '');
    res.end(JSON.stringify({ voucher: null, owed: '0' }));
  });
  servers.push(s);
  await new Promise<void>((up) => s.listen(0, '127.0.0.1', up));
  const channels = Array.from({ length: open }, (_, i) => ({ address: Keypair.generate().publicKey, opened: BigInt(100 - i) }));
  const channelData = (opened: bigint) => Buffer.concat([Buffer.from(ACCOUNT.Channel), wallet.publicKey.toBuffer(), node.toBuffer(), session.publicKey.toBuffer(), USDC.toBuffer(), u64(7n), u64(500_000n), u64(0n), Buffer.alloc(32), u64(opened), u64(0n), Buffer.alloc(40)]);
  const providerData = Buffer.concat([Buffer.from(ACCOUNT.Provider), Buffer.alloc(64, 1), text(`http://127.0.0.1:${(s.address() as AddressInfo).port}`), Buffer.alloc(400)]);
  const conn = {
    getProgramAccounts: async () => (reads.push('programs'), channels.map((c) => ({ pubkey: c.address, account: { data: channelData(c.opened) } }))),
    getAccountInfo: async (k: PublicKey) => {
      reads.push('account');
      const c = channels.find((x) => x.address.equals(k));
      return c ? { data: channelData(c.opened) } : k.equals(node) ? { data: providerData } : null;
    },
  } as unknown as Connection;
  const path = join(mkdtempSync(join(tmpdir(), 'orrery-doors-')), 'channels.json');
  const book = () => {
    const b = new Channels(conn, wallet, session, USDC, path, { deposit: 500_000n, topUpBelow: 0n, dailyCap: 10_000_000n });
    let made = 0;
    // Opening is the one thing here that would send a transaction.
    (b as unknown as { open(door: string, deposit: bigint): Promise<ChannelState> }).open = async (door, deposit) => {
      await soon();
      const st: ChannelState = { provider: nodeOf(door), ...(numberOf(door) > 1 ? { door: numberOf(door) } : {}), channel: Keypair.generate().publicKey.toBase58(), id: String(++made), deposit, cumulative: 0n, usageHash: Buffer.alloc(32), voucher: null, openedAt: 1, checkedAt: Date.now() };
      (b as unknown as { map: Map<string, ChannelState> }).map.set(door, st);
      return st;
    };
    return { b, made: () => made };
  };
  return { node: node.toBase58(), channels: channels.map((c) => c.address.toBase58()), reads, asked, path, book };
}
const bill = (cost: bigint) => ({ requestId: '00000000-0000-4000-8000-000000000000', model: 'muse', inputTokens: 1, outputTokens: 1, cost });

describe('a payment book with several channels to one node', () => {
  it('pays each door on a channel of its own, with a running total of its own', async () => {
    const c = await chain(0), { b, made } = c.book(), two = doorTo(c.node, 2);
    const [x, y] = await Promise.all([b.ensure(c.node, 1n), b.ensure(two, 1n)]);
    assert.notEqual(x.channel, y.channel);
    assert.equal(made(), 2);
    b.settle(c.node, bill(300n)), b.settle(two, bill(50n)), b.settle(two, bill(5n));
    assert.deepEqual([b.get(c.node)!.cumulative, b.get(two)!.cumulative, b.todaySpent()], [300n, 55n, 355n]);
    assert.equal(decodeVoucher(b.get(two)!.voucher!).cumulative, 55n);
    assert.deepEqual(b.list().map((s) => s.provider), [c.node, c.node], 'both are to the same node');
    b.forget(two);
    assert.deepEqual([b.get(two), b.get(c.node)!.channel], [undefined, x.channel]);
  });

  it('finds the same channels behind the same doors when it is read from disk again, and an older file as before', async () => {
    const c = await chain(0), { b } = c.book(), two = doorTo(c.node, 2);
    const [x, y] = [await b.ensure(c.node, 1n), await b.ensure(two, 1n)];
    b.settle(c.node, bill(9n)), b.settle(two, bill(4n));
    const again = c.book().b;
    assert.deepEqual([again.get(c.node)!.channel, again.get(two)!.channel, again.get(two)!.cumulative], [x.channel, y.channel, 4n]);
    const kept = (JSON.parse(readFileSync(c.path, 'utf8')) as { channels: { door?: number }[] }).channels;
    assert.deepEqual(kept.map((k) => k.door), [undefined, 2], 'the first is written the way it always was');
  });

  it('goes on with the channels that are open on Solana already, one behind each door, from a single search', async () => {
    const c = await chain(2), { b, made } = c.book(), doors = [1, 2, 3].map((n) => doorTo(c.node, n));
    const got = await Promise.all(doors.map((d) => b.ensure(d, 1n)));
    assert.deepEqual(got.slice(0, 2).map((s) => s.channel), c.channels, 'the newest first');
    assert.ok(!c.channels.includes(got[2]!.channel), 'the third is a new one');
    assert.deepEqual([made(), new Set(got.map((s) => s.channel)).size, c.reads.filter((r) => r === 'programs').length], [1, 3, 1]);
    assert.deepEqual(c.asked, c.channels, 'the node is asked where each stands, once');
  });
});

const ADDRESS = Keypair.generate().publicKey.toBase58();
function routerWith(o: { atOnce?: number; room?: number; paid?: bigint; ensure?: (door: string) => Promise<unknown> }) {
  const have = new Map<string, { channel: string; deposit: bigint; cumulative: bigint }>([[ADDRESS, { channel: 'first', deposit: 2_000_000n, cumulative: o.paid ?? 5n }]]), log: string[] = [], opened: string[] = [];
  const channels = {
    get: (d: string) => have.get(d),
    ensure: o.ensure ?? (async (d: string) => { opened.push(d); await soon(); const s = { channel: `channel to ${d}`, deposit: 2_000_000n, cumulative: 0n }; have.set(d, s); return s; }),
  };
  const r = new Router({ port: 0, route: 'price', minReputation: 0.2, registry: { entries: new Map([[ADDRESS, { room: o.room, manifest: { name: 'Halo' } }]]) }, channels, conn: {}, refreshSecs: 60, ...(o.atOnce === undefined ? {} : { atOnce: o.atOnce }), log: (l: string) => void log.push(l) } as unknown as ConstructorParameters<typeof Router>[0]);
  return { r, log, opened, have };
}

describe('a router that asks one node several questions at once', () => {
  it('asks as many as it was told to where the node says it has room, and the next one waits', async () => {
    const { r, opened, log } = routerWith({ atOnce: 3, room: 8 }), seen: string[] = [], jobs = [held(), held(), held(), held()];
    const all = jobs.map((j, i) => r.inLane(ADDRESS, async (door) => { seen.push(door); await j.until; return i; }));
    await new Promise((go) => setTimeout(go, 30));
    assert.deepEqual([...seen].sort(), [ADDRESS, `${ADDRESS}#2`, `${ADDRESS}#3`]);
    assert.deepEqual(opened.sort(), [`${ADDRESS}#2`, `${ADDRESS}#3`]);
    jobs[1]!.end();
    await soon();
    assert.equal(seen[3], `${ADDRESS}#2`);
    for (const j of jobs) j.end();
    assert.deepEqual(await Promise.all(all), [0, 1, 2, 3]);
    assert.ok(log.some((l) => l === 'Halo answers several questions at once: this router now has 2 channels to it, $2.000000 in the new one'), log.join('\n'));
    // A door that is open stays open: nothing is opened twice.
    await Promise.all([1, 2, 3].map(() => r.inLane(ADDRESS, soon)));
    assert.equal(opened.length, 2);
  });

  it('asks one at a time unless it was told to, where the node does not say, and until it has been paid once', async () => {
    for (const o of [{ room: 8 }, { atOnce: 4 }, { atOnce: 4, room: 1 }, { atOnce: 4, room: 8, paid: 0n }]) {
      const { r, opened } = routerWith(o), one = held(), seen: string[] = [];
      const first = r.inLane(ADDRESS, async (d) => { seen.push(d); await one.until; }), second = r.inLane(ADDRESS, async (d) => void seen.push(d));
      await new Promise((go) => setTimeout(go, 15));
      assert.deepEqual([seen, opened, r.atOnce(ADDRESS)], [[ADDRESS], [], 1], JSON.stringify(o, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
      one.end();
      await Promise.all([first, second]);
      assert.deepEqual(seen, [ADDRESS, ADDRESS]);
    }
  });

  it('waits in line when the wallet has no money for another channel, and does not try again with every question', async () => {
    let tried = 0;
    const { r, log } = routerWith({ atOnce: 2, room: 8, ensure: async () => { tried += 1; throw new PayerProblem('your wallet has $0.10 USDC'); } });
    const one = held(), seen: string[] = [], first = r.inLane(ADDRESS, async (d) => { seen.push(d); await one.until; });
    const more = [2, 3].map((n) => r.inLane(ADDRESS, async (d) => (seen.push(d), n)));
    await new Promise((go) => setTimeout(go, 15));
    assert.deepEqual([seen, tried], [[ADDRESS], 1]);
    one.end();
    assert.deepEqual([await first, await Promise.all(more)], [undefined, [2, 3]]);
    assert.deepEqual([seen, tried, r.atOnce(ADDRESS)], [[ADDRESS, ADDRESS, ADDRESS], 1, 1]);
    assert.ok(log.some((l) => l.startsWith('Halo: another channel to it could not be opened (your wallet has $0.10 USDC); questions for it wait in line')), log.join('\n'));
  });

  it('gives the door back when a question fails', async () => {
    const { r } = routerWith({ atOnce: 2, room: 2 });
    await assert.rejects(r.inLane(ADDRESS, async () => { throw new Error('no'); }), /no/);
    assert.equal(await r.inLane(ADDRESS, async (d) => d), ADDRESS);
  });

  it('says once what would spare the wait, and only where the node has the room', async () => {
    for (const [room, lines] of [[8, 1], [undefined, 0]] as const) {
      const { r, log } = routerWith({ room });
      await Promise.all([1, 2, 3].map(() => r.inLane(ADDRESS, soon)));
      assert.equal(log.filter((l) => /^a question waits for Halo, which says it answers 8 at once: with --at-once 4 it would not/.test(l)).length, lines);
    }
  });
});
