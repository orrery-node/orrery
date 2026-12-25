// `orrery desk --charge 0.02 --to-holders 20`: a share of what answers are paid goes to the holders of a token, in USDC.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { pda, TOKEN_PROGRAM } from '../src/chain/program.ts';
import { createDesk, startDesk } from '../src/desk/desk.ts';
import { divide, holdersOf, Payout, purseOf, SMALLEST_DIVIDED, SMALLEST_SENT, TOGETHER, type Held, type Purse } from '../src/desk/payout.ts';

const HOUR = 3_600_000, START = Date.parse('2026-12-25T09:00:00Z');
const room = () => mkdtempSync(join(tmpdir(), 'orrery-payout-'));
const wallets = (n: number) => Array.from({ length: n }, (_, i) => `W${String(i).padStart(3, '0')}`);

/** A wallet that pays holders, and can lose the word of what it sent (`lost`) or fail to send to somebody (`refuses`). */
const purse = (held: Held[], o: { closed?: Set<string>; balance?: () => bigint; lost?: () => boolean; refuses?: string; landed?: (tx: string) => boolean } = {}) => {
  const got: Record<string, bigint> = {}, sends: string[][] = [], reads = { holders: 0, payable: 0 };
  let n = 0;
  const p: Purse = {
    holders: async () => { reads.holders += 1; return { slot: 700 + reads.holders, held }; },
    payable: async (list) => { reads.payable += 1; return new Set(list.filter((w) => !o.closed?.has(w))); },
    balance: async () => o.balance?.() ?? 1_000_000_000n,
    send: async (to, sending) => {
      const tx = `TX${++n}`;
      sending(tx, 500 + n);
      sends.push(to.map((x) => x.wallet));
      if (o.refuses && to.some((x) => x.wallet === o.refuses)) throw new Error('custom program error: 0x11');
      for (const x of to) got[x.wallet] = (got[x.wallet] ?? 0n) + x.units;
      if (o.lost?.()) throw new Error('fetch failed');
      return tx;
    },
    landed: async (tx) => { if (!o.landed) return false; return o.landed(tx); },
  };
  return { p, got, sends, reads };
};
const paying = (p: Purse, o: { dir?: string; bps?: number; clock?: { t: number }; said?: string[] } = {}) => {
  const clock = o.clock ?? { t: START };
  const s = new Payout({ dir: o.dir ?? room(), bps: o.bps ?? 2_000, token: 'TOKEN', name: '$ORB', purse: p, log: (l) => o.said?.push(l), now: () => clock.t, wait: () => 24 * HOUR });
  return { s, clock, day: async () => { clock.t += 24 * HOUR; await s.work(); } };
};

describe('dividing an amount among the wallets that hold a token', () => {
  it('goes by what each one holds, and never comes to more than there is', () => {
    assert.deepEqual(divide(1_000_000n, [{ wallet: 'a', units: 3n }, { wallet: 'b', units: 1n }]), [{ wallet: 'a', units: 750_000n }, { wallet: 'b', units: 250_000n }]);
    const odd = divide(1_000_000n, [{ wallet: 'a', units: 1n }, { wallet: 'b', units: 1n }, { wallet: 'c', units: 1n }]);
    assert.deepEqual(odd.map((p) => p.units), [333_333n, 333_333n, 333_333n]);
    assert.deepEqual(divide(100n, [{ wallet: 'a', units: 10n ** 15n }, { wallet: 'b', units: 1n }]).map((p) => p.wallet), ['a'], 'a part of nothing is no part');
    assert.deepEqual([divide(100n, []), divide(100n, [{ wallet: 'a', units: 0n }])], [[], []]);
  });
});

describe('the share of a desk that goes to the holders of a token', () => {
  it('waits for its moment and for a dollar, then divides it and sends it', async () => {
    const { p, got, sends, reads } = purse([{ wallet: 'a', units: 3n }, { wallet: 'b', units: 1n }]), said: string[] = [], { s, day } = paying(p, { said });
    s.took(4_990_000n);
    await day();
    assert.deepEqual([reads.holders, sends.length], [0, 0], 'twenty percent of $4.99 is not a dollar, so nobody is read');
    s.took(10_000n);
    await s.work();
    assert.equal(reads.holders, 0, 'a dollar is there, and the moment is not');
    await day();
    assert.equal(SMALLEST_DIVIDED, 1_000_000n);
    assert.deepEqual(got, { a: 750_000n, b: 250_000n });
    assert.deepEqual(said, ['divided $1.00 of what answers were paid among the 2 wallets that hold $ORB', 'sent $1.00 to 2 holders (TX1)']);
    assert.deepEqual(s.state(), {
      percent: 20, token: 'TOKEN', name: '$ORB', without: [], since: '2026-12-25T09:00:00.000Z', divided: '1.00', sent: '1.00', wallets: 2,
      days: [{ at: '2026-12-27T09:00:00.000Z', slot: 701, usd: '1.00', wallets: 2 }],
      transfers: [{ at: '2026-12-27T09:00:00.000Z', tx: 'TX1', usd: '1.00', wallets: 2 }],
    });
    await day();
    assert.deepEqual([reads.holders, sends.length], [1, 1], 'nothing new was paid, so nothing is divided or sent');
  });

  it('adds up what is under ten cents until it is worth a transfer', async () => {
    const { p, got } = purse([{ wallet: 'big', units: 96n }, { wallet: 'small', units: 4n }]), { s, day } = paying(p);
    assert.equal(SMALLEST_SENT, 100_000n);
    for (const now of [undefined, undefined, 120_000n]) {
      s.took(5_000_000n);
      await day();
      assert.equal(got.small, now);
    }
    assert.equal(got.big, 2_880_000n);
  });

  it('keeps a part for a wallet that has no USDC account until it has one', async () => {
    const closed = new Set(['b']), { p, got } = purse([{ wallet: 'a', units: 1n }, { wallet: 'b', units: 1n }], { closed }), { s, day } = paying(p);
    s.took(10_000_000n);
    await day();
    assert.deepEqual(got, { a: 1_000_000n });
    assert.deepEqual([s.state().divided, s.state().sent], ['2.00', '1.00']);
    closed.clear();
    await day();
    assert.deepEqual(got, { a: 1_000_000n, b: 1_000_000n }, 'on the next day, with nothing new to divide');
  });

  it('pays sixteen wallets in one transaction', async () => {
    const { p, sends } = purse(wallets(40).map((wallet) => ({ wallet, units: 1n }))), { s, day } = paying(p);
    s.took(50_000_000n);
    await day();
    assert.equal(TOGETHER, 16);
    assert.deepEqual(sends.map((x) => x.length), [16, 16, 8]);
    assert.equal(s.state().wallets, 40);
  });

  it('pays one at a time after a transfer to several failed, and leaves out only the wallet it fails for', async () => {
    const { p, got, sends } = purse(wallets(5).map((wallet) => ({ wallet, units: 1n })), { refuses: 'W002' }), said: string[] = [], { s, day } = paying(p, { said });
    s.took(25_000_000n);
    await day();
    assert.equal(said.at(-1), 'what holders are due waits: custom program error: 0x11');
    for (let i = 0; i < 4; i++) await s.work();
    assert.deepEqual(got, { W000: 1_000_000n, W001: 1_000_000n, W003: 1_000_000n, W004: 1_000_000n });
    assert.deepEqual(sends.map((x) => x.join()), ['W000,W001,W002,W003,W004', 'W000', 'W001', 'W002', 'W003', 'W004']);
    await day();
    assert.deepEqual(sends.at(-1), ['W002'], 'tried again the next day');
  });

  it('asks what became of a transfer it lost sight of, and pays nobody twice', async () => {
    let lost = true;
    const dir = room(), clock = { t: START }, { p, got, sends } = purse([{ wallet: 'a', units: 1n }], { lost: () => lost, landed: () => true }), first = paying(p, { dir, clock });
    first.s.took(5_000_000n);
    await first.day();
    const kept = JSON.parse(readFileSync(join(dir, 'to-holders.json'), 'utf8')) as { sending: unknown };
    assert.deepEqual(kept.sending, { tx: 'TX1', until: 501, to: [{ wallet: 'a', units: '1000000' }] }, 'written down before it was sent');
    lost = false;
    const again = paying(p, { dir, clock });
    await again.s.work();
    assert.deepEqual([got.a, sends.length, again.s.state().sent, again.s.state().transfers[0].tx], [1_000_000n, 1, '1.00', 'TX1']);
  });

  it('sends nothing while nobody can say what became of the last one', async () => {
    const { p, sends } = purse([{ wallet: 'a', units: 1n }], { lost: () => true, landed: (tx) => { throw new Error(`Solana does not say yet whether ${tx} landed`); } }), said: string[] = [], { s, day } = paying(p, { said });
    s.took(5_000_000n);
    await day();
    s.took(5_000_000n);
    await day();
    assert.equal(sends.length, 1);
    assert.equal(said.at(-1), 'what holders are due waits: Solana does not say yet whether TX1 landed');
  });

  it('pays nobody twice when two copies of the desk share a folder', async () => {
    let has = 0n;
    const dir = room(), clock = { t: START }, held = [{ wallet: 'a', units: 3n }, { wallet: 'b', units: 1n }], { p, got, sends } = purse(held, { balance: () => has }), said: string[] = [];
    const slow: Purse = { ...p, send: async (to, sending) => { await new Promise((r) => setImmediate(r)); return p.send(to, sending); } };
    const one = paying(slow, { dir, clock, said }), two = paying(slow, { dir, clock, said });
    one.s.took(3_000_000n);
    two.s.took(2_000_000n);
    clock.t += 24 * HOUR;
    await Promise.all([one.s.work(), two.s.work()]);
    assert.deepEqual([one.s.state().divided, sends.length], ['1.00', 0], 'what both were paid is divided once');
    has = 9_000_000n;
    await Promise.all([one.s.work(), two.s.work()]);
    assert.deepEqual([sends, got], [[['a', 'b']], { a: 750_000n, b: 250_000n }], 'both were about to send it, and one did');
    assert.equal(said.filter((l) => l.startsWith('what holders are due waits: another copy of this program wrote in ')).length, 2);
    await Promise.all([one.s.work(), two.s.work()]);
    assert.deepEqual([sends.length, one.s.state().sent, two.s.state().sent], [1, '1.00', '1.00'], 'each knows what the other sent');
  });

  it('does not divide the same money again after the desk starts again', async () => {
    const dir = room(), clock = { t: START }, { p, got } = purse([{ wallet: 'a', units: 1n }]), first = paying(p, { dir, clock });
    first.s.took(5_000_000n);
    await first.day();
    const again = paying(p, { dir, clock });
    await again.day();
    assert.deepEqual([got.a, again.s.state().divided, again.s.state().since], [1_000_000n, '1.00', new Date(START).toISOString()]);
    again.s.took(5_000_000n);
    await again.day();
    assert.equal(got.a, 2_000_000n);
  });

  it('says what is missing when the wallet does not hold enough, and pays once it does', async () => {
    let has = 300_000n;
    const { p, got } = purse([{ wallet: 'a', units: 1n }], { balance: () => has }), said: string[] = [], { s, day } = paying(p, { said });
    s.took(5_000_000n);
    await day();
    assert.equal(said.at(-1), 'what holders are due waits: the wallet holds $0.30, and the next holders are due $1.00');
    has = 2_000_000n;
    await s.work();
    assert.equal(got.a, 1_000_000n);
  });

  it('gives the answer that was paid for even when its folder can no longer be written', () => {
    const dir = room(), said: string[] = [], { s } = paying(purse([]).p, { dir, said });
    rmSync(dir, { recursive: true });
    writeFileSync(dir, 'a file where the folder was');
    s.took(5_000_000n);
    assert.match(said[0], /^what was set aside for holders could not be written down, and is with the next payment: /);
    rmSync(dir);
    mkdirSync(dir);
    s.took(10_000n);
    assert.deepEqual([said.length, (JSON.parse(readFileSync(join(dir, 'set-aside.json'), 'utf8')) as { aside: string }).aside], [1, '1002000'], 'twenty percent of both');
  });

  it('chooses a moment within the first day, and later ones half a day to a day and a half apart', async () => {
    const dir = room(), clock = { t: START }, next = () => (JSON.parse(readFileSync(join(dir, 'to-holders.json'), 'utf8')) as { next: number }).next;
    const s = new Payout({ dir, bps: 2_000, token: 'TOKEN', name: null, purse: purse([]).p, log: () => undefined, now: () => clock.t });
    assert.ok(next() >= START && next() < START + 24 * HOUR);
    for (let i = 0; i < 20; i++) {
      clock.t = next();
      await s.work();
      assert.ok(next() >= clock.t + 12 * HOUR && next() < clock.t + 36 * HOUR);
    }
  });
});

describe('who holds a token, read from Solana', () => {
  const token = Keypair.generate().publicKey, program = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
  const slice = (owner: PublicKey, units: bigint) => { const b = Buffer.alloc(40); owner.toBuffer().copy(b); b.writeBigUInt64LE(units, 32); return { account: { data: b } }; };

  it('counts a wallet once, and leaves out pools, empty accounts and the desk itself', async () => {
    const a = Keypair.generate().publicKey, b = Keypair.generate().publicKey, own = Keypair.generate().publicKey, pool = pda.ata(a, token);
    const asked: unknown[] = [], conn = { getProgramAccounts: async (p: PublicKey, o: unknown) => { asked.push([p.toBase58(), o]); return { context: { slot: 42 }, value: [slice(a, 5n), slice(pool, 900n), slice(b, 7n), slice(a, 6n), slice(own, 50n), slice(Keypair.generate().publicKey, 0n)] }; } } as never;
    assert.deepEqual(await holdersOf(conn, token, program, [own.toBase58()]), { slot: 42, held: [{ wallet: a.toBase58(), units: 11n }, { wallet: b.toBase58(), units: 7n }] });
    assert.deepEqual(asked, [[program.toBase58(), { commitment: 'confirmed', withContext: true, dataSlice: { offset: 32, length: 40 }, filters: [{ memcmp: { offset: 0, bytes: token.toBase58() } }] }]]);
    await holdersOf(conn, token, TOKEN_PROGRAM);
    assert.deepEqual((asked[1] as [string, { filters: unknown[] }])[1].filters[0], { dataSize: 165 }, 'the older token program has accounts of one size');
  });

  it('leaves out the wallets the desk\u2019s owner names, and the place tokens are sent to be gone', async () => {
    const a = Keypair.generate().publicKey, shop = Keypair.generate().publicKey, gone = new PublicKey('1nc1nerator11111111111111111111111111111111');
    const conn = { getProgramAccounts: async () => ({ context: { slot: 1 }, value: [slice(a, 5n), slice(shop, 900n), slice(gone, 7n)] }) } as never;
    const p = purseOf(conn, Keypair.generate(), Keypair.generate().publicKey, 6, token, program, [shop.toBase58()]);
    assert.deepEqual((await p.holders()).held, [{ wallet: a.toBase58(), units: 5n }]);
  });

  it('says what to do when the RPC does not list holders', async () => {
    const conn = { getProgramAccounts: async () => { throw new Error('410 Gone: excluded from account secondary indexes'); } } as never;
    await assert.rejects(holdersOf(conn, token, program), /this Solana RPC does not list who holds a token \(410 Gone: .*\)\. Name one that does with --rpc/);
  });

  it('sends only to an account that is open, not frozen and still the wallet\u2019s own', async () => {
    const usdc = Keypair.generate().publicKey, wallet = Keypair.generate(), [open, frozen, handed, none, other] = Array.from({ length: 5 }, () => Keypair.generate().publicKey);
    const at = (owner: PublicKey, state: number, by = TOKEN_PROGRAM) => { const b = Buffer.alloc(77); owner.toBuffer().copy(b); b[76] = state; return { owner: by, data: b }; };
    const there = new Map([[open, at(open, 1)], [frozen, at(frozen, 2)], [handed, at(none, 1)], [other, at(other, 1, program)]].map(([w, a]) => [pda.ata(w as PublicKey, usdc).toBase58(), a]));
    let has: Buffer | null = Buffer.alloc(8), height = 100;
    has.writeBigUInt64LE(1_250_000n);
    const seen: Record<string, unknown> = { DONE: { confirmationStatus: 'confirmed', err: null }, BAD: { confirmationStatus: 'finalized', err: {} }, EARLY: { confirmationStatus: 'processed', err: null } };
    const p = purseOf({
      getMultipleAccountsInfo: async (list: PublicKey[]) => list.map((k) => there.get(k.toBase58()) ?? null),
      getAccountInfo: async () => (has ? { data: has } : null),
      getBlockHeight: async () => height,
      getSignatureStatuses: async ([s]: string[]) => ({ value: [seen[s] ?? null] }),
    } as never, wallet, usdc, 6, token, program);
    assert.deepEqual([...(await p.payable([open, frozen, handed, none, other].map((k) => k.toBase58())))], [open.toBase58()]);
    assert.equal(await p.balance(), 1_250_000n);
    has = null;
    assert.equal(await p.balance(), 0n);
    assert.deepEqual([await p.landed('DONE', 120), await p.landed('BAD', 120)], [true, false]);
    await assert.rejects(p.landed('EARLY', 90), /does not say yet whether EARLY landed/);
    await assert.rejects(p.landed('LOST', 120), /does not say yet whether LOST landed/, 'it can still land');
    height = 121;
    assert.equal(await p.landed('LOST', 120), false, 'too late for it now');
  });
});

describe('starting a desk with --to-holders', () => {
  const start = (o: Record<string, unknown>) => startDesk({ wallet: Keypair.generate(), home: room(), rpc: 'http://127.0.0.1:1', ...o } as Parameters<typeof startDesk>[0]);

  it('is refused without a price, and when too little of the price would be left for the node', async () => {
    await assert.rejects(start({ toHolders: 20 }), /--to-holders is a share of what answers are paid, so it goes with --charge/);
    await assert.rejects(start({ toHolders: 20, charge: 0.01 }), /with 20% for holders, \$0\.008 is left of each payment, .*Raise --charge, or lower --to-holders or --per-answer/);
    await assert.rejects(start({ toHolders: 40, burn: 20, charge: 0.02 }), /with 20% burned and 40% for holders, \$0\.008 is left .*or lower --burn, --to-holders or --per-answer/);
    await assert.rejects(start({ toHolders: 60, burn: 60, charge: 0.02 }), /with 60% burned and 60% for holders, \$0\.00 is left/);
    await assert.rejects(start({ notTo: ['x'], charge: 0.02 }), /--not-to names wallets that take no part in --to-holders, so it goes with that/);
    await assert.rejects(start({ toHolders: 20, notTo: ['binance'], charge: 0.02 }), /--not-to takes addresses of wallets on Solana, not binance/);
    await assert.rejects(start({ toHolders: 120, charge: 0.02 }), /--to-holders is a percent of what each answer is paid, from 0\.01 to 100/);
  });

  it('is refused where what each holder is due could not be kept', async () => {
    const file = join(room(), 'taken');
    writeFileSync(file, '');
    await assert.rejects(start({ toHolders: 20, charge: 0.02, home: join(file, 'desk') }), /--to-holders keeps in .* what each holder is due, and that folder cannot be written to/);
  });

  it('shows on the desk\u2019s page and in its answer to anybody what was sent, with each transaction', async () => {
    const { p } = purse([{ wallet: 'a', units: 1n }]), { s, day } = paying(p), registry = { usable: () => [] };
    s.took(5_000_000n);
    await day();
    const desk = createDesk({ registry, perAnswer: 10_000n, perDay: 1_000_000n, longest: { question: 4096, answer: 400 }, log: () => undefined } as never, { origins: [], models: [], perVisitor: 10, charge: { amount: 20_000n } as never, payout: s });
    assert.deepEqual(desk.toHolders, { percent: 20, token: '$ORB' });
    const page = await (await desk.handle(new Request('http://desk.example/'), '1.2.3.4')).text();
    assert.match(page, /20% of every payment goes to the people who hold <a href="https:\/\/solscan\.io\/token\/TOKEN">\$ORB<\/a>, in USDC\. \$1\.00 sent to 1 wallet since 2026-12-25\./);
    assert.match(page, /nothing to sign and nothing to claim/);
    assert.match(page, /2026-12-26 09:00 UTC: <a href="https:\/\/solscan\.io\/tx\/TX1">\$1\.00 to 1 wallet<\/a>/);
    const told = (await (await desk.handle(new Request('http://desk.example/api/try'), '1.2.3.4')).json()) as { toHolders: unknown };
    assert.deepEqual(told.toHolders, s.state());
  });

  it('is explained in the help and the README with what holders have to do', () => {
    const help = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8'), readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
    assert.match(help, /--to-holders <percent> +that much of every payment goes to the people who hold \$OREY, or the token named with --holders, in USDC/);
    assert.match(readme, /orrery desk --charge 0\.02 --to-holders 20/);
  });
});
