import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { positionNftMints } from '../src/meteora.ts';

const account = (mint: PublicKey, owner: PublicKey, amount: bigint, extra = 93) => {
  const d = Buffer.alloc(72 + extra);
  mint.toBuffer().copy(d, 0);
  owner.toBuffer().copy(d, 32);
  d.writeBigUInt64LE(amount, 64);
  return { account: { data: d } };
};
const conn = (value: unknown[], asked: unknown[]) => ({ getTokenAccountsByOwner: async (owner: PublicKey, filter: unknown) => { asked.push([owner.toBase58(), filter]); return { value }; } }) as never;

test('a wallet\u2019s position NFTs are its Token-2022 accounts that hold exactly one token, named by mint', async () => {
  const owner = Keypair.generate().publicKey;
  const [one, two, three] = [Keypair.generate().publicKey, Keypair.generate().publicKey, Keypair.generate().publicKey];
  const asked: unknown[] = [];
  const mints = await positionNftMints(conn([account(one, owner, 1n), account(two, owner, 2n), account(three, owner, 1n, 0)], asked), owner);
  assert.deepEqual(mints.map((m) => m.toBase58()), [one.toBase58(), three.toBase58()]);
  assert.equal((asked[0] as [string, { programId: PublicKey }])[0], owner.toBase58());
  assert.ok((asked[0] as [string, { programId: PublicKey }])[1].programId.equals(TOKEN_2022_PROGRAM_ID));
});

test('an empty account, one of many tokens, one too short to be a token account, or none at all is no position', async () => {
  const owner = Keypair.generate().publicKey;
  const m = Keypair.generate().publicKey;
  const short = { account: { data: Buffer.alloc(71, 1) } };
  assert.deepEqual(await positionNftMints(conn([account(m, owner, 0n), account(m, owner, 1_000_000n), short], []), owner), []);
  assert.deepEqual(await positionNftMints(conn([], []), owner), []);
});
