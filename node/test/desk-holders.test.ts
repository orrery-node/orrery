// `orrery desk --holders <token>`: who holds a token of the owner's choice asks every day for nothing, and the desk cannot
// tell which of them is asking. The passes are RFC 9497; the numbers here are the ones printed in it.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { getTokenMetadata, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { Keypair, PublicKey } from '@solana/web3.js';
import { METAPLEX_PROGRAM, shown, symbolInMint, symbolOf } from '../src/chain/tokenname.ts';
import { startDesk } from '../src/desk/desk.ts';
import { HolderDay, secretOf, tiersFrom, USUAL_TIERS } from '../src/desk/holders.ts';
import { shelfAt } from '../src/desk/holding.ts';
import { blind, dayKey, good, holdersAt, PassBook, sign, signedByKey, takePasses, unblind, type Key } from '../src/desk/pass.js';
import { HolderBook } from '../src/holder.ts';
import { signerOf } from '../src/keys.ts';

const un = (h: string) => Uint8Array.from(Buffer.from(h, 'hex')), hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const scalar = (h: string) => BigInt(`0x${Buffer.from(h, 'hex').reverse().toString('hex')}`);
const room = () => mkdtempSync(join(tmpdir(), 'orrery-holders-'));

describe('the passes, as RFC 9497 has them (ristretto255-SHA512, VOPRF mode)', () => {
  const KEY: Key = { secret: scalar('e6f73f344b79b379f1a0dd37e07ff62e38d9f71345ce62ae3a9bc60b04ccd909'), publicKey: un('c803e2cc6b05fc15064549b5920659ca4a77b2cca6f04f6b357009335476ad4e') };
  const B = '64d37aed22a27f5191de1c1d69fadb899d8862b58eb4220029e036ec4c1f6706', R = '222a5e897cf59db8145db8d16e597e8facb80ae7d4e26d9881aa6f61d645fc0e';
  const inputs = ['00', '5a'.repeat(17)].map(un), blinds = [B, R].map(scalar);
  const given = ['863f330cc1a1259ed5a5998a23acfd37fb4351a793a5b3c090b642ddc439b945', '90a0145ea9da29254c3a56be4fe185465ebb3bf2a1801f7124bbbadac751e654'];
  const signed = ['aa8fa048764d5623868679402ff6108d2521884fa138cd7f9c7669a9a014267e', 'cc5ac221950a49ceaa73c8db41b82c20372a4c8d63e5dded2db920b7eee36a2a'];
  const proof = 'cc203910175d786927eeb44ea847328047892ddf8590e723c37205cb74600b0a5ab5337c8eb4ceae0494c2cf89529dcf94572ed267473d567aeed6ab873dee08';
  const outputs = [
    'b58cfbe118e0cb94d79b5fd6a6dafb98764dff49c14e1770b566e42402da1a7da4d8527693914139caee5bd03903af43a491351d23b430948dd50cde10d32b3c',
    '8a9a2f3c7f085b65933594309041fc1898d42d0858e59f90814ae90571a6df60356f4610bf816f27afdd84f47719e480906d27ecd994985890e5f539e7ea74b6',
  ];

  it('blinds, signs, proves and finishes with the numbers in the RFC', async () => {
    const mine = await Promise.all(inputs.map((x, i) => blind(x, blinds[i])));
    assert.deepEqual(mine.map((m) => hex(m.element)), given);
    const s = await sign(KEY, given.map(un), scalar('419c4f4f5052c53c45f3da494d2b67b220d02118e0857cdbcf037f9ea84bbe0c'));
    assert.deepEqual([s.elements.map(hex), hex(s.proof)], [signed, proof]);
    assert.deepEqual((await unblind(KEY.publicKey, mine, s)).map((p) => hex(p.output)), outputs);
  });

  it('is good for the key of its day and for no other, and changed by nobody', async () => {
    const secret = new Uint8Array(32).fill(7), today = await dayKey(secret, '2026-12-25'), tomorrow = await dayKey(secret, '2026-12-26'), mine = await Promise.all([blind(), blind(), blind()]);
    const [a, b] = await unblind(today.publicKey, mine, await sign(today, mine.map((m) => m.element)));
    assert.equal(a.input.length, 32);
    assert.deepEqual([await good(today, a), await good(today, b), await good(tomorrow, a), await good(await dayKey(new Uint8Array(32).fill(8), '2026-12-25'), a)], [true, true, false, false]);
    assert.equal(await good(today, { input: a.input, output: b.output }), false);
    assert.equal(await good(today, { input: a.input, output: a.output.subarray(1) }), false);
    assert.deepEqual(await dayKey(secret, '2026-12-25'), today, 'the same after the desk starts again');
  });

  it('carries nothing the desk saw when it signed', async () => {
    const key = await dayKey(new Uint8Array(32).fill(7), '2026-12-25'), mine = await Promise.all([blind(), blind()]), s = await sign(key, mine.map((m) => m.element)), passes = await unblind(key.publicKey, mine, s);
    const seen = [...mine.map((m) => m.element), ...s.elements, s.proof].map(hex).join();
    for (const p of passes) for (const part of [p.input, p.output]) for (let i = 0; i + 6 <= part.length; i += 6) assert.ok(!seen.includes(hex(part.subarray(i, i + 6))));
    // Blinded again, the same number is another one: asking for the same pass twice does not look the same either.
    assert.notDeepEqual((await blind(mine[0].input)).element, mine[0].element);
  });

  it('is thrown away when a visitor was signed for with a key of their own, or the list was changed on the way', async () => {
    const named = await dayKey(new Uint8Array(32).fill(7), '2026-12-25'), marked = await dayKey(new Uint8Array(32).fill(9), '2026-12-25'), mine = await Promise.all([blind(), blind()]), list = mine.map((m) => m.element);
    await assert.rejects(unblind(named.publicKey, mine, await sign(marked, list)), /not signed with the key this desk names for today, so they were thrown away/);
    const right = await sign(named, list);
    assert.equal(await signedByKey(named.publicKey, list, right), true);
    assert.equal(await signedByKey(named.publicKey, list, { ...right, elements: [...right.elements].reverse() }), false);
    assert.equal(await signedByKey(named.publicKey, list, { ...right, elements: right.elements.slice(1) }), false);
    assert.equal(await signedByKey(named.publicKey, list, { ...right, proof: right.proof.map((x, i) => (i === 40 ? x ^ 1 : x)) }), false);
    assert.equal(await signedByKey(named.publicKey, [], { elements: [], proof: right.proof }), false);
  });

  it('is not signed for something that is no point', async () => {
    const key = await dayKey(new Uint8Array(32).fill(7), '2026-12-25');
    for (const h of ['00'.repeat(32), 'ff'.repeat(32), `01${'00'.repeat(31)}`, `ed${'ff'.repeat(30)}7f`, '00'.repeat(31)]) await assert.rejects(sign(key, [un(h)]), /not a point/, h);
  });
});

describe('what a holder gets a day', () => {
  const SUPPLY = 1_000_000_000n, TOKEN = Keypair.generate().publicKey, start = Date.parse('2026-12-25T10:00:00Z');
  const holds = new Map<string, bigint>();
  const wallet = (balance: bigint) => { const k = Keypair.generate(); holds.set(k.publicKey.toBase58(), balance); return k; };
  const day = (o: { now?: () => number; reads?: string[]; down?: () => boolean } = {}) => new HolderDay({
    secret: new Uint8Array(32).fill(3), token: TOKEN.toBase58(), name: '$ORB', tiers: USUAL_TIERS, now: o.now ?? (() => start),
    standing: async (w) => { o.reads?.push(w.toBase58()); if (o.down?.()) throw new Error('fetch failed'); return { mint: TOKEN.toBase58(), balance: holds.get(w.toBase58()) ?? 0n, supply: SUPPLY }; },
  });
  const proof = (k: Keypair, at = start, app = 'desk.example.com') => ({ wallet: k.publicKey.toBase58(), app, at, signature: Buffer.from(signerOf(k)(new TextEncoder().encode(`orrery-holder-check|${app}|${at}`))).toString('base64url') });
  const list = async (n: number) => (await Promise.all(Array.from({ length: n }, () => blind()))).map((b) => Buffer.from(b.element).toString('base64'));

  it('goes by the share of the supply', async () => {
    const d = day();
    for (const [balance, asks, share] of [[0n, 0, '0.0000%'], [99_999n, 0, null], [100_000n, 20, '0.0100%'], [999_999n, 20, null], [1_000_000n, 50, '0.1000%'], [10_000_000n, 100, '1.00%'], [SUPPLY, 100, '100.00%']] as const) {
      const r = await d.give({ proof: proof(wallet(balance)) }, 'desk.example.com');
      assert.equal(r.status, 200);
      assert.equal(r.body.asks, asks, String(balance));
      if (share) assert.equal(r.body.share, share);
    }
    assert.equal(d.offer(), '20 questions a day from 0.01% of the supply of $ORB, 100 from 1%');
    assert.equal(d.most, 100);
  });

  it('is given once a day, and again when the answer to the same list was lost', async () => {
    const reads: string[] = [], d = day({ reads }), k = wallet(100_000n), first = await list(20);
    const a = await d.give({ proof: proof(k), list: first }, 'desk.example.com'), b = await d.give({ proof: proof(k), list: first }, 'desk.example.com');
    assert.equal((a.body.elements as string[]).length, 20);
    assert.deepEqual(a, b);
    assert.deepEqual((await d.give({ proof: proof(k) }, 'desk.example.com')).body, { asks: 20, share: '0.0100%', had: true });
    const more = await d.give({ proof: proof(k), list: await list(20) }, 'desk.example.com');
    assert.deepEqual([more.status, /has had its questions for today/.test(String(more.body.error))], [409, true]);
    assert.equal((await d.give({ proof: proof(k), list: await list(21) }, 'desk.example.com')).status, 400, 'nor more than its share is worth');
  });

  it('is not given twice to a wallet that asks twice at once', async () => {
    const d = day(), k = wallet(100_000n), lists = await Promise.all([list(20), list(20), list(20)]);
    const all = await Promise.all(lists.map((l) => d.give({ proof: proof(k), list: l }, 'desk.example.com')));
    assert.deepEqual(all.map((r) => r.status).sort(), [200, 409, 409]);
  });

  it('is for a signature made for this desk, now, by that wallet', async () => {
    const d = day(), k = wallet(SUPPLY), reads: string[] = [];
    const elsewhere = await d.give({ proof: proof(k, start, 'evil.example') }, 'desk.example.com');
    assert.deepEqual([elsewhere.status, elsewhere.body.error], [400, 'That signature is for evil.example, and this desk was reached at desk.example.com.']);
    assert.equal((await d.give({ proof: proof(k, start - 121_000) }, 'desk.example.com')).status, 401);
    assert.equal((await d.give({ proof: { ...proof(k), wallet: wallet(SUPPLY).publicKey.toBase58() } }, 'desk.example.com')).status, 401);
    for (const odd of [undefined, null, 5, {}, { wallet: 'x' }, []]) assert.equal((await d.give({ proof: odd }, 'desk.example.com')).status, 400, JSON.stringify(odd));
    assert.deepEqual(reads, [], 'and Solana is asked about none of these');
  });

  it('says so when Solana cannot be read, and gives them a moment later', async () => {
    let down = true;
    const d = day({ down: () => down }), k = wallet(100_000n), l = await list(20);
    assert.deepEqual((await d.give({ proof: proof(k), list: l }, 'desk.example.com')).status, 503);
    down = false;
    assert.equal((await d.give({ proof: proof(k), list: l }, 'desk.example.com')).status, 200);
  });

  it('takes a pass once, gives it back when no answer came, and forgets the day at midnight UTC', async () => {
    let now = start;
    const d = day({ now: () => now }), k = wallet(100_000n), s = await d.state(true), mine = await Promise.all([blind(), blind()]);
    const r = (await d.give({ proof: proof(k), list: mine.map((m) => Buffer.from(m.element).toString('base64')) }, 'desk.example.com')).body as { elements: string[]; proof: string; day: string };
    const b = (x: string) => Uint8Array.from(Buffer.from(x, 'base64')), [p, q] = (await unblind(b(s.key), mine, { elements: r.elements.map(b), proof: b(r.proof) })).map((x) => ({ i: Buffer.from(x.input).toString('base64'), o: Buffer.from(x.output).toString('base64') }));
    assert.deepEqual([await d.take(p), await d.take(p), await d.take(q)], [true, false, true]);
    d.back(p);
    assert.deepEqual(await Promise.all([d.take(p), d.take(p), d.take(p)]).then((x) => x.sort()), [false, false, true], 'and not twice at once');
    for (const odd of [null, {}, { i: p.i }, { i: p.i, o: q.o }, { i: 'AAAA', o: p.o }, { i: `${p.i} `, o: p.o }, 'x']) assert.equal(await d.take(odd), false, JSON.stringify(odd));
    d.back(p);
    now = Date.parse('2026-12-26T00:00:01Z');
    assert.equal(await d.take(p), false, 'yesterday\u2019s pass');
    assert.notEqual((await d.state(true)).key, s.key);
    assert.equal((await d.give({ proof: proof(k, now), list: await list(20) }, 'desk.example.com')).status, 200, 'and the wallet has new questions');
  });

  it('is a list its owner writes, where more of the token is worth more', () => {
    assert.deepEqual(tiersFrom('0.01:20,0.1:50,1:100'), USUAL_TIERS);
    assert.deepEqual(tiersFrom(' 0.5% : 5 '), [{ bp: 50, asks: 5 }]);
    for (const odd of ['', '1', '1:0', '0:5', '0.001:5', '101:5', '1:5,1:6', '1:5,0.1:5', '1:5,0.1:9', '1:1001', 'x:5']) assert.throws(() => tiersFrom(odd), /--holder-questions .*as in 0\.01:20,0\.1:50,1:100/, odd);
  });

  it('comes from the wallet of the desk, and from another wallet it is another secret', () => {
    const k = Keypair.fromSeed(new Uint8Array(32).fill(7));
    assert.equal(hex(secretOf(k)), hex(secretOf(Keypair.fromSeed(new Uint8Array(32).fill(7)))));
    assert.notEqual(hex(secretOf(k)), hex(secretOf(Keypair.generate())));
  });
});

describe('the wallet\u2019s side of a day', () => {
  const start = Date.parse('2026-12-25T10:00:00Z'), k = Keypair.generate(), at = 'https://desk.example.com/';
  const desk = (balance: bigint, key = new Uint8Array(32).fill(3)) => {
    const make = (secret: Uint8Array) => new HolderDay({ secret, token: 'T', name: '$ORB', tiers: USUAL_TIERS, now: () => start, standing: async () => ({ mint: 'T', balance, supply: 1_000_000n }) });
    const d = make(new Uint8Array(32).fill(3)), signs = make(key), seen: string[] = [];
    const get = async (url: string, init?: { method?: string; body?: string }) => {
      seen.push(`${init?.method ?? 'GET'} ${url} ${init?.body ?? ''}`);
      if (init?.method !== 'POST') return Response.json(await d.state(true));
      const r = await signs.give(JSON.parse(init.body!), 'desk.example.com');
      return Response.json(r.body, { status: r.status });
    };
    return { d, get, seen };
  };
  const mine = { address: k.publicKey.toBase58(), sign: async (line: Uint8Array) => signerOf(k)(line) };

  it('signs one line that names the desk, and ends with passes the desk takes', async () => {
    const { d, get, seen } = desk(1_000n), said = (await holdersAt(at, get))!, lines: string[] = [];
    const kept = await takePasses(at, { ...mine, sign: async (l) => { lines.push(Buffer.from(l).toString()); return mine.sign(l); } }, said, { get, atMs: start });
    assert.deepEqual(lines, [`orrery-holder-check|desk.example.com|${start}`]);
    assert.ok(kept.asks === 50 && kept.passes.length === 50);
    assert.equal(await d.take((kept as { passes: unknown[] }).passes[0]), true);
    assert.equal(seen.length, 3);
    for (const p of (kept as { passes: { i: string; o: string }[] }).passes) assert.ok(!seen.some((s) => s.includes(p.i) || s.includes(p.o)), 'no pass was seen when it was signed');
    await assert.rejects(takePasses(at, mine, said, { get, atMs: start }), /has had its questions for today/);
  });

  it('hears what it holds when that is too little, and throws passes away that were signed with another key', async () => {
    const poor = desk(5n), said = (await holdersAt(at, poor.get))!;
    assert.deepEqual(await takePasses(at, mine, said, { get: poor.get, atMs: start }), { asks: 0, share: '0.0005%' });
    const marking = desk(1_000n, new Uint8Array(32).fill(4));
    await assert.rejects(takePasses(at, mine, (await holdersAt(at, marking.get))!, { get: marking.get, atMs: start }), /thrown away/);
    assert.equal(await holdersAt(at, async () => Response.json({ error: 'nothing here' }, { status: 404 })), null);
    assert.equal(await holdersAt(at, async () => Response.json({ open: false })), null);
    const asked: string[] = [];
    for (const d of ['https://example.com', 'https://example.com/cats', 'https://example.com/cats/']) await holdersAt(d, async (u: string) => (asked.push(u), Response.json({})));
    assert.deepEqual(asked, ['https://example.com/api/pass', 'https://example.com/cats/api/pass', 'https://example.com/cats/api/pass']);
  });

  it('keeps them for that desk and that day, in a file only its owner can read', () => {
    let now = start;
    const path = join(room(), 'deep', 'passes.json'), passes = [{ i: 'a', o: 'b' }, { i: 'c', o: 'd' }], one = new PassBook(at, shelfAt(path), () => now), other = new PassBook('https://other.example', shelfAt(path), () => now);
    assert.equal(one.next(), null);
    one.keep({ day: '2026-12-25', asks: 2, passes });
    assert.deepEqual([new PassBook(at, shelfAt(path), () => now).next(), other.next()], [passes[0], null]);
    if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o777, 0o600);
    one.spent(passes[0]);
    assert.deepEqual(one.next(), passes[1]);
    now = Date.parse('2026-12-26T00:00:00Z');
    assert.equal(one.next(), null, 'they end with the day');
    for (const broken of ['', 'x', '[]', 'null', '{"orrery.passes/1 desk.example.com":"x"}', '{"orrery.passes/1 desk.example.com":5}']) {
      writeFileSync(path, broken);
      assert.equal(new PassBook(at, shelfAt(path), () => start).next(), null, broken);
    }
    // Two desks of one website, each at a path of its own.
    const store = shelfAt(join(room(), 'p.json')), cats = new PassBook('https://example.com/cats', store, () => start);
    cats.keep({ day: '2026-12-25', asks: 2, passes });
    assert.deepEqual([new PassBook('https://example.com/cats/', store, () => start).next(), new PassBook('https://example.com/dogs', store, () => start).next()], [passes[0], null]);
    const nowhere = new PassBook(at, null, () => start);
    nowhere.keep({ day: '2026-12-25', asks: 2, passes });
    assert.deepEqual(nowhere.next(), passes[0], 'and a page that may store nothing holds them itself');
  });
});

describe('the token of a desk', () => {
  const str = (s: string) => { const b = Buffer.alloc(4 + Buffer.byteLength(s)); b.writeUInt32LE(Buffer.byteLength(s)); b.write(s, 4); return b; };
  const mint = Keypair.generate().publicKey, meta = (symbol: string) => Buffer.concat([Buffer.alloc(32), mint.toBuffer(), str('Orbital Cats'), str(symbol), str('https://example.com/x.json'), Buffer.alloc(4)]);
  const ext = (type: number, data: Buffer) => { const h = Buffer.alloc(4); h.writeUInt16LE(type); h.writeUInt16LE(data.length, 2); return Buffer.concat([h, data]); };
  const own = (symbol: string) => { const b = Buffer.concat([Buffer.alloc(165), Buffer.from([1]), ext(18, Buffer.alloc(64)), ext(19, meta(symbol))]); b[45] = 1; return b; };

  it('is called what its mint says, read the way the token library reads it', async () => {
    const data = own('ORB');
    assert.equal(symbolInMint(data), 'ORB');
    const lib = await getTokenMetadata({ getAccountInfo: async () => ({ data, owner: TOKEN_2022_PROGRAM_ID, lamports: 1, executable: false }) } as never, mint);
    assert.equal(lib?.symbol, 'ORB');
    for (let n = 0; n < data.length; n += 7) assert.doesNotThrow(() => symbolInMint(data.subarray(0, n)));
  });

  it('or what the Metaplex program keeps for it, and only that program', async () => {
    const plain = Buffer.alloc(82), kept = Buffer.concat([Buffer.from([4]), Buffer.alloc(32), mint.toBuffer(), str('Orbital Cats\0\0\0'), str('ORB\0\0\0\0\0\0\0'), str('')]), asked: string[] = [];
    const conn = (owner: PublicKey) => ({ getMultipleAccountsInfo: async (keys: PublicKey[]) => { asked.push(...keys.map(String)); return [{ data: plain, owner: PublicKey.default }, { data: kept, owner }]; } }) as never;
    assert.equal(await symbolOf(conn(METAPLEX_PROGRAM), mint), '$ORB');
    assert.equal(asked[0], mint.toBase58());
    assert.equal(await symbolOf(conn(PublicKey.default), mint), null);
    await assert.rejects(symbolOf({ getMultipleAccountsInfo: async () => [null, null] } as never, mint), /there is no token .* on this network/);
  });

  it('is shown as one short word, or not at all', () => {
    assert.deepEqual(['ORB', '$ORB', ' orb.x ', '\uc624\ube0c'].map(shown), ['$ORB', '$ORB', '$orb.x', '$\uc624\ube0c']);
    for (const odd of [null, '', '$', 'two words', '<b>x</b>', 'x'.repeat(17), 'a\nb', '\u202eORB']) assert.equal(shown(odd), null, String(odd));
  });

  it('is the one a balance is read for, without asking what the network\u2019s own token is', async () => {
    const asked: string[] = [], owner = Keypair.generate().publicKey, account = Buffer.alloc(165);
    account.writeBigUInt64LE(777n, 64);
    const book = new HolderBook({
      getAccountInfo: async (k: PublicKey) => { asked.push(k.toBase58()); return k.equals(mint) ? { owner: TOKEN_2022_PROGRAM_ID, data: Buffer.alloc(82) } : { owner: TOKEN_2022_PROGRAM_ID, data: account }; },
      getTokenSupply: async (k: PublicKey) => { asked.push(`supply ${k}`); return { value: { amount: '10000' } }; }, getTokenAccountsByOwner: async () => ({ value: [] }),
    } as never, 60_000, undefined, { mint });
    assert.deepEqual(await book.standing(owner), { mint: mint.toBase58(), balance: 777n, supply: 10_000n });
    assert.equal(asked[0], mint.toBase58());
    assert.ok(asked.includes(`supply ${mint}`));
  });
});

describe('starting a desk with --holders', () => {
  const start = (o: Record<string, unknown>) => startDesk({ wallet: Keypair.generate(), home: room(), rpc: 'http://127.0.0.1:1', ...o } as Parameters<typeof startDesk>[0]);

  it('is refused for what is no token, beside --members, and for questions without a token', async () => {
    await assert.rejects(start({ holders: 'orb' }), /--holders takes the address of a token on Solana/);
    await assert.rejects(start({ holders: Keypair.generate().publicKey.toBase58(), members: ['ana'] }), /not both\. Run a second desk for the others/);
    await assert.rejects(start({ holderQuestions: '1:5' }), /--holder-questions goes with --holders/);
    await assert.rejects(start({ holders: Keypair.generate().publicKey.toBase58(), holderQuestions: '1:5,2:3' }), /gives a larger share more questions/);
  });

  it('is explained in the help and the README', () => {
    const help = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8'), readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
    assert.match(help, /--holders <token> +/);
    assert.match(help, /--holder <keypair\.json>/);
    assert.match(readme, /orrery desk --holders/);
  });
});
