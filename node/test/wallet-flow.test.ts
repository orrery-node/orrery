import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { decodeVoucher, verifyVoucher } from '../src/chain/voucher.ts';
import { askAndPay, deliver, fromOpen, holderWords, keepSaved, loadSaved, readSaved, SAVED_KEY, usd, type Post, type Saved } from '../../web/src/lib/walletflow.ts';
import { askReply, voucherReply, type RelayEntry } from '../../web/src/lib/walletrelay.ts';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');
const NODE = Keypair.generate().publicKey.toBase58();
const WALLET = Keypair.generate().publicKey.toBase58();

const opened = (channel: string, deposit = '2000000') => fromOpen(
  { channel, node: { address: NODE, name: 'Quick Step' }, model: 'gpt-oss-120b', deposit, price: { input: 40_000, output: 160_000 }, holderTiers: [{ share: 100, off: 3500 }, { share: 10, off: 2000 }], transaction: 'AAAA' },
  WALLET, '5sig', 1_700_000_000_000,
)!;

/** A node behind the site's two routes, as the page sees it: it answers, bills each answer, takes payments, and turns
 * a request away with 402 while the previous answer is unpaid, as a real node does. */
function fakeSite(o: { unknownFirst?: number; dropVoucher?: number; lie?: bigint; noRecord?: boolean } = {}) {
  const calls: string[] = [];
  let owed = 0n;
  let paid = 0n;
  let n = 0;
  let unknown = o.unknownFirst ?? 0;
  let drop = o.dropVoucher ?? 0;
  const post: Post = async (path, body) => {
    calls.push(path);
    if (path === '/api/wallet/ask') {
      if (unknown > 0) {
        unknown -= 1;
        return { status: 404, body: { error: 'channel not found on chain', code: 'unknown_channel' } };
      }
      if (owed > paid) return { status: 402, body: { error: 'previous requests are not paid for', code: 'payment_required', owed: owed.toString(), paid: paid.toString() } };
      n += 1;
      const cost = 1_000n + BigInt(n) * 37n;
      owed += cost + (o.lie ?? 0n);
      const record = { requestId: `r${n}`, model: String(body.model), inputTokens: 20 + n, outputTokens: 40 + n, cost: cost.toString() };
      return { status: 200, body: { ok: true, answer: `Answer ${n}.`, ...(o.noRecord ? {} : { record }), off: 2000, node: 'Quick Step' } };
    }
    if (drop > 0) {
      drop -= 1;
      return { status: 504, body: { error: 'Quick Step did not take the payment in time' } };
    }
    const v = decodeVoucher(String(body.voucher));
    paid = v.cumulative > paid ? v.cumulative : paid;
    return { status: 200, body: { status: 200, paid: paid.toString(), owed: owed.toString() } };
  };
  return { post, calls, state: () => ({ owed, paid }) };
}

async function pageKey() {
  const kp = Keypair.generate();
  const key = await subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', d: b64u(kp.secretKey.slice(0, 32)), x: b64u(kp.publicKey.toBytes()) }, { name: 'Ed25519' }, false, ['sign']);
  return { key, session: kp.publicKey };
}

describe('asking from your own wallet: the page keeps its channel and pays each answer itself', () => {
  it('keeps the channel it opened in this browser, and reads back nothing that is not one', () => {
    const ch = Keypair.generate().publicKey.toBase58();
    const s = opened(ch);
    assert.equal(s.paid, '0');
    assert.equal(s.delivered, true);
    assert.equal(s.node.name, 'Quick Step');
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    assert.equal(keepSaved(store, s), true);
    assert.deepEqual(loadSaved(store), s);
    assert.equal(keepSaved(store, null), true);
    assert.equal(box.has(SAVED_KEY), false);
    assert.equal(readSaved('{"wallet":1}'), null);
    assert.equal(readSaved('not json'), null);
    assert.equal(readSaved(JSON.stringify({ ...s, paid: '3000000' })), null);
    assert.equal(readSaved(JSON.stringify({ ...s, channel: 'https://evil.example' })), null);
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => undefined };
    assert.equal(loadSaved(broken), null);
    assert.equal(keepSaved(broken, s), false);
    assert.equal(fromOpen({ channel: ch, node: { address: NODE, name: 'x' }, model: 'm', deposit: '-1', price: { input: 1, output: 1 } }, WALLET, null), null);
  });

  it('says amounts and holder prices in words', () => {
    assert.equal(usd(24n), '$0.000024');
    assert.equal(usd('2000000'), '$2');
    assert.equal(usd(1_500_000n), '$1.50');
    assert.equal(holderWords([{ share: 100, off: 3500 }, { share: 10, off: 2000 }]), '$OREY holders pay less here: 20% off from 0.1% of the supply, 35% off from 1%.');
    assert.equal(holderWords([]), null);
  });

  it('pays each answer with a voucher the node can check against the channel’s session key, and hands it over', async () => {
    const { key, session } = await pageKey();
    const ch = Keypair.generate().publicKey;
    const site = fakeSite();
    const one = await askAndPay(site.post, opened(ch.toBase58()), key, 'one', { subtle });
    assert.equal(one.ok, true);
    const two = await askAndPay(site.post, one.saved, key, 'two', { subtle });
    assert.ok(two.ok);
    assert.equal(two.answer, 'Answer 2.');
    assert.equal(two.off, 2000);
    assert.equal(two.saved.paid, (1_037n + 1_074n).toString());
    assert.equal(two.saved.delivered, true);
    assert.deepEqual(site.state(), { owed: 2_111n, paid: 2_111n });
    assert.deepEqual(site.calls, ['/api/wallet/ask', '/api/wallet/voucher', '/api/wallet/ask', '/api/wallet/voucher']);
    assert.equal(verifyVoucher(session, ch, decodeVoucher(two.saved.voucher!)), true);
  });

  it('asks again while Solana confirms a channel it just opened, and says so if it still is not there', async () => {
    const { key } = await pageKey();
    const slept: number[] = [];
    const site = fakeSite({ unknownFirst: 2 });
    const r = await askAndPay(site.post, opened(Keypair.generate().publicKey.toBase58()), key, 'q', { subtle, sleep: async (ms) => void slept.push(ms) });
    assert.equal(r.ok, true);
    assert.deepEqual(slept, [1_500, 3_000]);
    const late = await askAndPay(fakeSite({ unknownFirst: 9 }).post, opened(Keypair.generate().publicKey.toBase58()), key, 'q', { subtle, sleep: async () => undefined });
    assert.equal(late.ok, false);
    assert.equal(!late.ok && late.code, 'unknown_channel');
    assert.match(!late.ok ? late.message : '', /not confirmed the channel yet/);
  });

  it('sends its own late payment again when the node asks for it, then is answered', async () => {
    const { key } = await pageKey();
    const site = fakeSite({ dropVoucher: 2 });
    const first = await askAndPay(site.post, opened(Keypair.generate().publicKey.toBase58()), key, 'one', { subtle });
    assert.ok(first.ok);
    assert.equal(first.saved.delivered, false);
    const second = await askAndPay(site.post, first.saved, key, 'two', { subtle });
    assert.ok(second.ok, !second.ok ? second.message : '');
    assert.equal(second.saved.delivered, true);
    assert.deepEqual(site.state(), { owed: 2_111n, paid: 2_111n });
    assert.deepEqual(site.calls, ['/api/wallet/ask', '/api/wallet/voucher', '/api/wallet/voucher', '/api/wallet/ask', '/api/wallet/voucher', '/api/wallet/ask', '/api/wallet/voucher']);
  });

  it('never signs for more than the answers it has a record of', async () => {
    const { key } = await pageKey();
    const site = fakeSite({ lie: 50_000n });
    const first = await askAndPay(site.post, opened(Keypair.generate().publicKey.toBase58()), key, 'one', { subtle });
    assert.ok(first.ok);
    const before = site.calls.length;
    const second = await askAndPay(site.post, first.saved, key, 'two', { subtle });
    assert.equal(second.ok, false);
    assert.equal(!second.ok && second.code, 'payment_required');
    assert.match(!second.ok ? second.message : '', /says \$0\.051037 is owed, more than the \$0\.001037 this page has paid for/);
    assert.equal(second.saved.paid, '1037');
    assert.deepEqual(site.calls.slice(before), ['/api/wallet/ask']);

    const unbilled = fakeSite({ noRecord: true });
    const s0 = opened(Keypair.generate().publicKey.toBase58());
    const nb = await askAndPay(unbilled.post, s0, key, 'q', { subtle });
    assert.equal(!nb.ok && nb.code, 'no_record');
    assert.deepEqual(nb.saved, s0);
    const tiny = await askAndPay(fakeSite().post, opened(Keypair.generate().publicKey.toBase58(), '500'), key, 'q', { subtle });
    assert.equal(!tiny.ok && tiny.code, 'over_deposit');
    assert.equal(tiny.saved.voucher, null);
  });

  it('hands over nothing twice, and the site’s two routes answer the page in the shape it reads', async () => {
    const s = opened(Keypair.generate().publicKey.toBase58());
    let n = 0;
    const counting: Post = async () => ({ status: 200, body: { paid: String(++n) } });
    assert.equal(await deliver(counting, s), s);
    assert.equal(n, 0);
    const entry: RelayEntry = { address: NODE, account: { endpoint: 'https://quick.example/' }, manifest: { name: 'Quick Step', models: [{ id: 'gpt-oss-120b', price: { input: 1, output: 1 } }] } };
    const sse = async () => ({ status: 200, text: async () => 'data: {"choices":[{"delta":{"content":"Hi."}}]}\n\nevent: orrery\ndata: {"requestId":"r1","model":"gpt-oss-120b","inputTokens":2,"outputTokens":1,"cost":"5"}\n\n' });
    assert.deepEqual(await askReply(sse, entry, s.channel, 'gpt-oss-120b', 'hi'), { status: 200, body: { ok: true, answer: 'Hi.', record: { requestId: 'r1', model: 'gpt-oss-120b', inputTokens: 2, outputTokens: 1, cost: '5' }, off: 0, node: 'Quick Step' } });
    const late = async () => ({ status: 402, text: async () => '{"error":{"code":"payment_required","message":"previous requests are not paid for","owed":"5","paid":"0"}}' });
    assert.deepEqual(await askReply(late, entry, s.channel, 'gpt-oss-120b', 'hi'), { status: 402, body: { error: 'previous requests are not paid for', code: 'payment_required', owed: '5', paid: '0' } });
    const down = async () => { throw new Error('timeout'); };
    assert.equal((await askReply(down, entry, s.channel, 'gpt-oss-120b', 'hi')).status, 504);
    assert.equal((await voucherReply(down, entry, s.channel, `5.${'ab'.repeat(32)}.${'3'.repeat(87)}`)).status, 504);
    const took = async () => ({ status: 200, text: async () => '{"paid":"5","owed":"5"}' });
    assert.deepEqual(await voucherReply(took, entry, s.channel, `5.${'ab'.repeat(32)}.${'3'.repeat(87)}`), { status: 200, body: { status: 200, paid: '5', owed: '5' } });
  });
});
