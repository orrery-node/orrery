import { test } from 'node:test';
import assert from 'node:assert/strict';
import bs58 from 'bs58';
import { Keypair, SystemProgram, Transaction, type Connection } from '@solana/web3.js';
import { sendAndPoll } from '../src/chain/send.ts';

type Status = { err?: unknown; confirmationStatus?: string } | null;

function fakeChain(statuses: Status[]) {
  const blockhash = Keypair.generate().publicKey.toBase58();
  const seen = { sent: [] as Buffer[], asked: 0, heights: 0 };
  const conn = {
    getLatestBlockhash: async () => ({ blockhash, lastValidBlockHeight: 500 }),
    sendRawTransaction: async (raw: Buffer) => {
      seen.sent.push(Buffer.from(raw));
      return bs58.encode(Transaction.from(raw).signature!);
    },
    getSignatureStatuses: async () => ({ value: [statuses[Math.min(seen.asked++, statuses.length - 1)]] }),
    getBlockHeight: async () => (seen.heights++, 490),
  } as unknown as Connection;
  return { conn, seen, blockhash };
}

const transfer = (from: Keypair) => new Transaction({ feePayer: from.publicKey }).add(SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 5_000 }));

test('a polled send takes a fresh blockhash, signs, sends the signed bytes and asks for the status until it is confirmed', async () => {
  const payer = Keypair.generate();
  const { conn, seen, blockhash } = fakeChain([null, { confirmationStatus: 'processed' }, { confirmationStatus: 'confirmed' }]);
  const sig = await sendAndPoll(conn, transfer(payer), [payer], 1);
  assert.equal(seen.sent.length, 1);
  const sent = Transaction.from(seen.sent[0]);
  assert.equal(sent.recentBlockhash, blockhash);
  assert.equal(sent.verifySignatures(), true);
  assert.equal(sig, bs58.encode(sent.signature!));
  assert.equal(seen.asked, 3, 'asked until confirmed and not after');
  assert.equal(seen.heights, 2, 'checked the block height only while it waited');
});

test('a polled send that the chain refuses throws with the signature and the chain’s error, and is not sent again', async () => {
  const payer = Keypair.generate();
  const { conn, seen } = fakeChain([{ err: { InstructionError: [0, { Custom: 6012 }] } }]);
  await assert.rejects(sendAndPoll(conn, transfer(payer), [payer], 1), (e: Error) => {
    assert.match(e.message, /^transaction \w+ failed \(\{"InstructionError":\[0,\{"Custom":6012\}\]\}\)$/);
    assert.ok(e.message.includes(bs58.encode(Transaction.from(seen.sent[0]).signature!)));
    return true;
  });
  assert.equal(seen.sent.length, 1);
});
