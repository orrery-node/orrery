// Server only. The way in for a computer that has no address: which nodes lend theirs, and how many more each takes.
// Each node says so itself at /orrery/door, to anyone who asks; this site asks every ten minutes, of the nodes its hourly
// read of Solana found up, and reads nothing on chain for it.
import { askOutside } from './outside.ts';
import { doorOf, mayLend, type Door, type RegEntry } from './genesis-rows.ts';

export const DOORS_KEPT_MS = 10 * 60_000;
const MOST_ASKED = 60;

/** What each node that lends its address answered, by listing. One that lends none is not in it. */
export async function askDoors(entries: readonly RegEntry[], o: { allow?: (ip: string) => boolean; timeoutMs?: number } = {}): Promise<Map<string, Door>> {
  const asked = entries.filter(mayLend).slice(0, MOST_ASKED);
  const got = await Promise.all(asked.map(async (e): Promise<[string, Door] | null> => {
    const a = await askOutside(new URL(`${e.account.endpoint!.replace(/\/+$/, '')}/orrery/door`), { ...o, timeoutMs: o.timeoutMs ?? 4_000 });
    const door = 'body' in a && a.status === 200 ? doorOf(a.body) : null;
    return door && [e.address, door];
  }));
  return new Map(got.filter((g) => g !== null));
}

type Held = { at: number; doors: Promise<Map<string, Door>> };
const KEY = Symbol.for('orrery.web.doors');
const box = globalThis as unknown as Record<symbol, Held | undefined>;

export function doors(entries: readonly RegEntry[], now = Date.now()): Promise<Map<string, Door>> {
  const held = box[KEY];
  if (held && now - held.at < DOORS_KEPT_MS) return held.doors;
  const asking = askDoors(entries);
  box[KEY] = { at: now, doors: asking };
  asking.catch(() => {
    if (box[KEY]?.doors === asking) box[KEY] = undefined;
  });
  return asking;
}
