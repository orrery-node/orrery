import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { ins, pda } from '../src/chain/program.ts';
import { closeChannelTx, closeReply, requestCloseTx } from '../../web/src/lib/closechannel.ts';
import { CLOSE_MARGIN_SECS, closeFinish, closeStage, closeStart, fromOpen, readSaved, restWords, utcWords, type Post, type Saved } from '../../web/src/lib/walletflow.ts';
import { authorityOf, Kept, type RelayEntry } from '../../web/src/lib/walletrelay.ts';

const AUTH = Keypair.generate().publicKey;
const NODE = pda.provider(AUTH).toBase58();
const WALLET = Keypair.generate().publicKey.toBase58();
const CHANNEL = Keypair.generate().publicKey.toBase58();
const MINT = Keypair.generate().publicKey.toBase58();
const HASH = Keypair.generate().publicKey.toBase58();

const opened = (deposit = '2000000') => fromOpen(
  { channel: CHANNEL, node: { address: NODE, name: 'Quick Step' }, model: 'gpt-oss-120b', deposit, price: { input: 40_000, output: 160_000 }, holderTiers: [], transaction: 'AAAA' },
  WALLET, '5sig', 1_700_000_000_000,
)!;

const sameIx = (tx: string, want: ReturnType<typeof ins.requestClose>, payer: string) => {
  const t = Transaction.from(Buffer.from(tx, 'base64'));
  assert.equal(t.feePayer?.toBase58(), payer);
  assert.equal(t.recentBlockhash, HASH);
  assert.equal(t.instructions.length, 1);
  const got = t.instructions[0];
  assert.equal(got.programId.toBase58(), want.programId.toBase58());
  assert.deepEqual(Buffer.from(got.data), Buffer.from(want.data));
  assert.deepEqual(got.keys.map((k) => k.pubkey.toBase58()), want.keys.map((k) => k.pubkey.toBase58()));
  want.keys.forEach((k, i) => {
    assert.equal(got.keys[i].isSigner || !k.isSigner, true);
    assert.equal(got.keys[i].isWritable || !k.isWritable, true);
    if (got.keys[i].isSigner) assert.equal(got.keys[i].pubkey.toBase58(), payer);
  });
  assert.deepEqual(t.signatures.map((s) => [s.publicKey.toBase58(), s.signature]), [[payer, null]]);
};

/** The site's close route as the page sees it: it puts each step's transaction together and counts what it was asked. */
function closeSite(o: { grace?: number | null; fail?: 'start' | 'finish' } = {}) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const post: Post = async (path, body) => {
    calls.push({ path, body });
    if (path === '/api/wallet/voucher') return { status: 200, body: { paid: '999999999' } };
    if (o.fail === body.step) return { status: 503, body: { error: 'The site cannot reach Solana right now.' } };
    const r = closeReply({
      step: body.step as 'start' | 'finish', wallet: String(body.wallet), channel: String(body.channel), node: String(body.node), blockhash: HASH,
      graceSecs: o.grace === null ? undefined : (o.grace ?? 3600), providerAuthority: AUTH.toBase58(), mint: MINT,
    });
    return { status: r.status, body: r.body as Record<string, unknown> };
  };
  return { post, calls };
}

describe('closing a page channel: two transactions from the wallet, the node’s time to redeem in between', () => {
  it('puts together the same request-close and close instructions the node’s own tools send, signed by no one yet', () => {
    sameIx(requestCloseTx({ payer: WALLET, channel: CHANNEL, blockhash: HASH }), ins.requestClose(new PublicKey(WALLET), new PublicKey(CHANNEL)), WALLET);
    const payer = new PublicKey(WALLET);
    sameIx(
      closeChannelTx({ payer: WALLET, provider: NODE, providerAuthority: AUTH.toBase58(), channel: CHANNEL, mint: MINT, blockhash: HASH }),
      ins.closeChannel(payer, AUTH, new PublicKey(CHANNEL), payer, new PublicKey(MINT)),
      WALLET,
    );
    const other = Keypair.generate().publicKey.toBase58();
    assert.throws(() => closeChannelTx({ payer: WALLET, provider: NODE, providerAuthority: other, channel: CHANNEL, mint: MINT, blockhash: HASH }), /does not run this node/);
  });

  it('answers each step with its transaction, the start with the grace period, and refuses what it cannot put together', () => {
    const base = { wallet: WALLET, channel: CHANNEL, node: NODE, blockhash: HASH, mint: MINT };
    const start = closeReply({ ...base, step: 'start', graceSecs: 3600 });
    assert.equal(start.status, 200);
    assert.equal((start.body as { graceSecs: number }).graceSecs, 3600);
    assert.equal(typeof (start.body as { transaction: string }).transaction, 'string');
    assert.equal(closeReply({ ...base, step: 'start' }).status, 503);
    assert.equal(closeReply({ ...base, step: 'start', graceSecs: 0 }).status, 503);
    assert.equal(closeReply({ ...base, step: 'finish', providerAuthority: AUTH.toBase58() }).status, 200);
    assert.equal(closeReply({ ...base, step: 'finish', providerAuthority: null }).status, 404);
    assert.equal(closeReply({ ...base, step: 'finish', providerAuthority: Keypair.generate().publicKey.toBase58() }).status, 400);
    assert.equal(closeReply({ ...base, wallet: 'not-a-key', step: 'start', graceSecs: 3600 }).status, 400);
  });

  it('takes the node’s wallet from the node list the site already keeps, written either way, and nothing else', () => {
    const e = (authority: unknown): RelayEntry => ({ address: NODE, account: { endpoint: 'https://n.example', authority }, manifest: null });
    assert.equal(authorityOf(e(AUTH)), AUTH.toBase58());
    assert.equal(authorityOf(e(AUTH.toBase58())), AUTH.toBase58());
    assert.equal(authorityOf(e('https://evil.example')), null);
    assert.equal(authorityOf(e(undefined)), null);
    assert.equal(authorityOf(null), null);
  });

  it('reads the grace period once for six hours however many close meanwhile, and again after a failed read', async () => {
    let reads = 0;
    let fail = false;
    const g = new Kept<number>(async () => {
      reads += 1;
      if (fail) {
        fail = false;
        throw new Error('rpc down');
      }
      return 3600;
    }, 6 * 3_600_000);
    assert.deepEqual(await Promise.all([g.get(0), g.get(1_000), g.get(6 * 3_600_000 - 1)]), [3600, 3600, 3600]);
    assert.equal(reads, 1);
    fail = true;
    await assert.rejects(g.get(6 * 3_600_000), /rpc down/);
    assert.equal(await g.get(6 * 3_600_000 + 1), 3600);
    assert.equal(reads, 3);
  });

  it('reads back a channel saved before closing existed as one that is open, and keeps a close in progress across reloads', () => {
    const s = opened();
    const { closingAt: _a, closeTx: _b, ...old } = s;
    const back = readSaved(JSON.stringify(old))!;
    assert.equal(back.closingAt, null);
    assert.equal(back.closeTx, null);
    assert.equal(closeStage(back), 'open');
    const closing = readSaved(JSON.stringify({ ...s, closingAt: 1_800_000_000, closeTx: '3sig' }))!;
    assert.equal(closing.closingAt, 1_800_000_000);
    assert.equal(closeStage(closing, 1_799_999_999_999), 'waiting');
    assert.equal(closeStage(closing, 1_800_000_000_000), 'ready');
    assert.equal(readSaved(JSON.stringify({ ...s, closingAt: -5 })), null);
    assert.equal(readSaved(JSON.stringify({ ...s, closingAt: 'soon' })), null);
    assert.equal(utcWords(1_800_000_000), '08:00 UTC, Jan 15');
    assert.equal(restWords(s), 'All $2 comes back to the wallet that opened it.');
    assert.match(restWords({ ...s, paid: '1250' }), /^At least \$1\.99875 of the \$2 comes back .* no more than the \$0\.00125 the page signed\.$/);
  });

  it('hands the node the latest payment first, has the wallet start the close, and notes a time no earlier than Solana’s', async () => {
    const site = closeSite({ grace: 3600 });
    const s: Saved = { ...opened(), paid: '5000', voucher: '5000.ab.cd', delivered: false };
    const signed: string[] = [];
    const sentAt = 1_800_000_000_400;
    const r = await closeStart(site.post, s, async (tx) => {
      signed.push(tx);
      return '4startSig';
    }, { now: () => sentAt });
    assert.equal(r.ok, true);
    assert.deepEqual(site.calls.map((c) => c.path), ['/api/wallet/voucher', '/api/wallet/close']);
    assert.deepEqual(site.calls[1].body, { wallet: WALLET, channel: CHANNEL, node: NODE, step: 'start' });
    sameIx(signed[0], ins.requestClose(new PublicKey(WALLET), new PublicKey(CHANNEL)), WALLET);
    const saved = r.saved!;
    assert.equal(saved.delivered, true);
    assert.equal(saved.closeTx, '4startSig');
    assert.equal(saved.closingAt, 1_800_000_001 + 3600 + CLOSE_MARGIN_SECS);
    assert.ok(saved.closingAt! >= Math.floor(sentAt / 1000) + 3600);
    assert.equal(closeStage(saved, sentAt), 'waiting');

    const again = await closeStart(site.post, saved, async () => 'x');
    assert.deepEqual(again, { ok: false, message: 'This channel is already closing.', saved });
  });

  it('stays open, with what it already handed over, when the site or the wallet does not go through', async () => {
    const s = opened();
    const down = await closeStart(closeSite({ fail: 'start' }).post, s, async () => 'never');
    assert.equal(down.ok, false);
    assert.equal(down.saved?.closingAt, null);
    assert.match((down as { message: string }).message, /cannot reach Solana/);
    const noGrace = await closeStart(closeSite({ grace: null }).post, s, async () => 'never');
    assert.match((noGrace as { message: string }).message, /how long nodes have to redeem/);
    const refused = await closeStart(closeSite().post, s, async () => {
      throw new Error('User rejected the request.');
    }, { who: 'Phantom' });
    assert.deepEqual(refused, { ok: false, message: 'Phantom did not send the close: User rejected the request.', saved: s });
  });

  it('sends the rest back only after the node’s time is up, then forgets the channel', async () => {
    const site = closeSite();
    const closing: Saved = { ...opened(), paid: '5000', closingAt: 1_800_000_000, closeTx: '4startSig' };
    let signs = 0;
    const sign = async () => {
      signs += 1;
      return '5finishSig';
    };
    const early = await closeFinish(site.post, closing, sign, { nowMs: 1_799_999_000_000 });
    assert.equal(early.ok, false);
    assert.match((early as { message: string }).message, /^Quick Step has until \d\d:\d\d UTC, \w{3} \d+ to redeem\./);
    assert.equal(site.calls.length, 0);
    assert.equal(signs, 0);
    assert.equal((await closeFinish(site.post, opened(), sign)).ok, false);

    const signed: string[] = [];
    const done = await closeFinish(site.post, closing, async (tx) => {
      signed.push(tx);
      return '5finishSig';
    }, { nowMs: 1_800_000_000_000 });
    assert.deepEqual(done, { ok: true, tx: '5finishSig', saved: null });
    assert.deepEqual(site.calls.map((c) => c.body.step), ['finish']);
    const payer = new PublicKey(WALLET);
    sameIx(signed[0], ins.closeChannel(payer, AUTH, new PublicKey(CHANNEL), payer, new PublicKey(MINT)), WALLET);

    const down = await closeFinish(closeSite({ fail: 'finish' }).post, closing, sign, { nowMs: 1_800_000_000_000 });
    assert.equal(down.ok, false);
    assert.equal(down.saved, closing);
  });
});
