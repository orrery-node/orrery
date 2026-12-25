// The market buy for a burn pledge on mainnet: USDC from the provider's own wallet into the network token through
// Jupiter, into that same wallet. The wallet signs the swap itself; nothing is held by anyone in between.
import { outFetch } from './proxy.ts';
import { confirmed } from './chain/send.ts';
import bs58 from 'bs58';
import { Connection, Keypair, PublicKey, VersionedTransaction } from '@solana/web3.js';
import { boughtIn, type ParsedTx, type Swapper } from './burn.ts';

const API = 'https://lite-api.jup.ag/swap/v1';

export type JupQuote = { inAmount: string; outAmount: string; priceImpactPct: string; routePlan: unknown[] };
type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** A quote for spending exactly `usdcUnits`. Refuses a route that moves the price by more than `maxImpact` (a share, 0.05 = 5%). */
export async function jupQuote(usdcMint: string, mint: string, usdcUnits: bigint, o: { slippageBps?: number; maxImpact?: number; fetchFn?: Fetch; api?: string } = {}): Promise<JupQuote> {
  const f = o.fetchFn ?? (outFetch as unknown as Fetch);
  const r = await f(`${o.api ?? API}/quote?inputMint=${usdcMint}&outputMint=${mint}&amount=${usdcUnits}&slippageBps=${o.slippageBps ?? 300}`);
  const q = (await r.json()) as JupQuote & { error?: string };
  if (!r.ok || !q.outAmount) throw new Error(`no route to buy the network token: ${q.error ?? r.status}`);
  if (q.inAmount !== usdcUnits.toString()) throw new Error('the quote is for another amount');
  if (Number(q.priceImpactPct) > (o.maxImpact ?? 0.05)) throw new Error(`the buy would move the price by ${(Number(q.priceImpactPct) * 100).toFixed(2)}%, over the limit; it waits for the next redeem`);
  return q;
}

/** Buys through Jupiter and reports what the buy brought, read from the transaction itself. The wallet's own balance is
 * not asked: it may hold the token already or be sent some meanwhile, and only what was bought is burned. */
export function jupiterSwapper(conn: Connection, wallet: Keypair, usdcMint: PublicKey, mint: PublicKey, o: { slippageBps?: number; maxImpact?: number; fetchFn?: Fetch; api?: string; tokenProgram?: PublicKey; everyMs?: number } = {}): Swapper {
  const f = o.fetchFn ?? (outFetch as unknown as Fetch);
  return async (usdcUnits, sending) => {
    const quote = await jupQuote(usdcMint.toBase58(), mint.toBase58(), usdcUnits, o);
    const r = await f(`${o.api ?? API}/swap`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ quoteResponse: quote, userPublicKey: wallet.publicKey.toBase58(), wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true }) });
    const j = (await r.json()) as { swapTransaction?: string; error?: string };
    if (!r.ok || !j.swapTransaction) throw new Error(`the swap could not be built: ${j.error ?? r.status}`);
    const tx = VersionedTransaction.deserialize(Buffer.from(j.swapTransaction, 'base64'));
    tx.sign([wallet]);
    const sig = bs58.encode(tx.signatures[0]), latest = await conn.getLatestBlockhash('confirmed');
    // Its blockhash came from another RPC, which may be ahead of this one: a minute more before it counts as lost.
    sending?.(sig, latest.lastValidBlockHeight + 150);
    await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
    // Whether it went through is asked twice: an RPC that goes away while the buy lands must not make it look unsent.
    const failed = await confirmed(conn, sig, latest).catch(() => null);
    if (failed) throw new Error(`the swap failed on chain: ${JSON.stringify(failed)}`);
    for (let i = 0; i < 20; i++) {
      const seen = (await conn.getParsedTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }).catch(() => null)) as ParsedTx;
      if (seen) {
        if (seen.meta?.err) throw new Error(`the swap failed on chain: ${JSON.stringify(seen.meta.err)}`);
        const { tokens } = boughtIn(seen, usdcMint.toBase58(), mint.toBase58(), wallet.publicKey.toBase58());
        if (tokens <= 0n) throw new Error('the swap confirmed but no tokens arrived');
        return { tx: sig, tokens };
      }
      await new Promise((go) => setTimeout(go, o.everyMs ?? 1_000));
    }
    throw new Error(`Solana does not know the swap that was sent (${sig})`);
  };
}
