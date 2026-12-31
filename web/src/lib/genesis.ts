// Server only. The Genesis list on /run, from reads the site already makes: the hourly read of every provider account
// (providers.ts), the demo router's own channels, and the pool wallet's half-hourly one (pool.ts).
import { demo } from './demo';
import type { Away } from './notnow';
import { placesNow } from './paylisting';
import { doors } from './doors';
import { genesisRows, lending, paidByDemo, POOL_WALLET, waysIn, type GenesisRow, type RegEntry } from './genesis-rows';
import { poolKept, type Pool } from './pool';
import { providers } from './providers';
import { called } from './called';
import { asSeen, notAnswering } from './seen';

export { GENESIS_SHARED, GENESIS_WEEK, nextShare, OPERATOR_CAP, place, silent, POOL_BPS, POOL_OPEN, POOL_WALLET, poolNow, weekStage } from './genesis-rows';
export type { GenesisRow } from './genesis-rows';

export type Genesis = { checked: boolean; at: string; rows: GenesisRow[]; demoRead: boolean; pool: Pool; ways: Map<string, string>; lending: string | null; /** What a node lists and its model server turns away, by its address. */ away: Map<string, Away[]>; /** Listings Orrery still pays for; null when the demo is not there to pay. */ free: number | null; /** The key in each listing, by its address, in hex. */ keys: Map<string, string> };

const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export async function genesis(nowMs = Date.now()): Promise<Genesis> {
  const at = new Date(nowMs).toISOString();
  const pool = await poolKept().catch((): Pool => ({ address: POOL_WALLET, tokens: null, share: null }));
  const url = process.env.SOLANA_RPC_URL;
  if (!url) return { checked: false, at, rows: [], demoRead: false, pool, ways: new Map(), lending: null, away: new Map(), free: null, keys: new Map() };
  // Null while it is still starting; undefined where there is none.
  const d = await within(demo().then((x) => x ?? undefined, () => undefined), 1500);
  const demoPaid = d ? paidByDemo(d.channels.list()) : null;
  try {
    const registry = await providers<{ entries: Map<string, RegEntry> }>(url);
    const entries = called(asSeen([...registry.entries.values()], d?.registry.entries)), open = (await within(doors(entries, nowMs).catch(() => null), 1500)) ?? new Map();
    const away = new Map(entries.map((e) => [e.address, notAnswering(e, d ? d.notNow.away(e.address) : [])] as const).filter(([, a]) => a.length));
    return { checked: true, at, rows: genesisRows(entries, demoPaid, nowMs), demoRead: !!demoPaid, pool, ways: waysIn(entries, open), lending: lending(open), away, free: placesNow(d && d.listings, entries.length), keys: new Map(entries.flatMap((e) => (e.account.nodeKey ? [[e.address, Buffer.from(e.account.nodeKey.toBytes()).toString('hex')] as const] : []))) };
  } catch {
    return { checked: false, at, rows: [], demoRead: !!demoPaid, pool, ways: new Map(), lending: null, away: new Map(), free: d ? d.listings.left() : null, keys: new Map() };
  }
}
