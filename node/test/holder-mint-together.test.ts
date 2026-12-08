import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import { HolderBook } from '../src/holder.ts';
import { ACCOUNT } from '../src/chain/program.ts';

const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A stand-in chain: the program's Config names the bond mint, the mint is a token mint, and a wallet holds 40 of 1000. */
function chain() {
  const config = Keypair.generate().publicKey;
  const mint = Keypair.generate().publicKey;
  const s = { configReads: 0, gate: null as Promise<void> | null };
  const configData = Buffer.concat([ACCOUNT.Config, Buffer.alloc(96), mint.toBuffer(), Buffer.alloc(48)]);
  const conn = {
    getAccountInfo: async (k: PublicKey) => {
      if (k.equals(config)) {
        s.configReads++;
        if (s.gate) await s.gate;
        return { data: configData, owner: Keypair.generate().publicKey };
      }
      if (k.equals(mint)) return { data: Buffer.alloc(82), owner: TOKEN_PROGRAM };
      const data = Buffer.alloc(165);
      data.writeBigUInt64LE(40n, 64);
      return { data, owner: TOKEN_PROGRAM };
    },
    getTokenSupply: async () => ({ value: { amount: '1000' } }),
  } as unknown as Connection;
  return { s, conn, config, mint };
}

for (const serveStale of [false, true]) {
  test(`requests that reach a fresh ${serveStale ? 'router' : 'node'} together all get the wallet's standing, on one read of the bond mint`, async () => {
    const { s, conn, config, mint } = chain();
    const b = new HolderBook(conn, 60_000, config, { serveStale });
    let release!: () => void;
    s.gate = new Promise<void>((r) => (release = r));
    const asked = [0, 1, 2, 3].map(() => b.standing(Keypair.generate().publicKey));
    await wait(5);
    release();
    const got = await Promise.all(asked);
    assert.deepEqual(got, got.map(() => ({ mint: mint.toBase58(), balance: 40n, supply: 1000n })));
    assert.equal(s.configReads, 1);
    assert.equal(await b.off([{ share: 1, off: 20 }], Keypair.generate().publicKey), 20);
  });
}
