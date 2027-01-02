// How the site counts one question that goes to several models at once (lib/several). Each arrives as a sealed question of
// its own, with a word the page made up beside it, the same for all of them.

/** The most models one question goes to. */
export const MOST = 4;
/** What it counts as, however many they are, out of the five questions a visitor has per ten minutes. */
export const COUNTS_AS = 2;
const SET_MS = 5 * 60_000;

type Member = 'out' | 'missed' | 'answered';

/** Which sealed questions belong together, so that a visitor who asks four models has not used up four
 * questions. A set is one visitor's, takes a model once unless it brought no answer, and is over after five minutes. */
export class Sets {
  private readonly open = new Map<string, { at: number; models: Map<string, Member> }>();

  private key(visitor: string, set: unknown): string | null {
    return typeof set === 'string' && /^[0-9a-f-]{8,40}$/.test(set) ? `${visitor} ${set}` : null;
  }

  /** How many questions asking this model costs: two to begin a set, none to go on with it, one for anything else. */
  cost(visitor: string, set: unknown, model: string, now = Date.now()): number {
    this.sweep(now);
    const key = this.key(visitor, set), s = key && this.open.get(key);
    if (!key) return 1;
    if (!s) return COUNTS_AS;
    return s.models.get(model) === 'missed' || (!s.models.has(model) && s.models.size < MOST) ? 0 : 1;
  }

  /** Lets go of every set that is over, and of the address in its name. */
  sweep(now: number): void { for (const [k, s] of this.open) if (now - s.at > SET_MS) this.open.delete(k); }

  /** The question is let through, at the cost above. */
  take(visitor: string, set: unknown, model: string, now = Date.now()): void {
    const key = this.key(visitor, set);
    if (!key) return;
    const s = this.open.get(key) ?? { at: now, models: new Map<string, Member>() };
    this.open.set(key, s);
    s.models.set(model, 'out');
  }

  /** How it went. Hands back how many questions to give the visitor again: what the set cost, once nobody in it answered. */
  done(visitor: string, set: unknown, model: string, answered: boolean): number {
    const key = this.key(visitor, set), s = key && this.open.get(key);
    if (!key || !s) return 0;
    s.models.set(model, answered ? 'answered' : 'missed');
    if ([...s.models.values()].some((m) => m !== 'missed')) return 0;
    this.open.delete(key);
    return COUNTS_AS;
  }
}
