// The board on /network, without any reads of its own: every listed node with its prices, what its account on Solana says
// it was paid, and how soon it answered this site's own router. Built from the hourly read of the provider accounts that
// /run and /prices use, and from the answers the demo router keeps in memory.
import { genesisRows, TEAM_NODES, type RegEntry } from './genesis-rows.ts';

type Price = { input: number; output: number; cachedInput?: number };
export type BoardEntry = Omit<RegEntry, 'manifest' | 'account'> & {
  manifest: { name: string; region?: string; models: { id: string; kind?: string; context: number; price: Price }[] } | null;
  tee?: { verified: boolean } | null;
  account: RegEntry['account'] & { redeems?: bigint; channels?: bigint };
};
/** One answer the demo router paid for: which node, and the time to its first word. */
export type Answered = { provider: string; ttftMs: number };

export type BoardModel = { id: string; input: number; output: number; cachedInput: number | null; context: number; /** Listed, and its model server gives no answer with it now. */ away?: true; /** It draws, and is paid by the picture. */ picture?: true };
export type BoardRow = {
  n: number;
  address: string;
  name: string;
  team: boolean;
  live: boolean;
  /** It is there, and none of its models is. */
  mute?: true;
  newcomer: boolean;
  enclave: boolean;
  /** How it is reached, when through another node or as one that lends its address. */
  way: string | null;
  models: BoardModel[];
  listedAt: number;
  paidUnits: string;
  payouts: number;
  channels: number;
  lastPaidAt: number | null;
  /** The middle one of its first-word times on this site's router, and of how many answers; null before the first. */
  firstWordMs: number | null;
  answers: number;
};

/** Answers looked at for a node's first-word time: the newest ones, so an evening of trouble does not follow it for good. */
export const LOOKED_AT = 25;

export function middle(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
}

export function boardRows(entries: readonly BoardEntry[], answered: readonly Answered[], nowMs: number, ways: ReadonlyMap<string, string> = new Map(), team: readonly string[] = TEAM_NODES, away: ReadonlyMap<string, readonly string[]> = new Map()): BoardRow[] {
  const by = new Map(entries.map((e) => [e.address, e]));
  return genesisRows(entries as readonly RegEntry[], null, nowMs, team).map((r) => {
    const e = by.get(r.address)!, times = answered.filter((a) => a.provider === r.address && a.ttftMs > 0).map((a) => a.ttftMs), gone = r.live ? away.get(r.address) ?? [] : [];
    return {
      n: r.n, address: r.address, name: r.name, team: r.team, live: r.live, ...(r.live && r.models.length > 0 && r.models.every((m) => gone.includes(m)) ? { mute: true as const } : {}), newcomer: r.newcomer,
      enclave: !!e.tee?.verified, way: ways.get(r.address) ?? null,
      models: (r.live ? e.manifest?.models ?? [] : []).map((m) => ({ id: m.id, input: m.price.input, output: m.price.output, cachedInput: m.price.cachedInput ?? null, context: m.context, ...(gone.includes(m.id) ? { away: true as const } : {}), ...(m.kind === 'image' ? { picture: true as const } : {}) })),
      listedAt: r.registeredAt, paidUnits: r.settledUnits, payouts: Number(e.account.redeems ?? 0n), channels: Number(e.account.channels ?? 0n), lastPaidAt: r.lastPaidAt,
      firstWordMs: middle(times.slice(-LOOKED_AT)), answers: times.length,
    };
  });
}

export type Sort = 'paid' | 'fastest' | 'cheapest' | 'newest';
const price = (r: BoardRow, model: string) => Math.min(Infinity, ...r.models.filter((m) => (model ? m.id === model : !m.picture)).map((m) => m.input + m.output));

const answers = (r: BoardRow, model = '') => r.live && !r.mute && (!model || r.models.some((m) => m.id === model && !m.away));

/** The rows in the order asked for, a node that is off or whose model is not there always after the ones that answer. */
export function inOrder(rows: readonly BoardRow[], sort: Sort, model = ''): BoardRow[] {
  const by: Record<Sort, (a: BoardRow, b: BoardRow) => number> = {
    paid: (a, b) => (BigInt(b.paidUnits) > BigInt(a.paidUnits) ? 1 : BigInt(b.paidUnits) < BigInt(a.paidUnits) ? -1 : 0),
    fastest: (a, b) => (a.firstWordMs ?? 1e12) - (b.firstWordMs ?? 1e12),
    cheapest: (a, b) => { const x = price(a, model), y = price(b, model); return x === y ? 0 : x - y; },
    newest: (a, b) => b.listedAt - a.listedAt,
  };
  return rows.filter((r) => !model || r.models.some((m) => m.id === model)).sort((a, b) => Number(answers(b, model)) - Number(answers(a, model)) || Number(b.live) - Number(a.live) || by[sort](a, b) || a.n - b.n);
}

export type ModelRow = { id: string; picture?: true; nodes: number; low: { input: number; output: number; name: string; address: string }; fast: { name: string; ms: number } | null };

/** Every model somebody serves right now: at how many nodes, for how little, and who says its first word soonest. */
export function modelBoard(rows: readonly BoardRow[]): ModelRow[] {
  const ids = [...new Set(rows.flatMap((r) => r.models.filter((m) => !m.away).map((m) => m.id)))];
  return ids.map((id) => {
    const at = rows.filter((r) => r.models.some((m) => m.id === id && !m.away));
    const low = inOrder(at, 'cheapest', id)[0], m = low.models.find((x) => x.id === id)!;
    const quick = inOrder(at, 'fastest', id)[0];
    return { id, ...(m.picture ? { picture: true as const } : {}), nodes: at.length, low: { input: m.input, output: m.output, name: low.name, address: low.address }, fast: quick.firstWordMs === null ? null : { name: quick.name, ms: quick.firstWordMs } };
  }).sort((a, b) => b.nodes - a.nodes || (a.id < b.id ? -1 : 1));
}

export type Landed = { at: number; kind: 'listed' | 'paid'; node: string; address: string };

/** What the accounts say happened on chain, newest first: when each node listed, and when it was last paid. */
export const landed = (rows: readonly BoardRow[]): Landed[] =>
  rows.flatMap((r): Landed[] => [
    { at: r.listedAt, kind: 'listed', node: r.name, address: r.address },
    ...(r.lastPaidAt ? [{ at: r.lastPaidAt, kind: 'paid' as const, node: r.name, address: r.address }] : []),
  ]).sort((a, b) => b.at - a.at);

/** Dollars from units of a millionth, with as many places as the amount needs to be read. */
export function dollars(units: string | bigint): string {
  const x = Number(units) / 1e6;
  if (x === 0) return '$0';
  if (x >= 1) return `$${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `$${x >= 0.01 ? x.toFixed(4) : x.toFixed(6)}`;
}

/** A listed price, in dollars per million tokens. */
export const perMillion = (units: number): string => {
  const x = units / 1e6;
  return `$${x >= 1 ? x.toFixed(2) : x.toFixed(3).replace(/(\.\d\d)0$/, '$1')}`;
};

export const firstWord = (ms: number | null): string => (ms === null ? '\u2014' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
