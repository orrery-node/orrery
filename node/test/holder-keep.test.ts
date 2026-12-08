import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import { HolderBook, HOLDER_WALLETS_KEPT } from '../src/holder.ts';

const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');

function rpc() {
  const s = { accountReads: 0 };
  const conn = {
    getTokenSupply: async () => ({ value: { amount: '1000' } }),
    getAccountInfo: async () => {
      s.accountReads++;
      const data = Buffer.alloc(165);
      data.writeBigUInt64LE(10n, 64);
      return { data, owner: TOKEN_PROGRAM };
    },
  } as unknown as Connection;
  return { s, conn };
}

function book(conn: Connection, serveStale: boolean, keep?: number) {
  const b = new HolderBook(conn, 60_000, Keypair.generate().publicKey, { serveStale, keep });
  Object.assign(b as unknown as { mint: PublicKey; tokenProgram: PublicKey }, { mint: Keypair.generate().publicKey, tokenProgram: TOKEN_PROGRAM });
  return b;
}

test('a holder cache keeps up to 10,000 wallets by default', () => {
  assert.equal(HOLDER_WALLETS_KEPT, 10_000);
});

for (const serveStale of [true, false]) {
  test(`a ${serveStale ? 'router' : 'node'} lets go of the wallet read longest ago past what it keeps, and reads it again if it comes back`, async () => {
    const { s, conn } = rpc();
    const b = book(conn, serveStale, 2);
    const [one, two, three] = [0, 1, 2].map(() => Keypair.generate().publicKey);
    await b.standing(one);
    await b.standing(two);
    await b.standing(one, true);
    await b.standing(three);
    assert.equal(b.walletsKept, 2);
    assert.equal(s.accountReads, 4);
    assert.equal((await b.standing(one))!.balance, 10n);
    assert.equal(s.accountReads, 4, 'read again most recently, so kept');
    assert.equal((await b.standing(two))!.balance, 10n);
    assert.equal(s.accountReads, 5, 'let go, so read again');
    assert.equal(b.walletsKept, 2);
  });
}
