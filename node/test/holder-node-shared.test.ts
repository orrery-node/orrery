import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import { HolderBook } from '../src/holder.ts';

const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A stand-in RPC that counts each kind of read and holds every read until released. */
function rpc() {
  const s = { supplyReads: 0, accountReads: 0, balance: 30n, gate: null as Promise<void> | null };
  const conn = {
    getTokenSupply: async () => {
      s.supplyReads++;
      if (s.gate) await s.gate;
      return { value: { amount: '1000' } };
    },
    getAccountInfo: async () => {
      s.accountReads++;
      if (s.gate) await s.gate;
      const data = Buffer.alloc(165);
      data.writeBigUInt64LE(s.balance, 64);
      return { data, owner: TOKEN_PROGRAM };
    },
  } as unknown as Connection;
  return { s, conn };
}

function nodeBook(conn: Connection, ttlMs: number) {
  const b = new HolderBook(conn, ttlMs, Keypair.generate().publicKey);
  Object.assign(b as unknown as { mint: PublicKey; tokenProgram: PublicKey }, { mint: Keypair.generate().publicKey, tokenProgram: TOKEN_PROGRAM });
  return b;
}

test('requests that reach a node together share one read of the paying wallet and the supply', async () => {
  const { s, conn } = rpc();
  const b = nodeBook(conn, 60_000);
  const payer = Keypair.generate().publicKey;
  let release!: () => void;
  s.gate = new Promise<void>((r) => (release = r));
  const asked = [0, 1, 2, 3, 4].map(() => b.standing(payer));
  await wait(5);
  release();
  const got = await Promise.all(asked);
  assert.ok(got.every((x) => x!.balance === 30n && x!.supply === 1000n));
  assert.deepEqual({ supply: s.supplyReads, accounts: s.accountReads }, { supply: 1, accounts: 1 });
  assert.deepEqual(b.reads, { supply: 1, wallets: 1 });
});

test('a node still reads a wallet again past its minute before it prices the request', async () => {
  const { s, conn } = rpc();
  const b = nodeBook(conn, 10);
  const payer = Keypair.generate().publicKey;
  await b.standing(payer);
  s.balance = 70n;
  await wait(15);
  const [one, two] = await Promise.all([b.standing(payer), b.standing(payer)]);
  assert.equal(one!.balance, 70n);
  assert.equal(two!.balance, 70n);
  assert.deepEqual({ supply: s.supplyReads, accounts: s.accountReads }, { supply: 2, accounts: 2 });
});
