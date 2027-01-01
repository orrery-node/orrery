// Pictures past the free ones. A picture costs more than an answer in words, so it takes several answers of a key that is
// kept in this browser: the desk that sold the key says how many, and all of them go along with the one sealed box. They
// are off the key once the picture has come, and stay on it when none did.
import { goesOut, isOut, keyAtHand, listOfKey, spendOne, type AtHand } from './allowance.ts';
import type { SentPass } from './holderday.ts';
import { ALL_OUT, BUSY, MOSTLY_USED, PASSED_OVER, THEIRS_MS } from './keyask.ts';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Post = (body: object) => Promise<Response>;

/** The key in this browser that a picture of so many answers would be paid with, or null when none has as many. */
export const payer = (store: Store | null, takes: number): AtHand | null => keyAtHand(store, null, (_, l) => l.length >= takes);

/** One picture's payment. `most`: as many answers as the person was told it takes, and no more. */
export class PictureKey {
  private at: { line: string; passes: SentPass[] } | null = null;
  constructor(private store: Store | null, readonly most: number, private chance: () => number = Math.random, private now: () => number = Date.now) {}

  /** Sends the box along with so many answers. Ones that turn out to be used are passed over, as with a question. */
  async send(takes: number, body: object, post: Post): Promise<Response> {
    const busy = new Set<string>(), free = (line: string, l: SentPass[]) => l.filter((p) => !busy.has(p.i) && this.now() - (isOut(this.store, line, p) ?? -Infinity) >= THEIRS_MS);
    for (let i = 0; i < PASSED_OVER; i++) {
      const key = keyAtHand(this.store, null, (line, l) => free(line, l).length >= takes);
      if (!key) throw new Error(payer(this.store, takes) ? ALL_OUT : `A picture takes ${takes} answer${takes === 1 ? '' : 's'} of a key, and the one in this browser has fewer left.`);
      const from = free(key.line, listOfKey(this.store, key.line)!), passes = Array.from({ length: takes }, () => from.splice(Math.floor(this.chance() * from.length), 1)[0]);
      this.at = { line: key.line, passes };
      for (const p of passes) goesOut(this.store, key.line, p, this.now());
      const [pass, ...and] = passes.map((p) => ({ i: p.i, o: p.o, paid: true }));
      const r = await post({ ...body, pass, ...(and.length ? { and } : {}) });
      if (r.status !== 409 && r.status !== BUSY) return r;
      const said = (await r.json().catch(() => null)) as { used?: unknown; busy?: unknown } | null, of = (v: unknown) => (Array.isArray(v) ? passes.filter((_, n) => v.includes(n)) : []);
      const used = of(said?.used), out = of(said?.busy);
      this.over(false);
      for (const p of used) spendOne(this.store, key.line, p);
      for (const p of out) busy.add(p.i);
      if (!used.length && !out.length) break;
    }
    throw new Error(MOSTLY_USED);
  }
  /** The box has come to its end. `paid`: the computer was paid, so those answers are used. Otherwise they are on the key as before. */
  over(paid: boolean): void {
    const at = this.at;
    this.at = null;
    for (const p of at?.passes ?? []) if (paid) spendOne(this.store, at!.line, p); else goesOut(this.store, at!.line, p, null);
  }
}
