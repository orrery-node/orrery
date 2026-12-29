import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import bs58 from 'bs58';
import { Connection, Keypair, SystemProgram, Transaction } from '@solana/web3.js';
import { pollStatus, sendFresh, sendNoted, sendOne } from '../src/chain/send.ts';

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
  const sig = await sendOne(conn, transfer(payer), [payer], 1);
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
  await assert.rejects(sendOne(conn, transfer(payer), [payer], 1), (e: Error) => {
    assert.match(e.message, /^transaction \w+ failed \(\{"InstructionError":\[0,\{"Custom":6012\}\]\}\)$/);
    assert.ok(e.message.includes(bs58.encode(Transaction.from(seen.sent[0]).signature!)));
    return true;
  });
  assert.equal(seen.sent.length, 1);
});

test('a notice that never comes does not send anybody\u2019s money twice', async () => {
  const payer = Keypair.generate(), { conn, seen } = fakeChain([null, { confirmationStatus: 'confirmed' }]);
  // What the library says of a transaction whose notice over the websocket got lost, or could never come.
  Object.assign(conn, { confirmTransaction: async () => { throw new Error('Signature x has expired: block height exceeded.'); }, sendTransaction: async (tx: Transaction, by: Keypair[]) => { tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash; tx.lastValidBlockHeight = 500; tx.sign(...by); return conn.sendRawTransaction(tx.serialize()); } });
  await sendFresh(conn, () => transfer(payer), [payer]);
  assert.equal(seen.sent.length, 1);
  await sendNoted(conn, transfer(payer), payer);
  assert.equal(seen.sent.length, 2);
});

test('an RPC that fails to answer once is asked again, and one that is gone is not taken for a no', async () => {
  let n = 0;
  const flaky = { getSignatureStatuses: async () => { if (n++ < 3) throw new Error('429 Too Many Requests'); return { value: [{ confirmationStatus: 'confirmed' }] }; }, getBlockHeight: async () => 1 } as unknown as Connection;
  assert.equal(await pollStatus(flaky, 'sig', 100, 1), null);
  const gone = { getSignatureStatuses: async () => { throw new Error('429 Too Many Requests'); }, getBlockHeight: async () => 1 } as unknown as Connection;
  await assert.rejects(pollStatus(gone, 'sig', 100, 1, 20), /^Error: the Solana RPC stopped answering, so whether sig went through is not known\. Look it up before you send it again$/);
  // And so it is not sent again: a transaction nobody could ask about may well be there.
  let sent = 0;
  const lost = { getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 50 }), sendRawTransaction: async () => { sent++; return 'sig'; }, getSignatureStatuses: async () => { throw new Error('fetch failed'); }, getBlockHeight: async () => 1 } as unknown as Connection, payer = Keypair.generate();
  const now = Date.now, from = now();
  Date.now = () => from + (now() - from) * 1_000;
  try { await assert.rejects(sendFresh(lost, () => transfer(payer), [payer]), /is not known/); } finally { Date.now = now; }
  assert.equal(sent, 1);
});

test('too old is only said once the height is well past it and the transaction was looked for everywhere', async () => {
  const asked: unknown[] = [];
  let height = 100, late: Status = null;
  const chain = { getSignatureStatuses: async (_: string[], o?: unknown) => (asked.push(o), { value: [o ? late : null] }), getBlockHeight: async () => (height += 10) } as unknown as Connection;
  await assert.rejects(pollStatus(chain, 'sig', 100, 1), /block height exceeded: sig expired/);
  assert.equal(height, 140, 'one server may be ahead of the other');
  assert.deepEqual([asked.length, asked.at(-1)], [5, { searchTransactionHistory: true }]);
  height = 100;
  late = { confirmationStatus: 'finalized' };
  assert.equal(await pollStatus(chain, 'sig', 100, 1), null, 'it had landed after all');
});

test('a network that blocks websockets does not hold anything up', async () => {
  // A Solana that answers over HTTP and nothing else.
  const payer = Keypair.generate(), blockhash = Keypair.generate().publicKey.toBase58(), calls: string[] = [];
  let upgrades = 0, sig = '';
  const rpc = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d)).on('end', () => {
      const { id, method, params } = JSON.parse(raw) as { id: string; method: string; params: unknown[] };
      calls.push(method);
      if (method === 'sendTransaction') sig = bs58.encode(Transaction.from(Buffer.from(String(params[0]), 'base64')).signature!);
      const context = { slot: 9 }, result = method === 'getLatestBlockhash' ? { context, value: { blockhash, lastValidBlockHeight: 500 } } : method === 'sendTransaction' ? sig
        : method === 'getSignatureStatuses' ? { context, value: [{ slot: 9, confirmations: 1, err: null, confirmationStatus: 'confirmed' }] } : 490;
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id, result }));
    });
  }).on('upgrade', (_req, socket) => { upgrades++; socket.destroy(); });
  await new Promise<void>((go) => rpc.listen(0, '127.0.0.1', go));
  try {
    const at = `127.0.0.1:${(rpc.address() as AddressInfo).port}`, conn = new Connection(`http://${at}`, { commitment: 'confirmed', wsEndpoint: `ws://${at}` });
    const done = await Promise.race([sendFresh(conn, () => transfer(payer), [payer]), new Promise<string>((r) => setTimeout(r, 4_000, 'still waiting'))]);
    assert.equal(done, sig);
    assert.deepEqual([calls.filter((c) => c === 'sendTransaction').length, upgrades], [1, 0]);
  } finally {
    rpc.closeAllConnections();
    rpc.close();
  }
});
