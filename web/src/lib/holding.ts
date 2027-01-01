// What holding $OREY gets, worked out from an amount (/holders). These are the rules the nodes and this site already keep
// to (node/src/holder.ts, lib/holderday.ts), so a page can say what a holding does without looking at anybody's wallet.

/** Questions a day from a share of the supply, in basis points. */
export type Step = { bp: number; asks: number };
/** What a node takes off its price from a share of the supply, both in basis points. */
export type Tier = { share: number; off: number };
export type TierNode = { name: string; address: string; tiers: Tier[] };
type Entry = { address: string; manifest: { name: string; holder?: { tiers: Tier[] } } | null };

/** The page draws one percent of the supply as this many squares, so that one is the least that gets anything. */
export const SQUARES = 100;
const ALL = 10_000;

/** The same comparison a router and a node make, in whole tokens. */
export const holds = (amount: number, supply: number, bp: number): boolean => amount > 0 && supply > 0 && amount * ALL >= supply * bp;
/** The least whole number of tokens that is that share. */
export const needed = (supply: number, bp: number): number => Math.ceil((supply * bp) / ALL);

export const asksFor = (steps: readonly Step[], amount: number, supply: number): number => steps.reduce((n, s) => (s.asks > n && holds(amount, supply, s.bp) ? s.asks : n), 0);
export const offFor = (tiers: readonly Tier[], amount: number, supply: number): number => tiers.reduce((n, t) => (t.off > n && holds(amount, supply, t.share) ? t.off : n), 0);

/** The nodes whose price list gives holders something, the one that gives most first. */
export function tierNodes(entries: readonly Entry[]): TierNode[] {
  const top = (n: TierNode) => Math.max(...n.tiers.map((t) => t.off));
  return entries
    .filter((e) => e.manifest?.holder?.tiers?.length)
    .map((e) => ({ name: e.manifest!.name, address: e.address, tiers: e.manifest!.holder!.tiers.map(({ share, off }) => ({ share, off })) }))
    .sort((a, b) => top(b) - top(a) || a.name.localeCompare(b.name));
}

export type Gets = { asks: number; off: number; /** The nodes that take something off, and how much. */ at: { name: string; address: string; off: number }[] };

export function gets(steps: readonly Step[], nodes: readonly TierNode[], amount: number, supply: number): Gets {
  const at = nodes.map((n) => ({ name: n.name, address: n.address, off: offFor(n.tiers, amount, supply) })).filter((n) => n.off > 0).sort((a, b) => b.off - a.off || a.name.localeCompare(b.name));
  return { asks: asksFor(steps, amount, supply), off: at[0]?.off ?? 0, at };
}

/** The next share at which a holding gets more, and what it gets there. Null when it already gets everything. */
export function nextUp(steps: readonly Step[], nodes: readonly TierNode[], amount: number, supply: number): { bp: number; more: number; asks: number; off: number } | null {
  const now = gets(steps, nodes, amount, supply);
  for (const bp of [...new Set([...steps.map((s) => s.bp), ...nodes.flatMap((n) => n.tiers.map((t) => t.share))])].sort((a, b) => a - b)) {
    if (holds(amount, supply, bp)) continue;
    const then = gets(steps, nodes, needed(supply, bp), supply);
    if (then.asks > now.asks || then.off > now.off || then.at.length > now.at.length) return { bp, more: needed(supply, bp) - amount, asks: then.asks, off: then.off };
  }
  return null;
}

/** An amount as somebody types it: "902,436", "1.5m", "250k". Null when it is not one. */
export function amountIn(typed: string): number | null {
  const m = /^\s*(\d[\d,\s]*(?:\.\d+)?|\.\d+)\s*([km])?\s*$/i.exec(typed);
  if (!m) return null;
  const n = Number(m[1].replace(/[,\s]/g, '')) * (m[2] ? (m[2].toLowerCase() === 'k' ? 1e3 : 1e6) : 1);
  return Number.isFinite(n) ? Math.floor(n) : null;
}

/** A share of the supply for reading: 0.1%, 0.014%, "under 0.001%". */
export function shareSaid(amount: number, supply: number): string {
  if (!(amount > 0) || !(supply > 0)) return '0%';
  const pct = (amount / supply) * 100;
  // Rounded down, so that a holding just under a step is not shown as having reached it.
  const d = pct >= 1 ? 2 : 3, f = Math.floor(pct * 10 ** d + 1e-9) / 10 ** d;
  return f ? `${f.toLocaleString('en-US', { maximumFractionDigits: d })}%` : 'under 0.001%';
}
