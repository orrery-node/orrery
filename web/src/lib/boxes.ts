// Server only. The boxes that wait here for ten minutes until somebody's other device fetches them. They are kept in memory and
// nowhere else, each can be fetched once, and there is no key to any of them on this side (lib/moved).
import { boxChars, MINUTES, SIZES } from './moved.ts';

const TTL = MINUTES * 60_000, NAME = /^[A-Za-z0-9_-]{22}$/, BASE64 = /^[A-Za-z0-9+/]+={0,2}$/, CHARS = new Set(SIZES.map(boxChars));
const LARGE = boxChars(SIZES[SIZES.length - 1]!);
/** As long as a request with the largest box in it can be. */
export const MOST_CHARS = boxChars(SIZES[SIZES.length - 1]!) + 200;

export class Boxes {
  private boxes = new Map<string, { box: string; until: number }>();
  /** When each address left one. Not which one: nothing here says that. */
  private left = new Map<string, number[]>();
  private chars = 0;
  /** Characters of those in the largest size. */
  private large = 0;
  constructor(private o: { /** Characters held at once. */ room: number; /** From one address in ten minutes. */ each: number } = { room: 60_000_000, each: 6 }) {}

  /** Null when it is kept, or why it is not. */
  leave(who: string, name: unknown, box: unknown, now: number): { status: number; error: string } | null {
    this.sweep(now);
    if (typeof name !== 'string' || !NAME.test(name) || typeof box !== 'string' || !CHARS.has(box.length) || !BASE64.test(box)) return { status: 400, error: 'That is not a locked talk.' };
    const mine = this.left.get(who) ?? [];
    if (mine.length >= this.o.each) return { status: 429, error: 'That is as many talks as one address can leave here in ten minutes. Try again in a little while, or save the talk as a file.' };
    if (this.boxes.has(name)) return { status: 409, error: 'Something is waiting under that name already. Make a new link.' };
    // The largest ones leave a third of the room to the others, so a few of them keep nobody else out.
    const large = box.length === LARGE;
    if (this.chars + box.length > this.o.room || (large && this.large + box.length > (this.o.room * 2) / 3)) return { status: 503, error: 'There is no room for another talk here right now. Try again in a few minutes, or save the talk as a file.' };
    this.left.set(who, [...mine, now]);
    this.boxes.set(name, { box, until: now + TTL });
    this.chars += box.length;
    if (large) this.large += box.length;
    return null;
  }

  /** The box, and it is gone from here. */
  take(name: unknown, now: number): string | null {
    this.sweep(now);
    const it = typeof name === 'string' ? this.boxes.get(name) : undefined;
    if (!it) return null;
    this.drop(name as string);
    return it.box;
  }

  sweep(now: number): void {
    for (const [name, b] of this.boxes) if (now >= b.until) this.drop(name);
    for (const [who, at] of this.left) { const still = at.filter((t) => now - t < TTL); if (still.length) this.left.set(who, still); else this.left.delete(who); }
  }

  get held(): { boxes: number; chars: number } { return { boxes: this.boxes.size, chars: this.chars }; }

  private drop(name: string): void {
    const { length } = this.boxes.get(name)!.box;
    this.chars -= length;
    if (length === LARGE) this.large -= length;
    this.boxes.delete(name);
  }
}
