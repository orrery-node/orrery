// The market buy for a burn pledge on mainnet: USDC from the provider's own wallet into the network token through
// Jupiter, into that same wallet. The wallet signs the swap itself; nothing is held by anyone in between.
import { outFetch } from './proxy.ts';
import { pda, TOKEN_PROGRAM } from './chain/program.ts';
import { confirmed } from './chain/send.ts';
import bs58 from 'bs58';
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, VersionedTransaction, type AccountInfo } from '@solana/web3.js';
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

/** The program Jupiter swaps in (github.com/jup-ag/instruction-parser), and the two that may stand beside it: one names the
 * fee, one opens the account the tokens arrive in. */
const JUPITER = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const BESIDE = new Set([JUPITER, ComputeBudgetProgram.programId.toBase58(), 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL']);
/** A token program's instruction that closes an empty account and gives its rent back. */
const CLOSE = 9;
/** The most SOL a buy may cost: its fees, and the rent of the token's account the first time. */
const MOST_LAMPORTS = 10_000_000;
/** A token account's mint and owner, and everything after its amount that says who else may move what is in it. */
const terms = (data: Buffer) => Buffer.concat([data.subarray(0, 64), data.subarray(72, 165)]).toString('hex');
const amountIn = (data: Buffer | undefined) => (data && data.length >= 165 ? data.readBigUInt64LE(64) : 0n);

/** Looks at the transaction somebody else wrote before this wallet signs it. It may spend the USDC due and a little SOL,
 * has to bring the token, and may do nothing else: it runs in Jupiter's program, nobody else has to sign it, and a trial
 * run on Solana leaves both accounts with the terms they had. Throws in words otherwise. */
export async function onlyBuys(conn: Pick<Connection, 'getMultipleAccountsInfo' | 'simulateTransaction'>, tx: VersionedTransaction, b: { wallet: PublicKey; usdcMint: PublicKey; mint: PublicKey; tokenProgram?: PublicKey; usdcUnits: bigint; atLeast: bigint }): Promise<void> {
  const no = (why: string) => new Error(`the swap was not signed: ${why}`), { message } = tx;
  if (message.header.numRequiredSignatures !== 1 || !message.staticAccountKeys[0]?.equals(b.wallet)) throw no('it is not for this wallet alone to sign');
  const runs = message.compiledInstructions.map((i) => message.staticAccountKeys[i.programIdIndex]?.toBase58() ?? 'a program it does not name');
  // A route over a second token may close the account it opened for it, as long as the rent comes back to this wallet.
  const closes = (i: (typeof message.compiledInstructions)[number], p: string) => p === TOKEN_PROGRAM.toBase58() && i.data.length === 1 && i.data[0] === CLOSE && !!message.staticAccountKeys[i.accountKeyIndexes[1]!]?.equals(b.wallet);
  const other = runs.find((p, n) => !BESIDE.has(p) && !closes(message.compiledInstructions[n]!, p));
  if (other) throw no(`it runs ${other}, which is no part of a swap`);
  if (!runs.includes(JUPITER)) throw no('there is no swap in it');
  const at = [b.wallet, pda.ata(b.wallet, b.usdcMint), pda.ata(b.wallet, b.mint, b.tokenProgram ?? TOKEN_PROGRAM)];
  const [was, usdcWas, tokenWas] = (await conn.getMultipleAccountsInfo(at, 'confirmed')) as (AccountInfo<Buffer> | null)[];
  const { value } = await conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: at.map(String) } });
  if (value.err) throw no(`a trial run fails with ${JSON.stringify(value.err)}`);
  const [is, usdcIs, tokenIs] = at.map((_, i) => { const a = value.accounts?.[i]; return a ? { lamports: a.lamports, owner: a.owner, data: Buffer.from(a.data[0] ?? '', 'base64') } : null; });
  if (!was || !is || is.owner !== SystemProgram.programId.toBase58() || is.data.length) throw no('it changes who this wallet belongs to');
  if (was.lamports - is.lamports > MOST_LAMPORTS) throw no(`it takes ${(was.lamports - is.lamports) / 1e9} SOL`);
  if (!usdcWas || !usdcIs || terms(usdcWas.data) !== terms(usdcIs.data)) throw no('it changes who may spend the USDC of this wallet');
  const spent = amountIn(usdcWas.data) - amountIn(usdcIs.data), brought = amountIn(tokenIs?.data) - amountIn(tokenWas?.data);
  if (spent > b.usdcUnits) throw no(`it spends ${Number(spent) / 1e6} USDC, and ${Number(b.usdcUnits) / 1e6} are due`);
  if (brought < b.atLeast) throw no('it brings less of the token than was quoted');
  // An account opened by this very transaction starts with its owner and with nobody else named.
  const fresh = Buffer.alloc(165);
  b.mint.toBuffer().copy(fresh, 0); b.wallet.toBuffer().copy(fresh, 32); fresh[108] = 1;
  if (terms(tokenIs!.data) !== terms(tokenWas?.data ?? fresh)) throw no('it changes who may spend the token of this wallet');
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
    await onlyBuys(conn, tx, { wallet: wallet.publicKey, usdcMint, mint, ...(o.tokenProgram ? { tokenProgram: o.tokenProgram } : {}), usdcUnits, atLeast: (BigInt(quote.outAmount) * BigInt(10_000 - (o.slippageBps ?? 300))) / 10_000n });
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
