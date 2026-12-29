import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAssociatedTokenAccountIdempotentInstruction, createApproveInstruction, createCloseAccountInstruction, createTransferInstruction } from '@solana/spl-token';
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { jupiterSwapper, jupQuote } from '../src/burn-jupiter.ts';
import { pda } from '../src/chain/program.ts';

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
  const usdcAt = pda.ata(wallet.publicKey, usdc), oreyAt = pda.ata(wallet.publicKey, orey), thief = Keypair.generate(), theirs = Keypair.generate().publicKey;
  const swap = new TransactionInstruction({ programId: new PublicKey('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'), keys: [{ pubkey: wallet.publicKey, isSigner: true, isWritable: true }, { pubkey: usdcAt, isSigner: false, isWritable: true }, { pubkey: oreyAt, isSigner: false, isWritable: true }], data: Buffer.from('route') });
  const written = (...more: TransactionInstruction[]) => new VersionedTransaction(new TransactionMessage({ payerKey: wallet.publicKey, recentBlockhash: BLOCK, instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }), createAssociatedTokenAccountIdempotentInstruction(wallet.publicKey, oreyAt, wallet.publicKey, orey), ...more] }).compileToV0Message());
  const unsigned = written(swap);
  const account = (mint: PublicKey, amount: bigint, o: { owner?: PublicKey; delegate?: PublicKey } = {}) => { const d = Buffer.alloc(165); mint.toBuffer().copy(d, 0); (o.owner ?? wallet.publicKey).toBuffer().copy(d, 32); d.writeBigUInt64LE(amount, 64); if (o.delegate) { d[72] = 1; o.delegate.toBuffer().copy(d, 76); d.writeBigUInt64LE(5n, 121); } d[108] = 1; return d; };
  type After = { lamports?: number; owner?: string; usdc?: Buffer; orey?: Buffer | null; err?: unknown };
  /** What Solana says before, and what a trial run leaves. */
  const trial = (o: After & { opened?: boolean } = {}) => ({
    getMultipleAccountsInfo: async () => [{ lamports: 50_000_000, owner: SystemProgram.programId, data: Buffer.alloc(0) }, { lamports: 2_039_280, data: account(usdc, 900_000n) }, o.opened === false ? null : { lamports: 2_039_280, data: account(orey, 7_000_000n) }],
    simulateTransaction: async (_: unknown, c: { accounts: { addresses: string[] } }) => {
      assert.deepEqual(c.accounts.addresses, [wallet.publicKey, usdcAt, oreyAt].map(String));
      const as = (data: Buffer) => ({ lamports: 2_039_280, owner: 'x', data: [data.toString('base64'), 'base64'] });
      return { value: { err: o.err ?? null, accounts: [{ lamports: o.lamports ?? 49_990_000, owner: o.owner ?? SystemProgram.programId.toBase58(), data: ['', 'base64'] }, as(o.usdc ?? account(usdc, 800_000n)), o.orey === null ? null : as(o.orey ?? account(orey, 11_000_000n))] } };
    },
  });
  const jup = async (url: string) => ({ ok: true, status: 200, json: async () => (url.includes('/quote') ? { inAmount: '100000', outAmount: '4000000', priceImpactPct: '0', routePlan: [] } : { swapTransaction: Buffer.from(unsigned.serialize()).toString('base64') }) });
  const order: string[] = [];
  const held = (mint: string, before: string, after: string) => [{ mint, owner: me, uiTokenAmount: { amount: before } }, { mint, owner: me, uiTokenAmount: { amount: after } }];
  const bought = (err: unknown = null) => {
    const [u0, u1] = held(usdc.toBase58(), '900000', '800000'), [o0, o1] = held(orey.toBase58(), '7000000', '11000000');
    return { meta: { err, preTokenBalances: [u0, o0], postTokenBalances: [u1, o1] }, transaction: { message: { instructions: [] } } };
  };
  const conn = (o: { /** What the RPC says of the buy: confirmed when left out, null when it knows of none. */ status?: { err: unknown } | null; read: () => unknown }) => ({
    ...trial(),
    sendRawTransaction: async (bytes: Uint8Array) => { order.push('sent'); return bs58.encode(VersionedTransaction.deserialize(bytes).signatures[0]); },
    getLatestBlockhash: async () => ({ blockhash: BLOCK, lastValidBlockHeight: 1 }),
    getSignatureStatuses: async () => ({ value: [o.status === undefined ? { confirmationStatus: 'confirmed', err: null } : o.status] }),
    getBlockHeight: async () => 1_000,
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
    assert.deepEqual(await buy({ status: null, read: () => { reads += 1; if (reads < 3) throw new Error('fetch failed'); return bought(); } }), { tx: SWAP, tokens: 4_000_000n });
  });
  it('is nothing when the swap failed, or when nobody knows it', async () => {
    await assert.rejects(buy({ status: { err: { InstructionError: [0, 'x'] } }, read: () => null }), /the swap failed on chain/);
    await assert.rejects(buy({ read: () => bought({ InstructionError: [0, 'x'] }) }), /the swap failed on chain/);
    await assert.rejects(buy({ read: () => null }), new RegExp(`Solana does not know the swap that was sent \\(${SWAP}\\)`));
  });

  // The swap is written by somebody else's server. The wallet of a node or a desk signs it only when a trial run shows it does
  // what was quoted and nothing beside.
  const given = async (tx: VersionedTransaction, o: Parameters<typeof trial>[0] = {}) => {
    const noted: string[] = [], c = { ...conn({ read: () => bought() }), ...trial(o) };
    order.length = 0;
    const fetchFn = async (url: string) => ({ ok: true, status: 200, json: async () => (url.includes('/quote') ? { inAmount: '100000', outAmount: '4000000', priceImpactPct: '0', routePlan: [] } : { swapTransaction: Buffer.from(tx.serialize()).toString('base64') }) });
    try {
      await jupiterSwapper(c as never, wallet, usdc, orey, { fetchFn, everyMs: 1 })(100_000n, (t) => { noted.push(t); });
      return 'bought';
    } catch (e) {
      assert.deepEqual([noted, order], [[], []], 'nothing is written down and nothing is sent');
      return (e as Error).message;
    }
  };

  it('is made with a transaction that spends the USDC due, brings the token, and opens its account the first time', async () => {
    assert.equal(await given(unsigned), 'bought');
    assert.equal(await given(unsigned, { opened: false, lamports: 47_950_000, orey: account(orey, 4_000_000n) }), 'bought');
    assert.equal(await given(written(swap, createCloseAccountInstruction(theirs, wallet.publicKey, wallet.publicKey))), 'bought', 'by way of a second token');
    assert.equal(await given(unsigned, { orey: account(orey, 7_000_000n + 3_880_000n) }), 'bought', 'at the edge of what the quote allows');
  });
  it('is not made with one that does anything else', async () => {
    const both = new VersionedTransaction(new TransactionMessage({ payerKey: wallet.publicKey, recentBlockhash: BLOCK, instructions: [swap, SystemProgram.transfer({ fromPubkey: thief.publicKey, toPubkey: theirs, lamports: 1 })] }).compileToV0Message());
    const elses = new VersionedTransaction(new TransactionMessage({ payerKey: thief.publicKey, recentBlockhash: BLOCK, instructions: [SystemProgram.transfer({ fromPubkey: thief.publicKey, toPubkey: theirs, lamports: 1 })] }).compileToV0Message());
    for (const [tx, why] of [
      [both, /^the swap was not signed: it is not for this wallet alone to sign$/], [elses, /not for this wallet alone to sign/],
      [written(swap, SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: theirs, lamports: 1 })), /it runs 11111111111111111111111111111111, which is no part of a swap/],
      [written(swap, createTransferInstruction(usdcAt, theirs, wallet.publicKey, 800_000n)), /it runs Tokenkeg\w+, which is no part of a swap/],
      [written(swap, createApproveInstruction(usdcAt, theirs, wallet.publicKey, 800_000n)), /which is no part of a swap/],
      [written(swap, createCloseAccountInstruction(oreyAt, theirs, wallet.publicKey)), /which is no part of a swap/],
      [written(), /there is no swap in it/],
    ] as const) assert.match(await given(tx), why);
  });
  it('is not made when a trial run takes more than is due, brings less than was quoted, or leaves somebody else able to spend', async () => {
    for (const [o, why] of [
      [{ usdc: account(usdc, 799_999n) }, /it spends 0\.100001 USDC, and 0\.1 are due/],
      [{ lamports: 39_999_999 }, /it takes 0\.010000001 SOL/],
      [{ orey: account(orey, 7_000_000n + 3_879_999n) }, /it brings less of the token than was quoted/],
      [{ orey: null }, /it brings less of the token than was quoted/],
      [{ usdc: account(usdc, 800_000n, { delegate: theirs }) }, /it changes who may spend the USDC of this wallet/],
      [{ usdc: account(usdc, 800_000n, { owner: theirs }) }, /it changes who may spend the USDC of this wallet/],
      [{ orey: account(orey, 11_000_000n, { delegate: theirs }) }, /it changes who may spend the token of this wallet/],
      [{ opened: false, orey: account(orey, 4_000_000n, { owner: theirs }) }, /it changes who may spend the token of this wallet/],
      [{ owner: theirs.toBase58() }, /it changes who this wallet belongs to/],
      [{ err: { InstructionError: [2, { Custom: 6001 }] } }, /a trial run fails with \{"InstructionError":\[2,\{"Custom":6001\}\]\}/],
    ] as const) assert.match(await given(unsigned, o as After), why);
  });
});
