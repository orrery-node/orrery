// $OREY a wallet holds inside Meteora DAMM v2 liquidity positions, so putting it in a pool does not cost it the holder
// price. A position belongs to whoever holds its NFT (a Token-2022 mint, one token); the position account sits at
// PDA(["position", nft mint]) under the DAMM v2 program and names its pool and its liquidity. What that liquidity holds
// of each token is worked out the way the program itself does when it is removed, rounded down.
import { type Connection, PublicKey } from '@solana/web3.js';

export const DAMM_V2_PROGRAM = new PublicKey('cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG');
export const TOKEN_2022_PROGRAM = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

const POSITION_SIZE = 408;
const POOL_SIZE = 1112;
const COMPOUNDING = 2;

export type DammPosition = { pool: PublicKey; nftMint: PublicKey; liquidity: bigint };
export type DammPool = {
  mintA: PublicKey; mintB: PublicKey; liquidity: bigint; sqrtMin: bigint; sqrtMax: bigint; sqrtPrice: bigint;
  collectFeeMode: number; amountA: bigint; amountB: bigint; layoutVersion: number;
};

const u128 = (d: Buffer, at: number) => d.readBigUInt64LE(at) | (d.readBigUInt64LE(at + 8) << 64n);

export function decodePosition(d: Buffer): DammPosition | null {
  if (d.length < POSITION_SIZE) return null;
  return {
    pool: new PublicKey(d.subarray(8, 40)),
    nftMint: new PublicKey(d.subarray(40, 72)),
    liquidity: u128(d, 152) + u128(d, 168) + u128(d, 184),
  };
}

export function decodePool(d: Buffer): DammPool | null {
  if (d.length < POOL_SIZE) return null;
  return {
    mintA: new PublicKey(d.subarray(168, 200)),
    mintB: new PublicKey(d.subarray(200, 232)),
    liquidity: u128(d, 360),
    sqrtMin: u128(d, 424),
    sqrtMax: u128(d, 440),
    sqrtPrice: u128(d, 456),
    collectFeeMode: d[484],
    amountA: d.readBigUInt64LE(680),
    amountB: d.readBigUInt64LE(688),
    layoutVersion: d[696],
  };
}

/** What a position's liquidity holds of each token now, rounded down as the program rounds a withdrawal: on the price
 * range for a concentrated pool, pro rata on the pool's reserves for a compounding one. Null when it cannot be told. */
export function positionAmounts(pool: DammPool, liquidity: bigint): { a: bigint; b: bigint } | null {
  if (liquidity <= 0n) return { a: 0n, b: 0n };
  if (pool.collectFeeMode === COMPOUNDING) {
    if (pool.layoutVersion < 1 || pool.liquidity <= 0n) return null;
    return { a: (liquidity * pool.amountA) / pool.liquidity, b: (liquidity * pool.amountB) / pool.liquidity };
  }
  const { sqrtMin, sqrtMax, sqrtPrice: p } = pool;
  if (!(sqrtMin > 0n && sqrtMin <= p && p <= sqrtMax)) return null;
  const a = p < sqrtMax ? (liquidity * (sqrtMax - p)) / (p * sqrtMax) : 0n;
  const b = p > sqrtMin ? (liquidity * (p - sqrtMin)) >> 128n : 0n;
  return { a, b };
}

/** The wallet's position NFTs: its Token-2022 accounts holding exactly one token, by mint. */
export async function positionNftMints(conn: Pick<Connection, 'getTokenAccountsByOwner'>, owner: PublicKey): Promise<PublicKey[]> {
  const r = await conn.getTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM });
  return r.value
    .map(({ account }) => Buffer.from(account.data))
    .filter((d) => d.length >= 72 && d.readBigUInt64LE(64) === 1n)
    .map((d) => new PublicKey(d.subarray(0, 32)));
}

/** The most Token-2022 tokens of one wallet looked at as possible positions, read a hundred at a time (the most one
 * getMultipleAccountsInfo call takes), so a wallet full of other tokens costs a bounded number of reads. */
export const MAX_POSITION_NFTS = 300;

async function many(conn: Pick<Connection, 'getMultipleAccountsInfo'>, keys: PublicKey[]) {
  const out: Awaited<ReturnType<Connection['getMultipleAccountsInfo']>> = [];
  for (let i = 0; i < keys.length; i += 100) out.push(...(await conn.getMultipleAccountsInfo(keys.slice(i, i + 100))));
  return out;
}

export const positionAddress = (nftMint: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from('position'), nftMint.toBuffer()], DAMM_V2_PROGRAM)[0];

/** How much of `mint` the wallet holds in DAMM v2 positions, and in how many: a read of its Token-2022 accounts, then
 * one of the positions those name and one of their pools (pools are kept by `pools` between calls when given). */
export async function heldInPools(
  conn: Pick<Connection, 'getTokenAccountsByOwner' | 'getMultipleAccountsInfo'>,
  owner: PublicKey,
  mint: PublicKey,
  pools?: Map<string, { pool: DammPool | null; at: number }>,
  poolTtlMs = 60_000,
): Promise<{ amount: bigint; positions: number }> {
  const nfts = (await positionNftMints(conn, owner)).slice(0, MAX_POSITION_NFTS);
  if (!nfts.length) return { amount: 0n, positions: 0 };
  const infos = await many(conn, nfts.map(positionAddress));
  const held = infos
    .map((i) => (i && i.owner.equals(DAMM_V2_PROGRAM) ? decodePosition(Buffer.from(i.data)) : null))
    .filter((p): p is DammPosition => !!p && nfts.some((n) => n.equals(p.nftMint)));
  if (!held.length) return { amount: 0n, positions: 0 };
  const keys = [...new Set(held.map((p) => p.pool.toBase58()))];
  const now = Date.now();
  const want = keys.filter((k) => { const c = pools?.get(k); return !c || now - c.at > poolTtlMs; });
  if (want.length) {
    const got = await many(conn, want.map((k) => new PublicKey(k)));
    want.forEach((k, i) => {
      const info = got[i];
      const pool = info && info.owner.equals(DAMM_V2_PROGRAM) ? decodePool(Buffer.from(info.data)) : null;
      (pools ??= new Map()).set(k, { pool, at: now });
    });
  }
  let amount = 0n;
  let positions = 0;
  for (const p of held) {
    const pool = pools?.get(p.pool.toBase58())?.pool;
    if (!pool) continue;
    const side = pool.mintA.equals(mint) ? 'a' : pool.mintB.equals(mint) ? 'b' : null;
    if (!side) continue;
    const got = positionAmounts(pool, p.liquidity);
    if (!got) continue;
    amount += got[side];
    positions += 1;
  }
  return { amount, positions };
}
