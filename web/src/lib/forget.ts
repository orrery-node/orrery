// Server only. This site counts free questions by internet address. Here those addresses are let go of when their minutes are
// over, whether or not somebody comes by to ask again.

/** How often it looks. */
export const EVERY_MS = 30_000;
type Sweep = (now: number) => void;
// A page and every API route load a copy of their own of this file, and one clock is enough for all of them.
const kept = globalThis as unknown as { orreryForgets?: Sweep[] };

/** Has `sweep` called twice a minute for as long as the server runs. */
export function forgetting(sweep: Sweep): void {
  if (!kept.orreryForgets) {
    const all: Sweep[] = (kept.orreryForgets = []);
    setInterval(() => { for (const s of all) s(Date.now()); }, EVERY_MS).unref();
  }
  kept.orreryForgets.push(sweep);
}

/** Leaves out every time that is older than `ms`, and everybody who has none left. */
export function letGo(times: Map<string, number[]>, ms: number, now: number): void {
  for (const [who, at] of times) {
    const still = at.filter((t) => now - t < ms);
    if (!still.length) times.delete(who);
    else if (still.length < at.length) times.set(who, still);
  }
}
