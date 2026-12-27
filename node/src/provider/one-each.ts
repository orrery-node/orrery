// A node answers a question before it is paid for it, so what it can lose is what it has open. On each channel that is one
// answer: a router that sends its next question while the last one is still being answered waits here until that one has
// ended, and is then asked to pay for it like anyone whose last answer is not signed for.
type Line = { waiting: ((mine: boolean) => void)[] };

/** How many questions may wait on one channel, and for how long. A router asks a node one at a time, so whoever sends more
 * at once has written a router of their own. */
export const MOST_WAITING = 4, WAIT_MS = 30_000;

export class OneEach {
  private readonly open = new Map<string, Line>();
  constructor(private readonly waitMs = WAIT_MS) {}

  /** Waits for the answer before this one on the channel, and hands back what ends this one; null when that took too
   * long, or when enough are waiting. `gone`: whoever asked has left. */
  async take(channel: string, gone: () => boolean = () => false): Promise<(() => void) | null> {
    const line = this.open.get(channel);
    if (!line) this.open.set(channel, { waiting: [] });
    else {
      if (line.waiting.length >= MOST_WAITING) return null;
      const mine = await new Promise<boolean>((go) => {
        const turn = (yes: boolean) => { clearTimeout(late); go(yes); }, late = setTimeout(() => { line.waiting.splice(line.waiting.indexOf(turn), 1); go(false); }, this.waitMs);
        line.waiting.push(turn);
      });
      if (!mine) return null;
    }
    const end = this.once(channel);
    if (!gone()) return end;
    end();
    return null;
  }

  private once(channel: string): () => void {
    let over = false;
    return () => {
      if (over) return;
      over = true;
      const next = this.open.get(channel)!.waiting.shift();
      if (next) next(true);
      else this.open.delete(channel);
    };
  }
}
