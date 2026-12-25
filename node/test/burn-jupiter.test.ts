import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { jupiterSwapper, jupQuote } from '../src/burn-jupiter.ts';

const reply = (ok: boolean, body: unknown) => async () => ({ ok, status: ok ? 200 : 400, json: async () => body });

describe('the market buy behind a burn pledge', () => {
  it('takes a quote for exactly the USDC due', async () => {
    const q = await jupQuote('U', 'T', 10_000n, { fetchFn: reply(true, { inAmount: '10000', outAmount: '5', priceImpactPct: '0.01', routePlan: [] }) });
    assert.equal(q.outAmount, '5');
  });
  it('waits when the buy would move the price too far, when the amount differs, or when there is no route', async () => {
    await assert.rejects(jupQuote('U', 'T', 10_000n, { fetchFn: reply(true, { inAmount: '10000', outAmount: '5', priceImpactPct: '0.09', routePlan: [] }) }), /move the price by 9\.00%/);
    await assert.rejects(jupQuote('U', 'T', 10_000n, { fetchFn: reply(true, { inAmount: '9', outAmount: '5', priceImpactPct: '0', routePlan: [] }) }), /another amount/);
    await assert.rejects(jupQuote('U', 'T', 10_000n, { fetchFn: reply(false, { error: 'no routes found' }) }), /no route.*no routes found/);
  });
});

describe('what a market buy reports', () => {
  const wallet = Keypair.generate(), usdc = Keypair.generate().publicKey, orey = Keypair.generate().publicKey, me = wallet.publicKey.toBase58(), BLOCK = Keypair.generate().publicKey.toBase58();
  const unsigned = new VersionedTransaction(new TransactionMessage({ payerKey: wallet.publicKey, recentBlockhash: BLOCK, instructions: [SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: usdc, lamports: 1 })] }).compileToV0Message());
  const jup = async (url: string) => ({ ok: true, status: 200, json: async () => (url.includes('/quote') ? { inAmount: '100000', outAmount: '4000000', priceImpactPct: '0', routePlan: [] } : { swapTransaction: Buffer.from(unsigned.serialize()).toString('base64') }) });
  const order: string[] = [];
  const held = (mint: string, before: string, after: string) => [{ mint, owner: me, uiTokenAmount: { amount: before } }, { mint, owner: me, uiTokenAmount: { amount: after } }];
  const bought = (err: unknown = null) => {
    const [u0, u1] = held(usdc.toBase58(), '900000', '800000'), [o0, o1] = held(orey.toBase58(), '7000000', '11000000');
    return { meta: { err, preTokenBalances: [u0, o0], postTokenBalances: [u1, o1] }, transaction: { message: { instructions: [] } } };
  };
  const conn = (o: { confirm?: () => Promise<unknown>; read: () => unknown }) => ({
    sendRawTransaction: async (bytes: Uint8Array) => { order.push('sent'); return bs58.encode(VersionedTransaction.deserialize(bytes).signatures[0]); },
    getLatestBlockhash: async () => ({ blockhash: BLOCK, lastValidBlockHeight: 1 }),
    confirmTransaction: async () => ({ value: { err: (await o.confirm?.()) ?? null } }),
    getParsedTransaction: async () => o.read(),
  });
  const buy = (o: Parameters<typeof conn>[0]) => jupiterSwapper(conn(o) as never, wallet, usdc, orey, { fetchFn: jup, everyMs: 1 })(100_000n, (tx, until) => { order.push(`${tx} ${until}`); });
  const SWAP = (() => { const t = VersionedTransaction.deserialize(unsigned.serialize()); t.sign([wallet]); return bs58.encode(t.signatures[0]); })();

  it('is what that transaction brought, and not what the wallet held already', async () => {
    assert.deepEqual(await buy({ read: () => bought() }), { tx: SWAP, tokens: 4_000_000n });
  });
  it('says which transaction it is before it sends it, and until when it may land', async () => {
    order.length = 0;
    await buy({ read: () => bought() });
    assert.deepEqual(order, [`${SWAP} 151`, 'sent']);
  });
  it('counts a buy that landed while the RPC was away, so it is not made again', async () => {
    let reads = 0;
    assert.deepEqual(await buy({ confirm: async () => { throw new Error('fetch failed'); }, read: () => { reads += 1; if (reads < 3) throw new Error('fetch failed'); return bought(); } }), { tx: SWAP, tokens: 4_000_000n });
  });
  it('is nothing when the swap failed, or when nobody knows it', async () => {
    await assert.rejects(buy({ confirm: async () => ({ InstructionError: [0, 'x'] }), read: () => null }), /the swap failed on chain/);
    await assert.rejects(buy({ read: () => bought({ InstructionError: [0, 'x'] }) }), /the swap failed on chain/);
    await assert.rejects(buy({ read: () => null }), new RegExp(`Solana does not know the swap that was sent \\(${SWAP}\\)`));
  });
});
