// Server only. Every model price listed on the network, read the way a router reads it: each provider account on
// Solana, its price list fetched from the node and checked against the hash on chain. Cached for an hour.
import { unstable_cache } from 'next/cache';
import { providers } from './providers';
import { statedWeights, type StatedWeights } from './weights';

export type Listing = { provider: string; address: string; model: string; input: number; output: number; cachedInput: number | null; context: number; enclave: boolean; weights: StatedWeights | null };
export type Prices = { checked: boolean; at: string; listings: Listing[] };

type Entry = { address: string; manifest: { name: string; models: { id: string; context: number; price: { input: number; output: number; cachedInput?: number }; weights?: unknown }[] } | null; tee: { verified: boolean } | null };

async function read(): Promise<Prices> {
  const at = new Date().toISOString();
  const url = process.env.SOLANA_RPC_URL;
  if (!url) return { checked: false, at, listings: [] };
  try {
    const registry = await providers<{ usable(): Entry[] }>(url);
    const listings: Listing[] = [];
    for (const e of registry.usable()) {
      for (const m of e.manifest?.models ?? []) {
        listings.push({
          provider: e.manifest!.name, address: e.address, model: m.id, input: m.price.input, output: m.price.output,
          cachedInput: m.price.cachedInput ?? null, context: m.context, enclave: !!e.tee?.verified, weights: statedWeights(m.weights),
        });
      }
    }
    return { checked: true, at, listings };
  } catch {
    return { checked: false, at, listings: [] };
  }
}

export const prices = unstable_cache(read, ['prices-v2'], { revalidate: 3600 });
