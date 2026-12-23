import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Keypair, SystemProgram, Transaction } from '@solana/web3.js';
import { ins, pda } from '../src/chain/program.ts';
import { FEE_FLOOR_LAMPORTS } from '../src/provider/node.ts';
import { askToPay, type Offer, paidForLine, paidListing, payerAt, readOffer } from '../src/provider/paidfor.ts';
import { askedToList, DEMO_KEEPS, listingTx, NODE_FEES, ONE_EACH_MS, RENT_MS, PAID_TO, payListings, placesNow, type Desk } from '../../web/src/lib/paylisting.ts';
import type { Seen } from '../../web/src/lib/outside.ts';

// Orrery pays the Solana listing of the next nodes: the node builds the transaction and signs it, the site builds the
// same one again, checks the node from outside, and only then signs and sends.
const payer = Keypair.generate(), mint = Keypair.generate().publicKey, now = Date.UTC(2026, 11, 23, 12, 0, 0);
const blockhash = Keypair.generate().publicKey.toBase58(), hash = new Uint8Array(32).fill(7);
const RENT = 3_807_120, ACCOUNT = 2_039_280;
const nodeOf = (endpoint = 'https://node.example.com') => ({ w: Keypair.generate(), nodeKey: Keypair.generate().publicKey, endpoint });
type N = ReturnType<typeof nodeOf>;
const built = (n: N, over: Partial<Parameters<typeof paidListing>[0]> = {}) => paidListing({ payer: payer.publicKey, wallet: n.w.publicKey, nodeKey: n.nodeKey, endpoint: n.endpoint, manifestHash: hash, mint, rent: RENT, fees: NODE_FEES, blockhash, ...over });
const posted = (tx: Transaction, ...by: Keypair[]) => {
  if (by.length) tx.partialSign(...by);
  return tx.serialize({ requireAllSignatures: false }).toString('base64');
};

function desk(o: { listed?: string[]; seen?: (url: URL) => Seen | null; balance?: number; status?: (n: number) => unknown; now?: () => number; rent?: () => number } = {}) {
  const log = { sent: [] as Transaction[], asked: [] as string[], rents: 0, said: [] as string[] };
  let n = 0, provider = '';
  const w: Desk = {
    payer, mint, pauseMs: 1,
    listed: () => o.listed ?? ['a', 'b', 'c'],
    seen: async (url) => { log.asked.push(url.href); return o.seen?.(url) ?? { kind: 'node', ms: 12, models: 2, upstream: 'up', provider }; },
    log: (l) => log.said.push(l),
    now: o.now,
    conn: {
      getMinimumBalanceForRentExemption: async (bytes: number) => { log.rents += 1; return bytes === 165 ? ACCOUNT : o.rent?.() ?? RENT; },
      getBalance: async () => o.balance ?? 1_000_000_000,
      sendRawTransaction: async (raw: Uint8Array) => { log.sent.push(Transaction.from(raw as Buffer)); return `sig${log.sent.length}`; },
      getSignatureStatuses: async () => ({ context: { slot: 1 }, value: [o.status ? o.status(n++) : { confirmationStatus: 'confirmed', err: null }] }),
    } as unknown as Desk['conn'],
  };
  const d = payListings(w);
  return { d, w, log, pay: (node: N, tx = posted(built(node), node.w), from = '198.51.100.7', at = now) => { provider = pda.provider(node.w.publicKey).toBase58(); return d.pay(tx, from, at); } };
}

describe('a listing Orrery pays for', () => {
  it('is the same transaction on both sides: rent in, the node listed, its USDC account, its key\u2019s fees', () => {
    const n = nodeOf('https://node.example.com:7272/n/4Tf9'), tx = built(n);
    const theirs = listingTx({ payer: payer.publicKey, wallet: n.w.publicKey, nodeKey: n.nodeKey, endpoint: n.endpoint, manifestHash: hash, mint, rent: RENT, fees: NODE_FEES, blockhash });
    assert.ok(tx.serializeMessage().equals(theirs.serializeMessage()));
    assert.equal(tx.instructions.length, 4);
    const read = askedToList(Transaction.from(Buffer.from(posted(tx), 'base64')))!;
    assert.equal(read.wallet.toBase58(), n.w.publicKey.toBase58());
    assert.equal(read.nodeKey.toBase58(), n.nodeKey.toBase58());
    assert.equal(read.endpoint, n.endpoint);
    assert.deepEqual(read.manifestHash, hash);
    assert.equal(tx.serialize({ requireAllSignatures: false }).length < 1_232, true, 'fits in one packet');
  });

  it('is paid for once the node answers from outside, and says how many are left', async () => {
    const n = nodeOf(), { d, log, pay } = desk();
    assert.deepEqual(await d.offer(), { open: true, left: PAID_TO - 3, payer: payer.publicKey.toBase58(), rent: RENT, fees: NODE_FEES });
    const r = await pay(n);
    assert.deepEqual(r, { ok: true, tx: 'sig1', left: PAID_TO - 4, listing: pda.provider(n.w.publicKey).toBase58() });
    assert.deepEqual(log.asked, ['https://node.example.com/health']);
    assert.equal(log.sent[0].verifySignatures(), true);
    assert.equal(log.rents, 2, 'the two rents are read once');
    assert.match(log.said.join(), /^paid for the listing of .{6}: sig1; 19 left$/);
  });

  it('is never anything else: another amount, another payee, one more instruction, no signature', async () => {
    const n = nodeOf(), { log, pay } = desk(), thief = Keypair.generate();
    const extra = built(n).add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: thief.publicKey, lamports: 1 }));
    const twice = built(n);
    twice.instructions = [twice.instructions[1]];
    for (const tx of [
      posted(built(n, { rent: RENT + 1 }), n.w), posted(built(n, { fees: NODE_FEES * 2 }), n.w), posted(extra, n.w), posted(twice, n.w), posted(built(n)),
      posted(built(n, { payer: thief.publicKey }), n.w, thief), 'AAAA', '', 'x'.repeat(3_000),
      posted(new Transaction({ feePayer: payer.publicKey, recentBlockhash: blockhash }).add(ins.updateProvider(n.w.publicKey, { active: true })), n.w),
    ]) assert.deepEqual(await pay(n, tx), { ok: false, text: 'That is not a listing orrerynode.com pays for.' });
    for (const tx of [undefined, 7, { a: 1 }]) assert.equal((await pay(n, tx as unknown as string) as { ok: boolean }).ok, tx === undefined, 'only text is read');
    assert.equal(log.sent.length, 1, 'the one well-made listing');
  });

  it('is not paid for when nothing answers there, something else does, or its model server is off', async () => {
    const other = pda.provider(Keypair.generate().publicKey).toBase58();
    const cases: [Seen, RegExp][] = [
      [{ kind: 'silent' }, /^Orrery pays for a node it can reach\. No answer in eight seconds/],
      [{ kind: 'private' }, /only works inside your own network/],
      [{ kind: 'node', ms: 9, models: 1, upstream: 'down', provider: other }, /model server is not answering/],
      [{ kind: 'node', ms: 9, models: 1, upstream: 'up', provider: other }, /^Another node answers at that address\.$/],
    ];
    for (const [seen, says] of cases) {
      const { log, pay } = desk({ seen: () => seen });
      const r = await pay(nodeOf());
      assert.equal(r.ok, false);
      assert.match((r as { text: string }).text, says);
      assert.equal(log.sent.length, 0);
    }
  });

  it('is one a day from one network, one for each wallet, and stops at the last place', async () => {
    const { d, log, pay } = desk({ listed: Array.from({ length: PAID_TO - 2 }, (_, i) => `n${i}`) });
    const a = nodeOf(), b = nodeOf(), c = nodeOf();
    assert.equal((await pay(a)).ok, true);
    assert.match(((await pay(b)) as { text: string }).text, /one a day from each/);
    assert.deepEqual(await pay(a, undefined, '192.0.2.9'), { ok: false, text: 'This wallet has a listing already.' });
    assert.equal((await pay(b, undefined, '198.51.100.7', now + ONE_EACH_MS)).ok, true, 'the next day');
    assert.equal(d.left(), 0);
    assert.deepEqual((await d.offer()).open, false);
    assert.deepEqual(await pay(c, undefined, '192.0.2.10'), { ok: false, text: 'Every listing Orrery pays for is taken.' });
    assert.equal(log.sent.length, 2);
  });

  it('does not open a place again when a reading of the list comes back short', () => {
    let list = ['a', 'b', 'c', 'd', 'e'];
    const d = payListings({ payer, mint, conn: {} as Desk['conn'], listed: () => list, seen: async () => ({ kind: 'silent' }), log: () => {} });
    assert.equal(d.left(), PAID_TO - 5);
    list = ['a'];
    assert.equal(d.left(), PAID_TO - 5);
  });

  it('is counted by the page itself for the moments the desk is still starting, and not at all where there is none', () => {
    const { d } = desk();
    assert.equal(placesNow(null, 3), PAID_TO - 3);
    // The same number the desk gives a moment later.
    assert.equal(placesNow(null, 3), placesNow(d, 3));
    assert.equal(placesNow(null, PAID_TO + 4), 0);
    assert.equal(placesNow(undefined, 3), null);
  });

  it('leaves the demo the SOL it pays its own way with', async () => {
    const need = RENT + ACCOUNT + NODE_FEES + DEMO_KEEPS;
    const short = desk({ balance: need - 1 });
    assert.deepEqual(await short.pay(nodeOf()), { ok: false, text: 'The wallet that pays for listings is being filled.' });
    assert.equal(short.log.sent.length, 0);
    assert.equal((await desk({ balance: need }).pay(nodeOf())).ok, true);
  });

  it('asks again every hour what an account costs, and right after a transaction that did not go out', async () => {
    let at = now, rent = RENT;
    const { d, log, pay } = desk({ now: () => at, rent: () => rent });
    assert.equal((await d.offer()).rent, RENT);
    rent = 1_408_525;
    at += RENT_MS - 1;
    assert.equal((await d.offer()).rent, RENT);
    at += 1;
    assert.equal((await d.offer()).rent, 1_408_525);
    assert.equal(log.rents, 4);
    const n = nodeOf();
    assert.deepEqual(await pay(n), { ok: false, text: 'That is not a listing orrerynode.com pays for.' }, 'built on the rent of before');
    assert.equal((await pay(n, posted(built(n, { rent: 1_408_525 }), n.w))).ok, true);

    const failing = desk({ now: () => at });
    failing.w.conn.sendRawTransaction = async () => { throw new Error('Transaction simulation failed'); };
    await assert.rejects(failing.pay(nodeOf()), /simulation failed/);
    await failing.d.offer();
    assert.equal(failing.log.rents, 4, 'read again after the failure');
  });

  it('writes down what an operator was told instead of a listing, and never where they are', async () => {
    const n = nodeOf('https://attic.example.net/n/4Tf9'), { log, pay } = desk({ seen: () => ({ kind: 'silent' }) });
    const listing = pda.provider(n.w.publicKey).toBase58().slice(0, 6);
    await pay(n);
    await pay(n, 'AAAA');
    assert.equal(log.said[0], `asked to pay for the listing of ${listing}, answered: Orrery pays for a node it can reach. No answer in eight seconds. A firewall or a modem is usually in the way: open the port, or forward it to the machine with the node.`);
    assert.equal(log.said[1], 'asked to pay for the listing of something else, answered: That is not a listing orrerynode.com pays for.');
    assert.doesNotMatch(log.said.join('\n'), /198\.51|attic|4Tf9/);
  });

  it('counts one the chain refused as not paid for, and one never heard of again as paid', async () => {
    const refused = desk({ status: () => ({ err: { InstructionError: [1, 'x'] } }) }), n = nodeOf();
    assert.match(((await refused.pay(n)) as { text: string }).text, /^Solana refused the listing/);
    assert.equal(refused.d.left(), PAID_TO - 3);
    const quiet = desk({ status: () => null });
    assert.match(((await quiet.pay(n)) as { text: string }).text, /can still arrive/);
    assert.equal(quiet.d.left(), PAID_TO - 4);
  });
});

describe('orrery join, asking to have its listing paid for', () => {
  it('leaves the node\u2019s key enough that it is not asked for SOL a line after being told to send nothing', () => {
    assert.ok(NODE_FEES - FEE_FLOOR_LAMPORTS >= 200 * 5_000, 'two hundred payouts before it says it is running low');
  });

  const AT = new URL('https://pays.example/api/listing');
  const offer: Offer = { open: true, left: 20, payer: payer.publicKey.toBase58(), rent: RENT, fees: NODE_FEES };
  const site = (get: unknown, post: unknown, seen: { body?: string }[] = []) => async (_: string, init?: { body: string }) => {
    seen.push({ body: init?.body });
    return { ok: true, json: async () => (init ? post : get) };
  };

  it('hands over a transaction only the payer still has to sign', async () => {
    const n = nodeOf(), seen: { body?: string }[] = [];
    const r = await askToPay({ at: AT, wallet: n.w, ask: site(offer, { ok: true, tx: 'sig', left: 19, next: 'It is asked\u0007 next.' }, seen), build: async (o) => built(n, { rent: o.rent, fees: o.fees }) });
    assert.deepEqual(r, { tx: 'sig', left: 19, next: 'It is asked  next.' });
    const tx = Transaction.from(Buffer.from(JSON.parse(seen[1].body!).tx, 'base64'));
    assert.deepEqual(tx.signatures.map((s) => [s.publicKey.toBase58(), !!s.signature]), [[payer.publicKey.toBase58(), false], [n.w.publicKey.toBase58(), true]]);
    assert.equal(JSON.stringify(seen).includes(Buffer.from(n.w.secretKey).toString('base64')), false);
  });

  it('goes back to asking for SOL when the site pays for none, says no, or is not there', async () => {
    const n = nodeOf(), go = (get: unknown, post: unknown = null) => askToPay({ at: AT, wallet: n.w, ask: site(get, post), build: async () => built(n) });
    const silent = { no: 'pays.example could not be asked to pay for the listing just now.' };
    assert.deepEqual(await go({ ...offer, open: false, left: 0 }), { no: 'pays.example pays for no listing right now.' });
    assert.deepEqual(await go('<html>'), silent);
    assert.deepEqual(await go(offer, { ok: false, text: 'Every listing\u0007 is taken.' }), { no: 'Every listing  is taken.' });
    assert.deepEqual(await go(offer, {}), silent);
    assert.deepEqual(await askToPay({ at: AT, wallet: n.w, ask: async () => { throw new Error('offline'); }, build: async () => built(n) }), silent);
    assert.deepEqual(await askToPay({ at: AT, wallet: n.w, ask: site(offer, { ok: true, tx: 'x' }), build: async () => { throw new Error('the RPC is busy'); } }), silent);
  });

  it('signs nothing for a site whose payer is the node\u2019s own wallet', async () => {
    const n = nodeOf(), seen: { body?: string }[] = [];
    let builds = 0;
    const r = await askToPay({ at: AT, wallet: n.w, ask: site({ ...offer, payer: n.w.publicKey.toBase58() }, { ok: true, tx: 'x' }, seen), build: async () => (builds++, built(n)) });
    assert.ok('no' in r);
    assert.deepEqual([builds, seen.length], [0, 1], 'nothing built, nothing posted');
  });

  it('asks only the site that was typed, over https unless it is on this computer or its network', () => {
    assert.equal(payerAt('orrerynode.com').href, 'https://orrerynode.com/api/listing');
    assert.equal(payerAt('https://pays.example/for/nodes').href, 'https://pays.example/for/nodes');
    assert.equal(payerAt('http://127.0.0.1:17333').href, 'http://127.0.0.1:17333/api/listing');
    for (const bad of [undefined, '', '--name', 'http://pays.example', 'ftp://pays.example', 'https://a:b@pays.example', 'https://']) assert.throws(() => payerAt(bad), /^Error: --paid-by takes /, String(bad));
  });

  it('reads only an offer that names a wallet and two amounts', () => {
    assert.deepEqual(readOffer({ ...offer, more: 1 }), offer);
    for (const bad of [null, 'x', { ...offer, payer: 'http://x' }, { ...offer, rent: 0 }, { ...offer, fees: 1.5 }, { ...offer, left: '20' }, { ...offer, open: 1 }]) assert.equal(readOffer(bad), null);
  });

  it('says who paid and for how many more', () => {
    assert.match(paidForLine('pays.example', 19), /^pays\.example paid for this node\u2019s listing.*You send nothing\. It does the same for the next 19 nodes$/);
    assert.match(paidForLine('pays.example', 1), /next node$/);
    assert.match(paidForLine('pays.example', 0), /You send nothing$/);
  });
});
