/** A $OREY pass (x-orrery-holder) carries the time it was signed, and a peer router takes it only within two minutes of
 * its own clock. This router reads how far its clock is from its peers' from the Date header on the notes they already
 * answer with, so a wrong clock is named before every relay and room map quietly treats the wallet as a non-holder. */

/** How long a $OREY pass is good for, either side of the peer's clock. */
export const PASS_WINDOW_MS = 120_000;

/** How far off this router's clock may run before it says so: half the pass window, so it speaks while passes still work. */
export const CLOCK_WARN_MS = 60_000;

/** The peer's clock minus this router's, in ms, from the Date header of its answer, measured against the middle of the
 * wait for it; null without a readable Date. The header counts whole seconds, so this is good to about a second. */
export function clockOffsetMs(date: string | null | undefined, sentAt: number, gotAt: number): number | null {
  if (!date) return null;
  const at = Date.parse(date);
  if (!Number.isFinite(at)) return null;
  return Math.round(at + 500 - (sentAt + gotAt) / 2);
}

/** The middle of the peers' offsets, so one peer with a wrong clock does not speak for all of them; null with none. */
export function peersOffsetMs(offsets: number[]): number | null {
  if (!offsets.length) return null;
  const s = [...offsets].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

const span = (ms: number) => (ms < 120_000 ? `${Math.round(ms / 1_000)} s` : ms < 5_400_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 3_600_000)} h`);

/** What the router says when its clock is far from its peers', for a wallet that holds enough to ride holder lanes;
 * nothing when the clock is close, no peer has answered, or the wallet has no pass to show.
 *   This computer's clock is 3 min behind 2 peer routers, past the two minutes a $OREY pass is good for: their relays
 *   and room maps turn this wallet away as a non-holder. Set the clock right (automatic time) to show the pass again. */
export function passClockLine(offsetMs: number | null, peers: number, holder: boolean): string | null {
  if (!holder || offsetMs === null || !peers || Math.abs(offsetMs) < CLOCK_WARN_MS) return null;
  const where = `${span(Math.abs(offsetMs))} ${offsetMs > 0 ? 'behind' : 'ahead of'} ${peers === 1 ? 'the peer router' : `${peers} peer routers`}`;
  return Math.abs(offsetMs) >= PASS_WINDOW_MS
    ? `This computer's clock is ${where}, past the two minutes a $OREY pass is good for: their relays and room maps turn this wallet away as a non-holder. Set the clock right (automatic time) to show the pass again.`
    : `This computer's clock is ${where}, near the two minutes a $OREY pass is good for: set the clock right (automatic time) before their relays and room maps turn this wallet away.`;
}
