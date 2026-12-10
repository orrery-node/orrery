import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, webcrypto } from 'node:crypto';
import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { decodeVoucher, encodeVoucher, signVoucher as nodeSignVoucher, verifyVoucher, voucherMessage as nodeVoucherMessage } from '../src/chain/voucher.ts';
import { ins, pda } from '../src/chain/program.ts';
import { nextUsageHash as nodeNextUsageHash, ZERO_HASH } from '../src/usage.ts';
import { signerOf } from '../src/keys.ts';
import { base58, canPay, connectWallet, discoverWallets, fromBase58, newPageChannel, newSessionKey, nextUsageHash, settle, signAndSend, signVoucher, voucherMessage, type StandardWallet } from '../../web/src/lib/walletpay.ts';
import { openChannelTx, PAGE_DEPOSIT_MAX } from '../../web/src/lib/openchannel.ts';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');
/** The page's key, made from a known seed so the page and the router can be compared signature for signature. */
const pageKeyOf = (kp: Keypair) => subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', d: b64u(kp.secretKey.slice(0, 32)), x: b64u(kp.publicKey.toBytes()) }, { name: 'Ed25519' }, false, ['sign']);
const record = (i: number) => ({ requestId: `req-${i}`, model: 'gpt-oss-120b', inputTokens: 40 + i, outputTokens: 90 + i, cost: BigInt(1_200 + i * 7) });

const fakeWallet = (name: string, o: { chains?: string[]; noSend?: boolean } = {}): StandardWallet & { sent: Uint8Array[] } => {
  const kp = Keypair.generate();
  const account = { address: kp.publicKey.toBase58(), publicKey: kp.publicKey.toBytes(), chains: ['solana:mainnet'] };
  const sent: Uint8Array[] = [];
  return {
    name, icon: 'data:image/svg+xml;base64,', chains: o.chains ?? ['solana:mainnet', 'solana:devnet'], accounts: [], sent,
    features: {
      'standard:connect': { connect: async () => ({ accounts: [account] }) },
      ...(o.noSend ? {} : { 'solana:signAndSendTransaction': { signAndSendTransaction: async (...inputs: { transaction: Uint8Array }[]) => inputs.map((x) => { sent.push(x.transaction); return { signature: new Uint8Array(64).fill(7) }; }) } }),
    },
  };
};

describe('asking from any Solana wallet, with nothing installed: what runs in the page', () => {
  it('writes base58 as the rest of Solana does, leading zeros and all, and reads it back', () => {
    for (const b of [new Uint8Array(0), new Uint8Array(32), Uint8Array.from([0, 0, 1, 255]), randomBytes(32), randomBytes(64), Uint8Array.from([0, ...randomBytes(31)])]) {
      assert.equal(base58(b), bs58.encode(b));
      assert.deepEqual(fromBase58(bs58.encode(b)), new Uint8Array(b));
    }
    assert.throws(() => fromBase58('0OIl'), /not base58/);
  });

  it('builds the same 88 voucher bytes the program checks, and the same usage hash a router keeps', async () => {
    const channel = Keypair.generate().publicKey;
    const hash = randomBytes(32);
    for (const total of [0n, 1n, 1_234_567n, (1n << 64n) - 1n]) assert.deepEqual(Buffer.from(voucherMessage(channel.toBytes(), total, hash)), nodeVoucherMessage(channel, total, hash));
    let ours: Uint8Array = new Uint8Array(32);
    let theirs: Buffer = ZERO_HASH;
    for (let i = 0; i < 4; i++) {
      ours = await nextUsageHash(ours, record(i), subtle);
      theirs = nodeNextUsageHash(theirs, record(i));
      assert.deepEqual(Buffer.from(ours), theirs);
    }
  });

  it('pays answer after answer with a key made in the page, and a node reads every voucher as one its router would sign', async () => {
    const session = Keypair.generate();
    const key = await pageKeyOf(session);
    const channel = Keypair.generate().publicKey.toBase58();
    let page = newPageChannel(channel, Keypair.generate().publicKey.toBase58(), 1_000_000n);
    let routerHash: Buffer = ZERO_HASH;
    let routerTotal = 0n;
    for (let i = 0; i < 3; i++) {
      page = await settle(page, key, record(i), subtle);
      routerTotal += record(i).cost;
      routerHash = nodeNextUsageHash(routerHash, record(i));
      assert.equal(page.voucher, encodeVoucher(nodeSignVoucher(signerOf(session), new PublicKey(channel), routerTotal, routerHash)));
      const v = decodeVoucher(page.voucher!);
      assert.equal(v.cumulative, routerTotal);
      assert.equal(verifyVoucher(session.publicKey, new PublicKey(channel), v), true);
      assert.equal(verifyVoucher(Keypair.generate().publicKey, new PublicKey(channel), v), false);
    }
    await assert.rejects(settle(page, key, { ...record(9), cost: 2_000_000n }, subtle), /costs more than the channel has left/);
  });

  it('makes a session key whose private half cannot be read out of the page', async () => {
    const k = await newSessionKey(subtle);
    assert.equal(new PublicKey(k.address).toBytes().length, 32);
    assert.equal(k.privateKey.extractable, false);
    await assert.rejects(subtle.exportKey('jwk', k.privateKey));
    const v = await signVoucher(k.privateKey, Keypair.generate().publicKey.toBase58(), 5n, new Uint8Array(32), subtle);
    assert.match(v, /^5\.0{64}\.[1-9A-HJ-NP-Za-km-z]{80,90}$/);
  });

  it('finds the wallets that can pay here, whichever loaded first, once each', async () => {
    const target = new EventTarget();
    const early = fakeWallet('Early');
    const late = fakeWallet('Late');
    const devnetOnly = fakeWallet('Devnet Only', { chains: ['solana:devnet'] });
    const noSend = fakeWallet('Cannot Send', { noSend: true });
    target.addEventListener('wallet-standard:app-ready', (e) => (e as CustomEvent<{ register(...w: StandardWallet[]): unknown }>).detail.register(early, devnetOnly));
    const seen: string[][] = [];
    const stop = discoverWallets(target, (ws) => seen.push(ws.map((w) => w.name)));
    for (const w of [late, noSend, early]) target.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: (api: { register(...w: StandardWallet[]): unknown }) => api.register(w) }));
    assert.deepEqual(seen, [['Early'], ['Early', 'Late']]);
    assert.equal(canPay(noSend), false);
    stop();
    target.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: (api: { register(...w: StandardWallet[]): unknown }) => api.register(fakeWallet('After')) }));
    assert.equal(seen.length, 2);

    const account = await connectWallet(late);
    assert.ok(account);
    const sig = await signAndSend(late, account, Uint8Array.from([1, 2, 3]));
    assert.equal(sig, bs58.encode(new Uint8Array(64).fill(7)));
    assert.deepEqual(late.sent, [Uint8Array.from([1, 2, 3])]);
  });

  it('puts together the one transaction a wallet signs to open a channel, with the program’s own instruction, signed by nobody yet', () => {
    const payer = Keypair.generate().publicKey;
    const provider = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;
    const session = Keypair.generate().publicKey;
    const blockhash = bs58.encode(randomBytes(32));
    const o = openChannelTx({ payer: payer.toBase58(), provider: provider.toBase58(), mint: mint.toBase58(), deposit: 1_000_000n, session: session.toBase58(), blockhash, id: 42n });
    const tx = Transaction.from(Buffer.from(o.transaction, 'base64'));
    assert.equal(tx.feePayer?.toBase58(), payer.toBase58());
    assert.equal(tx.recentBlockhash, blockhash);
    assert.equal(tx.instructions.length, 1);
    const want = ins.openChannel(payer, provider, mint, 42n, 1_000_000n, session);
    assert.equal(tx.instructions[0].programId.toBase58(), want.programId.toBase58());
    assert.deepEqual(Buffer.from(tx.instructions[0].data), Buffer.from(want.data));
    assert.deepEqual(tx.instructions[0].keys.map((k) => [k.pubkey.toBase58(), k.isSigner, k.isWritable]), want.keys.map((k) => [k.pubkey.toBase58(), k.isSigner, k.isWritable]));
    assert.equal(o.channel, pda.channel(payer, provider, 42n).toBase58());
    assert.equal(o.id, '42');
    assert.ok(tx.signatures.every((s) => s.signature === null));
    assert.throws(() => openChannelTx({ payer: payer.toBase58(), provider: provider.toBase58(), mint: mint.toBase58(), deposit: PAGE_DEPOSIT_MAX + 1n, session: session.toBase58(), blockhash, id: 1n }), /at most/);
    assert.throws(() => openChannelTx({ payer: payer.toBase58(), provider: provider.toBase58(), mint: mint.toBase58(), deposit: 1n, session: payer.toBase58(), blockhash, id: 1n }), /session key/);
  });
});
