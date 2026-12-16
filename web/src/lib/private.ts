// Server only. Which nodes on mainnet claim an enclave, read from their accounts on Solana, with the models they list.
// Cached for an hour.
import { unstable_cache } from 'next/cache';
import { providers } from './providers';
import { privateClaims, type ClaimEntry, type PrivateNode } from './private-claims';

export type { PrivateNode };
export type PrivateState = { checked: boolean; at: string; nodes: number; claims: PrivateNode[]; outside: string[] };

async function read(): Promise<PrivateState> {
  const at = new Date().toISOString();
  const url = process.env.SOLANA_RPC_URL;
  if (!url) return { checked: false, at, nodes: 0, claims: [], outside: [] };
  try {
    const registry = await providers<{ entries: Map<string, ClaimEntry> }>(url);
    return { checked: true, at, ...privateClaims(registry.entries.values()) };
  } catch {
    return { checked: false, at, nodes: 0, claims: [], outside: [] };
  }
}

export const privateState = unstable_cache(read, ['private-v2'], { revalidate: 3600 });
