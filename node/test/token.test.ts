// The node writes its token instructions itself. Each one is made here with @solana/spl-token as well, for both token
// programs, and compared key by key and byte by byte: a transfer that differs in one flag is refused by the chain, and
// one that differs in a key goes to somebody else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAssociatedTokenAccountIdempotentInstruction, createBurnCheckedInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { Keypair, type PublicKey, type TransactionInstruction } from '@solana/web3.js';
import { pda, TOKEN_PROGRAM } from '../src/chain/program.ts';
import { burnChecked, openTokenAccount, transferChecked } from '../src/chain/token.ts';

const key = (): PublicKey => Keypair.generate().publicKey;
const plain = (i: TransactionInstruction) => ({
  program: i.programId.toBase58(),
  keys: i.keys.map((k) => `${k.pubkey.toBase58()} ${k.isSigner ? 'signs' : ''} ${k.isWritable ? 'writes' : ''}`),
  data: Buffer.from(i.data).toString('hex'),
});
const AMOUNTS = [0n, 1n, 255n, 1_000_000n, 2n ** 53n + 1n, 2n ** 64n - 1n];

for (const [name, program] of [['the token program', TOKEN_PROGRAM_ID], ['Token-2022', TOKEN_2022_PROGRAM_ID]] as const) {
  test(`a transfer is the one the library makes, on ${name}`, () => {
    for (const units of AMOUNTS) for (const decimals of [0, 6, 9]) {
      const [from, mint, to, owner] = [key(), key(), key(), key()];
      assert.deepEqual(plain(transferChecked({ from, mint, to, owner, units, decimals, program })), plain(createTransferCheckedInstruction(from, mint, to, owner, units, decimals, [], program)));
    }
  });

  test(`a burn is the one the library makes, on ${name}`, () => {
    for (const units of AMOUNTS) for (const decimals of [0, 6, 9]) {
      const [from, mint, owner] = [key(), key(), key()];
      assert.deepEqual(plain(burnChecked({ from, mint, owner, units, decimals, program })), plain(createBurnCheckedInstruction(from, mint, owner, units, decimals, [], program)));
    }
  });

  test(`opening a token account is what the library does, on ${name}`, () => {
    for (let i = 0; i < 20; i++) {
      const [payer, owner, mint] = [key(), key(), key()], account = getAssociatedTokenAddressSync(mint, owner, false, program);
      assert.equal(pda.ata(owner, mint, program).toBase58(), account.toBase58());
      assert.deepEqual(plain(openTokenAccount({ payer, owner, mint, program })), plain(createAssociatedTokenAccountIdempotentInstruction(payer, account, owner, mint, program)));
    }
  });
}

test('left out, the program is the one USDC lives on', () => {
  const [from, mint, to, owner] = [key(), key(), key(), key()];
  assert.ok(TOKEN_PROGRAM.equals(TOKEN_PROGRAM_ID));
  assert.deepEqual(plain(transferChecked({ from, mint, to, owner, units: 5n, decimals: 6 })), plain(createTransferCheckedInstruction(from, mint, to, owner, 5n, 6)));
  assert.deepEqual(plain(burnChecked({ from, mint, owner, units: 5n, decimals: 6 })), plain(createBurnCheckedInstruction(from, mint, owner, 5n, 6)));
  assert.deepEqual(plain(openTokenAccount({ payer: owner, owner: to, mint })), plain(createAssociatedTokenAccountIdempotentInstruction(owner, getAssociatedTokenAddressSync(mint, to), to, mint)));
});

test('an amount no token can have is refused before anything is signed', () => {
  const [from, mint, to, owner] = [key(), key(), key(), key()];
  for (const units of [-1n, 2n ** 64n]) {
    assert.throws(() => transferChecked({ from, mint, to, owner, units, decimals: 6 }), /range/i);
    assert.throws(() => burnChecked({ from, mint, owner, units, decimals: 6 }), /range/i);
  }
});
