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

/** Where a model runs on a rented graphics card, the first question after a quiet while has a machine started for it. That
 * takes a minute or two, and whoever asks meanwhile waits too long or is turned away. So it is asked again until it is
 * there: the one that finds it ready is the last, and the node is in line again from then on. Its server may turn the
 * others away at once, so it is the time that counts here and not how often it was asked. */
export const AT_MOST_MS = 150_000, BETWEEN_MS = 15_000;
/** One that did not come in all that time is left alone for longer each time: four and a half minutes, nine, and up to an hour or so. */
const RESTS = 4;
/** How long a page counts as being read. A tab that was only left open has nobody's computer started for it. */
export const READING_MS = 10 * 60_000;
/** Where a page reads the network's numbers from: while somebody reads it, and once it has only been left open. */
export const statusAt = (openMs: number): string => (openMs < READING_MS ? '/api/try' : '/api/try?still');

/** What a node says, or does not say, while its model is still coming. */
const COMING = /timeout after \d+|while a model is still loading|being read into memory/;

/** What one question came to. `byModel`: the node took it, and its model server turned it away. */
export type Reply = { ok: boolean; ms?: number; why?: string; said?: string; byModel?: boolean };
/** Whether that is what a node says, or does not say, while its model is still being started. */
export const isComing = (r: Reply | null): boolean => !!r && !r.ok && (r.why === 'silent' || COMING.test(r.said ?? ''));

/** Asks for a model until it is there. One refusal says nothing of a model that takes a minute or two to start: a node was
 * taken off this page for it, and asked only once now and then to see whether it was back, which found it starting again
 * every time. Meanwhile a question that names no model goes to a computer that is there. */
export class Coming {
  private readonly on = new Map<string, number>();
  constructor(private readonly o: { pause?(ms: number): Promise<void>; now?(): number } = {}) {}

  /** Whether a model of this node was asked for and is not there yet. */
  of(address: string): boolean { return this.on.has(address); }

  /** What the last try came to: an answer, a refusal that waiting does not change, or, when `gaveUp`, still nothing after all
   * that time. `enough` ends it early, and then there is nothing to say of the model. */
  async until<R extends Reply>(address: string, ask: (go: number) => Promise<R | null>, enough: () => boolean = () => false): Promise<{ r: R | null; tries: number; ms: number; gaveUp: boolean }> {
    const clock = this.o.now ?? Date.now, from = clock(), pause = this.o.pause ?? ((ms: number) => new Promise<void>((go) => setTimeout(go, ms)));
    let known = false;
    try {
      for (let go = 1; ; go++) {
        const r = await ask(go), ms = clock() - from, coming = isComing(r);
        if (!coming || ms + BETWEEN_MS >= AT_MOST_MS) return { r, tries: go, ms, gaveUp: coming };
        if (!known) this.on.set(address, (this.on.get(address) ?? 0) + 1);
        known = true;
        await pause(BETWEEN_MS);
        if (enough()) return { r: null, tries: go, ms: clock() - from, gaveUp: false };
      }
    } finally {
      const left = (this.on.get(address) ?? 0) - 1;
      if (known) if (left > 0) this.on.set(address, left); else this.on.delete(address);
    }
  }
}

/** What is written down when it did not come. */
export const notThere = (name: string, model: string, ms: number, tries: number): string => `${name} did not have ${model} ready after ${Math.round(ms / 1000)} s and ${tries} tries`;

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
  /** How many times in a row it did not come. */
  private readonly missed = new Map<string, number>();
  private readonly coming: Coming;

  /** `never`: told what the last try came to when the model did not come in all that time. */
  constructor(private readonly o: { trips(): readonly Trip[]; ask(n: To, go: number): Promise<Reply>; spent(): bigint; cap: bigint; log?(line: string): void; coming?: Coming; never?(n: To, r: Reply): void; pause?(ms: number): Promise<void>; now?(): number }) {
    this.coming = o.coming ?? new Coming(o);
  }

  /** Wakes the model of the node whose turn is next, when it needs that. Once in a while for each, however many visitors
   * come, and not at all once half of the day's money is spent: the rest is for their questions. */
  async look(n: (To & { name?: string }) | null, nowMs = Date.now()): Promise<boolean> {
    if (!n) return false;
    const key = `${n.address} ${n.model}`;
    if (nowMs - (this.tried.get(key) ?? -Infinity) < ASLEEP_MS * 2 ** Math.min(RESTS, Math.max(0, (this.missed.get(key) ?? 0) - 1)) || !asleep(this.o.trips(), n, nowMs) || this.o.spent() * 2n >= this.o.cap) return false;
    this.tried.set(key, nowMs);
    const clock = this.o.now ?? Date.now, from = clock(), name = n.name ?? n.address.slice(0, 6);
    // It ends early when somebody's question found it ready in the meantime, or the money is for their questions now.
    const { r, tries, ms, gaveUp } = await this.coming.until(n.address, (go) => this.o.ask(n, go).catch(() => null), () => !asleep(this.o.trips(), n, nowMs + clock() - from) || this.o.spent() * 2n >= this.o.cap);
    if (r?.ok) {
      this.o.log?.(`${name} has ${n.model} ready again, before anybody asked${r.ms ? ` (${r.ms} ms${tries > 1 ? `, ${Math.round(ms / 1000)} s after it was first asked` : ''})` : ''}`);
      this.missed.delete(key);
    } else if (gaveUp) {
      this.missed.set(key, (this.missed.get(key) ?? 0) + 1);
      this.o.log?.(notThere(name, n.model, ms, tries));
      this.o.never?.(n, r!);
    }
    return !!r?.ok;
  }
}
