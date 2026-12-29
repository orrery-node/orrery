// A payout takes a second or two to be confirmed, and routers go on asking and paying meanwhile. What they sign in that time
// is not in the transaction that is on its way, so the node may not count it as paid out: it would never go and get it.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import bs58 from 'bs58';
import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { ACCOUNT, programId } from '../src/chain/program.ts';
import { signVoucher, type Voucher } from '../src/chain/voucher.ts';
import { signerOf } from '../src/keys.ts';
import { finishedChannel, ProviderNode, type ProviderConfig } from '../src/provider/node.ts';

const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
type Books = { channel: { closingAt: bigint; deposit: bigint }; checkedAt: number; owed: bigint; best?: Voucher; usageHash: Buffer; unpaid: unknown[]; redeemed: bigint; paidAt?: number };

/** A node with one channel, on a chain where a payout is confirmed when `landing` says so. */
function setUp(landing: (pay: (total: bigint) => void) => Promise<void> | void) {
  const session = Keypair.generate(), channel = Keypair.generate().publicKey, payer = Keypair.generate().publicKey, dir = mkdtempSync(join(tmpdir(), 'orrery-payout-')), chain = { redeemed: 0n, closingAt: 0n, sent: [] as bigint[] };
  const node = new ProviderNode({
    name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET, authority: Keypair.generate().publicKey.toBase58(), dataDir: dir, upstream: { baseUrl: 'http://127.0.0.1:1/v1' },
    models: [{ id: 'm', context: 8_192, maxOutput: 1_024, price: { input: 1, output: 1 } }], redeem: { everySecs: 3_600 },
  } as ProviderConfig);
  node.log = () => undefined;
  const account = () => Buffer.concat([Buffer.from(ACCOUNT.Channel), payer.toBuffer(), node.pda.toBuffer(), session.publicKey.toBuffer(), new PublicKey(USDC_MAINNET).toBuffer(), u64(1n), u64(1_000_000n), u64(chain.redeemed), Buffer.alloc(32), u64(0n), u64(chain.closingAt)]);
  const ledger = (node as unknown as { ledger: Map<string, Books> }).ledger;
  const pay = (total: bigint) => { ledger.get(channel.toBase58())!.best = signVoucher(signerOf(session), channel, total, Buffer.alloc(32)); };
  (node as unknown as { conn: unknown }).conn = {
    getAccountInfo: async (at: PublicKey) => ({ data: at.equals(channel) ? account() : Buffer.alloc(0), owner: programId() }),
    getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 500 }),
    getBlockHeight: async () => 400, getBalance: async () => 1e9, getTransaction: async () => null,
    sendRawTransaction: async (raw: Buffer) => {
      const tx = Transaction.from(raw), total = tx.instructions[1]!.data.readBigUInt64LE(8);
      await landing(pay);
      chain.redeemed = total;
      chain.sent.push(total);
      return bs58.encode(tx.signature!);
    },
    getSignatureStatuses: async () => ({ value: [{ confirmationStatus: 'confirmed' }] }),
  };
  ledger.set(channel.toBase58(), { channel: { closingAt: 0n, deposit: 1_000_000n }, checkedAt: 0, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n });
  const rows = () => readFileSync(join(dir, 'payouts.jsonl'), 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { units: string }).units);
  return { node, chain, pay, rows, book: () => ledger.get(channel.toBase58())! };
}

describe('an answer that is paid for while a payout is on its way', () => {
  it('waits for the next payout, and the one that went out is written down with what it carried', async () => {
    let first = true;
    const at = setUp((pay) => { if (first) pay(27n); first = false; });
    at.pay(18n);
    assert.deepEqual((await at.node.redeemDue(1n)).map((d) => d.amount), [18n]);
    assert.deepEqual([at.book().redeemed, at.book().best!.cumulative, at.rows()], [18n, 27n, ['18']]);
    assert.deepEqual((await at.node.redeemDue(1n)).map((d) => d.amount), [9n]);
    assert.deepEqual([at.chain.sent, at.rows(), at.book().redeemed], [[18n, 27n], ['18', '9'], 27n]);
    assert.deepEqual(await at.node.redeemDue(1n), []);
  });

  it('is fetched too where the books already called it paid, before the channel is closed for its payer', async () => {
    const at = setUp(() => undefined);
    at.pay(27n);
    Object.assign(at.book(), { redeemed: 27n });
    Object.assign(at.chain, { redeemed: 18n, closingAt: 1n });
    at.book().channel.closingAt = 1n;
    assert.ok(finishedChannel(at.book(), 100n));
    // Before it closes one it reads it again, and there the chain says that nine are still to come.
    assert.deepEqual(await at.node.closeFinished(100n), []);
    assert.equal(at.book().redeemed, 18n);
    assert.deepEqual((await at.node.redeemDue(1n)).map((d) => d.amount), [9n]);
    assert.equal(at.chain.redeemed, 27n);
  });

  it('is not sent twice when the RPC has not heard of the payout yet', async () => {
    const at = setUp(() => undefined);
    at.pay(18n);
    await at.node.redeemDue(1n);
    at.chain.redeemed = 0n;
    await (at.node as unknown as { entry(k: string, force: boolean): Promise<unknown> }).entry([...(at.node as unknown as { ledger: Map<string, unknown> }).ledger.keys()][0]!, true);
    assert.equal(at.book().redeemed, 18n);
    assert.deepEqual(await at.node.redeemDue(1n), []);
    assert.equal(at.chain.sent.length, 1);
  });
});
