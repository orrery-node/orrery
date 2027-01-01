// x402, the open standard for paying over HTTP, as far as private AI needs it: one payment of USDC on Solana for one answer
// (scheme `exact`, github.com/x402-foundation/x402). A desk that charges answers a sealed question with status 402 and what
// it costs. Whoever asks signs a transfer of that much and sends it along. The desk checks every byte of the transfer,
// has the question answered, and only then signs as the one who pays the network fee and sends it to Solana. So a question
// nobody answers costs nothing, and whoever pays needs USDC and no SOL.
//
// It adds one thing to the standard and changes nothing in it: what is paid for is a box the seller cannot open.
import { createHash } from 'node:crypto';
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction, type Connection } from '@solana/web3.js';
import bs58 from 'bs58';
import { pda, TOKEN_PROGRAM } from './chain/program.ts';
import { transferChecked } from './chain/token.ts';
import { ed25519Verify } from './keys.ts';

const COMPUTE_BUDGET = new PublicKey('ComputeBudget111111111111111111111111111111');
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
/** Checks a wallet adds to what it signs, to protect the person signing: the transfer is undone when it would do something
 * else than the wallet showed. How many there are, and whether they stand before the transfer or after it, is up to the wallet. */
const LIGHTHOUSE = new PublicKey('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95');
/** Which of that program's instructions only look: all but the first two, which write to an account of its own. */
const LOOKS = (data: Uint8Array) => data.length > 0 && data[0] >= 2 && data[0] <= 17;
export const USDC_DECIMALS = 6;
/** What a payment may use of the network, and the most the desk pays on top of the fee for its two signatures. */
const MOST_COMPUTE = 400_000n, MOST_PRIORITY = 10_000n;
/** The same for a payment of a dollar or more: a wallet that raises the price of what it signs is still taken. */
const DOLLAR = 1_000_000n, MOST_PRIORITY_DOLLAR = 100_000n, MOST_FEE = 10_000n + MOST_PRIORITY_DOLLAR;
/** What the standard's own client asks for. A transfer and a memo take about half of it. */
const COMPUTE = 20_000;
/** A transaction on Solana is at most this long, and in base64 it is a third longer. */
const MOST_BYTES = 1_232;

/** The header a price travels in, the one the payment comes back in, and the one that names the transfer. */
export const PRICE_HEADER = 'payment-required', PAYMENT_HEADER = 'payment-signature', RECEIPT_HEADER = 'payment-response';

export type Terms = {
  scheme: 'exact';
  /** solana: and the start of the chain's first block. */
  network: string;
  /** Millionths of a dollar. */
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: { feePayer: string; recentBlockhash?: string; lastValidBlockHeight?: string };
};
export type PriceTag = { x402Version: 2; error: string; resource: { url: string; description: string; mimeType: string }; accepts: Terms[] };

export const toHeader = (v: unknown): string => Buffer.from(JSON.stringify(v)).toString('base64');
export function fromHeader(h: string | null | undefined): Record<string, unknown> | null {
  if (!h || h.length > 16_384) return null;
  try {
    const v = JSON.parse(Buffer.from(h, 'base64').toString('utf8')) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Millionths of a dollar as people write them: 0.01, 0.0025. */
export const usdOf = (units: bigint): string => (Number(units) / 1e6).toFixed(6).replace(/0{1,4}$/, '');

const keyIn = (v: unknown): PublicKey | null => {
  try { return typeof v === 'string' && v.length >= 32 && v.length <= 44 ? new PublicKey(v) : null; } catch { return null; }
};

// ---- whoever asks

/** What a refusal tells somebody to change: an option of a command, or one a program gives. */
export type Names = { most: string; perDay: string; pay: string; model: string };
export const TYPED: Names = { most: '--most <dollars>', perDay: '--per-day <dollars>', pay: '--pay <keypair.json>', model: 'start this with --model <id>' };

/** The terms this computer can pay out of a price tag, or in words why it does not. `most`: millionths of a dollar. */
export function termsIn(header: string | null, o: { mint: PublicKey; most: bigint; names?: Names }): Terms | string {
  const all = fromHeader(header)?.accepts, usd = (n: bigint) => `$${usdOf(n)}`;
  const t = (Array.isArray(all) ? (all as Partial<Terms>[]) : []).find((x) => x?.scheme === 'exact' && typeof x.network === 'string' && x.network.startsWith('solana:') && x.asset === o.mint.toBase58());
  if (!t || typeof t.amount !== 'string' || !/^[1-9]\d{0,15}$/.test(t.amount) || !keyIn(t.payTo) || !keyIn(t.extra?.feePayer)) return 'it asks for a payment other than USDC on Solana, which this command does not make';
  if (BigInt(t.amount) > o.most) return `it asks for ${usd(BigInt(t.amount))} an answer, more than the ${usd(o.most)} you allow. ${(o.names ?? TYPED).most} changes that`;
  return t as Terms;
}

/** Signs the payment: a transfer to the seller and nothing else, good for about a minute. The seller still has to sign it,
 * as the one who pays the network fee, so this computer sends nothing to Solana itself. */
export function signPayment(t: Terms, payer: Keypair, blockhash: string, nonce: Uint8Array = crypto.getRandomValues(new Uint8Array(16))): string {
  const mint = new PublicKey(t.asset), feePayer = new PublicKey(t.extra.feePayer), limit = Buffer.alloc(5), price = Buffer.alloc(9);
  if (feePayer.equals(payer.publicKey)) throw new Error('this wallet is the one the site pays with, so it would pay itself');
  limit.writeUInt8(2, 0); limit.writeUInt32LE(COMPUTE, 1);
  price.writeUInt8(3, 0); price.writeBigUInt64LE(1n, 1);
  const only = (programId: PublicKey, data: Buffer) => new TransactionInstruction({ programId, keys: [], data });
  const tx = new VersionedTransaction(new TransactionMessage({
    payerKey: feePayer,
    recentBlockhash: blockhash,
    instructions: [
      only(COMPUTE_BUDGET, limit),
      only(COMPUTE_BUDGET, price),
      transferChecked({ from: pda.ata(payer.publicKey, mint, TOKEN_PROGRAM), mint, to: pda.ata(new PublicKey(t.payTo), mint, TOKEN_PROGRAM), owner: payer.publicKey, units: BigInt(t.amount), decimals: USDC_DECIMALS }),
      only(MEMO, Buffer.from(Buffer.from(nonce).toString('hex'))),
    ],
  }).compileToV0Message());
  tx.sign([payer]);
  return Buffer.from(tx.serialize()).toString('base64');
}

/** The payment as it goes into the request. */
export const paymentOf = (t: Terms, transaction: string, url: string): string => toHeader({ x402Version: 2, resource: { url, description: '', mimeType: '' }, accepted: t, payload: { transaction } });

/** A payment that reached Solana, as the site that was paid names it. */
export type Charged = { usd: string; transaction: string };
export const chargedIn = (header: string | null): Charged | null => {
  const r = fromHeader(header) as { success?: unknown; transaction?: unknown; amount?: unknown } | null;
  return r?.success === true && typeof r.transaction === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(r.transaction) && typeof r.amount === 'string' && /^\d{1,16}$/.test(r.amount) ? { usd: usdOf(BigInt(r.amount)), transaction: r.transaction } : null;
};

/** The payment for one question. */
export type OnePayment = {
  /** The payment for a site's price tag. Signed for once: when a node does not answer, the next one is tried with the same
   * payment, so whatever a site does with it, one question never costs two answers. */
  sign(priceTag: string | null, url: string): Promise<string>;
  /** It reached Solana, as the site says, or nobody could tell. Either way it counts for the day. */
  landed(): void;
  /** Whether a payment was signed at all. */
  signed(): boolean;
};
/** How long a payment that was signed may still reach Solana. */
const DEAD_MS = 120_000;

/** The wallet of somebody who pays for answers one at a time, and what they allow: for one answer, and in a day (UTC). */
export class Purse {
  private signed: { at: number; units: bigint; landed: boolean }[] = [];

  constructor(private readonly o: { wallet: Keypair; mint: PublicKey; most: bigint; perDay?: bigint; blockhash: () => Promise<string>; now?: () => number; names?: Names }) {}

  get address(): string { return this.o.wallet.publicKey.toBase58(); }
  private now(): number { return (this.o.now ?? Date.now)(); }

  /** What went out today, with the payments that may still land. */
  today(): bigint {
    const now = this.now(), day = new Date(now).toISOString().slice(0, 10);
    this.signed = this.signed.filter((s) => new Date(s.at).toISOString().slice(0, 10) === day && (s.landed || now - s.at < DEAD_MS));
    return this.signed.reduce((a, s) => a + s.units, 0n);
  }

  forOne(): OnePayment {
    let given: Promise<string> | null = null, mine: (typeof this.signed)[number] | null = null;
    const sign = async (priceTag: string | null, url: string) => {
      const t = termsIn(priceTag, this.o);
      if (typeof t === 'string') throw new Error(t);
      if (this.o.perDay !== undefined && this.today() + BigInt(t.amount) > this.o.perDay) throw new Error(`that would be more than the $${usdOf(this.o.perDay)} a day you allow. ${(this.o.names ?? TYPED).perDay} changes that`);
      this.signed.push((mine = { at: this.now(), units: BigInt(t.amount), landed: false }));
      const block = t.extra.recentBlockhash;
      return paymentOf(t, signPayment(t, this.o.wallet, block && keyIn(block) ? block : await this.o.blockhash()), url);
    };
    return { sign: (priceTag, url) => (given ??= sign(priceTag, url)), landed: () => { if (mine) mine.landed = true; }, signed: () => mine !== null };
  }
}

// ---- whoever answers

export type Payment = {
  tx: VersionedTransaction;
  payer: PublicKey;
  units: bigint;
  /** What was signed, in short. Solana takes a payment once whatever the signature under it looks like, and a payer can write
   * as many under the same one as they like. */
  mark: string;
  /** A check of the payer's wallet names this desk's own key, which signs. */
  named: boolean;
  /** The payer pays the network fee too, so nobody else signs. */
  alone: boolean;
};

/** What the parts of a payment are, for the log of whoever runs the desk: each program, the first byte of what it is told, and
 * whether the desk's key is in it. It names no wallet. */
export function partsOf(header: string): string {
  try {
    const raw = (fromHeader(header) as { payload?: { transaction?: string } }).payload!.transaction!, m = VersionedTransaction.deserialize(Buffer.from(raw, 'base64')).message, known = new Map([[COMPUTE_BUDGET, 'compute'], [TOKEN_PROGRAM, 'token'], [MEMO, 'memo'], [LIGHTHOUSE, 'check']].map(([k, n]) => [(k as PublicKey).toBase58(), n as string]));
    return m.compiledInstructions.slice(0, 40).map((ix) => { const id = m.staticAccountKeys[ix.programIdIndex]?.toBase58() ?? '?'; return `${known.get(id) ?? id}${id === MEMO.toBase58() ? '' : ` ${ix.data[0] ?? 'empty'}`}${ix.accountKeyIndexes.includes(0) ? ' with this desk in it' : ''}`; }).join(', ');
  } catch {
    return 'it can\u2019t be read';
  }
}

/** The one payment in a request, or in words what is wrong with it. Nothing is signed before all of this holds: the desk
 * signs only for the network fee, so its key may stand in no instruction but one that only looks, as a wallet's checks do, and
 * the one transfer has to be the one it asked for. A payer with SOL may pay the fee as well (`Bought.fee`), and then the desk
 * signs nothing at all. */
export function readPayment(header: string | null, want: { amount: bigint; mint: PublicKey; seller: PublicKey; network: string; costs?: string }): Payment | string {
  const p = fromHeader(header) as { x402Version?: unknown; accepted?: Partial<Terms>; payload?: { transaction?: unknown } } | null, raw = p?.payload?.transaction;
  if (p?.x402Version !== 2 || typeof raw !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(raw)) return 'that is not a payment of x402 version 2';
  if (p.accepted?.scheme !== 'exact' || p.accepted.network !== want.network) return 'that payment is for another network, or of another kind';
  const bytes = Buffer.from(raw, 'base64');
  if (bytes.length > MOST_BYTES) return 'that is longer than a transaction on Solana';
  let tx: VersionedTransaction;
  try { tx = VersionedTransaction.deserialize(bytes); } catch { return 'that is not a transaction'; }
  const m = tx.message, keys = m.staticAccountKeys;
  if (m.addressTableLookups.length) return 'the payment points to accounts it does not spell out';
  const alone = m.header.numRequiredSignatures === 1, by = alone ? 0 : 1;
  if (keys[by].equals(want.seller) || (!alone && (m.header.numRequiredSignatures !== 2 || !keys[0].equals(want.seller)))) return 'the payment has to be signed by the payer and, for the network fee, by this desk, and by nobody else';
  const payer = keys[by], ixs = m.compiledInstructions;
  if (tx.signatures.length !== by + 1 || !ed25519Verify(payer.toBytes(), m.serialize(), tx.signatures[by])) return 'the payer has not signed it';
  const checks = (ix: (typeof ixs)[number]) => keys[ix.programIdIndex].equals(LIGHTHOUSE), named = !alone && ixs.some((ix) => ix.accountKeyIndexes.includes(0));
  if (ixs.some((ix) => ix.programIdIndex >= keys.length || ix.accountKeyIndexes.some((i) => i >= keys.length))) return 'the payment names accounts that are not in it';
  if (ixs.some((ix) => checks(ix) && !LOOKS(ix.data))) return 'a wallet\'s checks may be in the payment, and nothing else of that program';
  if (ixs.some((ix) => ix.programIdIndex === 0 || (named && ix.accountKeyIndexes.includes(0) && !checks(ix)))) return 'this desk pays the network fee and nothing else, so its key may stand in no part of the payment';
  // By what each part is for and not by where it stands: a wallet puts its own checks among them.
  const of = (program: PublicKey) => ixs.filter((ix) => keys[ix.programIdIndex].equals(program)), strange = ixs.find((ix) => ![COMPUTE_BUDGET, TOKEN_PROGRAM, MEMO, LIGHTHOUSE].some((k) => keys[ix.programIdIndex].equals(k)));
  if (strange) return `the payment has a part for ${keys[strange.programIdIndex].toBase58()}, and only a transfer, a memo and a wallet's own checks may be in it`;
  const budget = of(COMPUTE_BUDGET).map((ix) => Buffer.from(ix.data)), limits = budget.filter((b) => b.length === 5 && b[0] === 2), prices = budget.filter((b) => b.length === 9 && b[0] === 3);
  if (limits.length !== 1 || prices.length !== 1 || budget.length !== 2) return 'the payment has to say once how much compute it may use and once at what price';
  const compute = BigInt(limits[0].readUInt32LE(1));
  if (!alone && (compute > MOST_COMPUTE || compute * prices[0].readBigUInt64LE(1) > (want.amount >= DOLLAR ? MOST_PRIORITY_DOLLAR : MOST_PRIORITY) * 1_000_000n)) return 'the payment asks for a higher network fee than this desk pays';
  const moves = of(TOKEN_PROGRAM);
  if (moves.length !== 1) return 'there has to be one transfer in the payment, and no more';
  const at = moves[0].accountKeyIndexes.map((i) => keys[i]), d = Buffer.from(moves[0].data);
  if (d.length !== 10 || d[0] !== 12 || at.length !== 4) return 'the payment has to be a transfer that names its coin';
  if (!at[1].equals(want.mint) || d[9] !== USDC_DECIMALS) return 'the transfer is not of USDC';
  if (!at[2].equals(pda.ata(want.seller, want.mint, TOKEN_PROGRAM))) return 'the transfer goes to somebody else';
  if (!at[3].equals(payer)) return 'the transfer is not signed by the payer';
  const units = d.readBigUInt64LE(1);
  if (units < want.amount) return `the transfer is of $${usdOf(units)}, less than ${want.costs ?? 'an answer costs'}`;
  return { tx, payer, units, mark: createHash('sha256').update(m.serialize()).digest('base64url'), named, alone };
}

/** How much of a coin is in an account of the token program. */
const unitsIn = (d: Uint8Array | undefined): bigint => (d && d.length >= 72 ? Buffer.from(d).readBigUInt64LE(64) : 0n);
type Chain = Pick<Connection, 'getLatestBlockhash' | 'getGenesisHash' | 'getMultipleAccountsInfo' | 'simulateTransaction' | 'sendRawTransaction' | 'getSignatureStatuses' | 'isBlockhashValid'>;
/** `unknown`: the transfer was sent and Solana could not be asked about it, so whoever paid may well have paid. */
export type Settled = { signature: string } | { why: string; /** It is on Solana as one that failed, so its fee was paid. */ failed?: true } | { unknown: string };
/** The desk pays the fee of each transfer, 0.00001 SOL, and cannot. */
export const NO_SOL = 'this desk has no SOL left for the network fee, so it takes no payment right now';
/** How often Solana is asked once more after a payment is too old to land. */
const LAST_LOOKS = 5;

/** What a price tag is for, in millionths of a dollar. */
export type Bought = { units: bigint; description: string; mimeType: string; /** Who pays the network fee, when it is not the desk: the payer, who has SOL. */ fee?: string };
/** What a wallet needs to have in SOL to pay the fee of a transfer itself: what an account has to keep, and some of both fees. */
const HAS_SOL = 1_200_000n;

/** What a desk charges with: it writes the price tag, looks whether a payment would go through, and sends it. */
export class Charge {
  private last: { at: number; hash: { blockhash: string; lastValidBlockHeight: number } } | null = null;
  /** Payments being worked for or sent already, so one pays for one answer. A payment is dead long before it is dropped. */
  private readonly used = new Map<string, number>();

  constructor(private readonly o: { conn: Chain; wallet: Keypair; mint: PublicKey; amount: bigint; network: string; now?: () => number; everyMs?: number; sendMs?: number; log?: (line: string) => void }) {}

  static async on(conn: Chain, wallet: Keypair, mint: PublicKey, amount: bigint, log?: (line: string) => void): Promise<Charge> {
    return new Charge({ conn, wallet, mint, amount, ...(log ? { log } : {}), network: `solana:${(await conn.getGenesisHash()).slice(0, 32)}` });
  }

  get amount(): bigint { return this.o.amount; }
  /** The wallet that is paid, and that pays the network fees. */
  get seller(): string { return this.o.wallet.publicKey.toBase58(); }
  private now(): number { return (this.o.now ?? Date.now)(); }

  /** What an answer costs, in the form any x402 client reads. A recent block travels along, so whoever pays asks Solana
   * nothing, and it is read once in five seconds however many ask. */
  async tag(url: string, error: string, what: Bought = { units: this.o.amount, description: 'One answer to a question sealed to the computer that answers it', mimeType: 'application/x-ndjson' }): Promise<PriceTag> {
    if (!this.last || this.now() - this.last.at > 5_000) {
      const hash = await this.o.conn.getLatestBlockhash('confirmed').catch(() => null);
      if (hash) this.last = { at: this.now(), hash };
      else if (this.last && this.now() - this.last.at > 30_000) this.last = null;
    }
    const seller = this.o.wallet.publicKey.toBase58(), h = this.last?.hash;
    return {
      x402Version: 2,
      error,
      resource: { url, description: what.description, mimeType: what.mimeType },
      accepts: [{
        scheme: 'exact', network: this.o.network, amount: what.units.toString(), asset: this.o.mint.toBase58(), payTo: seller, maxTimeoutSeconds: 60,
        extra: { feePayer: what.fee ?? seller, ...(h ? { recentBlockhash: h.blockhash, lastValidBlockHeight: String(h.lastValidBlockHeight) } : {}) },
      }],
    };
  }

  /** Whether a wallet can pay so much, before its owner is asked to sign: a wallet warns of a transfer that would fail as if
   * the site were after its money. `fee`: that it can pay the network fee too, so nobody but its owner signs. Null when it is
   * no wallet or Solana can't be asked. */
  async able(wallet: unknown, units: bigint): Promise<{ usdc: bigint; enough: boolean; fee: boolean } | null> {
    let key: PublicKey;
    try { key = new PublicKey(String(wallet)); } catch { return null; }
    if (!PublicKey.isOnCurve(key.toBytes()) || key.equals(this.o.wallet.publicKey)) return null;
    const has = await this.o.conn.getMultipleAccountsInfo([key, pda.ata(key, this.o.mint, TOKEN_PROGRAM)], 'confirmed').catch(() => null);
    if (!has) return null;
    const usdc = unitsIn(has[1]?.data);
    return { usdc, enough: usdc >= units, fee: BigInt(has[0]?.lamports ?? 0) >= HAS_SOL };
  }

  /** The payment in a request, held for this one question until `free`, or in words why it is not taken. */
  take(header: string, units: bigint = this.o.amount): Payment | string {
    const p = readPayment(header, { ...(units === this.o.amount ? {} : { costs: `the $${usdOf(units)} this costs` }), amount: units, mint: this.o.mint, seller: this.o.wallet.publicKey, network: this.o.network });
    if (typeof p === 'string') return p;
    for (const [k, at] of this.used) if (this.now() - at > 300_000) this.used.delete(k);
    if (this.used.has(p.mark)) return 'that payment is for another question already';
    this.used.set(p.mark, this.now());
    return p;
  }

  /** Nothing was charged: the same payment may be sent with the next try. */
  free(p: Payment): void { this.used.delete(p.mark); }

  /** The desk's own wallet and the account its USDC is in. */
  private accounts(): PublicKey[] {
    return [this.o.wallet.publicKey, pda.ata(this.o.wallet.publicKey, this.o.mint, TOKEN_PROGRAM)];
  }

  /** Why the payment would not go through right now, or null. Asked before any node works for it. */
  async trouble(p: Payment): Promise<string | null> {
    // On Solana whoever signs for the fee signs for every part that names them. So when one does, Solana is asked what the desk
    // has before and what it would have after, and the desk signs only when nothing but the fee is gone.
    const own = this.accounts(), before = p.named ? await this.o.conn.getMultipleAccountsInfo(own, 'confirmed').catch(() => null) : null;
    const said = p.named && !before ? null : await this.o.conn.simulateTransaction(p.tx, { sigVerify: false, commitment: 'confirmed', ...(p.named ? { accounts: { encoding: 'base64' as const, addresses: own.map((k) => k.toBase58()) } } : {}) }).catch(() => null);
    if (!said) return 'Solana could not be asked whether the payment would go through';
    if (!said.value.err) {
      if (!before) return null;
      const [wallet, purse] = said.value.accounts ?? [];
      const kept = !!wallet && !!purse && BigInt(wallet.lamports) + MOST_FEE >= BigInt(before[0]?.lamports ?? 0) && unitsIn(Buffer.from(purse.data[0], 'base64')) >= unitsIn(before[1]?.data) + p.units;
      if (kept) return null;
      this.o.log?.('a payment was not signed: this desk would not have had all of it, or would have lost more than the network fee');
      return 'this desk would pay more than the network fee for it';
    }
    const err = JSON.stringify(said.value.err), logs = (said.value.logs ?? []).join('\n');
    // Said of the transaction as a whole and not of a part of it, these are about the wallet that pays the fee.
    if (['AccountNotFound', 'InsufficientFundsForFee', 'InvalidAccountForFee'].includes(said.value.err as string)) return p.alone ? 'that wallet has no SOL for the network fee' : NO_SOL;
    if (/BlockhashNotFound/.test(err)) return 'the payment is too old. Ask again';
    if (/insufficient funds/i.test(logs)) return 'that wallet does not hold enough USDC';
    if (/AccountNotFound|InvalidAccountData|could not find account/i.test(err + logs)) return 'that wallet holds no USDC';
    // What went wrong is for whoever runs the desk. Neither line names a wallet.
    this.o.log?.(`a payment would not go through: ${err.slice(0, 120)}${(said.value.logs ?? []).filter((l) => /failed|exceeded/i.test(l)).slice(-1).map((l) => `, ${l.slice(0, 160)}`).join('')}`);
    return 'the payment would not go through on Solana';
  }

  /** Signs for the network fee, sends the payment and waits until Solana has it. It is over when the chain says so, or when
   * the payment is too old to land any more, so nobody is told it failed and pays after all. */
  async settle(p: Payment, before: (signature: string) => void = () => undefined): Promise<Settled> {
    const { conn, wallet } = this.o, every = this.o.everyMs ?? 400;
    if (!p.alone) p.tx.sign([wallet]);
    const raw = p.tx.serialize(), signature = bs58.encode(p.tx.signatures[0]), t0 = this.now();
    before(signature);
    let sent = 0, asked = t0;
    for (;;) {
      if (this.now() - t0 > 180_000) return { unknown: signature };
      if (!sent || this.now() - sent >= (this.o.sendMs ?? 2_000)) {
        sent = this.now();
        await conn.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => undefined);
      }
      const st = (await conn.getSignatureStatuses([signature]).catch(() => null))?.value[0];
      if (st?.err) return { why: 'the payment failed on Solana', failed: true };
      if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') return { signature };
      if (this.now() - asked >= 10_000) {
        asked = this.now();
        const alive = await conn.isBlockhashValid(p.tx.message.recentBlockhash, { commitment: 'confirmed' }).catch(() => null);
        if (alive && !alive.value) {
          // It may have landed in the last block it was good for, and the server asked about it may be a little behind.
          let heard = false;
          for (let i = 0; i < LAST_LOOKS; i++) {
            const end = await conn.getSignatureStatuses([signature]).catch(() => null), seen = end?.value[0];
            if (seen) return seen.err ? { why: 'the payment failed on Solana', failed: true } : { signature };
            // Only from a server that has got as far as the one that called the payment too old.
            heard ||= !!end && (end.context?.slot ?? 0) >= (alive.context?.slot ?? 0);
            await new Promise((go) => setTimeout(go, 2 * every));
          }
          return heard ? { why: 'the payment did not reach Solana in time' } : { unknown: signature };
        }
      }
      await new Promise((go) => setTimeout(go, every));
    }
  }

  /** What became of a transfer that was sent at `at` and not heard of since: null when Solana can't say yet. */
  async fate(signature: string, at: number): Promise<'landed' | 'lost' | null> {
    const said = await this.o.conn.getSignatureStatuses([signature], { searchTransactionHistory: true }).catch(() => null), st = said?.value[0];
    if (st) return st.err ? 'lost' : st.confirmationStatus === 'processed' ? null : 'landed';
    return said && this.now() - at > 300_000 ? 'lost' : null;
  }

  receipt(p: Payment, signature: string): string {
    return toHeader({ success: true, transaction: signature, network: this.o.network, payer: p.payer.toBase58(), amount: p.units.toString() });
  }
}
