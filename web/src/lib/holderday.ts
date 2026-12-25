// Private questions for people who hold $OREY, every day, paid for by this site. A holder proves it once a day with a
// signature from their wallet and gets that day's questions as blind passes (lib/blindpass). A pass says that a holder is
// asking. It does not say which one, and this site cannot work that out from the pass, though it signed it.
//   What is kept, in memory only and until midnight UTC: which wallets have had today's passes, which passes are used, and
//   what the answers cost. The two lists have nothing in common to match them by.
import { dayKey, good, join, sign, type Key, type Pass } from './blindpass.ts';

/** What a wallet signs is for this name only, so a signature made for another app gets nothing here. */
export const PASS_APP = 'orrerynode.com';
/** Questions a day by the share of the supply a wallet holds, in basis points, the largest first. */
export const TIERS = [{ bp: 100, asks: 100 }, { bp: 10, asks: 50 }, { bp: 1, asks: 20 }] as const;
/** Each new wallet is one read on Solana, so there is an end to them. */
export const WALLETS_A_DAY = 500;

export type Proof = { wallet: string; app: string; at: number; signature: string };
/** The holder check of the router this site runs (POST /orrery/holder-check). */
export type Check = (body: Proof & { minShareBp: number }) => Promise<{ status: number; body: { holder?: boolean; share?: string; error?: { message?: string } } }>;
/** A pass as it travels: the number and what the site's key makes of it, both base64. */
export type SentPass = { i: string; o: string };
export type Told = { status: number; body: Record<string, unknown> };
/** What passOn asks before it pays, and tells after. */
export type Purse = { spent(): bigint; cap: bigint; over: string; paid(cost: bigint): void };

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const un = (s: unknown, bytes: number): Uint8Array | null => {
  if (typeof s !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(s) || s.length > bytes * 2) return null;
  const b = Uint8Array.from(Buffer.from(s, 'base64'));
  return b.length === bytes ? b : null;
};
export const dayOf = (nowMs: number) => new Date(nowMs).toISOString().slice(0, 10);
const no = (status: number, error: string): Told => ({ status, body: { error } });

export class HolderDay {
  private day = '';
  private key!: Key;
  /** Wallets that had today's passes, with the list they sent, so an answer that got lost can be asked for again. */
  private had = new Map<string, { list: string; body: Record<string, unknown> }>();
  private seen = new Set<string>();
  private used = new Set<string>();
  private cost = 0n;

  /** `cap`: the most this site pays for holders' answers in a day, in millionths of a dollar. */
  constructor(private secret: Uint8Array, readonly cap: bigint, private now: () => number = Date.now) {}

  private today(): Key {
    const day = dayOf(this.now());
    if (day !== this.day) {
      this.day = day;
      this.key = dayKey(this.secret, day);
      this.had.clear();
      this.seen.clear();
      this.used.clear();
      this.cost = 0n;
    }
    return this.key;
  }

  /** What anybody is told before they connect a wallet: today's key, the same one for everybody. */
  state(): { open: true; day: string; key: string; tiers: { bp: number; asks: number }[]; left: boolean } {
    const key = this.today();
    return { open: true, day: this.day, key: b64(key.publicKey), tiers: [...TIERS].reverse(), left: this.cost < this.cap };
  }

  /** Without a list, how many questions this wallet has a day. With one, today's passes for it, signed blind. */
  async give(proof: unknown, list: unknown, check: Check): Promise<Told> {
    const key = this.today(), p = proof as Partial<Proof> | null;
    if (!p || typeof p.wallet !== 'string' || p.app !== PASS_APP) return no(400, 'That is not a signature for this site.');
    if (!this.seen.has(p.wallet) && this.seen.size >= WALLETS_A_DAY) return no(429, 'Too many wallets have asked today. Try again after 00:00 UTC.');
    let asks = 0, share = '0%';
    for (const t of TIERS) {
      const r = await check({ wallet: p.wallet, app: PASS_APP, at: Number(p.at), signature: String(p.signature), minShareBp: t.bp });
      if (r.status !== 200) return no(r.status === 401 ? 401 : r.status === 400 ? 400 : 503, r.status === 401 ? 'That signature did not hold. Sign once more.' : r.status === 400 ? 'That is not a signature for this site.' : 'Your balance could not be read just now. Try again in a moment.');
      this.seen.add(p.wallet);
      share = r.body.share ?? share;
      if (r.body.holder) { asks = t.asks; break; }
    }
    if (!asks) return { status: 200, body: { asks: 0, share } };
    const had = this.had.get(p.wallet);
    if (list === undefined) return { status: 200, body: { asks, share, had: !!had } };
    const elements = Array.isArray(list) && list.length > 0 && list.length <= asks ? list.map((e) => un(e, 32)) : [];
    if (!elements.length || elements.some((e) => !e)) return no(400, 'That is not a list of blinded passes.');
    const name = b64(join(...(elements as Uint8Array[])));
    if (had) return had.list === name ? { status: 200, body: had.body } : no(409, 'This wallet has had its questions for today. They are in the browser that asked for them, and new ones come at 00:00 UTC.');
    try {
      const s = sign(key, elements as Uint8Array[]), body = { asks, share, day: this.day, elements: s.elements.map(b64), proof: b64(s.proof) };
      this.had.set(p.wallet, { list: name, body });
      return { status: 200, body };
    } catch {
      return no(400, 'That is not a list of blinded passes.');
    }
  }

  private read(v: unknown): Pass | null {
    const s = v as Partial<SentPass> | null, input = un(s?.i, 32), output = un(s?.o, 64);
    return input && output ? { input, output } : null;
  }

  /** Takes a pass for one question. A question nobody answered gives it `back`. */
  take(v: unknown): 'taken' | 'used' | 'not today\u2019s' {
    const key = this.today(), p = this.read(v);
    if (!p || !good(key, p)) return 'not today\u2019s';
    const name = b64(p.input);
    if (this.used.has(name)) return 'used';
    this.used.add(name);
    return 'taken';
  }

  back(v: unknown): void {
    const p = this.read(v);
    if (p) this.used.delete(b64(p.input));
  }

  /** What holders' answers have cost today, kept apart from what everybody else's have. */
  spent(): bigint {
    this.today();
    return this.cost;
  }

  purse(): Purse {
    return {
      spent: () => this.spent(), cap: this.cap,
      over: 'Holders have used up what this site pays for them today. It starts again at 00:00 UTC, and your pass was not used.',
      paid: (cost) => { this.today(); this.cost += cost; },
    };
  }
}
