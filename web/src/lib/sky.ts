// What the hero of /run draws: every node on the list as a light with its name, and the place after the last one, open.
import type { GenesisRow } from './genesis-rows.ts';

/** A node on /run's orrery. `open` is the place nobody has taken yet. */
export type SkyNode = { key: string; name: string; sub: string; live: boolean; open?: boolean; tag?: string; href?: string };

export const SKY_MOST = 11;

/** The list as the hero's orrery takes it: every node with what the chain and the demo say of it, and the open place. */
export function sky(rows: GenesisRow[]): SkyNode[] {
  // More nodes than seats: the first ones and the newest are drawn, and the list under it has them all.
  const shown = rows.length > SKY_MOST ? [...rows.slice(0, 3), ...rows.slice(rows.length - (SKY_MOST - 3))] : rows;
  const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}\u2026` : t);
  return [
    ...shown.map((r) => ({
      key: r.address,
      name: clip(r.name, 24),
      sub: !r.live ? 'off right now' : `${clip(r.models[0] ?? 'live', 22)}${r.demoUnits && BigInt(r.demoUnits) > 0n && !r.team ? ' \u00b7 paid by the demo' : ''}`,
      live: r.live,
      tag: r.team ? 'team' : r.newcomer && r.live ? 'first week' : undefined,
      href: `/address/${r.address}`,
    })),
    { key: 'open', name: 'Yours', sub: rows.length ? `place no. ${rows.length + 1} is open` : 'the next place is open', live: false, open: true },
  ];
}
