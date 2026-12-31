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

/** One share of the pool as it was sent, and the transaction that sent it. */
export type Shared = { address: string; name: string; tokens: number; signature: string };
/** The shares of Genesis week. Written here once every one of them is on Solana. */
export const GENESIS_SHARED: readonly Shared[] = [];

/** Where the week stands: not begun, open, closed with its shares still to be sent, or with all of them sent. */
export function weekStage(nowMs: number, shared: readonly Shared[] = GENESIS_SHARED): 'before' | 'open' | 'closed' | 'sent' {
  if (nowMs < GENESIS_WEEK.from) return 'before';
  if (nowMs < GENESIS_WEEK.to) return 'open';
  return shared.length ? 'sent' : 'closed';
}

/** Whether the demo owes this node a question of its own at nowMs for Genesis week: every node outside the team, whenever
 * it listed. */
export function inGenesisWeek(address: string, nowMs: number, team: readonly string[] = TEAM_NODES): boolean {
  return nowMs >= GENESIS_WEEK.from && nowMs < GENESIS_WEEK.to && !team.includes(address);
}

export type RegEntry = {
  address: string;
  manifest: { name: string; region?: string; models?: { id: string }[] } | null;
  /** What it last called itself, on one that has no price list to show now (lib/called). */
  called?: string;
  problem?: string | null;
  unansweredAt?: number;
  /** What it says about the model server behind it, and since when that one does not answer. */
  upstream?: 'up' | 'down';
  downAt?: number;
  /** When it was last asked whether it is there, and whether that is done twice a minute (lib/seen). */
  askedAt?: number;
  often?: boolean;
  /** When its address was last asked who it is. */
  checkedAt?: number;
  account: { registeredAt: bigint; settled: bigint; active: boolean; lastSettledAt?: bigint; endpoint?: string; nodeKey?: { toBytes(): Uint8Array } };
};

const up = (e: RegEntry) => e.account.active && !!e.manifest && !e.problem && !e.unansweredAt;
const THROUGH = /^(https?:\/\/[^/]+)(?:\/.*)?\/n\/[1-9A-HJ-NP-Za-km-z]{32,44}\/?$/;

/** A node that lends its address: how many it is the way in for, and how many more it takes. */
export type Door = { carries: number; room: number };

/** What a node answers at /orrery/door, or null when it lends nothing or answers something else. */
export function doorOf(body: string): Door | null {
  try {
    const d = JSON.parse(body) as { carries?: unknown; room?: unknown } | null;
    const count = (n: unknown): n is number => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 10_000;
    return d && count(d.carries) && count(d.room) ? { carries: d.carries, room: d.room } : null;
  } catch {
    return null;
  }
}

/** Whether a node could lend its address: it is up, and is not itself reached through another. */
export const mayLend = (e: RegEntry): boolean => up(e) && /^https?:\/\//.test(e.account.endpoint ?? '') && !THROUGH.test(e.account.endpoint!);

/** The way in of each node, in the words /run puts beside it: whose address it is reached at, or how many more can be
 * reached at its own. */
export function waysIn(entries: readonly RegEntry[], doors: ReadonlyMap<string, Door>): Map<string, string> {
  const own = new Map(entries.filter((e) => !THROUGH.test(e.account.endpoint ?? '')).map((e) => [(e.account.endpoint ?? '').replace(/\/+$/, ''), e]));
  const ways = new Map<string, string>();
  for (const e of entries) {
    const door = doors.get(e.address), via = THROUGH.exec(e.account.endpoint ?? '');
    if (door) ways.set(e.address, `lends its address: ${door.room === 0 ? 'full right now' : `room for ${door.room} more`}`);
    else if (via) ways.set(e.address, `reached through ${own.get(via[1])?.manifest?.name ?? own.get(via[1])?.called ?? new URL(via[1]).host}`);
  }
  return ways;
}

/** How many nodes lend their address and how many more computers they take, in a sentence; null while none does. */
export function lending(doors: ReadonlyMap<string, Door>): string | null {
  const room = [...doors.values()].reduce((n, d) => n + d.room, 0);
  if (!doors.size) return null;
  return `Right now ${doors.size === 1 ? 'one node lends its address' : `${doors.size} nodes lend their address`}, with room for ${room === 0 ? 'nobody else until one leaves' : `${room} more`}.`;
}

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
  /** When it was last asked, and whether its operator closed its listing. */
  checkedAt?: number;
  often?: boolean;
  /** Since when it does not answer, where that is known. */
  offSince?: number;
  closed?: boolean;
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
    name: e.manifest?.name ?? e.called ?? `${e.address.slice(0, 4)}…${e.address.slice(-4)}`,
    region: e.manifest?.region ?? null,
    models: [...new Set((e.manifest?.models ?? []).map((m) => m.id))],
    registeredAt: Number(e.account.registeredAt) * 1000,
    settledUnits: e.account.settled.toString(),
    lastPaidAt: e.account.lastSettledAt ? Number(e.account.lastSettledAt) * 1000 : null,
    demoUnits: demoPaid ? (demoPaid.get(e.address) ?? 0n).toString() : null,
    live: up(e),
    newcomer: isNewcomer(e.account.registeredAt, nowMs),
    team: team.includes(e.address),
    ...(e.askedAt || e.checkedAt ? { checkedAt: Math.max(e.askedAt ?? 0, e.checkedAt ?? 0) } : {}),
    ...(e.often ? { often: true } : {}),
    ...(e.unansweredAt ? { offSince: e.unansweredAt } : {}),
    ...(e.account.active ? {} : { closed: true }),
  }));
}

/** Whether a node is there and gives no answer with any of its models: `away` has the ones its model server turns away. */
export const silent = (r: GenesisRow, away?: readonly { model: string }[]): boolean => r.live && r.models.length > 0 && r.models.every((m) => !!away?.some((a) => a.model === m));

/** Where a node stands in Genesis week, in the words /run puts beside it: in, or what is left before it is. Nothing for the
 * team's nodes, outside the week, or while the demo's own record could not be read. */
export function place(r: Pick<GenesisRow, 'demoUnits' | 'live' | 'team'>, nowMs: number): { in: boolean; text: string } | null {
  if (r.team || r.demoUnits === null || nowMs < GENESIS_WEEK.from || nowMs >= GENESIS_WEEK.to) return null;
  const paid = BigInt(r.demoUnits) > 0n;
  if (paid && r.live) return { in: true, text: 'in the Genesis pool' };
  if (paid) return { in: false, text: 'back in the Genesis pool when it answers again' };
  return { in: false, text: `in the Genesis pool once ${r.live ? 'the demo has paid it for an answer' : 'it answers the demo'}` };
}

/** What each operator would get if the week ended at nowMs, and how many are in. A wallet lists one node, so a node on the
 * list stands for its operator here; null outside the week or before anything could be read. */
export function poolNow(rows: readonly GenesisRow[], tokens: number | null, nowMs: number): { operators: number; each: number } | null {
  if (tokens === null || !(tokens > 0) || nowMs < GENESIS_WEEK.from || nowMs >= GENESIS_WEEK.to || rows.some((r) => !r.team && r.demoUnits === null)) return null;
  const shares = poolShares(rows.map((r) => ({ address: r.address, wallet: r.address, demoPaid: BigInt(r.demoUnits ?? '0'), live: r.live })), tokens);
  return { operators: shares.size, each: shares.size ? [...shares.values()][0] : tokens * OPERATOR_CAP };
}

/** What one more operator would get if it were in and the week ended at nowMs, and how many can still come in before the
 * share gets smaller. Null whenever poolNow has nothing to say. */
export function nextShare(rows: readonly GenesisRow[], tokens: number | null, nowMs: number): { each: number; before: number } | null {
  const at = poolNow(rows, tokens, nowMs);
  if (!at) return null;
  return { each: Math.min(tokens! * OPERATOR_CAP, tokens! / (at.operators + 1)), before: Math.max(0, Math.floor(1 / OPERATOR_CAP) - at.operators) };
}

/** The most a node that joins now can get from the pool, for the button on the home page; null outside the week. That page
 * may be `ageMs` old when somebody reads it, so the offer is taken down that much before the week ends. */
export function weekOffer(tokens: number | null, nowMs: number, ageMs = 0): number | null {
  if (!POOL_OPEN || tokens === null || !(tokens > 0) || nowMs < GENESIS_WEEK.from || nowMs >= GENESIS_WEEK.to - ageMs) return null;
  return Math.floor(tokens * OPERATOR_CAP);
}

/** How long somebody still has to get into Genesis week, in words: whole hours, never more than there are. Null outside it. */
export function timeLeft(nowMs: number): string | null {
  if (weekStage(nowMs) !== 'open') return null;
  const h = Math.floor((GENESIS_WEEK.to - nowMs) / 3_600_000);
  return h >= 48 ? `${Math.floor(h / 24)} days left` : h > 1 ? `${h} hours left` : h === 1 ? '1 hour left' : 'under an hour left';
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
