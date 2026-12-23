// Server only. What the Genesis week pool's wallet holds, read from Solana at most every half hour for the whole site.
import { unstable_cache } from 'next/cache';
import { Connection, PublicKey } from '@solana/web3.js';
import { CA } from '@/brand';
import { POOL_WALLET } from './genesis-rows';

export type Pool = { address: string; tokens: number | null; share: number | null };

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

export const poolKept = unstable_cache(readPool, ['genesis-pool-v1'], { revalidate: 1800 });

/** The pool wallet's $OREY; null when it cannot be read. */
export const poolTokens = (): Promise<number | null> => poolKept().then((p) => p.tokens, () => null);
