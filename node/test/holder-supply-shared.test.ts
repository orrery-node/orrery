import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import { HolderBook } from '../src/holder.ts';

const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A stand-in RPC that counts each kind of read, and can hold the supply read back. */
function rpc() {
  const s = { supplyReads: 0, accountReads: 0, gate: null as Promise<void> | null };
  const conn = {
    getTokenSupply: async () => {
      s.supplyReads++;
      if (s.gate) await s.gate;
      return { value: { amount: '1000' } };
    },
    getAccountInfo: async () => {
      s.accountReads++;
      const data = Buffer.alloc(165);
      data.writeBigUInt64LE(20n, 64);
      return { data, owner: TOKEN_PROGRAM };
    },
  } as unknown as Connection;
  return { s, conn };
}

function routerBook(conn: Connection, ttlMs: number) {
  const b = new HolderBook(conn, ttlMs, Keypair.generate().publicKey, { serveStale: true });
  Object.assign(b as unknown as { mint: PublicKey; tokenProgram: PublicKey }, { mint: Keypair.generate().publicKey, tokenProgram: TOKEN_PROGRAM });
  return b;
}

test('a router reads the supply once for wallets it has not seen within the supply\'s minute', async () => {
  const { s, conn } = rpc();
  const b = routerBook(conn, 60_000);
  for (let i = 0; i < 3; i++) assert.equal((await b.standing(Keypair.generate().publicKey))!.supply, 1000n);
  assert.deepEqual({ supply: s.supplyReads, accounts: s.accountReads }, { supply: 1, accounts: 3 });
  assert.deepEqual(b.reads, { supply: 1, wallets: 3 });
});

test('wallets that arrive together share one supply read', async () => {
  const { s, conn } = rpc();
  const b = routerBook(conn, 60_000);
  let release!: () => void;
  s.gate = new Promise<void>((r) => (release = r));
  const asked = [0, 1, 2, 3].map(() => b.standing(Keypair.generate().publicKey));
  await wait(5);
  release();
  const got = await Promise.all(asked);
  assert.ok(got.every((x) => x!.balance === 20n && x!.supply === 1000n));
  assert.deepEqual({ supply: s.supplyReads, accounts: s.accountReads }, { supply: 1, accounts: 4 });
});

test('past its minute the supply is read again, once, and a forced standing reads both', async () => {
  const { s, conn } = rpc();
  const b = routerBook(conn, 10);
  const one = Keypair.generate().publicKey;
  await b.standing(one);
  await wait(15);
  await b.standing(Keypair.generate().publicKey);
  assert.equal(s.supplyReads, 2);
  await b.standing(one, true);
  assert.deepEqual({ supply: s.supplyReads, accounts: s.accountReads }, { supply: 3, accounts: 3 });
});
