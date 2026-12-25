// `orrery desk --charge 0.02 --to-holders 20`: a part of what a desk is paid goes to the people who hold $OREY, or the token
// named with --holders, in USDC. They sign nothing and claim nothing. Once a day, at a moment nobody is told beforehand,
// the desk reads who holds how much and divides what has come together by it. What a wallet is due adds up until it is
// worth a transfer, and then arrives in the USDC account the wallet already has.
//   A pool or a program's vault holds tokens for others and has no key to spend with, so it takes no part, and neither
//   does the desk's own wallet, nor one its owner leaves out (an exchange's, a team's), which the desk names in public. Each
//   transfer is written down before it is sent, so nobody is paid twice.
import { randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { PublicKey, Transaction, type Connection, type Keypair } from '@solana/web3.js';
import { pda, TOKEN_PROGRAM } from '../chain/program.ts';
import { sendNoted, type Sending } from '../chain/send.ts';
import { transferChecked } from '../chain/token.ts';
import { writePrivate } from '../keys.ts';
import { usdOf } from '../x402.ts';

/** The least that is divided among everybody, and the least one wallet is sent: a dollar, and ten cents. */
export const SMALLEST_DIVIDED = 1_000_000n, SMALLEST_SENT = 100_000n;
/** Wallets paid in one transaction. Some twenty would fit. */
export const TOGETHER = 16;
const HOUR = 3_600_000, LOOK_EVERY = 600_000;

export type Held = { wallet: string; units: bigint };
export type Part = { wallet: string; units: bigint };
export type Purse = {
  /** Every wallet that holds the token, and the slot that was read at. */
  holders(): Promise<{ slot: number; held: Held[] }>;
  /** Those of these wallets that have a USDC account money can be sent to. */
  payable(wallets: string[]): Promise<Set<string>>;
  /** USDC in the desk's wallet. */
  balance(): Promise<bigint>;
  send(to: Part[], sending: Sending): Promise<string>;
  /** Whether a transaction landed. Throws while nobody can say yet. */
  landed(tx: string, until: number): Promise<boolean>;
};

type Kept = { wallet: string; units: string };
type Book = {
  /** All that was divided so far, in millionths of a dollar, and all that arrived. */
  divided: bigint;
  sent: bigint;
  /** What each wallet is still due, and what it has had. */
  due: Record<string, string>;
  had: Record<string, string>;
  /** The next moment the holders are read. */
  next: number;
  /** What is paid out now goes one wallet at a time, because a transfer to several failed. */
  alone?: boolean;
  /** Wallets that could not be paid today. */
  skipped?: string[];
  /** Whether today's transfers are still being sent. */
  paying?: boolean;
  sending?: { tx: string; until: number; to: Kept[] };
  days: { at: number; slot: number; units: string; wallets: number }[];
  transfers: { at: number; tx: string; units: string; wallets: number }[];
};

/** Each wallet's part of an amount, by what it holds. Rounded down, so the parts never come to more than there is. */
export function divide(amount: bigint, held: readonly Held[]): Part[] {
  const all = held.reduce((n, h) => n + h.units, 0n);
  if (all <= 0n) return [];
  return held.map((h) => ({ wallet: h.wallet, units: (amount * h.units) / all })).filter((p) => p.units > 0n);
}

/** What anybody who asks the desk is told, dollars as people write them. */
export type PayoutState = {
  percent: number;
  token: string;
  name: string | null;
  /** Wallets the desk's owner left out. */
  without: string[];
  since: string;
  divided: string;
  sent: string;
  wallets: number;
  days: { at: string; slot: number; usd: string; wallets: number }[];
  transfers: { at: string; tx: string; usd: string; wallets: number }[];
};

export class Payout {
  private aside = 0n;
  private since: number;
  private working: Promise<void> | null = null;
  private again: NodeJS.Timeout | null = null;
  private readonly book: Book;
  private readonly ledger: string;
  private readonly path: string;

  constructor(private readonly o: { dir: string; bps: number; token: string; name: string | null; without?: readonly string[]; purse: Purse; log: (line: string) => void; now?: () => number; wait?: () => number; smallest?: { divided: bigint; sent: bigint } }) {
    this.since = this.now();
    this.ledger = `${o.dir}/set-aside.json`;
    this.path = `${o.dir}/to-holders.json`;
    if (existsSync(this.ledger)) {
      const kept = JSON.parse(readFileSync(this.ledger, 'utf8')) as { aside: string; since: number };
      this.aside = BigInt(kept.aside);
      this.since = kept.since;
    }
    const raw = existsSync(this.path) ? (JSON.parse(readFileSync(this.path, 'utf8')) as Omit<Book, 'divided' | 'sent'> & { divided: string; sent: string }) : null;
    this.book = raw ? { ...raw, divided: BigInt(raw.divided), sent: BigInt(raw.sent) } : { divided: 0n, sent: 0n, due: {}, had: {}, next: this.now() + (o.wait ? o.wait() : randomInt(24 * HOUR)), days: [], transfers: [] };
    if (!raw) this.save();
  }

  private now(): number {
    return (this.o.now ?? Date.now)();
  }
  private save(): void {
    writePrivate(this.path, JSON.stringify({ ...this.book, divided: this.book.divided.toString(), sent: this.book.sent.toString() }));
  }

  /** Looks every ten minutes whether the day's moment has come. */
  start(): void {
    void this.work();
    this.again = setInterval(() => void this.work(), LOOK_EVERY);
    this.again.unref();
  }

  /** An answer was paid for on Solana. */
  took(units: bigint): void {
    this.aside += (units * BigInt(this.o.bps)) / 10_000n;
    try {
      writePrivate(this.ledger, JSON.stringify({ aside: this.aside.toString(), since: this.since }));
    } catch (e) {
      this.o.log(`what was set aside for holders could not be written down, and is with the next payment: ${(e as Error).message}`);
    }
  }

  /** Waits for a transfer that is on its way, so a desk that stops does not forget it. */
  async stop(): Promise<void> {
    if (this.again) clearInterval(this.again);
    await this.working;
  }

  work(): Promise<void> {
    this.working ??= this.once().catch((e: Error) => this.o.log(`what holders are due waits: ${e.message.split('\n')[0].slice(0, 200)}`)).finally(() => (this.working = null));
    return this.working;
  }

  private async once(): Promise<void> {
    const b = this.book, least = this.o.smallest ?? { divided: SMALLEST_DIVIDED, sent: SMALLEST_SENT };
    if (b.sending) await this.ask();
    if (this.now() >= b.next) {
      const ready = this.aside - b.divided;
      if (ready >= least.divided) await this.divide(ready);
      b.next = this.now() + (this.o.wait ? this.o.wait() : 12 * HOUR + randomInt(24 * HOUR));
      b.paying = true;
      delete b.alone;
      delete b.skipped;
      this.save();
    }
    if (b.paying) await this.pay(least.sent);
  }

  private async divide(amount: bigint): Promise<void> {
    const b = this.book, { slot, held } = await this.o.purse.holders(), parts = divide(amount, held), units = parts.reduce((n, p) => n + p.units, 0n);
    if (!parts.length) return;
    for (const p of parts) b.due[p.wallet] = (BigInt(b.due[p.wallet] ?? 0) + p.units).toString();
    b.divided += units;
    b.days = [...b.days, { at: this.now(), slot, units: units.toString(), wallets: parts.length }].slice(-400);
    // With what each wallet is due, in one write: a desk that stops here neither divides this amount again nor forgets it.
    this.save();
    this.o.log(`divided $${usdOf(units)} of what answers were paid among the ${parts.length.toLocaleString('en-US')} wallet${parts.length === 1 ? '' : 's'} that hold${parts.length === 1 ? 's' : ''} ${this.o.name ?? this.o.token}`);
  }

  private async pay(least: bigint): Promise<void> {
    const b = this.book, skipped = new Set(b.skipped), waiting = Object.entries(b.due).filter(([w, u]) => BigInt(u) >= least && !skipped.has(w)).map(([wallet, u]) => ({ wallet, units: BigInt(u) }));
    const can = waiting.length ? await this.o.purse.payable(waiting.map((p) => p.wallet)) : new Set<string>(), to = waiting.filter((p) => can.has(p.wallet));
    while (to.length) {
      const now = to.splice(0, b.alone ? 1 : TOGETHER), sum = now.reduce((n, p) => n + p.units, 0n), has = await this.o.purse.balance();
      if (has < sum) throw new Error(`the wallet holds $${usdOf(has)}, and the next holders are due $${usdOf(sum)}`);
      const tx = await this.o.purse.send(now, (sent, until) => {
        b.sending = { tx: sent, until, to: now.map((p) => ({ wallet: p.wallet, units: p.units.toString() })) };
        this.save();
      });
      this.arrived(tx);
    }
    b.paying = false;
    this.save();
  }

  /** What became of a transfer nobody has heard of since. */
  private async ask(): Promise<void> {
    const b = this.book, { tx, until, to } = b.sending!;
    if (await this.o.purse.landed(tx, until)) return this.arrived(tx);
    // It never will. One account that takes no money stops a transfer to all of them, so from here on each goes alone.
    if (to.length > 1) b.alone = true;
    else b.skipped = [...(b.skipped ?? []), to[0].wallet];
    delete b.sending;
    this.save();
  }

  private arrived(tx: string): void {
    const b = this.book, to = b.sending!.to, units = to.reduce((n, p) => n + BigInt(p.units), 0n);
    for (const p of to) {
      const left = BigInt(b.due[p.wallet]) - BigInt(p.units);
      if (left > 0n) b.due[p.wallet] = left.toString(); else delete b.due[p.wallet];
      b.had[p.wallet] = (BigInt(b.had[p.wallet] ?? 0) + BigInt(p.units)).toString();
    }
    b.sent += units;
    b.transfers = [...b.transfers, { at: this.now(), tx, units: units.toString(), wallets: to.length }].slice(-400);
    delete b.sending;
    this.save();
    this.o.log(`sent $${usdOf(units)} to ${to.length} holder${to.length === 1 ? '' : 's'} (${tx})`);
  }

  /** What anybody who asks the desk is told, with the transactions to check it by. */
  state(): PayoutState {
    const b = this.book, at = (t: number) => new Date(t).toISOString();
    return {
      percent: this.o.bps / 100,
      token: this.o.token,
      name: this.o.name,
      without: [...(this.o.without ?? [])],
      since: at(this.since),
      divided: usdOf(b.divided),
      sent: usdOf(b.sent),
      wallets: Object.keys(b.had).length,
      days: b.days.slice(-5).reverse().map((d) => ({ at: at(d.at), slot: d.slot, usd: usdOf(BigInt(d.units)), wallets: d.wallets })),
      transfers: b.transfers.slice(-5).reverse().map((t) => ({ at: at(t.at), tx: t.tx, usd: usdOf(BigInt(t.units)), wallets: t.wallets })),
    };
  }
}

type Chain = Pick<Connection, 'getProgramAccounts' | 'getMultipleAccountsInfo' | 'getAccountInfo' | 'getBlockHeight' | 'getSignatureStatuses'>;
/** Where tokens are sent to be gone for good. */
const GONE = '1nc1nerator11111111111111111111111111111111';
/** Who holds a token and how much, one line for a wallet however many accounts it keeps it in. */
export async function holdersOf(conn: Pick<Chain, 'getProgramAccounts'>, token: PublicKey, program: PublicKey, without: readonly string[] = []): Promise<{ slot: number; held: Held[] }> {
  const read = await conn.getProgramAccounts(program, {
    commitment: 'confirmed',
    withContext: true,
    // The owner and the amount are all that is asked for, so a token with many holders is still a small answer.
    dataSlice: { offset: 32, length: 40 },
    filters: [...(program.equals(TOKEN_PROGRAM) ? [{ dataSize: 165 }] : []), { memcmp: { offset: 0, bytes: token.toBase58() } }],
  }).catch((e: Error) => {
    throw new Error(`this Solana RPC does not list who holds a token (${e.message.split('\n')[0].slice(0, 120)}). Name one that does with --rpc`);
  });
  const by = new Map<string, bigint>();
  for (const { account } of read.value) {
    if (account.data.length < 40) continue;
    const units = account.data.readBigUInt64LE(32), wallet = units ? new PublicKey(account.data.subarray(0, 32)).toBase58() : '';
    if (units) by.set(wallet, (by.get(wallet) ?? 0n) + units);
  }
  const held: Held[] = [];
  let n = 0;
  for (const [wallet, units] of by) {
    if (wallet !== GONE && !without.includes(wallet) && PublicKey.isOnCurve(new PublicKey(wallet).toBytes())) held.push({ wallet, units });
    // Answers go on while a long list is read.
    if (++n % 200 === 0) await new Promise((r) => setImmediate(r));
  }
  return { slot: read.context.slot, held };
}

/** The desk's own wallet, and what it asks Solana. */
export function purseOf(conn: Connection, wallet: Keypair, usdc: PublicKey, decimals: number, token: PublicKey, tokenProgram: PublicKey, without: readonly string[] = [], usdcProgram: PublicKey = TOKEN_PROGRAM): Purse {
  const account = (owner: PublicKey) => pda.ata(owner, usdc, usdcProgram), from = account(wallet.publicKey);
  return {
    holders: () => holdersOf(conn, token, tokenProgram, [wallet.publicKey.toBase58(), ...without]),
    async payable(wallets) {
      const can = new Set<string>();
      for (let i = 0; i < wallets.length; i += 100) {
        const some = wallets.slice(i, i + 100).map((w) => new PublicKey(w));
        // The account's owner and whether it is frozen. An account can be handed to somebody else, who holds nothing here.
        const read = await conn.getMultipleAccountsInfo(some.map(account), { commitment: 'confirmed', dataSlice: { offset: 32, length: 77 } });
        read.forEach((a, n) => { if (a?.owner.equals(usdcProgram) && a.data.length === 77 && a.data.subarray(0, 32).equals(some[n].toBuffer()) && a.data[76] === 1) can.add(some[n].toBase58()); });
      }
      return can;
    },
    async balance() {
      const a = await conn.getAccountInfo(from, { commitment: 'confirmed', dataSlice: { offset: 64, length: 8 } });
      return a?.data.length === 8 ? a.data.readBigUInt64LE(0) : 0n;
    },
    send(to, sending) {
      const tx = new Transaction();
      for (const p of to) tx.add(transferChecked({ from, mint: usdc, to: account(new PublicKey(p.wallet)), owner: wallet.publicKey, units: p.units, decimals, program: usdcProgram }));
      return sendNoted(conn, tx, wallet, sending);
    },
    async landed(tx, until) {
      // The height first: a transaction that lands between the two questions is then seen by the second.
      const height = await conn.getBlockHeight('confirmed'), at = (await conn.getSignatureStatuses([tx], { searchTransactionHistory: true })).value[0];
      if (at ? !at.err && at.confirmationStatus === 'processed' : height <= until) throw new Error(`Solana does not say yet whether ${tx} landed`);
      return !!at && !at.err;
    },
  };
}
