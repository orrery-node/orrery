// The Genesis list and the Genesis week pool, without any reads: who is on the list and in what order, what the demo
// has paid each node, and what each operator is paid from the pool. /run builds its rows with these and the week's
// payout is worked out with them. The pool is split evenly and not by dollars: a node sets its own prices and anyone
// can type a question on /try, so a share by dollars would go to whoever lists the highest price and asks most.
import { isNewcomer } from './newcomers.ts';

/** Whether /run shows the pool and its terms. */
export const POOL_OPEN: boolean = true;
/** The wallet that holds the Genesis week pool: 0.2% of $OREY's supply, for the first operators. */
export const POOL_WALLET = 'DUqCuxAZBsEqjjvf2yh1rdeFLkp8mfFE3J3jk2rKaHeB';
/** The pool's size as a share of supply, in basis points. */
export const POOL_BPS = 20;
/** No operator is paid more than this share of a week's pool. */
export const OPERATOR_CAP = 0.25;
/** Nodes the Orrery team runs: listed with everyone, never paid from the pool. */
export const TEAM_NODES: readonly string[] = ['76UdbaSy69DdFv2ciRNQCbyz7ARVZvH4aVJwqBnszDE8'];
/** Genesis week, in UTC. */
export const GENESIS_WEEK = { from: Date.UTC(2026, 11, 22, 3, 0, 0), to: Date.UTC(2026, 11, 29, 13, 0, 0) } as const;

/** Whether the demo owes this node a question of its own at nowMs for Genesis week: every node outside the team, whenever
 * it listed. */
export function inGenesisWeek(address: string, nowMs: number, team: readonly string[] = TEAM_NODES): boolean {
  return nowMs >= GENESIS_WEEK.from && nowMs < GENESIS_WEEK.to && !team.includes(address);
}

export type RegEntry = {
  address: string;
  manifest: { name: string; region?: string; models?: { id: string }[] } | null;
  problem?: string | null;
  unansweredAt?: number;
  account: { registeredAt: bigint; settled: bigint; active: boolean; lastSettledAt?: bigint };
};

export type GenesisRow = {
  n: number;
  address: string;
  name: string;
  region: string | null;
  models: string[];
  registeredAt: number;
  settledUnits: string;
  /** When money last went from a channel to its wallet, from its own account on chain; null before the first time. */
  lastPaidAt: number | null;
  demoUnits: string | null;
  live: boolean;
  newcomer: boolean;
  team: boolean;
};

/** The rows, oldest listing first and numbered from one: an operator's place on the list. A node that is off keeps its
 * row, since the program has no way to remove a listing. */
export function genesisRows(entries: readonly RegEntry[], demoPaid: Map<string, bigint> | null, nowMs: number, team: readonly string[] = TEAM_NODES): GenesisRow[] {
  const seen = new Set<string>();
  const once = entries.filter((e) => {
    if (seen.has(e.address)) return false;
    seen.add(e.address);
    return true;
  });
  once.sort((x, y) => Number(x.account.registeredAt) - Number(y.account.registeredAt) || (x.address < y.address ? -1 : 1));
  return once.map((e, i) => ({
    n: i + 1,
    address: e.address,
    name: e.manifest?.name ?? `${e.address.slice(0, 4)}…${e.address.slice(-4)}`,
    region: e.manifest?.region ?? null,
    models: [...new Set((e.manifest?.models ?? []).map((m) => m.id))],
    registeredAt: Number(e.account.registeredAt) * 1000,
    settledUnits: e.account.settled.toString(),
    lastPaidAt: e.account.lastSettledAt ? Number(e.account.lastSettledAt) * 1000 : null,
    demoUnits: demoPaid ? (demoPaid.get(e.address) ?? 0n).toString() : null,
    live: e.account.active && !!e.manifest && !e.problem && !e.unansweredAt,
    newcomer: isNewcomer(e.account.registeredAt, nowMs),
    team: team.includes(e.address),
  }));
}

/** What the demo router has signed to each node, summed over its channels to that node. */
export function paidByDemo(channels: readonly { provider: string; cumulative: bigint }[]): Map<string, bigint> {
  const out = new Map<string, bigint>();
  for (const c of channels) out.set(c.provider, (out.get(c.provider) ?? 0n) + c.cumulative);
  return out;
}

/** What each operator is paid from a pool of `pool` tokens: the same for everyone who qualifies, never more than
 * OPERATOR_CAP of it. An operator qualifies with a node outside the team that the demo has paid for an
 * answer that week (what its router signed: a node's own payouts wait for a floor the demo's questions may not reach in a
 * week) and that still answers on the week's last day. A wallet counts once however many nodes it
 * runs, and `same` names wallets that belong to one operator. What the cap leaves stays in the pool wallet. */
export function poolShares(nodes: readonly { address: string; wallet: string; demoPaid: bigint; live: boolean }[], pool: number, same: readonly (readonly string[])[] = [], team: readonly string[] = TEAM_NODES): Map<string, number> {
  const head = (w: string) => same.find((g) => g.includes(w))?.[0] ?? w;
  const operators = [...new Set(nodes.filter((n) => n.live && n.demoPaid > 0n && !team.includes(n.address)).map((n) => head(n.wallet)))].sort();
  if (!operators.length || !(pool > 0)) return new Map();
  const each = Math.min(pool * OPERATOR_CAP, pool / operators.length);
  return new Map(operators.map((w) => [w, each]));
}
