// `orrery desk --holders <token>`: private questions every day for the people who hold a token of the owner's choice. A
// wallet shows once a day what it holds, with a signature that moves nothing, and gets that day's questions as blind
// passes (pass.js). A pass says that a holder is asking. It does not say which one, and the desk cannot work that out from
// the pass, though it signed it.
//   What is kept, in memory only and until midnight UTC: which wallets have had today's passes, and which passes are used.
//   The two lists have nothing in common to match them by.
import { hkdfSync } from 'node:crypto';
import { PublicKey, type Keypair } from '@solana/web3.js';
import { sharePct, type Standing } from '../holder.ts';
import { readHolderCheck } from '../router/holdercheck.ts';
import { dayKey, good, sign, type Key, type Pass, type SentPass } from './pass.js';

/** Questions a day for wallets with at least this share of the supply, in basis points. */
export type Tier = { bp: number; asks: number };
/** The largest share first. */
export const USUAL_TIERS: readonly Tier[] = [{ bp: 100, asks: 100 }, { bp: 10, asks: 50 }, { bp: 1, asks: 20 }];
/** A wallet nobody has read yet is a read on Solana through the owner's RPC, so there is an end to them. */
const WALLETS_A_DAY = 1_000;

/** `--holder-questions 0.01:20,0.1:50,1:100`: from 0.01% of the supply 20 questions a day, and so on. */
export function tiersFrom(typed: string): Tier[] {
  const wrong = (why: string) => new Error(`--holder-questions ${why}, as in 0.01:20,0.1:50,1:100 (from 0.01% of the supply 20 questions a day, from 0.1% fifty, from 1% a hundred)`);
  const tiers = typed.split(',').map((t) => {
    const m = /^\s*(\d+(?:\.\d{1,2})?)%?\s*:\s*(\d{1,4})\s*$/.exec(t), bp = Math.round(Number(m?.[1]) * 100), asks = Number(m?.[2]);
    if (!m || bp < 1 || bp > 10_000 || asks < 1 || asks > 1_000) throw wrong('is a list of a share of the supply from 0.01 to 100 percent and how many questions a day it is worth, from 1 to 1000');
    return { bp, asks };
  }).sort((a, b) => b.bp - a.bp);
  if (tiers.some((t, i) => i > 0 && (t.bp === tiers[i - 1].bp || t.asks >= tiers[i - 1].asks))) throw wrong('gives a larger share more questions');
  return tiers;
}

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const un = (s: unknown, bytes: number): Uint8Array | null => {
  if (typeof s !== 'string' || s.length > bytes * 2 || !/^[A-Za-z0-9+/]+=*$/.test(s)) return null;
  const b = Uint8Array.from(Buffer.from(s, 'base64'));
  return b.length === bytes ? b : null;
};
export type Told = { status: number; body: Record<string, unknown> };
const no = (status: number, error: string): Told => ({ status, body: { error } });

export type HoldersState = { open: true; token: string; name: string | null; tiers: Tier[]; day: string; key: string; left: boolean };

export class HolderDay {
  private day = '';
  private key!: Promise<Key>;
  /** Wallets that had today's passes, with the list they sent, so an answer that got lost can be asked for again. */
  private had = new Map<string, { list: string; body: Promise<Record<string, unknown>> }>();
  private seen = new Set<string>();
  private used = new Set<string>();

  constructor(private o: { secret: Uint8Array; token: string; name: string | null; tiers: readonly Tier[]; standing(owner: PublicKey): Promise<Standing | null>; now?: () => number }) {}

  private now(): number {
    return (this.o.now ?? Date.now)();
  }
  private today(): Promise<Key> {
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.key = dayKey(this.o.secret, day);
      this.had.clear();
      this.seen.clear();
      this.used.clear();
    }
    return this.key;
  }

  /** What anybody is told before they connect a wallet: today's key, the same one for everybody. */
  async state(left: boolean): Promise<HoldersState> {
    const key = await this.today();
    return { open: true, token: this.o.token, name: this.o.name, tiers: [...this.o.tiers].reverse(), day: this.day, key: b64(key.publicKey), left };
  }

  /** The address of the token. A name can be anybody's. */
  get token(): string {
    return this.o.token;
  }

  /** The most questions a wallet can have a day. */
  get most(): number {
    return this.o.tiers[0].asks;
  }

  /** What a holder gets here, in one sentence. */
  offer(): string {
    const least = this.o.tiers.at(-1)!, most = this.o.tiers[0];
    return `${least.asks} questions a day from ${least.bp / 100}% of the supply of ${this.o.name ?? this.o.token}${most === least ? '' : `, ${most.asks} from ${most.bp / 100}%`}`;
  }

  /** Without a list, how many questions this wallet has a day. With one, today's passes for it, signed blind. `host` is
   * where the desk was reached: a signature made for another place gets nothing here. */
  async give(body: { proof?: unknown; list?: unknown }, host: string): Promise<Told> {
    const key = await this.today(), read = readHolderCheck((body.proof ?? {}) as Record<string, unknown>, this.now());
    if ('status' in read) return no(read.status, read.status === 401 ? 'That signature did not hold. Sign once more.' : 'That is not a signature for this desk.');
    const { wallet, app } = read.check;
    if (app !== host) return no(400, `That signature is for ${app}, and this desk was reached at ${host}.`);
    if (!this.seen.has(wallet) && this.seen.size >= WALLETS_A_DAY) return no(429, 'Too many wallets have asked today. Try again after 00:00 UTC.');
    this.seen.add(wallet);
    const s = await this.o.standing(new PublicKey(wallet)).catch(() => null);
    if (!s) return no(503, 'Solana could not be read just now. Try again in a moment.');
    const asks = this.o.tiers.find((t) => s.balance > 0n && s.balance * 10_000n >= s.supply * BigInt(t.bp))?.asks ?? 0, share = sharePct(s), had = this.had.get(wallet);
    if (!asks) return { status: 200, body: { asks: 0, share } };
    if (body.list === undefined) return { status: 200, body: { asks, share, had: !!had } };
    const list = body.list, given = Array.isArray(list) && list.length > 0 && list.length <= asks ? list.map((e) => un(e, 32)) : [];
    if (!given.length || given.some((e) => !e)) return no(400, 'That is not a list of blinded passes.');
    const name = (list as string[]).join();
    if (had && had.list !== name) return no(409, 'This wallet has had its questions for today. They are where they were asked for, and new ones come at 00:00 UTC.');
    const day = this.day, signed = had?.body ?? sign(key, given as Uint8Array[]).then((x) => ({ asks, share, day, elements: x.elements.map(b64), proof: b64(x.proof) }));
    if (!had) this.had.set(wallet, { list: name, body: signed });
    try {
      return { status: 200, body: await signed };
    } catch {
      if (this.had.get(wallet)?.body === signed) this.had.delete(wallet);
      return no(400, 'That is not a list of blinded passes.');
    }
  }

  private read(v: unknown): Pass | null {
    const s = v as Partial<SentPass> | null, input = un(s?.i, 32), output = un(s?.o, 64);
    return input && output ? { input, output } : null;
  }

  /** Takes a pass for one question. A question nobody answered gives it `back`. */
  async take(v: unknown): Promise<boolean> {
    const p = this.read(v), key = await this.today(), day = this.day;
    if (!p || !(await good(key, p)) || day !== this.day) return false;
    const name = b64(p.input);
    if (this.used.has(name)) return false;
    this.used.add(name);
    return true;
  }
  back(v: unknown): void {
    const p = this.read(v);
    if (p) this.used.delete(b64(p.input));
  }
}

/** The secret comes out of the desk's wallet, so a desk that starts again goes on with the same key for the day. */
export const secretOf = (wallet: Keypair): Uint8Array => new Uint8Array(hkdfSync('sha256', wallet.secretKey.subarray(0, 32), '', 'orrery/desk-pass/1', 32));
