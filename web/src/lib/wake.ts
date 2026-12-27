// The model that will answer next is made ready while a visitor is still reading the page. A model server lets go of a
// model nobody asks for (Ollama after five minutes), and the next question then waits for the disk, and for the lines that
// stand before every question typed here (lib/facts) to be read again: on a computer at home that is most of a wait of
// five to twelve seconds. So when somebody opens a page with a question box, the site sends that node those same lines and
// one word of its own, held to one word back and paid like any other. Nothing about the visitor is in it.
import type { Outside } from './newcomers.ts';

/** A little less than the five minutes a model server waits by default. */
export const ASLEEP_MS = 4.5 * 60_000;
/** A node whose first word after a quiet while comes sooner than this keeps its model ready by itself. */
export const SLOW_MS = 3_000;
/** What is said to wake it, after the lines every question begins with, and the most it may answer. */
export const WAKE = { say: 'Hi', words: 1, wake: true } as const;

/** A question shorter than this did not bring those lines, and how soon it was answered says nothing of one that does. */
const LINES_TOKENS = 100;

type Trip = { provider: string; model: string; at: number; ttftMs?: number | null; inputTokens?: number };
type To = Pick<Outside, 'address' | 'model'>;

/** Whether a question now would find the model put away: nothing was asked of it for a while, and one of the last three
 * times that was so its first word took long, or nobody has seen yet how long it takes. The first question of all does
 * not count: who else asked just before it is not known here. */
export function asleep(trips: readonly Trip[], n: To, nowMs: number): boolean {
  const its = trips.filter((t) => t.provider === n.address && t.model === n.model), last = its.at(-1);
  if (last && nowMs - last.at < ASLEEP_MS) return false;
  const cold = its.filter((t, i) => i > 0 && t.at - its[i - 1]!.at >= ASLEEP_MS && (t.inputTokens ?? 0) >= LINES_TOKENS).map((t) => t.ttftMs ?? 0).filter((ms) => ms > 0).slice(-3);
  return !cold.length || cold.some((ms) => ms >= SLOW_MS);
}

export class Wake {
  private readonly tried = new Map<string, number>();

  constructor(private readonly o: { trips(): readonly Trip[]; ask(n: To): Promise<{ ok: boolean; ms?: number }>; spent(): bigint; cap: bigint; log?(line: string): void }) {}

  /** Wakes the model of the node whose turn is next, when it needs that. Once in a while for each, however many visitors
   * come, and not at all once half of the day's money is spent: the rest is for their questions. */
  async look(n: (To & { name?: string }) | null, nowMs = Date.now()): Promise<boolean> {
    if (!n) return false;
    const key = `${n.address} ${n.model}`;
    if (nowMs - (this.tried.get(key) ?? -Infinity) < ASLEEP_MS || !asleep(this.o.trips(), n, nowMs) || this.o.spent() * 2n >= this.o.cap) return false;
    this.tried.set(key, nowMs);
    const r = await this.o.ask(n).catch(() => ({ ok: false, ms: undefined }));
    if (r.ok) this.o.log?.(`${n.name ?? n.address.slice(0, 6)} has ${n.model} ready again, before anybody asked${r.ms ? ` (${r.ms} ms)` : ''}`);
    return r.ok;
  }
}
