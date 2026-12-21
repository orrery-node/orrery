import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Ed25519Program, Keypair, PublicKey } from '@solana/web3.js';
import { ed25519Verify, signerOf } from '../src/keys.ts';
import { redeemInstructions, signVoucher, voucherMessage } from '../src/chain/voucher.ts';
import { programId } from '../src/chain/program.ts';

const THIS_INSTRUCTION = 0xffff;

/** What the runtime's ed25519 check reads out of its instruction: the key, the signature and the message, each found
 * by the offsets in the instruction's header, and which instruction each one is read from. */
function readCheck(data: Buffer) {
  const u16 = (at: number) => data.readUInt16LE(at);
  const [sigAt, sigIx, keyAt, keyIx, msgAt, msgLen, msgIx] = [2, 4, 6, 8, 10, 12, 14].map(u16);
  return {
    count: data[0],
    from: [sigIx, keyIx, msgIx],
    key: data.subarray(keyAt, keyAt + 32),
    signature: data.subarray(sigAt, sigAt + 64),
    message: data.subarray(msgAt, msgAt + msgLen),
  };
}

const setup = () => {
  const session = Keypair.generate();
  const [caller, authority, channel, mint] = [0, 1, 2, 3].map(() => Keypair.generate().publicKey);
  const usage = createHash('sha256').update('two answers').digest();
  const voucher = signVoucher(signerOf(session), channel, 1_250_000n, usage);
  return { session, caller, authority, channel, mint, usage, voucher };
};

test('a redeem is the runtime’s ed25519 check over the voucher’s own bytes, signed by the session key, then the program’s redeem', () => {
  const { session, caller, authority, channel, mint, usage, voucher } = setup();
  const [check, redeem, ...rest] = redeemInstructions({ caller, providerAuthority: authority, channel, mint, sessionKey: session.publicKey, voucher });
  assert.equal(rest.length, 0);
  assert.ok(check.programId.equals(Ed25519Program.programId));
  const c = readCheck(check.data);
  assert.equal(c.count, 1);
  assert.deepEqual(c.from, [THIS_INSTRUCTION, THIS_INSTRUCTION, THIS_INSTRUCTION], 'key, signature and message all come from the check itself');
  assert.deepEqual(Buffer.from(c.key), Buffer.from(session.publicKey.toBytes()));
  assert.deepEqual(Buffer.from(c.message), voucherMessage(channel, 1_250_000n, usage));
  assert.deepEqual(Buffer.from(c.signature), voucher.signature);
  assert.equal(ed25519Verify(c.key, c.message, c.signature), true);
  assert.ok(redeem.programId.equals(programId()));
  const amount = Buffer.alloc(8);
  amount.writeBigUInt64LE(1_250_000n);
  assert.deepEqual(Buffer.from(redeem.data.subarray(8)), Buffer.concat([amount, usage]), 'the program is told the same amount and usage the check covers');
  assert.ok(redeem.keys[0].pubkey.equals(caller) && redeem.keys[0].isSigner);
  assert.ok(redeem.keys[3].pubkey.equals(channel) && redeem.keys[3].isWritable);
});

test('a voucher signed for one channel gives a check that fails on another, and another program id reaches the redeem', () => {
  const { session, caller, authority, mint, voucher } = setup();
  const other = Keypair.generate().publicKey;
  const pid = new PublicKey(Keypair.generate().publicKey.toBytes());
  const [check, redeem] = redeemInstructions({ caller, providerAuthority: authority, channel: other, mint, sessionKey: session.publicKey, voucher, programId: pid });
  const c = readCheck(check.data);
  assert.equal(ed25519Verify(c.key, c.message, c.signature), false, 'the message names the channel the redeem is for, so the signature does not cover it');
  assert.ok(redeem.programId.equals(pid));
  const wrongKey = Keypair.generate().publicKey;
  const [check2] = redeemInstructions({ caller, providerAuthority: authority, channel: other, mint, sessionKey: wrongKey, voucher });
  const c2 = readCheck(check2.data);
  assert.deepEqual(Buffer.from(c2.key), Buffer.from(wrongKey.toBytes()));
  assert.equal(ed25519Verify(c2.key, c2.message, c2.signature), false);
});
