import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import { DAMM_V2_PROGRAM, decodePool, decodePosition, heldInPools, positionAddress, positionAmounts } from '../src/meteora.ts';
import { HolderBook, standingLine } from '../src/holder.ts';

const Q = 1n << 64n;
const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const u128 = (d: Buffer, at: number, v: bigint) => { d.writeBigUInt64LE(v & ((1n << 64n) - 1n), at); d.writeBigUInt64LE(v >> 64n, at + 8); };

export function poolBytes(o: { mintA: PublicKey; mintB: PublicKey; liquidity: bigint; sqrtMin?: bigint; sqrtMax?: bigint; sqrtPrice?: bigint; mode?: number; amountA?: bigint; amountB?: bigint; layout?: number }): Buffer {
  const d = Buffer.alloc(1112);
  o.mintA.toBuffer().copy(d, 168);
  o.mintB.toBuffer().copy(d, 200);
  u128(d, 360, o.liquidity);
  u128(d, 424, o.sqrtMin ?? 0n);
  u128(d, 440, o.sqrtMax ?? 0n);
  u128(d, 456, o.sqrtPrice ?? 0n);
  d[484] = o.mode ?? 0;
  d.writeBigUInt64LE(o.amountA ?? 0n, 680);
  d.writeBigUInt64LE(o.amountB ?? 0n, 688);
  d[696] = o.layout ?? 1;
  return d;
}

export function positionBytes(pool: PublicKey, nftMint: PublicKey, unlocked: bigint, vested = 0n, permanent = 0n): Buffer {
  const d = Buffer.alloc(408);
  pool.toBuffer().copy(d, 8);
  nftMint.toBuffer().copy(d, 40);
  u128(d, 152, unlocked);
  u128(d, 168, vested);
  u128(d, 184, permanent);
  return d;
}

const tokenAccount = (mint: PublicKey, owner: PublicKey, amount: bigint) => {
  const d = Buffer.alloc(165);
  mint.toBuffer().copy(d, 0);
  owner.toBuffer().copy(d, 32);
  d.writeBigUInt64LE(amount, 64);
  return d;
};

const orey = Keypair.generate().publicKey;
const sol = new PublicKey('So11111111111111111111111111111111111111112');

describe('$OREY a wallet holds in Meteora DAMM v2 positions', () => {
  it('reads a position and a pool at the offsets the program lays them out', () => {
    const pool = Keypair.generate().publicKey, nft = Keypair.generate().publicKey;
    const pos = decodePosition(positionBytes(pool, nft, 7n * Q, 2n * Q, 1n * Q))!;
    assert.ok(pos.pool.equals(pool) && pos.nftMint.equals(nft));
    assert.equal(pos.liquidity, 10n * Q, 'unlocked, vesting and permanently locked liquidity all belong to the position');
    const p = decodePool(poolBytes({ mintA: orey, mintB: sol, liquidity: 5n * Q, sqrtMin: Q, sqrtMax: 4n * Q, sqrtPrice: 2n * Q, mode: 0, layout: 1 }))!;
    assert.ok(p.mintA.equals(orey) && p.mintB.equals(sol));
    assert.deepEqual([p.liquidity, p.sqrtMin, p.sqrtMax, p.sqrtPrice, p.collectFeeMode, p.layoutVersion], [5n * Q, Q, 4n * Q, 2n * Q, 0, 1]);
    assert.equal(decodePosition(Buffer.alloc(200)), null);
    assert.equal(decodePool(Buffer.alloc(700)), null);
  });

  it('works out what a position holds as the program would pay it out, rounded down', () => {
    const pool = decodePool(poolBytes({ mintA: orey, mintB: sol, liquidity: 0n, sqrtMin: Q, sqrtMax: 4n * Q, sqrtPrice: 2n * Q }))!;
    assert.deepEqual(positionAmounts(pool, 1000n * Q), { a: 250n, b: 1000n }, 'price range 1 to 16, price 4: 1000·(1/2 − 1/4) of A and 1000·(2 − 1) of B');
    assert.deepEqual(positionAmounts({ ...pool, sqrtPrice: 4n * Q }, 1000n * Q), { a: 0n, b: 3000n }, 'at the top of its range a position holds only B');
    assert.deepEqual(positionAmounts({ ...pool, sqrtPrice: Q }, 1000n * Q), { a: 750n, b: 0n });
    const compounding = decodePool(poolBytes({ mintA: orey, mintB: sol, liquidity: 1000n, mode: 2, amountA: 5000n, amountB: 300n, layout: 1 }))!;
    assert.deepEqual(positionAmounts(compounding, 600n), { a: 3000n, b: 180n }, 'a compounding pool pays out pro rata on its reserves');
    assert.equal(positionAmounts({ ...compounding, layoutVersion: 0 }, 600n), null, 'an old layout keeps no reserves to share');
  });

  it('counts only positions the wallet holds the NFT of, in pools of the token asked about', async () => {
    const owner = Keypair.generate().publicKey;
    const mine = Keypair.generate().publicKey, elsewhere = Keypair.generate().publicKey, forged = Keypair.generate().publicKey, coin = Keypair.generate().publicKey;
    const oreyPool = Keypair.generate().publicKey, otherPool = Keypair.generate().publicKey;
    const accounts = new Map<string, { data: Buffer; owner: PublicKey }>([
      [positionAddress(mine).toBase58(), { data: positionBytes(oreyPool, mine, 1000n * Q), owner: DAMM_V2_PROGRAM }],
      [positionAddress(elsewhere).toBase58(), { data: positionBytes(otherPool, elsewhere, 1000n * Q), owner: DAMM_V2_PROGRAM }],
      [positionAddress(forged).toBase58(), { data: positionBytes(oreyPool, forged, 9_000n * Q), owner: Keypair.generate().publicKey }],
      [oreyPool.toBase58(), { data: poolBytes({ mintA: sol, mintB: orey, liquidity: 0n, sqrtMin: Q, sqrtMax: 4n * Q, sqrtPrice: 2n * Q }), owner: DAMM_V2_PROGRAM }],
      [otherPool.toBase58(), { data: poolBytes({ mintA: sol, mintB: Keypair.generate().publicKey, liquidity: 0n, sqrtMin: Q, sqrtMax: 4n * Q, sqrtPrice: 2n * Q }), owner: DAMM_V2_PROGRAM }],
    ]);
    const asked: string[] = [];
    const conn = {
      getTokenAccountsByOwner: async () => (asked.push('scan'), { value: [mine, elsewhere, forged].map((m) => ({ account: { data: tokenAccount(m, owner, 1n) } })).concat([{ account: { data: tokenAccount(coin, owner, 5n) } }]) }),
      getMultipleAccountsInfo: async (keys: PublicKey[]) => (asked.push(`many ${keys.length}`), keys.map((k) => accounts.get(k.toBase58()) ?? null)),
    } as unknown as Connection;
    const pools = new Map();
    assert.deepEqual(await heldInPools(conn, owner, orey, pools), { amount: 1000n, positions: 1 }, 'B side of a 1000-liquidity position at price 4: 1000');
    assert.deepEqual(asked, ['scan', 'many 3', 'many 2']);
    await heldInPools(conn, owner, orey, pools);
    assert.deepEqual(asked.slice(3), ['scan', 'many 3'], 'pools read in the last minute are not read again');
  });

  it('looks at a wallet full of other tokens a hundred at a time, and at no more than 300 of them', async () => {
    const owner = Keypair.generate().publicKey;
    const nfts = Array.from({ length: 450 }, () => Keypair.generate().publicKey);
    const pool = Keypair.generate().publicKey;
    const accounts = new Map<string, { data: Buffer; owner: PublicKey }>([
      [positionAddress(nfts[150]!).toBase58(), { data: positionBytes(pool, nfts[150]!, 1000n * Q), owner: DAMM_V2_PROGRAM }],
      [positionAddress(nfts[400]!).toBase58(), { data: positionBytes(pool, nfts[400]!, 1000n * Q), owner: DAMM_V2_PROGRAM }],
      [pool.toBase58(), { data: poolBytes({ mintA: sol, mintB: orey, liquidity: 0n, sqrtMin: Q, sqrtMax: 4n * Q, sqrtPrice: 2n * Q }), owner: DAMM_V2_PROGRAM }],
    ]);
    const asked: string[] = [];
    const conn = {
      getTokenAccountsByOwner: async () => (asked.push('scan'), { value: nfts.map((m) => ({ account: { data: tokenAccount(m, owner, 1n) } })) }),
      getMultipleAccountsInfo: async (keys: PublicKey[]) => {
        if (keys.length > 100) throw new Error('too many accounts in one call');
        asked.push(`many ${keys.length}`);
        return keys.map((k) => accounts.get(k.toBase58()) ?? null);
      },
    } as unknown as Connection;
    assert.deepEqual(await heldInPools(conn, owner, orey), { amount: 1000n, positions: 1 }, 'the position past the first 300 tokens is not looked at');
    assert.deepEqual(asked, ['scan', 'many 100', 'many 100', 'many 100', 'many 1']);
  });

  it('says in the status line how much of what a wallet holds sits in Meteora pool positions', () => {
    const tiers = [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }];
    const mint = orey.toBase58();
    assert.equal(standingLine({ mint, balance: 300n, supply: 10_000n, inPools: { amount: 250n, positions: 1 } }, [{ name: 'Halo Compute', tiers }], 'OREY'),
      "You hold 3.00% of $OREY's supply, counting 2.50% in a Meteora pool position: 35% off at Halo Compute. That is the top holder price at every node that lists one.");
    assert.equal(standingLine({ mint, balance: 50n, supply: 10_000n, inPools: { amount: 50n, positions: 2 } }, [{ name: 'Halo Compute', tiers }], 'OREY'),
      "You hold 0.5000% of $OREY's supply, counting 0.5000% in 2 Meteora pool positions: 20% off at Halo Compute. 0.5000% more gets you 35% off there.");
    assert.equal(standingLine({ mint, balance: 50n, supply: 10_000n }, [{ name: 'Halo Compute', tiers }], 'OREY'),
      "You hold 0.5000% of $OREY's supply: 20% off at Halo Compute. 0.5000% more gets you 35% off there.", 'a wallet with nothing in a pool reads as before');
  });

  it('gives the holder price on what a wallet holds and what it has in a pool together', async () => {
    const owner = Keypair.generate().publicKey, nft = Keypair.generate().publicKey, pool = Keypair.generate().publicKey;
    const s = { scans: 0 };
    const conn = {
      getTokenSupply: async () => ({ value: { amount: '1000000' } }),
      getAccountInfo: async () => { const d = Buffer.alloc(165); d.writeBigUInt64LE(30n, 64); return { data: d, owner: TOKEN_PROGRAM }; },
      getTokenAccountsByOwner: async () => (s.scans++, { value: [{ account: { data: tokenAccount(nft, owner, 1n) } }] }),
      getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map((k) => k.equals(positionAddress(nft)) ? { data: positionBytes(pool, nft, 1000n * Q), owner: DAMM_V2_PROGRAM }
        : k.equals(pool) ? { data: poolBytes({ mintA: orey, mintB: sol, liquidity: 0n, sqrtMin: Q, sqrtMax: 4n * Q, sqrtPrice: 2n * Q }), owner: DAMM_V2_PROGRAM } : null),
    } as unknown as Connection;
    const b = new HolderBook(conn, 60_000, Keypair.generate().publicKey);
    Object.assign(b as unknown as { mint: PublicKey; tokenProgram: PublicKey }, { mint: orey, tokenProgram: TOKEN_PROGRAM });
    const got = await b.standing(owner);
    assert.deepEqual(got, { mint: orey.toBase58(), balance: 280n, supply: 1_000_000n, inPools: { amount: 250n, positions: 1 } });
    await b.standing(owner);
    assert.equal(s.scans, 1, 'positions are read once in ten minutes, not on every request');
    assert.equal(b.poolReads, 1);
    const none = { ...conn, getTokenAccountsByOwner: async () => { throw new Error('method not allowed'); } } as unknown as Connection;
    const plain = new HolderBook(none, 60_000, Keypair.generate().publicKey);
    Object.assign(plain as unknown as { mint: PublicKey; tokenProgram: PublicKey }, { mint: orey, tokenProgram: TOKEN_PROGRAM });
    assert.deepEqual(await plain.standing(owner), { mint: orey.toBase58(), balance: 30n, supply: 1_000_000n }, 'an RPC that refuses the scan leaves the wallet its own balance');
  });
});
