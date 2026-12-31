// What the hero of /run draws: every node on the list as a light with its name, and the place after the last one, open.
import type { GenesisRow } from './genesis-rows.ts';

/** A node on /run's orrery. `open` is the place nobody has taken yet. */
export type SkyNode = { key: string; name: string; sub: string; live: boolean; open?: boolean; tag?: string; href?: string };

/** Whose name is written first where there is no room for all: the open place, the nodes that answer, then the others. */
export const byRoom = (nodes: readonly SkyNode[]): SkyNode[] => { const at = (n: SkyNode) => (n.open ? 0 : n.live ? 1 : 2); return [...nodes].sort((a, b) => at(a) - at(b)); };

const NOBODY: ReadonlySet<string> = new Set();

export const SKY_MOST = 11;

/** The list as the hero's orrery takes it: every node with what the chain and the demo say of it, and the open place.
 * `silent`: the ones that are there and whose models give no answer. */
export function sky(rows: GenesisRow[], silent = NOBODY): SkyNode[] {
  // More nodes than seats: the first ones and the newest are drawn, and the list under it has them all.
  const shown = rows.length > SKY_MOST ? [...rows.slice(0, 3), ...rows.slice(rows.length - (SKY_MOST - 3))] : rows;
  const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}\u2026` : t);
  return [
    ...shown.map((r) => ({
      key: r.address,
      name: clip(r.name, 24),
      sub: !r.live ? 'off right now' : silent.has(r.address) ? 'its model is not answering' : `${clip(r.models[0] ?? 'live', 22)}${r.demoUnits && BigInt(r.demoUnits) > 0n && !r.team ? ' \u00b7 paid by the demo' : ''}`,
      live: r.live && !silent.has(r.address),
      tag: r.team ? 'team' : r.newcomer && r.live ? 'first week' : undefined,
      href: `/address/${r.address}`,
    })),
    { key: 'open', name: 'Yours', sub: rows.length ? `place no. ${rows.length + 1} is open` : 'the next place is open', live: false, open: true },
  ];
}

/** A line of the card a link to /run shows when it is shared. */
export type CardLine = { key: string; name: string; sub: string; open?: boolean };

export const CARD_MOST = 3;

/** The nodes answering now, the ones other people run first and the newest of those on top, then the place nobody has
 * taken. A node that is off is left out: the card is a picture of what is up. */
export function cardLines(rows: readonly GenesisRow[], silent = NOBODY): CardLine[] {
  const up = rows.filter((r) => r.live && !silent.has(r.address)).sort((a, b) => Number(a.team) - Number(b.team) || b.registeredAt - a.registeredAt);
  const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}\u2026` : t);
  return [
    ...up.slice(0, CARD_MOST).map((r) => ({
      key: r.address,
      name: clip(r.name, 26),
      sub: r.team ? 'run by the team' : r.lastPaidAt ? `last paid ${paidDay(r.lastPaidAt)}` : r.demoUnits && BigInt(r.demoUnits) > 0n ? 'paid by the demo' : clip(r.models[0] ?? 'up', 26),
    })),
    { key: 'open', name: 'Yours', sub: rows.length ? `place no. ${rows.length + 1} is open` : 'the next place is open', open: true },
  ];
}

const utc = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleString('en-US', { ...o, timeZone: 'UTC' });
/** "Dec 22" */
export const paidDay = (ms: number) => utc(ms, { month: 'short', day: 'numeric' });
/** "Dec 22, 07:52 UTC" */
export const paidWhen = (ms: number) => `${paidDay(ms)}, ${utc(ms, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} UTC`;
