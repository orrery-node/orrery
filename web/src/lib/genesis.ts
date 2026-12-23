// Server only. The Genesis list on /run, from reads the site already makes: the hourly read of every provider account
// (providers.ts) and the demo router's own channels. The Genesis week pool wallet's $OREY is read every half hour.
import { unstable_cache } from 'next/cache';
import { Connection, PublicKey } from '@solana/web3.js';
import { CA } from '@/brand';
import { demo } from './demo';
import { placesNow } from './paylisting';
import { doors } from './doors';
import { genesisRows, lending, paidByDemo, POOL_WALLET, waysIn, type GenesisRow, type RegEntry } from './genesis-rows';
import { providers } from './providers';

export { GENESIS_WEEK, nextShare, OPERATOR_CAP, place, POOL_BPS, POOL_OPEN, POOL_WALLET, poolNow } from './genesis-rows';
export type { GenesisRow } from './genesis-rows';

export type Pool = { address: string; tokens: number | null; share: number | null };
export type Genesis = { checked: boolean; at: string; rows: GenesisRow[]; demoRead: boolean; pool: Pool; ways: Map<string, string>; lending: string | null; /** Listings Orrery still pays for; null when the demo is not there to pay. */ free: number | null };

async function readPool(): Promise<Pool> {
  const url = process.env.SOLANA_RPC_URL;
  if (!url || !CA) throw new Error('no RPC or mint');
  const conn = new Connection(url, 'confirmed');
  const mint = new PublicKey(CA);
  const [supply, accs] = await Promise.all([conn.getTokenSupply(mint), conn.getParsedTokenAccountsByOwner(new PublicKey(POOL_WALLET), { mint })]);
  type Parsed = { parsed?: { info?: { tokenAmount?: { uiAmount?: number | null } } } };
  const tokens = accs.value.reduce((n, a) => n + Number((a.account.data as Parsed).parsed?.info?.tokenAmount?.uiAmount ?? 0), 0);
  const total = Number(supply.value.uiAmount ?? 0);
  return { address: POOL_WALLET, tokens, share: total > 0 ? tokens / total : null };
}

const poolKept = unstable_cache(readPool, ['genesis-pool-v1'], { revalidate: 1800 });

const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export async function genesis(nowMs = Date.now()): Promise<Genesis> {
  const at = new Date(nowMs).toISOString();
  const pool = await poolKept().catch((): Pool => ({ address: POOL_WALLET, tokens: null, share: null }));
  const url = process.env.SOLANA_RPC_URL;
  if (!url) return { checked: false, at, rows: [], demoRead: false, pool, ways: new Map(), lending: null, free: null };
  // Null while it is still starting; undefined where there is none.
  const d = await within(demo().then((x) => x ?? undefined, () => undefined), 1500);
  const demoPaid = d ? paidByDemo(d.channels.list()) : null;
  try {
    const registry = await providers<{ entries: Map<string, RegEntry> }>(url);
    const entries = [...registry.entries.values()], open = (await within(doors(entries, nowMs).catch(() => null), 1500)) ?? new Map();
    return { checked: true, at, rows: genesisRows(entries, demoPaid, nowMs), demoRead: !!demoPaid, pool, ways: waysIn(entries, open), lending: lending(open), free: placesNow(d && d.listings, entries.length) };
  } catch {
    return { checked: false, at, rows: [], demoRead: !!demoPaid, pool, ways: new Map(), lending: null, free: d ? d.listings.left() : null };
  }
}
