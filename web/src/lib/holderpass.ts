// The browser's side of a holder's daily questions. One signature from the wallet, then passes that live in this browser
// until midnight UTC. Everything that would tie a pass to the wallet is taken off here, before a pass is ever used.
import { blind, unblind, type Blinded } from './blindpass.ts';
import type { SentPass } from './holderday.ts';

export const PASS_APP_SAYS = (atMs: number) => `orrery-holder-check|orrerynode.com|${atMs}`;
const KEPT = 'orrery.holder-pass/1';

export type Kept = { day: string; asks: number; passes: SentPass[] };
export type Open = { open: boolean; day: string; key: string; tiers: { bp: number; asks: number }[]; left: boolean };
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Post = (body: unknown) => Promise<{ status: number; body: Record<string, unknown> }>;
type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;

const b64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));
const un = (s: unknown) => Uint8Array.from(atob(String(s)), (c) => c.charCodeAt(0));
const b64u = (b: Uint8Array) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Shows the wallet's signature once to hear how many questions it has, and once more for the passes. `named` is what
 * the page showed for today before any wallet was connected; passes signed with another key are thrown away. */
export async function takePasses(wallet: string, signMessage: (m: Uint8Array) => Promise<Uint8Array>, named: Open, post: Post, atMs = Date.now()): Promise<Kept | { asks: 0; share: string }> {
  const signature = b64u(await signMessage(new TextEncoder().encode(PASS_APP_SAYS(atMs)))), proof = { wallet, app: 'orrerynode.com', at: atMs, signature };
  const said = async (list?: string[]) => {
    const r = await post({ proof, ...(list ? { list } : {}) });
    if (r.status !== 200) throw new Error(typeof r.body.error === 'string' ? r.body.error : `Something went wrong (${r.status}).`);
    return r.body;
  };
  const first = await said(), asks = Number(first.asks);
  if (!asks) return { asks: 0, share: String(first.share) };
  if (first.had) throw new Error('This wallet has had its questions for today. They are in the browser that asked for them, and new ones come at 00:00 UTC.');
  const mine: Blinded[] = Array.from({ length: asks }, () => blind());
  const got = await said(mine.map((b) => b64(b.element)));
  if (got.day !== named.day) throw new Error('A new day has just begun. Sign once more for its questions.');
  const passes = unblind(un(named.key), mine, { elements: (got.elements as unknown[]).map(un), proof: un(got.proof) });
  return { day: named.day, asks, passes: passes.map((p) => ({ i: b64(p.input), o: b64(p.output) })) };
}

/** The passes this browser holds for today. A pass leaves the book when an answer came for it, or when the site says it
 * was used already. */
export class PassBook {
  private at: string | null = null;
  /** For a browser that stores nothing: the passes last as long as the page. */
  private here: Kept | null = null;
  constructor(private store: Store | null, private now: () => number = Date.now) {}

  held(): Kept | null {
    try {
      const k = (JSON.parse(this.store?.getItem(KEPT) ?? 'null') as Kept | null) ?? this.here;
      if (!k || k.day !== new Date(this.now()).toISOString().slice(0, 10) || !Array.isArray(k.passes)) return null;
      return k;
    } catch {
      return null;
    }
  }
  keep(k: Kept): void {
    this.here = k;
    try { this.store?.setItem(KEPT, JSON.stringify(k)); } catch { /* the page has them */ }
  }
  private drop(i: string): void {
    const k = this.held();
    if (k) this.keep({ ...k, passes: k.passes.filter((p) => p.i !== i) });
  }
  /** An answer came and was paid for: the pass that bought it is spent. */
  answered(): void {
    if (this.at) this.drop(this.at);
    this.at = null;
  }
  /** Puts a pass beside every sealed question, as long as there are any; after that the question goes as anybody's does. */
  through(get: Fetch): Fetch {
    return async (url, init) => {
      const body = JSON.parse(init.body) as Record<string, unknown>;
      this.at = null;
      if (!('sealed' in body)) return get(url, init);
      for (const p of this.held()?.passes ?? []) {
        const r = await get(url, { ...init, body: JSON.stringify({ ...body, pass: p }) });
        if (r.status !== 409) {
          this.at = p.i;
          return r;
        }
        this.drop(p.i);
      }
      return get(url, init);
    };
  }
}
