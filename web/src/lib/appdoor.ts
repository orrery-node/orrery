// Counting what comes from apps on other websites (lib/elsewhere). The desk that takes paid answers turns an address away for a
// while when many of its answers were used before, or when it asks for more than the desk pays for. A website could do that
// to its visitors on purpose, so an app's questions are counted by address and website together: it can only lock out itself.
import { createHash, randomBytes } from 'node:crypto';

const SALT = randomBytes(16);
/** What the desk counts an app's questions by, in the shape of an address nobody has. The desk can't tell from it who asked. */
export function countedAs(visitor: string, origin: string | null, salt: Uint8Array = SALT): string {
  const h = createHash('sha256').update(salt).update(`${visitor} ${origin ?? ''}`).digest('hex');
  return `fd${h.slice(0, 2)}:${h.slice(2, 6)}:${h.slice(6, 10)}:${h.slice(10, 14)}::1`;
}

const HOUR = 3_600_000;
/** One address can name as many websites as it likes when it is a program. All of them together get so many used answers an hour. */
export const USED_AN_HOUR = 1_000;
export class UsedAnswers {
  private readonly seen = new Map<string, number[]>();
  private recent(visitor: string, now: number): number[] { return (this.seen.get(visitor) ?? []).filter((t) => t > now - HOUR); }
  over(visitor: string, now = Date.now()): boolean { return this.recent(visitor, now).length >= USED_AN_HOUR; }
  add(visitor: string, now = Date.now()): void {
    if (this.seen.size > 5_000) for (const v of [...this.seen.keys()]) if (!this.recent(v, now).length) this.seen.delete(v);
    this.seen.set(visitor, [...this.recent(visitor, now), now]);
  }
}
