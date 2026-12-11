import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { finishedChannel } from '../src/provider/node.ts';
import { closedAlready, closeFinish, fromOpen, type Post, type Saved } from '../../web/src/lib/walletflow.ts';

const ch = (closingAt: bigint, deposit = 1_000_000n) => ({ closingAt, deposit });

describe('a node finishing the close of a channel for its payer', () => {
  it('waits until the payer started closing and the grace period is over', () => {
    assert.equal(finishedChannel({ channel: ch(0n), redeemed: 0n }, 2_000_000_000n), false);
    assert.equal(finishedChannel({ channel: ch(1_800_000_000n), redeemed: 0n }, 1_799_999_999n), false);
    assert.equal(finishedChannel({ channel: ch(1_800_000_000n), redeemed: 0n }, 1_800_000_000n), true);
    assert.equal(finishedChannel({ channel: ch(1_800_000_000n), redeemed: 0n }, 1_900_000_000n), true);
  });

  it('never closes while a payment to it is left unredeemed', () => {
    const at = 1_800_000_000n;
    assert.equal(finishedChannel({ channel: ch(at), best: { cumulative: 5_000n }, redeemed: 4_999n }, at), false);
    assert.equal(finishedChannel({ channel: ch(at), best: { cumulative: 5_000n }, redeemed: 5_000n }, at), true);
    assert.equal(finishedChannel({ channel: ch(at, 4_000n), best: { cumulative: 5_000n }, redeemed: 4_000n }, at), true);
    assert.equal(finishedChannel({ channel: ch(at, 4_000n), best: { cumulative: 5_000n }, redeemed: 3_999n }, at), false);
  });
});

describe('the page taking the rest back after the node finished the close', () => {
  const wallet = Keypair.generate().publicKey.toBase58();
  const closing = (): Saved => ({
    ...fromOpen(
      { channel: Keypair.generate().publicKey.toBase58(), node: { address: Keypair.generate().publicKey.toBase58(), name: 'Quick Step' }, model: 'gpt-oss-120b', deposit: '2000000', price: { input: 40_000, output: 160_000 }, holderTiers: [], transaction: 'AAAA' },
      wallet, '5sig', 1_700_000_000_000,
    )!,
    paid: '5000', closingAt: 1_800_000_000, closeTx: '4startSig',
  });
  const post: Post = async () => ({ status: 200, body: { transaction: 'AAAA' } });

  it('knows the error Solana gives for a channel that is no longer there', () => {
    assert.equal(closedAlready('Transaction simulation failed: Error processing Instruction 0: custom program error: 0xbc4'), true);
    assert.equal(closedAlready('Program log: AnchorError caused by account: channel. Error Code: AccountNotInitialized. Error Number: 3012.'), true);
    assert.equal(closedAlready('custom program error: 0x177a'), false);
    assert.equal(closedAlready('User rejected the request.'), false);
    assert.equal(closedAlready('custom program error: 0xbc40'), false);
  });

  it('says the rest is already back and forgets the channel, instead of failing', async () => {
    const byNode = await closeFinish(post, closing(), async () => {
      throw Object.assign(new Error('Transaction simulation failed: Error processing Instruction 0: custom program error: 0xbc4'), { logs: [] });
    }, { nowMs: 1_800_000_100_000 });
    assert.deepEqual(byNode, { ok: true, tx: null, saved: null, byNode: true });

    const inLogs = await closeFinish(post, closing(), async () => {
      throw Object.assign(new Error('Simulation failed. Message: see the logs.'), { logs: ['Program log: AnchorError caused by account: channel. Error Code: AccountNotInitialized. Error Number: 3012.'] });
    }, { nowMs: 1_800_000_100_000 });
    assert.equal(inLogs.ok, true);

    const s = closing();
    const refused = await closeFinish(post, s, async () => {
      throw new Error('User rejected the request.');
    }, { nowMs: 1_800_000_100_000 });
    assert.equal(refused.ok, false);
    assert.equal(refused.saved, s);
  });
});
