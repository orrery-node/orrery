import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { deskAt, type Get } from '../src/ask.ts';
import { giftOf, KeyBook, keyFrom, keyLine, KeyShelf, keysAt, listOf, nameOf, newKey, PACKS, signedFor, siteOf, type PaidKey } from '../src/desk/key.ts';
import { Prepaid } from '../src/desk/prepaid.ts';
import type { SentPass } from '../src/desk/pass.js';
import { Keypair } from '@solana/web3.js';
import { NO_SOL, type OnePayment, type Settled } from '../src/x402.ts';
import { sealed, sealedFetch } from '../src/sealed-fetch.ts';
import { GIFTS } from '../src/giftlink.ts';

// Answers paid for in advance. What matters: nobody who paid is left without them, no answer is given twice, and nothing the
// site ever holds says which key an answer came with.
const SITE = deskAt('desk.example.com'), room = () => mkdtempSync(join(tmpdir(), 'orrery-key-')), SECRET = new Uint8Array(32).fill(7);
type Bank = { settled: number; /** What the transfer of a payment is called, when it is not the one every sale here has. */ tx?: (header: string) => string; freed: number; short: string | null; ends: Settled; fate: 'landed' | 'lost' | null; before?: () => void };
/** A desk's shelf of keys with a stand-in for Solana, and the way a buyer's computer reaches it. */
function shop(o: { dir?: string; now?: () => number } = {}) {
  const dir = o.dir ?? room(), logged: string[] = [], took: bigint[] = [], held: string[] = [], bank: Bank = { settled: 0, freed: 0, short: null, ends: { signature: 'TX' }, fate: 'landed' };
  const charge = {
    amount: 20_000n, seller: 'desk',
    take: (h: string, units?: bigint) => (h === 'bad' ? 'that is not a payment of x402 version 2' : ({ units, payer: { toBase58: () => 'ANA' }, mark: h, tx: null } as never)),
    free: () => void (bank.freed += 1),
    able: async () => null,
    trouble: async () => bank.short,
    settle: async (p: unknown, before?: (s: string) => void) => { before?.(bank.tx?.((p as { mark: string }).mark) ?? (bank.settled ? `TX${bank.settled}` : 'TX')); bank.before?.(); bank.settled += 1; return bank.ends; },
    fate: async () => bank.fate,
  };
  const desk = new Prepaid({ secret: SECRET, dir, charge, log: (l) => void logged.push(l), took: (u) => void took.push(u), ...(o.now ? { now: o.now } : {}) });
  const get = (async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
    if (new URL(url).pathname !== '/api/key') return new Response('{}', { status: 404 });
    if (init.method === 'GET') return Response.json(await desk.state());
    held.push(init.body!);
    const s = await desk.sell(JSON.parse(init.body!) as never, init.headers['payment-signature'] ?? null);
    return Response.json(s.body, { status: s.status, headers: s.price ? { 'payment-required': `price ${s.price.units}` } : {} });
  }) as unknown as Get;
  return { dir, desk, get, bank, logged, took, held };
}
const payment = (header = 'one'): OnePayment & { asked: (string | null)[] } => { const asked: (string | null)[] = []; return { asked, sign: async (tag) => (asked.push(tag), header), landed: () => undefined, signed: () => asked.length > 0 }; };
const bought = async (s: ReturnType<typeof shop>, key = newKey(SITE.host, 50)) => ({ key, ...(await signedFor(key, SITE, (await keysAt(SITE, s.get))!, s.get, payment())) });

describe('a key that is paid for in advance', () => {
  it('is one line that names its site and how many answers it has, and reads back the same', () => {
    const k = newKey('desk.example.com', 250), line = keyLine(k);
    assert.match(line, /^ork-250-[1-9A-HJ-NP-Za-km-z]{43,44}-desk\.example\.com$/);
    assert.deepEqual(keyFrom(` ${line}\n`), k);
    assert.deepEqual(keyFrom(keyLine(newKey('127.0.0.1:7400', 50))).host, '127.0.0.1:7400');
    assert.notEqual(keyLine(newKey('desk.example.com', 250)), line);
    assert.doesNotMatch(nameOf(k), new RegExp(line.split('-')[2].slice(0, 8)));
  });

  it('finds its site: with https on the internet, and as it is on this computer', () => {
    assert.deepEqual(['desk.example.com', '127.0.0.1:7400', 'localhost:7400', '192.168.1.20:7400'].map((h) => deskAt(siteOf(keyFrom(keyLine(newKey(h, 50))))).href), ['https://desk.example.com/api/try', 'http://127.0.0.1:7400/api/try', 'http://localhost:7400/api/try', 'http://192.168.1.20:7400/api/try']);
  });

  it('says what is wrong with a key without repeating it', () => {
    const line = keyLine(newKey('desk.example.com', 50));
    for (const wrong of [undefined, '', 'sk-abc', line.replace('ork-50', 'ork-51'), line.slice(0, 20), line.replace(/-desk.*/, '')]) {
      assert.throws(() => keyFrom(wrong), (e: Error) => /--key takes a key that was paid for in advance/.test(e.message) && !(wrong && wrong.length > 8 && e.message.includes(wrong.slice(7))));
    }
    assert.throws(() => keyFrom('x', 'ORRERY_KEY'), /^Error: ORRERY_KEY takes/);
  });

  it('makes the same list on every computer, and another one for every site', async () => {
    const k = newKey('desk.example.com', 50), a = await listOf(k), b = await listOf(keyFrom(keyLine(k))), other = await listOf({ ...k, host: 'other.example' });
    const said = (l: Awaited<ReturnType<typeof listOf>>) => l.map((x) => Buffer.from(x.element).toString('hex'));
    assert.deepEqual(said(a), said(b));
    assert.equal(new Set([...said(a), ...said(other)]).size, 100);
  });

  it('is sold for one payment of the whole sum, and the desk never sees the key nor what comes back', async () => {
    const s = shop(), pay = payment(), key = newKey(SITE.host, 50), said = (await keysAt(SITE, s.get))!;
    assert.deepEqual([said.charge, said.packs], ['0.02', [{ answers: 50, usd: '1.00' }, { answers: 250, usd: '5.00' }, { answers: 1_000, usd: '20.00' }]]);
    const { passes } = await signedFor(key, SITE, said, s.get, pay);
    assert.deepEqual([pay.asked, s.bank.settled, s.took, passes.length, new Set(passes.map((p) => p.i)).size], [['price 1000000'], 1, [1_000_000n], 50, 50]);
    const seen = s.held.join() + readFileSync(join(s.dir, 'keys-sold.json'), 'utf8') + s.logged.join();
    for (const p of passes) assert.ok(!seen.includes(p.i) && !seen.includes(p.o));
    assert.ok(!seen.includes(keyLine(key).split('-')[2]));
    assert.match(s.logged[0], /^ANA bought a key with 50 answers for \$1\.00 \(TX\)$/);
  });

  it('gives each answer once, also after the desk has started again', async () => {
    const s = shop(), { passes } = await bought(s), [a, b, c] = passes;
    assert.equal(await s.desk.take(a), true);
    assert.equal(await s.desk.take(a), false, 'it is being answered');
    s.desk.answered(a);
    assert.equal(await s.desk.take(a), false);
    assert.equal(await s.desk.take(b), true);
    s.desk.back(b);
    assert.equal(await s.desk.take(b), true, 'nobody answered, so it is good again');
    s.desk.answered(b);
    const again = shop({ dir: s.dir });
    assert.deepEqual([await again.desk.take(a), await again.desk.take(b), await again.desk.take(c)], [false, false, true]);
    assert.equal(statSync(join(s.dir, 'keys-used.txt')).mode & 0o077, 0);
    // Nothing written down puts an answer next to a sale: the marks are of numbers the desk had never seen when it signed.
    const list = (await listOf(keyFrom(keyLine((await bought(s)).key)))).map((x) => Buffer.from(x.element).toString('base64'));
    assert.ok(list.every((e) => !readFileSync(join(s.dir, 'keys-used.txt'), 'utf8').includes(e.slice(0, 22))));
  });

  it('takes no number it did not sign', async () => {
    const s = shop(), { passes } = await bought(s), made: SentPass = { i: Buffer.alloc(32, 1).toString('base64'), o: passes[0].o, paid: true };
    for (const wrong of [made, { ...passes[0], o: passes[1].o }, null, {}, { i: 'x', o: 'y' }, 'text', 7]) assert.equal(await s.desk.take(wrong), false);
    const elsewhere = shop();
    Object.assign(elsewhere, { desk: new Prepaid({ secret: new Uint8Array(32).fill(8), dir: room(), charge: {} as never, log: () => undefined }) });
    assert.equal(await elsewhere.desk.take(passes[0]), false, 'another desk has another key');
  });

  it('has the list signed again for nothing, wherever the line is typed', async () => {
    const s = shop(), first = await bought(s), said = (await keysAt(SITE, s.get))!, there = await signedFor(keyFrom(keyLine(first.key)), SITE, said, s.get);
    assert.deepEqual(there.passes, first.passes);
    assert.equal(s.bank.settled, 1);
    const after = await signedFor(first.key, SITE, said, shop({ dir: s.dir }).get);
    assert.deepEqual(after.passes, first.passes, 'and after the desk has started again');
    await assert.rejects(signedFor(newKey(SITE.host, 50), SITE, said, s.get), /desk\.example\.com has not been paid for this key/);
  });

  it('charges nothing for what it cannot sell', async () => {
    const s = shop(), key = newKey(SITE.host, 50), said = (await keysAt(SITE, s.get))!, list = (await listOf(key)).map((x) => Buffer.from(x.element).toString('base64'));
    s.bank.short = 'that wallet does not hold enough USDC';
    await assert.rejects(signedFor(key, SITE, said, s.get, payment()), /That wallet does not hold enough USDC/);
    s.bank.short = NO_SOL;
    await assert.rejects(signedFor(key, SITE, said, s.get, payment()), /no SOL left for the network fee.*Nothing was charged/);
    s.bank.short = null;
    const no = async (body: unknown, header: string | null = 'one') => { const r = await s.desk.sell(body as never, header); return [r.status, r.body.error]; };
    assert.deepEqual(await no({ answers: 60, list }), [400, 'A key here has 50, 250 or 1,000 answers.']);
    for (const wrong of [undefined, [], list.slice(1), [...list.slice(1), 'x'], 'text']) assert.deepEqual(await no({ answers: 50, list: wrong }), [400, 'That is not the list of a key.']);
    assert.deepEqual(await no({ answers: 50, list: [...list.slice(1), Buffer.alloc(32, 255).toString('base64')] }), [400, 'That is not the list of a key. Nothing was charged.']);
    assert.deepEqual(await no({ answers: 50, list }, 'bad'), [402, 'That is not a payment of x402 version 2. Nothing was charged.']);
    assert.deepEqual([s.bank.settled, s.took, existsSync(join(s.dir, 'keys-sold.json'))], [0, [], false]);
    s.bank.ends = { why: 'the payment did not reach Solana in time' };
    await assert.rejects(signedFor(key, SITE, said, s.get, payment()), /The payment did not reach Solana in time\. Buy it again with a new payment/);
    assert.equal((await s.desk.sell({ answers: 50, list }, null)).status, 402, 'and it is not sold');
  });

  it('loses no payment: not when Solana cannot be asked, nor when the desk stops right after sending', async () => {
    const s = shop(), key = newKey(SITE.host, 50), said = (await keysAt(SITE, s.get))!;
    s.bank.ends = { unknown: 'TX' };
    s.bank.fate = null;
    await assert.rejects(signedFor(key, SITE, said, s.get, payment()), /Ask for the same key again in a few minutes\. Nothing more is charged for it/);
    const second = payment();
    await assert.rejects(signedFor(key, SITE, said, s.get, second), /on its way/);
    assert.equal(second.asked.length, 0, 'it is not asked to pay twice');
    s.bank.fate = 'landed';
    assert.equal((await signedFor(key, SITE, said, s.get)).passes.length, 50);
    assert.deepEqual([s.took, s.bank.settled], [[1_000_000n], 1]);

    const stops = shop(), other = newKey(SITE.host, 50);
    const written: string[] = [];
    stops.bank.before = () => { written.push(readFileSync(join(stops.dir, 'keys-sold.json'), 'utf8')); };
    await signedFor(other, SITE, said, stops.get, payment());
    assert.match(written[0], /"pending":\{"[0-9a-f]{64}":\{[^}]*"tx":"TX"/, 'the sale is on disk before the transfer is sent');
    const dir = room();
    writeFileSync(join(dir, 'keys-sold.json'), written[0]);
    const up = shop({ dir });
    assert.equal((await signedFor(other, SITE, said, up.get)).passes.length, 50);
    assert.deepEqual([up.took, up.bank.settled], [[1_000_000n], 0]);
    const gone = room();
    writeFileSync(join(gone, 'keys-sold.json'), written[0]);
    const lost = shop({ dir: gone });
    lost.bank.fate = 'lost';
    await assert.rejects(signedFor(other, SITE, said, lost.get), /has not been paid for this key/);
  });

  it('is one key for one payment, also when the desk started again in between', async () => {
    const s = shop(), said = (await keysAt(SITE, s.get))!, tx = (h: string) => `TX of ${h}`;
    Object.assign(s.bank, { tx, ends: { signature: tx('one') } });
    const first = newKey(SITE.host, 50), second = newKey(SITE.host, 50);
    await signedFor(first, SITE, said, s.get, payment('one'));
    for (const at of [s, shop({ dir: s.dir })]) {
      Object.assign(at.bank, { tx, ends: { signature: tx('one') } });
      const settled = at.bank.settled;
      await assert.rejects(signedFor(second, SITE, said, at.get, payment('one')), /That payment bought another key already/);
      assert.deepEqual([at.bank.settled, at.took.length], [settled, settled], 'nothing is sent, and nothing is counted as taken');
      assert.equal((await signedFor(first, SITE, said, at.get)).passes.length, 50, 'the key it did buy is as good as before');
    }
    // One that was sent and not heard of since is somebody's too.
    const t = shop(), waits = newKey(SITE.host, 50);
    Object.assign(t.bank, { tx, ends: { unknown: tx('two') }, fate: null });
    await assert.rejects(signedFor(waits, SITE, said, t.get, payment('two')), /Solana does not say yet/);
    await assert.rejects(signedFor(newKey(SITE.host, 50), SITE, said, t.get, payment('two')), /bought another key already/);
    Object.assign(t.bank, { tx, ends: { signature: tx('three') } });
    assert.equal((await signedFor(newKey(SITE.host, 50), SITE, said, t.get, payment('three'))).passes.length, 50, 'and another payment buys another key');
  });

  it('tells an answer that is being given from one that was given', async () => {
    const s = shop(), { passes: [a, b] } = await bought(s);
    assert.deepEqual([await s.desk.take(a), await s.desk.take(a), s.desk.busy(a), s.desk.busy(b), s.desk.busy('text')], [true, false, true, false, false]);
    s.desk.answered(a);
    assert.deepEqual([await s.desk.take(a), s.desk.busy(a)], [false, false]);
  });

  it('is one sale when the same key is asked for twice at once', async () => {
    const s = shop(), key = newKey(SITE.host, 50), said = (await keysAt(SITE, s.get))!;
    const [a, b] = await Promise.all([signedFor(key, SITE, said, s.get, payment('one')), signedFor(key, SITE, said, s.get, payment('two'))]);
    assert.deepEqual(a.passes, b.passes);
    assert.deepEqual([s.bank.settled, s.took.length], [1, 1]);
  });

  it('does not start with a book it cannot read, and does not use what another key signed', async () => {
    const dir = room();
    writeFileSync(join(dir, 'keys-sold.json'), '{"sold":');
    assert.throws(() => shop({ dir }), /says which keys were paid for, and it cannot be read/);
    const s = shop(), said = (await keysAt(SITE, s.get))!;
    await assert.rejects(signedFor(newKey(SITE.host, 50), SITE, { key: Buffer.from((await shop().desk.state()).key, 'base64').reverse().toString('base64') }, s.get, payment()), /signed this key with another key than the one it names to everybody/);
    assert.equal(said.key, (await shop().desk.state()).key, 'the same desk names the same one for as long as it has its wallet');
  });
});

describe('the answers of a key on the computer that uses it', () => {
  const bookOf = (key: PaidKey, get: Get, path: string | null = join(room(), 'keys.json')) => { const shelf = new KeyShelf(path); return { shelf, path, book: new KeyBook(key, SITE, get, shelf) }; };
  /** Asks as ask.ts does: the next one goes along, and the site says whether it had it before. */
  const uses = async (book: KeyBook, s: ReturnType<typeof shop>, n: number) => {
    let tries = 0;
    for (let i = 0; i < n; ) {
      const p = book.next() ?? (await book.renew(), book.next());
      tries += 1;
      if (await s.desk.take(p)) { s.desk.answered(p); book.spent(p!); i += 1; } else book.gone(p!);
    }
    return tries;
  };

  it('are handed out one at a time, kept in a file only its owner reads, and end with words that say so', async () => {
    const s = shop(), { key, passes } = await bought(s), { book, shelf, path } = bookOf(key, s.get);
    shelf.keep(key, { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes });
    const a = book.next()!, b = book.next()!;
    assert.deepEqual([a.i, b.i], [passes[0].i, passes[1].i], 'two questions at once get two');
    book.back(a);
    assert.equal(book.next()!.i, a.i);
    book.spent(a);
    book.spent(b);
    assert.equal(book.left(), 48);
    assert.equal(new KeyBook(key, SITE, s.get, new KeyShelf(path)).left(), 48);
    assert.equal(statSync(path!).mode & 0o077, 0);
    s.desk.take = async () => true;
    assert.equal(await uses(book, s, 48), 48);
    await assert.rejects(book.renew(), /the 50 answers of this key are used\. orrery key buy <50, 250 or 1000> --at desk\.example\.com/);
  });

  it('are found again from the line alone: a server that forgot asks few times for where it was', async () => {
    const s = shop(), { key } = await bought(s), first = bookOf(key, s.get, null);
    assert.equal(first.book.left(), null);
    assert.equal(await uses(first.book, s, 31), 31);
    const second = bookOf(key, s.get, null), tries = await uses(second.book, s, 1);
    assert.ok(tries <= 8, `${tries} tries`);
    await uses(second.book, s, 18);
    await assert.rejects(uses(second.book, s, 1), /the 50 answers of this key are used/);
  });

  it('go on past ones another computer used in the meantime', async () => {
    const s = shop(), { key, passes } = await bought(s), one = bookOf(key, s.get), two = bookOf(key, s.get);
    for (const x of [one, two]) x.shelf.keep(key, { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes });
    await uses(one.book, s, 5);
    const tries = await uses(two.book, s, 1);
    assert.ok(tries <= 4, `${tries} tries`);
    await uses(one.book, s, 10);
    await uses(two.book, s, 34);
    await assert.rejects(uses(one.book, s, 1), /are used/);
  });

  it('are all given, however far apart two computers got and however they take turns', async () => {
    const s = shop(), key = newKey(SITE.host, 250), { passes } = await bought(s, key), one = bookOf(key, s.get), two = bookOf(key, s.get);
    for (const x of [one, two]) x.shelf.keep(key, { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes });
    await uses(one.book, s, 10);
    await uses(two.book, s, 110);
    // More of them are gone in a row than it tries before it gives up, and it was half way through the list itself.
    const tries = await uses(one.book, s, 1);
    assert.ok(tries <= 10, `${tries} tries`);
    let turns = 0;
    for (let i = 0; i < 50; i++) turns += (await uses(one.book, s, 1)) + (await uses(two.book, s, 1));
    assert.ok(turns <= 300, `${turns} tries for 100 answers`);
    await uses(one.book, s, 29);
    for (const x of [one, two]) await assert.rejects(uses(x.book, s, 1), /the 250 answers of this key are used/);
  });

  it('are not lost to a file that cannot be read or written', async () => {
    const s = shop(), { key, passes } = await bought(s), kept = { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes }, dir = room(), path = join(dir, 'keys.json');
    // No such file, or no such folder yet: there are no keys.
    assert.deepEqual([new KeyShelf(path).all(), new KeyShelf(join(dir, 'none', 'keys.json')).all()], [{}, {}]);
    assert.equal(new KeyShelf(path).keep(key, kept), true);
    const whole = readFileSync(path, 'utf8');
    for (const odd of [whole.slice(0, -20), '', '[]']) {
      writeFileSync(path, odd);
      const { book, shelf } = bookOf(key, s.get, path);
      assert.throws(() => book.next(), /keeps the keys you paid for, and it is not whole any more\. Move it aside/);
      assert.throws(() => shelf.keep(newKey(SITE.host, 50), kept), /not whole/);
      assert.equal(readFileSync(path, 'utf8'), odd, 'and nothing is written over it');
    }
    writeFileSync(path, whole);
    chmodSync(path, 0o000);
    assert.throws(() => new KeyShelf(path).all(), /it cannot be read \(EACCES\)/);
    chmodSync(path, 0o600);
    // A folder that lets nothing be written: what is known in memory counts, so no number goes along twice.
    const shut = join(room(), 'shut');
    mkdirSync(shut);
    const { shelf, book } = bookOf(key, s.get, join(shut, 'keys.json'));
    shelf.keep(key, kept);
    chmodSync(shut, 0o500);
    assert.equal(await uses(book, s, 3), 3);
    assert.equal(shelf.keep(key, shelf.get(key)!), false);
    assert.equal(book.left(), 47);
    chmodSync(shut, 0o700);
    assert.equal(await uses(book, s, 1), 1);
    assert.equal(new KeyShelf(join(shut, 'keys.json')).get(key)!.passes!.length, 46, 'and is written down when that works again');
  });

  it('do not let a question go unpaid while all that are left are on their way', async () => {
    const s = shop(), { key, passes } = await bought(s), { book, shelf } = bookOf(key, s.get);
    shelf.keep(key, { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes: passes.slice(0, 1) });
    assert.ok(book.next());
    assert.equal(book.next(), null);
    await assert.rejects(book.renew(), /are all being asked for right now/);
  });

  it('go with an AI SDK too, and only to the site the key is for', () => {
    const line = keyLine(newKey('desk.example.com', 50));
    assert.equal(typeof sealed('desk.example.com', { key: line, keys: join(room(), 'keys.json') }).fetch, 'function');
    assert.throws(() => sealed('other.example.com', { key: line }), /this key is for desk\.example\.com, and not for other\.example\.com/);
    assert.throws(() => sealedFetch('desk.example.com', { key: line, pay: Keypair.generate() }), /a key was paid for already/);
    assert.throws(() => sealedFetch('desk.example.com', { key: 'sk-something' }), (e: Error) => /^The key option of sealedFetch takes a key that was paid for in advance/.test(e.message) && !e.message.includes('sk-something'));
  });

  it('come in the sizes every desk sells', () => assert.deepEqual(PACKS, [50, 250, 1_000]));

  it('can be given away as a link: gone from the key at once, and good for somebody with nothing but the link', async () => {
    const s = shop(), { key, passes } = await bought(s), mine = bookOf(key, s.get);
    mine.shelf.keep(key, { line: keyLine(key), at: '2027-01-01T00:00:00.000Z', passes });
    const given = mine.book.give(5), link = keyLine(giftOf(given, key.host));
    assert.deepEqual(given.map((p) => p.i), passes.slice(-5).map((p) => p.i), 'the ones another computer with this key comes to last');
    assert.deepEqual([mine.book.left(), new KeyBook(key, SITE, s.get, new KeyShelf(mine.path)).left()], [45, 45]);
    assert.ok(link.startsWith('https://desk.example.com/gift#gift=') && !link.includes(keyLine(key).split('-')[2]));
    const got = keyFrom(`  ${link}\n`), friend = bookOf(got, s.get), calls = s.held.length;
    assert.deepEqual([got.host, got.answers, got.gift, keyLine(got), friend.book.gift, mine.book.gift], [key.host, 5, given, link, true, false]);
    assert.equal(await uses(friend.book, s, 5), 5);
    assert.equal(s.held.length, calls, 'no site is asked to sign anything for a gift');
    // Typed again it is still used up, and so it is for somebody else with the same link.
    await assert.rejects(new KeyBook(keyFrom(link), SITE, s.get, new KeyShelf(friend.path)).renew(), /the 5 answers of this gift are used, here or by somebody else/);
    await assert.rejects(uses(bookOf(keyFrom(link), s.get).book, s, 1), /the 5 answers of this gift are used/);
    assert.equal(await uses(mine.book, s, 45), 45, 'and the key goes on to its end');
  });

  it('are not given away twice, nor more of them than there are', async () => {
    const s = shop(), { key, passes } = await bought(s), { book, shelf } = bookOf(key, s.get);
    shelf.keep(key, { line: keyLine(key), at: '2027-01-01T00:00:00.000Z', passes: passes.slice(0, 12) });
    const asked = book.next()!, one = book.give(5), two = book.give(5);
    assert.equal(new Set([asked, ...one, ...two].map((p) => p.i)).size, 11);
    assert.throws(() => book.give(5), /this key has 1 answer left to give, and 5 were asked for/);
    assert.equal(book.left(), 2, 'nothing was taken');
    // After another computer used the front of the list, what was skipped may be used. It is not given to anybody.
    shelf.keep(key, { line: keyLine(key), at: '2027-01-01T00:00:00.000Z', passes, step: 4, behind: 3 });
    assert.deepEqual(new KeyBook(key, SITE, s.get, shelf).give(5).map((p) => p.i), passes.slice(42, 47).map((p) => p.i));
    const nowhere = new KeyShelf(null);
    nowhere.keep = () => false;
    nowhere.get = () => ({ line: '', at: '', passes });
    assert.throws(() => new KeyBook(key, SITE, s.get, nowhere).give(5), /cannot be written, so nothing was taken/);
  });

  it('say what is wrong with a gift that lost a piece on the way', () => {
    const p = (n: number): SentPass => ({ i: Buffer.alloc(32, n).toString('base64'), o: Buffer.alloc(64, n).toString('base64'), paid: true }), link = keyLine(giftOf([p(1), p(2), p(3), p(4), p(5)], '127.0.0.1:4100'));
    assert.ok(link.startsWith('http://127.0.0.1:4100/gift#gift='), 'a desk in this house has no certificate');
    assert.equal(siteOf(keyFrom(link)), 'http://127.0.0.1:4100');
    assert.throws(() => keyFrom(link.slice(0, -3)), /a piece of this gift is missing\. Copy the whole link/);
    assert.throws(() => keyFrom('https://orrerynode.com/gift'), /or the link of a gift/);
    assert.deepEqual([...GIFTS], [5, 10, 15]);
    assert.equal(readFileSync(new URL('../src/giftlink.ts', import.meta.url), 'utf8'), readFileSync(new URL('../../web/src/lib/giftlink.ts', import.meta.url), 'utf8'), 'the page and the terminal read the same link');
  });
});
