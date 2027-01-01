// Server only. Which nodes charge holders of $OREY less, out of the price lists this site has already read for its other
// pages (lib/providers, an hour old at most): no read of its own.
import { providers } from './providers';
import { tierNodes, type TierNode } from './holding';

export async function holderNodes(): Promise<TierNode[]> {
  const url = process.env.SOLANA_RPC_URL;
  if (!url) return [];
  try {
    return tierNodes((await providers<{ usable(): Parameters<typeof tierNodes>[0] }>(url)).usable());
  } catch {
    return [];
  }
}
