// `orrery desk --charge 0.02 --prepaid`: sells answers in advance, as a key (key.ts has the buyer's half). A buyer sends a
// list of blinded numbers and one payment for all of them. The desk signs the list, and an answer is given for each number
// that comes back without its blinding.
//   What is written down, so that nobody loses what they paid for: which lists were paid, by which transfer, and which
// numbers were used. The two have nothing in common to match them by. A list is known by its hash, and a number that comes
// back was never seen when it was signed.
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePrivate } from '../keys.ts';
import { NO_SOL, partsOf, usdOf, type Bought, type Charge, type Payment } from '../x402.ts';
import { AT_A_TIME, PACKS, type KeysSaid } from './key.ts';
import { dayKey, good, sign, type Key, type Pass, type SentPass } from './pass.js';

type Sale = { day: string; answers: number; tx: string; units: string };
type Book = { sold: Record<string, Sale>; pending: Record<string, Sale & { at: number }> };
export type Sold = { status: number; body: Record<string, unknown>; price?: Bought; payment?: Payment; tx?: string; /** The transfer failed on Solana, and the desk paid its fee for nothing. */ bounced?: true };
/** A transfer that bought another key already. */
class Spent extends Error {}
type Till = Pick<Charge, 'amount' | 'seller' | 'able' | 'take' | 'free' | 'trouble' | 'settle' | 'fate'>;

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const un = (s: unknown, bytes: number): Uint8Array | null => {
  if (typeof s !== 'string' || s.length > bytes * 2 || !/^[A-Za-z0-9+/]+=*$/.test(s)) return null;
  const b = new Uint8Array(Buffer.from(s, 'base64'));
  return b.length === bytes ? b : null;
};
const orOf = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} or ${all.at(-1)}` : all[0]);
const big = (s: string) => s[0].toUpperCase() + s.slice(1);
const no = (status: number, error: string): Sold => ({ status, body: { error } });

/** What is in a wallet, in whole cents and never more than there is. */
const cents = (units: bigint) => `${units / 1_000_000n}.${String((units % 1_000_000n) / 10_000n).padStart(2, '0')}`;

export class Prepaid {
  /** One key for as long as the desk has its wallet, the same for everybody who buys. */
  private readonly key: Promise<Key>;
  private readonly used: Set<string>;
  private readonly out = new Set<string>();
  private readonly book: Book;
  private readonly working = new Map<string, Promise<Sold>>();
  private readonly paths: { book: string; used: string };

  constructor(private readonly o: { secret: Uint8Array; dir: string; charge: Till; packs?: readonly number[]; took?: (units: bigint) => void; log: (line: string) => void; now?: () => number }) {
    this.key = dayKey(o.secret, 'paid in advance');
    this.paths = { book: join(o.dir, 'keys-sold.json'), used: join(o.dir, 'keys-used.txt') };
    this.book = { sold: {}, pending: {}, ...(this.read(this.paths.book, (t) => JSON.parse(t) as Partial<Book>) ?? {}) };
    this.used = new Set(this.read(this.paths.used, (t) => t.split('\n').filter(Boolean)) ?? []);
  }

  /** A file that is there and can't be read stops the desk: without it answers would be given twice, or not at all. */
  private read<T>(path: string, as: (text: string) => T): T | null {
    let text: string;
    try { text = readFileSync(path, 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
    try { return as(text); } catch { throw new Error(`${path} says which keys were paid for, and it cannot be read`); }
  }
  private now(): number { return (this.o.now ?? Date.now)(); }
  private save(): void { writePrivate(this.paths.book, `${JSON.stringify(this.book)}\n`); }

  get packs(): { answers: number; usd: string }[] {
    return (this.o.packs ?? PACKS).map((answers) => ({ answers, usd: usdOf(this.o.charge.amount * BigInt(answers)) }));
  }
  async state(): Promise<KeysSaid> {
    return { key: b64((await this.key).publicKey), charge: usdOf(this.o.charge.amount), packs: this.packs };
  }

  /** What a request for a key gets: its price, or its list signed. */
  async sell(body: { answers?: unknown; list?: unknown; /** The wallet that would pay, when the buyer says which. */ from?: unknown }, header: string | null): Promise<Sold> {
    const answers = this.packs.find((p) => p.answers === body.answers)?.answers, list = Array.isArray(body.list) && body.list.length === answers ? body.list.map((e) => un(e, 32)) : [];
    if (!answers) return no(400, `A key here has ${orOf(this.packs.map((p) => p.answers.toLocaleString('en-US')))} answers.`);
    if (!list.length || list.some((e) => !e)) return no(400, 'That is not the list of a key.');
    const given = list as Uint8Array[], id = createHash('sha256').update(Buffer.concat(given)).digest('hex');
    // The same list twice at once is one sale.
    const before = this.working.get(id);
    if (before) return before;
    const mine = this.sale(id, answers, given, header, body.from).finally(() => this.working.delete(id));
    this.working.set(id, mine);
    return mine;
  }

  private async sale(id: string, answers: number, given: Uint8Array[], header: string | null, from?: unknown): Promise<Sold> {
    const wait = this.book.pending[id];
    if (wait) {
      const fate = await this.o.charge.fate(wait.tx, wait.at);
      if (fate === null) return no(503, 'A payment for this key is on its way, and Solana does not say yet whether it arrived. Ask for the same key again in a few minutes. Nothing more is charged for it.');
      delete this.book.pending[id];
      if (fate === 'landed') this.sold(id, wait);
      this.save();
    }
    if (this.book.sold[id]) return this.signed(given);
    const units = this.o.charge.amount * BigInt(answers), price: Bought = { units, description: `A key for ${answers} answers to sealed questions`, mimeType: 'application/json' };
    const unpaid = (error: string): Sold => ({ ...no(402, error), price });
    if (!header) {
      const has = from === undefined ? null : await this.o.charge.able(from, units);
      if (has && !has.enough) return no(400, `That wallet ${has.usdc ? `holds $${cents(has.usdc)} in USDC on Solana` : 'holds no USDC on Solana'}, and this key costs $${usdOf(units)}. Put some USDC in it, or switch to another account in your wallet, and press again. Nothing was charged.`);
      if (has?.fee) price.fee = String(from);
      return unpaid(`${answers.toLocaleString('en-US')} answers cost $${usdOf(units)} in USDC on Solana, paid with x402.`);
    }
    const payment = this.o.charge.take(header, units);
    if (typeof payment === 'string') {
      this.o.log(`a payment for a key was turned away: ${payment} (${partsOf(header)})`);
      return unpaid(`${big(payment)}. Nothing was charged.`);
    }
    let done: Sold;
    try {
      const short = await this.o.charge.trouble(payment);
      if (short) {
        this.o.charge.free(payment);
        return short === NO_SOL ? no(503, `${big(short)}. Nothing was charged.`) : unpaid(`${big(short)}. Nothing was charged.`);
      }
      // Signed before anything is charged: a list that can't be signed costs nothing.
      done = await this.signed(given);
    } catch {
      this.o.charge.free(payment);
      return no(400, 'That is not the list of a key. Nothing was charged.');
    }
    const sale: Sale = { day: new Date(this.now()).toISOString().slice(0, 10), answers, tx: '', units: payment.units.toString() };
    let paid: Awaited<ReturnType<Till['settle']>>;
    try {
      // Written down before the transfer is sent, so a desk that stops right then still knows what was bought.
      paid = await this.o.charge.settle(payment, (tx) => {
        if (this.bought(tx)) throw new Spent();
        this.book.pending[id] = { ...sale, tx, at: this.now() };
        this.save();
      });
    } catch (e) {
      if (e instanceof Spent) return unpaid('That payment bought another key already. Nothing was charged for this one.');
      delete this.book.pending[id];
      this.o.charge.free(payment);
      this.o.log(`a key was not sold, because what was bought could not be written down: ${(e as Error).message}`);
      return no(503, 'This desk cannot write down what was bought, so it sells nothing right now. Nothing was charged.');
    }
    if ('unknown' in paid) {
      this.o.log(`Solana could not be asked whether the payment for a key arrived (${paid.unknown}). It is looked for when the buyer asks again`);
      return no(503, 'The payment was sent, and Solana does not say yet whether it arrived. Ask for the same key again in a few minutes. Nothing more is charged for it.');
    }
    delete this.book.pending[id];
    if ('signature' in paid) this.sold(id, { ...sale, tx: paid.signature });
    try { this.save(); } catch (e) { this.o.log(`what was bought is written down with the next sale: ${(e as Error).message}`); }
    if ('why' in paid) return { ...unpaid(`${big(paid.why)}. Buy it again with a new payment.`), ...(paid.failed ? { bounced: true as const } : {}) };
    this.o.log(`${payment.payer.toBase58()} bought a key with ${answers.toLocaleString('en-US')} answers for $${usdOf(payment.units)} (${paid.signature})`);
    return { ...done, payment, tx: paid.signature };
  }

  /** Whether a transfer stands in the book: the payments being worked for are forgotten when the desk starts again. */
  private bought(tx: string): boolean {
    return [this.book.sold, this.book.pending].some((b) => Object.values(b).some((s) => s.tx === tx));
  }

  private sold(id: string, { day, answers, tx, units }: Sale): void {
    this.book.sold[id] = { day, answers, tx, units };
    this.o.took?.(BigInt(units));
  }

  private async signed(given: Uint8Array[]): Promise<Sold> {
    const key = await this.key, signed: { elements: string[]; proof: string }[] = [];
    for (let i = 0; i < given.length; i += AT_A_TIME) {
      const s = await sign(key, given.slice(i, i + AT_A_TIME));
      signed.push({ elements: s.elements.map(b64), proof: b64(s.proof) });
      // Questions that wait are answered between two parts.
      await new Promise((go) => setImmediate(go));
    }
    return { status: 200, body: { answers: given.length, signed } };
  }

  private static read(v: unknown): Pass | null {
    const s = v as Partial<SentPass> | null, input = un(s?.i, 32), output = un(s?.o, 64);
    return input && output ? { input, output } : null;
  }
  private static mark = (p: Pass) => createHash('sha256').update(p.input).digest('base64url').slice(0, 22);

  /** Whether an answer was paid for with this. It is held until `answered` or `back`. */
  async take(v: unknown): Promise<boolean> {
    const p = Prepaid.read(v), mark = p && Prepaid.mark(p), had = () => this.used.has(mark!) || this.out.has(mark!);
    // Looked up before the signature is worked out, which takes far longer, and once more after: two may have come at once.
    if (!p || !mark || had() || !(await good(await this.key, p)) || had()) return false;
    this.out.add(mark);
    return true;
  }
  /** The same for something that takes several. All of them are held, or none, and then it says which of them, by place,
   * were used before and which are out with a question right now. */
  async takeAll(all: readonly unknown[]): Promise<{ used: number[]; busy: number[] } | null> {
    const held: unknown[] = [], used: number[] = [], busy: number[] = [];
    for (const [i, v] of all.entries()) if (await this.take(v)) held.push(v); else (this.busy(v) ? busy : used).push(i);
    if (held.length === all.length) return null;
    for (const v of held) this.back(v);
    return { used, busy };
  }
  /** Whether a question with this one is being answered right now. It may come back, so nobody should let go of it yet. */
  busy(v: unknown): boolean {
    const p = Prepaid.read(v);
    return !!p && this.out.has(Prepaid.mark(p));
  }
  back(v: unknown): void {
    const p = Prepaid.read(v);
    if (p) this.out.delete(Prepaid.mark(p));
  }
  answered(v: unknown): void {
    const p = Prepaid.read(v), mark = p && Prepaid.mark(p);
    if (!mark || !this.out.delete(mark)) return;
    this.used.add(mark);
    try { appendFileSync(this.paths.used, `${mark}\n`, { mode: 0o600 }); } catch (e) { this.o.log(`an answer that was used could not be written down: ${(e as Error).message}`); }
  }
}
