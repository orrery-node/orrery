import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { pda, TOKEN_PROGRAM } from '../src/chain/program.ts';
import { transferChecked } from '../src/chain/token.ts';
import { Charge, chargedIn, fromHeader, NO_SOL, partsOf, paymentOf, Purse, readPayment, signPayment, termsIn, toHeader, type PriceTag, type Terms, usdOf } from '../src/x402.ts';

// One payment for one answer. The desk puts its own signature under what a stranger wrote, so most of this is what a
// stranger may write.
const SELLER = Keypair.generate(), PAYER = Keypair.generate(), OTHER = Keypair.generate(), MINT = Keypair.generate().publicKey;
const NET = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', BLOCK = Keypair.generate().publicKey.toBase58(), URL_ = 'https://desk.example/api/try';
const TERMS: Terms = { scheme: 'exact', network: NET, amount: '10000', asset: MINT.toBase58(), payTo: SELLER.publicKey.toBase58(), maxTimeoutSeconds: 60, extra: { feePayer: SELLER.publicKey.toBase58(), recentBlockhash: BLOCK } };
const WANT = { amount: 10_000n, mint: MINT, seller: SELLER.publicKey, network: NET };
const tagOf = (t: Partial<Terms> = {}): string => toHeader({ x402Version: 2, error: 'pay', resource: { url: URL_, description: '', mimeType: '' }, accepts: [{ ...TERMS, ...t }] } satisfies PriceTag);
const good = () => paymentOf(TERMS, signPayment(TERMS, PAYER, BLOCK), URL_);

const BUDGET = new PublicKey('ComputeBudget111111111111111111111111111111'), MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'), LIGHTHOUSE = new PublicKey('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95');
const only = (programId: PublicKey, data: Uint8Array, keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] = []) => new TransactionInstruction({ programId, keys, data: Buffer.from(data) });
const limit = (n: number) => { const b = Buffer.alloc(5); b.writeUInt8(2, 0); b.writeUInt32LE(n, 1); return only(BUDGET, b); };
const price = (n: bigint) => { const b = Buffer.alloc(9); b.writeUInt8(3, 0); b.writeBigUInt64LE(n, 1); return only(BUDGET, b); };
const ata = (k: PublicKey, m = MINT) => pda.ata(k, m, TOKEN_PROGRAM);
const move = (o: Partial<Parameters<typeof transferChecked>[0]> = {}) => transferChecked({ from: ata(PAYER.publicKey), mint: MINT, to: ata(SELLER.publicKey), owner: PAYER.publicKey, units: 10_000n, decimals: 6, ...o });
const memo = () => only(MEMO, Buffer.from('a nonce'));
/** A payment somebody wrote themselves, signed by whoever they have. */
const written = (ixs: TransactionInstruction[], o: { fee?: PublicKey; by?: Keypair[]; legacy?: boolean } = {}) => {
  const m = new TransactionMessage({ payerKey: o.fee ?? SELLER.publicKey, recentBlockhash: BLOCK, instructions: ixs });
  const tx = new VersionedTransaction(o.legacy ? m.compileToLegacyMessage() : m.compileToV0Message());
  const signs = tx.message.staticAccountKeys.slice(0, tx.message.header.numRequiredSignatures);
  tx.sign((o.by ?? [PAYER]).filter((k) => signs.some((s) => s.equals(k.publicKey))));
  return paymentOf(TERMS, Buffer.from(tx.serialize()).toString('base64'), URL_);
};
/** The same payment with another signature of the same payer under it: whoever holds a key can write as many as they like. */
const signedAgain = (header: string, by = PAYER, slot = 1): string => {
  const { ed25519 } = createRequire(createRequire(import.meta.url).resolve('@solana/web3.js'))('@noble/curves/ed25519') as { ed25519: { CURVE: { n: bigint }; ExtendedPoint: { BASE: { multiply(k: bigint): { toRawBytes(): Uint8Array } } } } };
  const p = fromHeader(header) as { payload: { transaction: string } }, tx = VersionedTransaction.deserialize(Buffer.from(p.payload.transaction, 'base64')), L = ed25519.CURVE.n, sha = (...b: Uint8Array[]) => createHash('sha512').update(Buffer.concat(b)).digest(), le = (b: Uint8Array) => BigInt(`0x${Buffer.from(b).reverse().toString('hex')}`);
  const h = sha(by.secretKey.slice(0, 32)).subarray(0, 32), m = tx.message.serialize(), r = le(randomBytes(64)) % L, R = ed25519.ExtendedPoint.BASE.multiply(r).toRawBytes();
  h[0] &= 248; h[31] = (h[31] & 127) | 64;
  const s = (r + (le(sha(R, by.publicKey.toBytes(), m)) % L) * le(h)) % L;
  tx.signatures[slot] = Buffer.concat([R, Buffer.from(s.toString(16).padStart(64, '0'), 'hex').reverse()]);
  return toHeader({ ...p, payload: { ...p.payload, transaction: Buffer.from(tx.serialize()).toString('base64') } });
};
const usual = () => [limit(20_000), price(1n), move(), memo()];
const no = (header: string | null, why: RegExp, want = WANT) => { const r = readPayment(header, want); assert.equal(typeof r, 'string', 'it was taken'); assert.match(r as string, why); };

describe('one payment for one answer, with x402 on Solana', () => {
  it('is a transfer of what was asked for, signed by the payer and good for the desk to send', () => {
    const p = readPayment(good(), WANT);
    assert.ok(typeof p !== 'string', p as string);
    assert.equal(p.payer.toBase58(), PAYER.publicKey.toBase58());
    assert.equal(p.units, 10_000n);
    assert.equal(p.tx.message.recentBlockhash, BLOCK);
    assert.equal(p.tx.message.staticAccountKeys[0].toBase58(), SELLER.publicKey.toBase58(), 'the desk pays the network fee');
    assert.ok(p.tx.signatures[0].every((b) => b === 0), 'and has not signed yet');
  });

  it('has the four parts the standard names, in its order, and a memo of its own each time', () => {
    const parts = (h: string) => { const p = readPayment(h, WANT); assert.ok(typeof p !== 'string'); return p.tx.message.compiledInstructions.map((ix) => [p.tx.message.staticAccountKeys[ix.programIdIndex].toBase58(), Buffer.from(ix.data)] as const); };
    const a = parts(good()), b = parts(good());
    assert.deepEqual(a.map(([id]) => id), [BUDGET, BUDGET, TOKEN_PROGRAM, MEMO].map((k) => k.toBase58()));
    assert.equal(a[0][1].readUInt32LE(1), 20_000);
    assert.equal(a[1][1].readBigUInt64LE(1), 1n);
    assert.match(a[3][1].toString('utf8'), /^[0-9a-f]{32}$/);
    assert.notDeepEqual(a[3][1], b[3][1]);
  });

  it('is taken in the older form of a transaction, with a wallet\u2019s own checks after it, and with more than the price', () => {
    for (const h of [written(usual(), { legacy: true }), written([...usual(), only(LIGHTHOUSE, Buffer.from([2])), only(LIGHTHOUSE, Buffer.from([17]))]), written([limit(20_000), price(1n), move({ units: 10_001n }), memo()]), written([limit(20_000), price(1n), move()])]) {
      const p = readPayment(h, WANT);
      assert.ok(typeof p !== 'string', p as string);
    }
  });

  it('is taken with as many checks of a wallet\u2019s own as it adds, before the transfer and after it', () => {
    const check = (n: number) => only(LIGHTHOUSE, Buffer.from([n]), [{ pubkey: ata(PAYER.publicKey), isSigner: false, isWritable: false }, { pubkey: PAYER.publicKey, isSigner: true, isWritable: false }]);
    for (const ixs of [[...usual(), ...[2, 3, 4, 5, 6, 7].map(check)], [check(2), check(3), ...usual(), check(4), check(5)], [limit(100_000), price(1n), check(9), check(10), move(), check(17), memo()], [memo(), move(), check(2), price(1n), limit(20_000)]]) {
      const p = readPayment(written(ixs), WANT);
      assert.ok(typeof p !== 'string', p as string);
      assert.deepEqual([p.units, p.named], [10_000n, false]);
    }
    // The checks are a wallet's own program and no other, and the transfer is still looked at when it stands somewhere else.
    no(written([check(2), limit(20_000), price(1n), only(OTHER.publicKey, Buffer.from([2])), move()]), /only a transfer, a memo and a wallet's own checks/);
    no(written([check(2), check(3), limit(20_000), price(1n), move({ to: ata(OTHER.publicKey) })]), /to somebody else/);
    no(written([check(2), limit(20_000), price(1n), check(3), move({ units: 1n })]), /less than an answer costs/);
  });

  it('is taken when a wallet\u2019s checks look at the desk too, and only when all they can do is look', () => {
    const s = SELLER.publicKey, at = (data: number[], isSigner = false, isWritable = false) => only(LIGHTHOUSE, Buffer.from(data), [{ pubkey: s, isSigner, isWritable }, { pubkey: ata(s), isSigner: false, isWritable: false }]);
    for (let n = 2; n <= 17; n++) {
      const p = readPayment(written([at([n, 0, 4]), ...usual(), at([n, 1])]), WANT);
      assert.ok(typeof p !== 'string', p as string);
      assert.equal(p.named, true);
    }
    // The first two write to an account that whoever pays for it signs for, and what comes after the last nobody knows.
    for (const data of [[], [0], [1], [18], [255]]) {
      no(written([...usual(), at(data)]), /checks may be in the payment, and nothing else of that program/);
      no(written([...usual(), only(LIGHTHOUSE, Buffer.from(data))]), /checks may be in the payment, and nothing else of that program/);
    }
  });

  it('is taken from a payer who pays the network fee too, and the desk then signs nothing', async () => {
    const own = { fee: PAYER.publicKey }, p = readPayment(written(usual(), own), WANT);
    assert.ok(typeof p !== 'string', p as string);
    assert.deepEqual([p.alone, p.named, p.payer.toBase58(), p.units, p.tx.signatures.length], [true, false, PAYER.publicKey.toBase58(), 10_000n, 1]);
    const other = readPayment(signedAgain(written(usual(), own), PAYER, 0), WANT);
    assert.ok(typeof other !== 'string', other as string);
    assert.ok(p.mark === other.mark && bs58.encode(p.tx.signatures[0]) !== bs58.encode(other.tx.signatures[0]), 'another signature under the same payment is the same payment');
    // Its own fee may be as high as it likes, and its checks may look at whom they like: nothing of the desk's is in reach.
    assert.ok(typeof readPayment(written([limit(1_400_000), price(5_000_000n), move(), only(LIGHTHOUSE, Buffer.from([5]), [{ pubkey: SELLER.publicKey, isSigner: false, isWritable: false }])], own), WANT) !== 'string');
    // Everything else holds the way it does for the others.
    no(written([limit(20_000), price(1n), move({ to: ata(OTHER.publicKey) })], own), /to somebody else/);
    no(written([limit(20_000), price(1n), move({ units: 9_999n })], own), /less than an answer costs/);
    no(written([limit(20_000), price(1n), move(), SystemProgram.transfer({ fromPubkey: PAYER.publicKey, toPubkey: OTHER.publicKey, lamports: 1 })], own), /only a transfer, a memo/);
    no(written([limit(20_000), price(1n), move({ from: ata(SELLER.publicKey), owner: SELLER.publicKey })], { fee: SELLER.publicKey, by: [SELLER] }), /by nobody else/);
    no(written([limit(20_000), price(1n), move({ owner: OTHER.publicKey })], { fee: PAYER.publicKey, by: [PAYER, OTHER] }), /by nobody else/);
    no(written(usual(), { ...own, by: [] }), /has not signed/);
  });

  it('is told part by part to whoever runs the desk, with no wallet in it', () => {
    const h = written([limit(20_000), price(1n), only(LIGHTHOUSE, Buffer.from([5]), [{ pubkey: SELLER.publicKey, isSigner: false, isWritable: false }]), move(), only(LIGHTHOUSE, Buffer.from([])), only(OTHER.publicKey, Buffer.from([7])), memo()]), said = partsOf(h);
    assert.equal(said, `compute 2, compute 3, check 5 with this desk in it, token 12, check empty, ${OTHER.publicKey.toBase58()} 7, memo`);
    for (const k of [PAYER.publicKey, SELLER.publicKey, ata(PAYER.publicKey), ata(SELLER.publicKey)]) assert.ok(!said.includes(k.toBase58()));
    for (const odd of ['', '!!', toHeader({}), toHeader({ payload: { transaction: 'AAAA' } })]) assert.equal(partsOf(odd), 'it can\u2019t be read');
  });

  it('cannot make the desk sign for anything but the network fee', () => {
    const s = SELLER.publicKey, out = SystemProgram.transfer({ fromPubkey: s, toPubkey: PAYER.publicKey, lamports: 1_000_000 });
    no(written([limit(20_000), price(1n), move(), out]), /network fee and nothing else/);
    no(written([out, limit(20_000), price(1n), move()]), /network fee and nothing else/);
    no(written([limit(20_000), price(1n), move({ from: ata(s), owner: s, to: ata(PAYER.publicKey) })]), /network fee and nothing else|signed by the payer and/);
    no(written([limit(20_000), price(1n), move(), only(MEMO, Buffer.from('x'), [{ pubkey: s, isSigner: true, isWritable: false }])]), /network fee and nothing else/);
    no(written([limit(20_000), price(1n), move(), only(LIGHTHOUSE, Buffer.from([0]), [{ pubkey: s, isSigner: true, isWritable: true }])]), /checks may be in the payment, and nothing else of that program/);
    no(written([limit(20_000), price(1n), move(), only(OTHER.publicKey, Buffer.from([2]), [{ pubkey: s, isSigner: false, isWritable: false }])]), /network fee and nothing else/);
    no(written([limit(20_000), price(1n), move(), transferChecked({ from: ata(s), mint: MINT, to: ata(PAYER.publicKey), owner: PAYER.publicKey, units: 5n, decimals: 6 })]), /one transfer in the payment, and no more/);
  });

  it('has to be the transfer that was asked for: to this desk, of USDC, of enough, from whoever signed', () => {
    no(written([limit(20_000), price(1n), move({ to: ata(OTHER.publicKey) }), memo()]), /to somebody else/);
    no(written([limit(20_000), price(1n), move({ units: 9_999n }), memo()]), /\$0\.009999, less than an answer costs/);
    no(written([limit(20_000), price(1n), move({ mint: OTHER.publicKey }), memo()]), /not of USDC/);
    no(written([limit(20_000), price(1n), move({ decimals: 9 }), memo()]), /not of USDC/);
    no(written([limit(20_000), price(1n), move({ program: OTHER.publicKey }), memo()]), new RegExp(`a part for ${OTHER.publicKey.toBase58()}`));
    no(written([limit(20_000), price(1n), move(), move()]), /one transfer in the payment, and no more/);
    no(written([limit(20_000), price(1n), only(MEMO, Buffer.from('x'), [{ pubkey: PAYER.publicKey, isSigner: true, isWritable: false }])]), /one transfer in the payment/);
    no(written([price(1n), move()]), /once how much compute/);
    no(written([limit(20_000), move()]), /once how much compute/);
    no(written([limit(20_000), price(1n), price(2n), move()]), /once how much compute/);
    no(written(usual(), { fee: OTHER.publicKey, by: [PAYER, OTHER] }), /for the network fee, by this desk/);
  });

  it('is refused unsigned, signed by three, changed after it was signed, or when the desk would pay itself', () => {
    const m = new TransactionMessage({ payerKey: SELLER.publicKey, recentBlockhash: BLOCK, instructions: usual() }).compileToV0Message(), bare = new VersionedTransaction(m);
    const as = (tx: VersionedTransaction | Uint8Array) => paymentOf(TERMS, Buffer.from(tx instanceof VersionedTransaction ? tx.serialize() : tx).toString('base64'), URL_);
    no(as(bare), /has not signed/);
    bare.sign([PAYER]);
    const raw = bare.serialize();
    for (const at of [70, 100, raw.length - 1]) { const bent = Uint8Array.from(raw); bent[at] ^= 1; no(as(bent), /./); }
    no(written([...usual(), only(MEMO, Buffer.from('x'), [{ pubkey: OTHER.publicKey, isSigner: true, isWritable: false }])], { by: [PAYER, OTHER] }), /by nobody else/);
    no(written([limit(20_000), price(1n), move({ from: ata(SELLER.publicKey), owner: SELLER.publicKey })], { by: [SELLER] }), /by nobody else/);
    assert.throws(() => signPayment(TERMS, SELLER, BLOCK), /pay itself/);
  });

  it('may not run up the network fee', () => {
    no(written([limit(1_400_000), price(1n), move()]), /higher network fee/);
    no(written([limit(200_000), price(5_000_000n), move()]), /higher network fee/);
    no(written([limit(20_000), price(2n ** 64n - 1n), move()]), /higher network fee/);
    assert.ok(typeof readPayment(written([limit(20_000), price(500_000n), move()]), WANT) !== 'string', 'ten thousand lamports is still paid');
    no(written([limit(400_001), price(1n), move()]), /higher network fee/);
    // A key costs a dollar or more, and then the desk pays a little more for a wallet that raises the price. Never without end.
    const key = { ...WANT, amount: 1_000_000n };
    assert.ok(typeof readPayment(written([limit(100_000), price(1_000_000n), move({ units: 1_000_000n })]), key) !== 'string', 'a hundred thousand lamports for a key');
    assert.match(String(readPayment(written([limit(100_000), price(1_000_001n), move({ units: 1_000_000n })]), key)), /higher network fee/);
    no(written([limit(100_000), price(1_000_000n), move()]), /higher network fee/);
    no(written([only(BUDGET, Buffer.from([1, 0, 0, 1, 0])), price(1n), move()]), /once how much compute/);
  });

  it('is nothing else a header may hold', () => {
    for (const h of [null, '', 'e30=', '!!', toHeader([]), toHeader({ x402Version: 1 }), toHeader({ x402Version: 2, payload: {} }), toHeader({ x402Version: 2, payload: { transaction: 7 } }), 'A'.repeat(20_000)]) no(h, /not a payment of x402/);
    const tx = signPayment(TERMS, PAYER, BLOCK), as = (accepted: unknown, t = tx) => toHeader({ x402Version: 2, accepted, payload: { transaction: t } });
    no(as({ ...TERMS, network: 'eip155:8453' }), /another network/);
    no(as({ ...TERMS, scheme: 'upto' }), /of another kind/);
    no(as(undefined), /another network/);
    no(as(TERMS, 'AAAA'), /not a transaction/);
    no(as(TERMS, Buffer.alloc(1_300, 1).toString('base64')), /longer than a transaction/);
    assert.equal(fromHeader('bm90IGpzb24='), null);
  });

  it('points to every account by its name: a lookup table hides what the desk would sign', () => {
    const table = { key: OTHER.publicKey, state: { addresses: [ata(PAYER.publicKey), ata(SELLER.publicKey), MINT], authority: undefined, deactivationSlot: 2n ** 64n - 1n, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0 }, isActive: () => true };
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: SELLER.publicKey, recentBlockhash: BLOCK, instructions: usual() }).compileToV0Message([table as never]));
    tx.sign([PAYER]);
    assert.ok(tx.message.addressTableLookups.length);
    no(paymentOf(TERMS, Buffer.from(tx.serialize()).toString('base64'), URL_), /does not spell out/);
  });
});

describe('what a payer agrees to', () => {
  const allow = { mint: MINT, most: 50_000n };
  it('is USDC on Solana up to what they allow', () => {
    assert.deepEqual(termsIn(tagOf(), allow), TERMS);
    assert.match(termsIn(tagOf({ amount: '50001' }), allow) as string, /\$0\.050001 an answer, more than the \$0\.05 you allow\. --most/);
    for (const t of [{ asset: OTHER.publicKey.toBase58() }, { network: 'eip155:8453' }, { scheme: 'upto' as 'exact' }, { amount: '0' }, { amount: '1e4' }, { amount: '-5' }, { payTo: 'nobody' }, { extra: {} as Terms['extra'] }]) assert.match(termsIn(tagOf(t), allow) as string, /other than USDC on Solana/);
    for (const h of [null, 'e30=', toHeader({ accepts: 'all' }), toHeader({ accepts: [null, 7] })]) assert.match(termsIn(h, allow) as string, /other than USDC on Solana/);
    assert.deepEqual(termsIn(toHeader({ accepts: [{ ...TERMS, network: 'eip155:8453' }, TERMS] }), allow), TERMS, 'the one it can pay is found among others');
  });

  it('is signed for once a question, so asking the next node with it never costs a second answer', async () => {
    const purse = new Purse({ wallet: PAYER, ...allow, blockhash: async () => { throw new Error('it asked Solana'); } }), one = purse.forOne(), two = purse.forOne();
    const [a, b, c] = [await one.sign(tagOf(), URL_), await one.sign(tagOf({ amount: '20000' }), URL_), await two.sign(tagOf(), URL_)];
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.ok(typeof readPayment(a, WANT) !== 'string');
  });

  it('reads a recent block itself when the site names none', async () => {
    const mine = Keypair.generate().publicKey.toBase58(), purse = new Purse({ wallet: PAYER, ...allow, blockhash: async () => mine });
    for (const extra of [{ feePayer: TERMS.payTo }, { feePayer: TERMS.payTo, recentBlockhash: 'nonsense' }]) {
      const p = readPayment(await purse.forOne().sign(tagOf({ extra }), URL_), WANT);
      assert.ok(typeof p !== 'string');
      assert.equal(p.tx.message.recentBlockhash, mine);
    }
  });

  it('ends at so much a day: what landed counts all day, and what did not is free again once it is too old to land', async () => {
    let t = Date.parse('2026-12-25T10:00:00Z');
    const purse = new Purse({ wallet: PAYER, ...allow, perDay: 30_000n, blockhash: async () => BLOCK, now: () => t }), pay = async (lands: boolean) => { const o = purse.forOne(); await o.sign(tagOf(), URL_); if (lands) o.landed(); };
    await pay(true); await pay(false); await pay(false);
    assert.equal(purse.today(), 30_000n);
    await assert.rejects(pay(true), /more than the \$0\.03 a day you allow/);
    t += 121_000;
    assert.equal(purse.today(), 10_000n);
    await pay(true); await pay(true);
    t += 600_000;
    await assert.rejects(pay(true), /a day you allow/);
    t = Date.parse('2026-12-26T00:00:01Z');
    await pay(true);
    assert.equal(purse.today(), 10_000n);
    // A program is told about its own options, and a command about the command's.
    const names = { most: 'The most option', perDay: 'The perDay option', pay: 'pay', model: 'model' }, one = (o: { most: bigint; perDay: bigint; names?: typeof names }) => new Purse({ wallet: PAYER, ...allow, ...o, blockhash: async () => BLOCK }).forOne().sign(tagOf(), URL_);
    await assert.rejects(one({ most: 1n, perDay: 30_000n }), /--most <dollars> changes that$/);
    await assert.rejects(one({ most: 1n, perDay: 30_000n, names }), /The most option changes that$/);
    await assert.rejects(one({ ...allow, perDay: 1n }), /--per-day <dollars> changes that$/);
    await assert.rejects(one({ ...allow, perDay: 1n, names }), /The perDay option changes that$/);
  });

  it('writes dollars the way people do', () => {
    assert.deepEqual([10_000n, 2_500n, 1n, 100_000n, 1_000_000n, 1_250_000n].map(usdOf), ['0.01', '0.0025', '0.000001', '0.10', '1.00', '1.25']);
  });
});

describe('what a desk does with a payment', () => {
  type Status = { confirmationStatus?: string; err?: unknown } | null;
  const chain = (o: { err?: unknown; logs?: string[]; statuses?: Status[]; alive?: boolean[]; down?: boolean } = {}) => {
    const c = { sent: [] as string[], simulated: 0, blocks: 0, statuses: [...(o.statuses ?? [{ confirmationStatus: 'confirmed' }])], alive: [...(o.alive ?? [])] };
    const conn = {
      getGenesisHash: async () => '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
      getLatestBlockhash: async () => { c.blocks += 1; if (o.down) throw new Error('down'); return { blockhash: BLOCK, lastValidBlockHeight: 99 }; },
      simulateTransaction: async () => { c.simulated += 1; if (o.down) throw new Error('down'); return { value: { err: o.err ?? null, logs: o.logs ?? [] } }; },
      sendRawTransaction: async (raw: Uint8Array) => { c.sent.push(Buffer.from(raw).toString('base64')); return 'x'; },
      getSignatureStatuses: async () => ({ value: [c.statuses.length > 1 ? c.statuses.shift()! : c.statuses[0]] }),
      isBlockhashValid: async () => ({ value: c.alive.length ? c.alive.shift()! : false }),
    };
    return Object.assign(c, { conn: conn as never });
  };
  const charge = async (c: ReturnType<typeof chain>, now?: () => number) => new Charge({ conn: c.conn, wallet: SELLER, mint: MINT, amount: 10_000n, network: NET, everyMs: 1, sendMs: 5, ...(now ? { now } : {}) });

  it('names its price in the words of the standard, with a recent block, read once in five seconds', async () => {
    let t = 0;
    const c = chain(), own = await Charge.on(c.conn, SELLER, MINT, 10_000n), at = await charge(c, () => t);
    const tag = await own.tag(URL_, 'An answer costs money.');
    assert.deepEqual(tag, {
      x402Version: 2, error: 'An answer costs money.',
      resource: { url: URL_, description: 'One answer to a question sealed to the computer that answers it', mimeType: 'application/x-ndjson' },
      accepts: [{ ...TERMS, extra: { ...TERMS.extra, lastValidBlockHeight: '99' } }],
    });
    c.blocks = 0;
    for (let i = 0; i < 20; i++) await at.tag(URL_, 'x');
    assert.equal(c.blocks, 1);
    t = 5_001;
    await at.tag(URL_, 'x');
    assert.equal(c.blocks, 2);
    const down = await (await charge(chain({ down: true }))).tag(URL_, 'x');
    assert.deepEqual(down.accepts[0].extra, { feePayer: TERMS.payTo }, 'without Solana it still names its price');
  });

  it('sells something else than an answer at a price of its own, and takes no payment meant for one', async () => {
    const c = await charge(chain()), key = { units: 500_000n, description: 'A key for 50 answers to sealed questions', mimeType: 'application/json' }, payer = Keypair.generate();
    const tag = await c.tag('https://desk.example/api/key', 'why', key), small = await c.tag('https://desk.example/api/try', 'why');
    assert.deepEqual([tag.resource.description, tag.resource.mimeType, tag.accepts[0].amount, small.accepts[0].amount], [key.description, 'application/json', '500000', '10000']);
    const pay = async (t: typeof tag) => new Purse({ wallet: payer, mint: MINT, most: 500_000n, blockhash: async () => BLOCK }).forOne().sign(toHeader(t), t.resource.url);
    const one = await pay(small), all = await pay(tag);
    assert.equal(c.take(one, key.units), 'the transfer is of $0.01, less than the $0.50 this costs');
    const p = c.take(all, key.units);
    assert.ok(typeof p !== 'string', String(p));
    assert.equal(p.units, 500_000n);
  });

  it('says which transfer it sends before it is sent, and sends nothing when that cannot be written down', async () => {
    const c = chain(), till = await charge(c), order: string[] = [], tag = await till.tag('https://desk.example/api/key', 'why');
    const p = till.take(await new Purse({ wallet: Keypair.generate(), mint: MINT, most: 10_000n, blockhash: async () => BLOCK }).forOne().sign(toHeader(tag), 'https://desk.example/api/key'));
    assert.ok(typeof p !== 'string', String(p));
    await assert.rejects(till.settle(p, () => { throw new Error('the disk is full'); }), /the disk is full/);
    assert.deepEqual(c.sent, []);
    const done = await till.settle(p, (tx) => void order.push(tx, String(c.sent.length)));
    assert.ok('signature' in done);
    assert.deepEqual(order, [done.signature, '0']);
  });

  it('finds out later what became of a transfer nobody heard of again', async () => {
    let t = 1_000_000;
    const of = async (statuses: Status[], down = false) => {
      const k = chain({ statuses, down }), conn = k.conn as unknown as { getSignatureStatuses: unknown };
      if (down) conn.getSignatureStatuses = async () => { throw new Error('down'); };
      return charge(k, () => t);
    };
    assert.equal(await (await of([{ confirmationStatus: 'confirmed' }])).fate('x', 0), 'landed');
    assert.equal(await (await of([{ confirmationStatus: 'processed' }])).fate('x', 0), null);
    assert.equal(await (await of([{ confirmationStatus: 'confirmed', err: { InstructionError: [0, 'x'] } }])).fate('x', 0), 'lost');
    const nobody = await of([null]);
    assert.equal(await nobody.fate('x', t - 299_000), null, 'it may still land');
    assert.equal(await nobody.fate('x', t - 301_000), 'lost');
    assert.equal(await (await of([null], true)).fate('x', 0), null, 'Solana not being there says nothing about the transfer');
  });

  it('takes a payment for one question at a time, and again when nothing was charged', async () => {
    const at = await charge(chain()), h = good(), p = at.take(h);
    assert.ok(typeof p !== 'string');
    assert.match(at.take(h) as string, /for another question already/);
    at.free(p);
    assert.ok(typeof at.take(h) !== 'string');
  });

  it('takes one payment once, however many signatures its payer writes under it', async () => {
    const c = chain(), at = await charge(c), h = good(), all = [h, ...Array.from({ length: 4 }, () => signedAgain(h))];
    assert.equal(new Set(all).size, 5);
    for (const x of all) assert.ok(typeof readPayment(x, WANT) !== 'string', 'each of them is good by itself');
    const taken = all.map((x) => at.take(x));
    assert.deepEqual(taken.map((t) => typeof t === 'string'), [false, true, true, true, true]);
    assert.match(taken[3] as string, /for another question already/);
    at.free(taken[0] as never);
    assert.ok(typeof at.take(all[4]) !== 'string', 'nothing was charged, so it is good once more');
  });

  it('doesn\u2019t call a payment lost on the word of a server that is behind', async () => {
    const slots = { dead: 900, seen: [880, 880, 880, 880, 880] }, c = chain({ statuses: [null] }), conn = c.conn as unknown as Record<string, unknown>;
    let t = 0;
    conn.isBlockhashValid = async () => ({ context: { slot: slots.dead }, value: false });
    let asked = 0;
    conn.getSignatureStatuses = async () => ({ context: { slot: slots.seen[asked++ % slots.seen.length] }, value: [null] });
    const at = await charge(c, () => (t += 4_000)), one = at.take(good());
    assert.ok(typeof one !== 'string');
    assert.ok('unknown' in (await at.settle(one)), 'it may be in a block that server has not read yet');
    slots.seen = [880, 900, 901];
    const two = at.take(good());
    assert.ok(typeof two !== 'string');
    assert.deepEqual(await at.settle(two), { why: 'the payment did not reach Solana in time' });
  });

  it('looks before any node works whether the payment would go through, and says in words why not', async () => {
    const said = async (o: Parameters<typeof chain>[0]) => { const at = await charge(chain(o)), p = at.take(good()); assert.ok(typeof p !== 'string'); return at.trouble(p); };
    assert.equal(await said({}), null);
    assert.match((await said({ err: { InstructionError: [2, { Custom: 1 }] }, logs: ['Program log: Error: insufficient funds'] }))!, /not hold enough USDC/);
    assert.match((await said({ err: 'BlockhashNotFound' }))!, /too old/);
    assert.match((await said({ err: { InstructionError: [2, 'InvalidAccountData'] } }))!, /holds no USDC/);
    assert.match((await said({ err: 'SomethingElse' }))!, /would not go through/);
    assert.match((await said({ down: true }))!, /could not be asked/);
    for (const err of ['InsufficientFundsForFee', 'AccountNotFound', 'InvalidAccountForFee']) assert.equal(await said({ err }), NO_SOL, 'that is the desk\u2019s own wallet, and not the payer\u2019s');
    // Who pays the fee alone hears of the own wallet, and the desk puts no signature on what is sent.
    const own = await charge(chain({ err: 'InvalidAccountForFee' })), theirs = own.take(written(usual(), { fee: PAYER.publicKey })); assert.ok(typeof theirs !== 'string');
    assert.equal(await own.trouble(theirs), 'that wallet has no SOL for the network fee');
    const c = chain({}), sells = await charge(c), paid = sells.take(written(usual(), { fee: PAYER.publicKey })); assert.ok(typeof paid !== 'string');
    assert.equal(await sells.trouble(paid), null);
    assert.deepEqual([await sells.settle(paid), paid.tx.signatures.length], [{ signature: bs58.encode(paid.tx.signatures[0]) }, 1]);
  });

  it('looks what a wallet holds before its owner is asked to sign, and who can pay the network fee', async () => {
    const asked: string[][] = [], at = (sol: number | null, usdc: bigint | null, down = false) => new Charge({ wallet: SELLER, mint: MINT, amount: 10_000n, network: NET, conn: { getMultipleAccountsInfo: async (keys: PublicKey[]) => {
      asked.push(keys.map((k) => k.toBase58()));
      if (down) throw new Error('down');
      const b = Buffer.alloc(165); b.writeBigUInt64LE(usdc ?? 0n, 64);
      return [sol === null ? null : { lamports: sol }, usdc === null ? null : { data: b }];
    } } as never }), me = PAYER.publicKey.toBase58();
    assert.deepEqual(await at(5_000_000, 1_000_000n).able(me, 1_000_000n), { usdc: 1_000_000n, enough: true, fee: true });
    assert.deepEqual(asked, [[me, ata(PAYER.publicKey).toBase58()]]);
    assert.deepEqual(await at(1_199_999, 999_999n).able(me, 1_000_000n), { usdc: 999_999n, enough: false, fee: false });
    assert.deepEqual(await at(null, null).able(me, 1n), { usdc: 0n, enough: false, fee: false });
    assert.equal(await at(0, 0n, true).able(me, 1n), null, 'when Solana can\u2019t be asked, the wallet is asked as before');
    asked.length = 0;
    for (const odd of ['', 'x', 7, null, {}, ata(PAYER.publicKey).toBase58(), SELLER.publicKey.toBase58()]) assert.equal(await at(9, 9n).able(odd, 1n), null);
    assert.deepEqual(asked, [], 'and nothing is asked about what is no wallet');
  });

  it('signs for a payment that names it only when nothing but the network fee would leave it', async () => {
    const own = [SELLER.publicKey, ata(SELLER.publicKey)].map((k) => k.toBase58()), purse = (n: bigint) => { const b = Buffer.alloc(165); b.writeBigUInt64LE(n, 64); return b; }, asked: unknown[] = [];
    const header = () => written([...usual(), only(LIGHTHOUSE, Buffer.from([5]), [{ pubkey: SELLER.publicKey, isSigner: false, isWritable: false }])]);
    type After = { lamports?: number; usdc?: bigint; none?: boolean; err?: unknown; blind?: boolean };
    const said = async (o: After, h = header(), lines: string[] = []) => {
      asked.length = 0;
      const conn = {
        getMultipleAccountsInfo: async (keys: PublicKey[]) => { asked.push(keys.map((k) => k.toBase58())); if (o.blind) throw new Error('down'); return [{ lamports: 1_000_000 }, { lamports: 2_039_280, data: purse(7_000_000n) }]; },
        simulateTransaction: async (_: unknown, c: { accounts?: { encoding: string; addresses: string[] } }) => { asked.push(c.accounts ?? null); return { value: { err: o.err ?? null, logs: [], ...(o.none ? {} : { accounts: [{ lamports: o.lamports ?? 990_000 }, { lamports: 2_039_280, data: [purse(o.usdc ?? 7_010_000n).toString('base64'), 'base64'] }] }) } }; },
      };
      const at = new Charge({ conn: conn as never, wallet: SELLER, mint: MINT, amount: 10_000n, network: NET, everyMs: 1, log: (l: string) => void lines.push(l) }), p = at.take(h);
      assert.ok(typeof p !== 'string', p as string);
      return at.trouble(p);
    };
    assert.equal(await said({}), null);
    assert.deepEqual(asked, [own, { encoding: 'base64', addresses: own }]);
    assert.equal(await said({ lamports: 1_000_000 - 110_000 }), null, 'the most a payment may cost the desk');
    const lines: string[] = [];
    for (const o of [{ lamports: 1_000_000 - 110_001 }, { usdc: 7_009_999n }, { usdc: 0n }, { none: true }]) assert.match((await said(o, header(), lines))!, /would pay more than the network fee/);
    assert.equal(lines.length, 4);
    assert.match((await said({ blind: true }))!, /could not be asked/, 'it does not sign without having looked');
    assert.match((await said({ err: 'BlockhashNotFound' }))!, /too old/);
    // One that does not name it cannot take anything from it, and is asked about the way it always was.
    assert.equal(await said({ none: true }, good()), null);
    assert.deepEqual(asked, [null]);
  });

  it('signs and sends it, again until Solana has it, and says which transfer it was', async () => {
    const c = chain({ statuses: [null, null, null, null, null, null, null, null, { confirmationStatus: 'processed' }, { confirmationStatus: 'confirmed' }] }), at = await charge(c), p = at.take(good());
    assert.ok(typeof p !== 'string');
    const done = await at.settle(p);
    assert.ok('signature' in done, JSON.stringify(done));
    assert.ok(c.sent.length >= 2, `sent ${c.sent.length} times`);
    assert.equal(new Set(c.sent).size, 1, 'always the same one');
    const sent = VersionedTransaction.deserialize(Buffer.from(c.sent[0], 'base64'));
    assert.equal(done.signature, bs58.encode(sent.signatures[0]));
    assert.ok(sent.signatures[0].some((b) => b), 'the desk signed for the fee');
    const r = at.receipt(p, done.signature);
    assert.deepEqual(fromHeader(r), { success: true, transaction: done.signature, network: NET, payer: PAYER.publicKey.toBase58(), amount: '10000' });
    assert.deepEqual(chargedIn(r), { usd: '0.01', transaction: done.signature });
    for (const bad of [null, toHeader({ success: false, transaction: done.signature, amount: '1' }), toHeader({ success: true, transaction: '\u001b[31m', amount: '1' }), toHeader({ success: true, transaction: done.signature, amount: 'free' })]) assert.equal(chargedIn(bad), null);
  });

  it('gives up only when the chain says it failed or it is too old to land any more', async () => {
    const go = async (o: Parameters<typeof chain>[0]) => { let t = 0; const c = chain(o), at = await charge(c, () => (t += 400)), p = at.take(good()); assert.ok(typeof p !== 'string'); return at.settle(p); };
    assert.match(((await go({ statuses: [{ err: { InstructionError: [2, { Custom: 1 }] } }] })) as { why: string }).why, /failed on Solana/);
    assert.match(((await go({ statuses: [null], alive: [true, true, false] })) as { why: string }).why, /did not reach Solana in time/);
    assert.ok('signature' in (await go({ statuses: [...Array<Status>(40).fill(null), { confirmationStatus: 'confirmed' }], alive: Array<boolean>(9).fill(true) })));
    // The server that is asked about the payment is a little behind the one that says it is too old.
    assert.ok('signature' in (await go({ statuses: [...Array<Status>(9).fill(null), { confirmationStatus: 'processed' }], alive: [false] })));
    assert.match(((await go({ statuses: [...Array<Status>(9).fill(null), { err: 'Custom' }], alive: [false] })) as { why: string }).why, /failed on Solana/);
  });

  it('says that it does not know when Solana cannot be asked, with the transfer to look for', async () => {
    const go = async (alive: boolean[], mute: boolean) => { let t = 0; const c = chain({ statuses: [null], alive }), conn = { ...(c.conn as object), ...(mute ? { getSignatureStatuses: async () => { throw new Error('fetch failed'); } } : {}) }, at = await charge({ ...c, conn: conn as never }, () => (t += 400)), p = at.take(good()); assert.ok(typeof p !== 'string'); return { s: await at.settle(p), sent: bs58.encode(VersionedTransaction.deserialize(Buffer.from(c.sent[0], 'base64')).signatures[0]) }; };
    for (const o of [await go([false], true), await go(Array<boolean>(99).fill(true), false)]) assert.deepEqual(o.s, { unknown: o.sent });
  });
});
