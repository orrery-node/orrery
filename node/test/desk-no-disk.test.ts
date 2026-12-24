import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import bs58 from 'bs58';
import { ACCOUNT } from '../src/chain/program.ts';
import { decodeVoucher, encodeVoucher, signVoucher } from '../src/chain/voucher.ts';
import { cameFrom, roomIn } from '../src/desk/desk.ts';
import { keypairIn, sessionOf, signerOf } from '../src/keys.ts';
import { Channels } from '../src/router/channels.ts';

// A desk on a server that keeps nothing: every restart begins with an empty disk and the wallet alone.
const USDC = Keypair.generate().publicKey, folder = () => mkdtempSync(join(tmpdir(), 'orrery-no-disk-'));
const servers: Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });

const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
const text = (s: string) => { const b = Buffer.alloc(4); b.writeUInt32LE(s.length); return Buffer.concat([b, Buffer.from(s)]); };
type OnChain = { address: PublicKey; payer: PublicKey; provider: PublicKey; session: PublicKey; deposit: bigint; redeemed: bigint; opened: bigint; closing: bigint; mint: PublicKey };
const channelData = (c: OnChain) => Buffer.concat([Buffer.from(ACCOUNT.Channel), c.payer.toBuffer(), c.provider.toBuffer(), c.session.toBuffer(), c.mint.toBuffer(), u64(7n), u64(c.deposit), u64(c.redeemed), Buffer.alloc(32), u64(c.opened), u64(c.closing), Buffer.alloc(8)]);
const providerData = (endpoint: string) => Buffer.concat([Buffer.from(ACCOUNT.Provider), Buffer.alloc(64, 1), text(endpoint), Buffer.alloc(400)]);

/** Solana as this test has it: the channels that are open, the nodes that are listed, and how often it was read. */
function chain() {
  const channels: OnChain[] = [], nodes = new Map<string, string>(), reads: string[] = [];
  const at = (k: PublicKey) => {
    const c = channels.find((x) => x.address.equals(k)), n = nodes.get(k.toBase58());
    return c ? { data: channelData(c) } : n ? { data: providerData(n) } : null;
  };
  const conn = {
    getProgramAccounts: async (_: unknown, o: { filters: { memcmp: { offset: number; bytes: string } }[] }) => {
      reads.push('programs');
      const by = (offset: number) => o.filters.find((f) => f.memcmp.offset === offset)?.memcmp.bytes;
      return channels.filter((c) => c.payer.toBase58() === by(8) && (by(40) === undefined || c.provider.toBase58() === by(40))).map((c) => ({ pubkey: c.address, account: { data: channelData(c) } }));
    },
    getAccountInfo: async (k: PublicKey) => (reads.push('account'), at(k)),
    getMultipleAccountsInfo: async (ks: PublicKey[]) => (reads.push('accounts'), ks.map(at)),
  };
  return { channels, nodes, reads, conn: conn as unknown as Connection };
}

/** A node that keeps the best voucher it was given, as a node does. */
async function node(c: ReturnType<typeof chain>, more: { silent?: boolean } = {}) {
  const address = Keypair.generate().publicKey, holds = new Map<string, { voucher: string | null; owed: bigint }>(), asked: string[] = [];
  const s = createServer((req, res) => {
    const about = new URL(req.url!, 'http://node').searchParams.get('address') ?? '';
    asked.push(about);
    if (more.silent) return res.destroy();
    const h = holds.get(about) ?? { voucher: null, owed: 0n };
    res.end(JSON.stringify({ voucher: h.voucher, owed: String(h.owed) }));
  });
  servers.push(s);
  await new Promise<void>((up) => s.listen(0, '127.0.0.1', up));
  c.nodes.set(address.toBase58(), `http://127.0.0.1:${(s.address() as AddressInfo).port}`);
  return { address, name: address.toBase58(), holds, asked };
}

const opened = (c: ReturnType<typeof chain>, wallet: Keypair, session: Keypair, n: { address: PublicKey }, more: Partial<OnChain> = {}) => {
  const ch: OnChain = { address: Keypair.generate().publicKey, payer: wallet.publicKey, provider: n.address, session: session.publicKey, deposit: 500_000n, redeemed: 0n, opened: 100n, closing: 0n, mint: USDC, ...more };
  c.channels.push(ch);
  return ch;
};
const signed = (session: Keypair, ch: OnChain, units: bigint) => encodeVoucher(signVoucher(signerOf(session), ch.address, units, Buffer.alloc(32, 9)));
const books = (c: ReturnType<typeof chain>, wallet: Keypair, session: Keypair, owedUpTo?: bigint) =>
  new Channels(c.conn, wallet, session, USDC, join(folder(), 'channels.json'), { deposit: 500_000n, topUpBelow: 0n, dailyCap: 1_000_000n, ...(owedUpTo === undefined ? {} : { owedUpTo }) });

describe('the key a desk pays with', () => {
  it('comes out of the wallet: the same one after every restart, another one for another wallet or another use', () => {
    const wallet = Keypair.generate(), key = (w: Keypair, use = 'desk') => sessionOf(w, use).publicKey.toBase58();
    assert.equal(key(wallet), key(Keypair.fromSecretKey(wallet.secretKey)));
    assert.notEqual(key(wallet), key(Keypair.generate()));
    assert.notEqual(key(wallet), key(wallet, 'router'));
    assert.notEqual(key(wallet), wallet.publicKey.toBase58());
  });

  it('never changes from one release to the next', () => {
    assert.equal(sessionOf(Keypair.fromSeed(new Uint8Array(32).fill(7)), 'desk').publicKey.toBase58(), '4Vzyv3zNqJmqeduodruYvXAsQo3JddKTAm8dUNMaHEAn');
  });

  it('is read from a secret as a key file holds it or as wallets export it, and a wrong one is never repeated', () => {
    const wallet = Keypair.generate(), is = (s: string) => keypairIn(s, 'ORRERY_WALLET_KEY').publicKey.toBase58(), mine = wallet.publicKey.toBase58();
    assert.equal(is(JSON.stringify([...wallet.secretKey])), mine);
    assert.equal(is(`  ${bs58.encode(wallet.secretKey)}\n`), mine);
    const other = Uint8Array.from(wallet.secretKey);
    other.set(Keypair.generate().secretKey.subarray(32), 32);
    for (const bad of [bs58.encode(other), bs58.encode(wallet.secretKey.subarray(0, 32)), JSON.stringify([...wallet.secretKey.subarray(0, 63)]), '[1,2', 'abc 0OIl', JSON.stringify(Array(64).fill(300))]) {
      assert.throws(() => is(bad), (e: Error) => e.message.startsWith('ORRERY_WALLET_KEY does not hold a Solana secret key') && !e.message.includes(bad.slice(0, 12)));
    }
  });

  it('is told apart on the command line too, where nothing of it is printed', () => {
    const cwd = fileURLToPath(new URL('..', import.meta.url)), secret = 'notakeybutprivate';
    const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'desk'], { encoding: 'utf8', cwd, env: { ...process.env, ORRERY_HOME: folder(), ORRERY_WALLET_KEY: secret } });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ORRERY_WALLET_KEY does not hold a Solana secret key/);
    assert.ok(!`${r.stdout}${r.stderr}`.includes(secret));
  });
});

describe('a desk that starts with an empty disk', () => {
  it('goes on with every channel its wallet has open, each from the last payment the node holds', async () => {
    const c = chain(), wallet = Keypair.generate(), session = sessionOf(wallet, 'desk'), a = await node(c), b = await node(c);
    const one = opened(c, wallet, session, a, { opened: 50n }), newer = opened(c, wallet, session, a, { opened: 90n }), two = opened(c, wallet, session, b);
    opened(c, wallet, session, b, { opened: 999n, closing: 5n });
    opened(c, wallet, Keypair.generate(), b, { opened: 999n });
    opened(c, Keypair.generate(), session, b, { opened: 999n });
    a.holds.set(newer.address.toBase58(), { voucher: signed(session, newer, 4_000n), owed: 4_000n });
    const ch = books(c, wallet, session), found = await ch.reclaim();
    assert.deepEqual(found.map((x) => [x.provider, x.channel, x.cumulative]).sort(), [[a.name, newer.address.toBase58(), 4_000n], [b.name, two.address.toBase58(), 0n]].sort());
    assert.deepEqual(c.reads, ['programs', 'accounts'], 'Solana is read twice, however many channels there are');
    assert.equal(ch.remaining(a.name), 496_000n);
    assert.equal(decodeVoucher(ch.get(a.name)!.voucher!).cumulative, 4_000n);
    // The next question to either opens nothing and reads nothing.
    assert.equal((await ch.ensure(a.name, 10_000n)).channel, newer.address.toBase58());
    assert.deepEqual(c.reads.length, 2);
    assert.deepEqual(await ch.reclaim(), [], 'and what it has is not looked at again');
    assert.ok(!a.asked.includes(one.address.toBase58()));
  });

  it('signs for an answer that was under way when it stopped, and not for more than that', async () => {
    const c = chain(), wallet = Keypair.generate(), session = sessionOf(wallet, 'desk'), n = await node(c), ch = opened(c, wallet, session, n);
    n.holds.set(ch.address.toBase58(), { voucher: signed(session, ch, 4_000n), owed: 9_000n });
    assert.equal((await books(c, wallet, session, 20_000n).reclaim())[0].cumulative, 4_000n);
    assert.deepEqual(await books(c, wallet, session, 4_999n).reclaim(), []);
    assert.deepEqual(await books(c, wallet, session).reclaim(), [], 'a router keeps to what it always did');
  });

  it('takes nobody else\u2019s word for a payment, and does not take silence for one either', async () => {
    const c = chain(), wallet = Keypair.generate(), session = sessionOf(wallet, 'desk'), liar = await node(c), quiet = await node(c, { silent: true });
    const ch = opened(c, wallet, session, liar), away = opened(c, wallet, session, quiet);
    liar.holds.set(ch.address.toBase58(), { voucher: signed(Keypair.generate(), ch, 400_000n), owed: 400_000n });
    const mine = books(c, wallet, session, 20_000n);
    assert.deepEqual(await mine.reclaim(), []);
    await assert.rejects(mine.ensure(quiet.name, 1n), new RegExp(`${away.address.toBase58().slice(0, 6)}.*a second one is not opened on a guess`));
  });

  it('keeps its records elsewhere when the folder cannot be written to, and says where', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
    const shut = folder(), lines: string[] = [];
    chmodSync(shut, 0o500);
    const own = roomIn(join(shut, 'desk'), (l) => void lines.push(l));
    assert.ok(existsSync(own) && !own.startsWith(shut));
    assert.match(lines[0], /desk cannot be written to \(EACCES\), so this desk keeps its records in .*orrery-desk-/);
    const open = join(folder(), 'a', 'desk');
    assert.equal(roomIn(open, (l) => void lines.push(l)), open);
    assert.deepEqual([lines.length, readdirSync(open)], [1, []]);
  });
});

describe('two desks with one wallet, while a new one takes over', () => {
  it('go on from the later payment, whichever of them signed it, and count it for the day', async () => {
    const c = chain(), wallet = Keypair.generate(), session = sessionOf(wallet, 'desk'), n = await node(c), ch = opened(c, wallet, session, n);
    const mine = books(c, wallet, session);
    await mine.reclaim();
    assert.equal(mine.adopt(n.name, signed(session, ch, 700n)), true);
    assert.deepEqual([mine.get(n.name)!.cumulative, mine.todaySpent()], [700n, 700n]);
    mine.settle(n.name, { requestId: 'r', model: 'muse', inputTokens: 1, outputTokens: 1, cost: 30n });
    assert.equal(decodeVoucher(mine.get(n.name)!.voucher!).cumulative, 730n);
    const elsewhere = opened(c, wallet, session, n);
    for (const not of [null, undefined, '', 'x.y.z', signed(session, ch, 730n), signed(session, ch, 10n), signed(Keypair.generate(), ch, 9_999n), signed(session, elsewhere, 9_999n)]) assert.equal(mine.adopt(n.name, not), false);
    assert.equal(mine.adopt('nobody', signed(session, ch, 9_999n)), false);
    assert.deepEqual([mine.get(n.name)!.cumulative, mine.todaySpent()], [730n, 730n]);
  });
});

describe('the visitor behind a proxy', () => {
  it('is named by the header the owner says the proxy writes', () => {
    const req = { headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2', 'cf-connecting-ip': '203.0.113.7' }, socket: { remoteAddress: '10.0.0.1' } } as unknown as Parameters<typeof cameFrom>[0];
    assert.equal(cameFrom(req, 'CF-Connecting-IP'), '203.0.113.7');
    assert.equal(cameFrom(req, true), '2.2.2.2');
    assert.equal(cameFrom(req, 'fly-client-ip'), '10.0.0.1', 'and is the proxy itself when that header is not there');
  });
});
