import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Keypair } from '@solana/web3.js';
import { decodeVoucher, verifyVoucher } from '../src/chain/voucher.ts';
import { signerOf } from '../src/keys.ts';
import { encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type SealedBox } from '../src/seal.ts';
import { askAndPay, deliver, fromOpen, holderWords, keepSaved, loadSaved, readSaved, SAVED_KEY, usd, type Post, type Saved } from '../../web/src/lib/walletflow.ts';
import { askReply, carrySealed, voucherReply, type RelayEntry } from '../../web/src/lib/walletrelay.ts';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');
const nodeKey = Keypair.generate();
const NODE = nodeKey.publicKey.toBase58();
const wire = { ...newEnclaveKey(), mlkem: mlkemKey() };
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const wireKeys = { node: hex(nodeKey.publicKey.toBytes()), key: hex(wire.publicKey), sig: hex(signerOf(nodeKey)(wireMessage(wire.publicKey))), mlkem: wire.mlkem.ek.toString('base64'), mlkemSig: hex(signerOf(nodeKey)(mlkemMessage(wire.publicKey, wire.mlkem.ek))) };
const WALLET = Keypair.generate().publicKey.toBase58();

const opened = (channel: string, deposit = '2000000') => fromOpen(
  { channel, node: { address: NODE, name: 'Quick Step' }, model: 'gpt-oss-120b', deposit, price: { input: 40_000, output: 160_000 }, holderTiers: [{ share: 100, off: 3500 }, { share: 10, off: 2000 }], transaction: 'AAAA' },
  WALLET, '5sig', 1_700_000_000_000,
)!;

/** A node behind the site's routes, as the page sees it: it hands out the key a question is sealed with, opens the question, answers in boxes, bills each answer, takes payments, and turns
 * a request away with 402 while the previous answer is unpaid, as a real node does. */
function fakeSite(o: { unknownFirst?: number; dropVoucher?: number; lie?: bigint; noRecord?: boolean; noKey?: boolean; otherBox?: boolean } = {}) {
  const calls: string[] = [], bodies: string[] = [], opens: string[] = [];
  let owed = 0n;
  let paid = 0n;
  let n = 0;
  let unknown = o.unknownFirst ?? 0;
  let drop = o.dropVoucher ?? 0;
  const post: Post = async (path, body) => {
    calls.push(path);
    bodies.push(JSON.stringify(body));
    if (path === '/api/wallet/key') return o.noKey ? { status: 503, body: {} } : { status: 200, body: { to: { address: NODE, name: 'Quick Step', model: String(body.model), outside: true, context: null, ...wireKeys } } };
    if (path === '/api/wallet/ask') {
      if (unknown > 0) {
        unknown -= 1;
        return { status: 404, body: { error: 'channel not found on chain', code: 'unknown_channel' } };
      }
      if (owed > paid) return { status: 402, body: { error: 'previous requests are not paid for', code: 'payment_required', owed: owed.toString(), paid: paid.toString() } };
      const box = openRequest(o.otherBox ? { ...newEnclaveKey(), mlkem: mlkemKey() } : wire, body.sealed as SealedBox), sealed = JSON.parse(box.plaintext.toString()) as { model: string; messages: { content: string }[] };
      opens.push(sealed.messages[0]!.content);
      const frame = (v: unknown) => `data: ${encrypt(box.key, padFrame(JSON.stringify(v))).toString('base64')}\n\n`;
      n += 1;
      const cost = 1_000n + BigInt(n) * 37n;
      owed += cost + (o.lie ?? 0n);
      const record = { requestId: `r${n}`, model: sealed.model, inputTokens: 20 + n, outputTokens: 40 + n, cost: cost.toString() };
      const frames = [frame({ choices: [{ delta: { content: 'Answer ' } }] }), frame({ choices: [{ delta: { content: `${n}.` } }] }), ...(o.noRecord ? [] : [`event: orrery\n${frame({ ...record, off: 2000 })}`]), 'data: [DONE]\n\n'].join('');
      bodies.push(frames);
      return { status: 200, body: { frames, node: 'Quick Step' } };
    }
    if (drop > 0) {
      drop -= 1;
      return { status: 504, body: { error: 'Quick Step did not take the payment in time' } };
    }
    const v = decodeVoucher(String(body.voucher));
    paid = v.cumulative > paid ? v.cumulative : paid;
    return { status: 200, body: { status: 200, paid: paid.toString(), owed: owed.toString() } };
  };
  return { post, calls, bodies, opens, state: () => ({ owed, paid }) };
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
    assert.equal(one.ok, true, !one.ok ? one.message : '');
    const two = await askAndPay(site.post, one.saved, key, 'two', { subtle });
    assert.ok(two.ok);
    assert.equal(two.answer, 'Answer 2.');
    assert.equal(two.off, 2000);
    assert.equal(two.saved.paid, (1_037n + 1_074n).toString());
    assert.equal(two.saved.delivered, true);
    assert.deepEqual(site.state(), { owed: 2_111n, paid: 2_111n });
    assert.deepEqual(site.calls, ['/api/wallet/key', '/api/wallet/ask', '/api/wallet/voucher', '/api/wallet/key', '/api/wallet/ask', '/api/wallet/voucher']);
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
    assert.deepEqual(site.calls, ['/api/wallet/key', '/api/wallet/ask', '/api/wallet/voucher', '/api/wallet/voucher', '/api/wallet/key', '/api/wallet/ask', '/api/wallet/voucher', '/api/wallet/key', '/api/wallet/ask', '/api/wallet/voucher']);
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
    assert.deepEqual(site.calls.slice(before), ['/api/wallet/key', '/api/wallet/ask']);

    const unbilled = fakeSite({ noRecord: true });
    const s0 = opened(Keypair.generate().publicKey.toBase58());
    const nb = await askAndPay(unbilled.post, s0, key, 'q', { subtle });
    assert.equal(!nb.ok && nb.code, 'no_record');
    assert.deepEqual(nb.saved, s0);
    const tiny = await askAndPay(fakeSite().post, opened(Keypair.generate().publicKey.toBase58(), '500'), key, 'q', { subtle });
    assert.equal(!tiny.ok && tiny.code, 'over_deposit');
    assert.equal(tiny.saved.voucher, null);
  });

  it('seals the question in the page to the node the channel pays, and the site carries boxes both ways', async () => {
    const { key } = await pageKey();
    const site = fakeSite(), question = 'Should I tell my sister about the lighthouse?';
    const r = await askAndPay(site.post, opened(Keypair.generate().publicKey.toBase58()), key, question, { subtle });
    assert.ok(r.ok, !r.ok ? r.message : '');
    assert.deepEqual(site.opens, [question]);
    assert.equal(r.answer, 'Answer 1.');
    const seen = site.bodies.join('\n');
    for (const word of ['sister', 'lighthouse', 'Answer', 'inputTokens', 'requestId']) assert.equal(seen.includes(word), false, word);
    const sizes = await Promise.all(['a', 'b'.repeat(900)].map(async (q) => {
      const s = fakeSite();
      await askAndPay(s.post, opened(Keypair.generate().publicKey.toBase58()), key, q, { subtle });
      return s.bodies.find((b) => b.includes('"sealed"'))!.length;
    }));
    assert.ok(Math.abs(sizes[0]! - sizes[1]!) < 8, `a short question and a long one leave boxes of one size: ${sizes}`);
  });

  it('sends nothing when the node gives no key to seal with, or when the question holds a wallet’s words', async () => {
    const { key } = await pageKey();
    const keyless = fakeSite({ noKey: true });
    const none = await askAndPay(keyless.post, opened(Keypair.generate().publicKey.toBase58()), key, 'A word about lighthouses', { subtle });
    assert.match(!none.ok ? none.message : '', /gave no key to seal your question with, so nothing was sent/);
    assert.deepEqual(keyless.calls, ['/api/wallet/key']);
    assert.equal(keyless.bodies.join('').includes('lighthouses'), false);
    const words = fakeSite();
    const stopped = await askAndPay(words.post, opened(Keypair.generate().publicKey.toBase58()), key, `${'abandon '.repeat(11)}about`, { subtle });
    assert.equal(stopped.ok, false);
    assert.deepEqual(words.calls, []);
  });

  it('carries a sealed question on the page’s channel as it came, and hands the node’s boxes back unopened', async () => {
    const entry: RelayEntry = { address: NODE, account: { endpoint: 'https://quick.example/' }, manifest: { name: 'Quick Step', models: [] } };
    const sent: { url: string; init: RequestInit }[] = [];
    const node = async (url: string, init?: RequestInit) => { sent.push({ url, init: init! }); return { status: 200, text: async () => 'data: BOX\n\ndata: [DONE]\n\n' }; };
    assert.deepEqual(await carrySealed(node as never, entry, 'Chan', { epk: 'ab', kem: 'cd', box: 'ef' }), { status: 200, body: { frames: 'data: BOX\n\ndata: [DONE]\n\n', node: 'Quick Step' } });
    assert.equal(sent[0]!.url, 'https://quick.example/v1/chat/completions');
    assert.equal((sent[0]!.init.headers as Record<string, string>)['x-orrery-channel'], 'Chan');
    assert.deepEqual(JSON.parse(String(sent[0]!.init.body)), { wire: 1, epk: 'ab', kem: 'cd', box: 'ef' });
    const unpaid = async () => ({ status: 402, text: async () => '{"error":{"code":"payment_required","message":"previous requests are not paid for","owed":"5","paid":"0"}}' });
    assert.deepEqual(await carrySealed(unpaid as never, entry, 'Chan', { epk: 'ab', box: 'ef' }), { status: 402, body: { error: 'previous requests are not paid for', code: 'payment_required', owed: '5', paid: '0' } });
    const down = async () => { throw new Error('timeout'); };
    assert.equal((await carrySealed(down as never, entry, 'Chan', { epk: 'ab', box: 'ef' })).status, 504);
    const route = readFileSync(new URL('../../web/src/app/api/wallet/ask/route.ts', import.meta.url), 'utf8');
    assert.ok(route.includes('readSealed(') && route.includes('That question was not sealed'), 'the route takes boxes and turns plain words away');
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
