// Server only. Every model price listed on the network, read the way a router reads it: each provider account on
// Solana, its price list fetched from the node and checked against the hash on chain. Cached for an hour.
import { unstable_cache } from 'next/cache';
import { providers } from './providers';
import { listingsOf, type Entry, type Listing } from './listings';

export type { Listing } from './listings';
export type Prices = { checked: boolean; at: string; listings: Listing[] };

async function read(): Promise<Prices> {
  const at = new Date().toISOString();
  const url = process.env.SOLANA_RPC_URL;
  if (!url) return { checked: false, at, listings: [] };
  try {
    const registry = await providers<{ usable(): Entry[] }>(url);
    return { checked: true, at, listings: listingsOf(registry.usable()) };
  } catch {
    return { checked: false, at, listings: [] };
  }
}

export const prices = unstable_cache(read, ['prices-v2'], { revalidate: 3600 });
