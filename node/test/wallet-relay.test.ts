import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Blockhashes, isAddress, isVoucher, limiter, listed, pickNode, readAnswer, relayAsk, relayVoucher, type RelayEntry } from '../../web/src/lib/walletrelay.ts';

const entry = (address: string, name: string, models: RelayEntry['manifest'] extends infer M ? (M extends { models: infer X } ? X : never) : never, tiers?: { share: number; off: number }[]): RelayEntry => ({
  address, account: { endpoint: `https://${name.toLowerCase().replace(/ /g, '-')}.example/` }, manifest: { name, models, ...(tiers ? { holder: { tiers } } : {}) },
});
const A = '7UHevY47LgbJv9hz4iymecR8FURy27jX55KYb1sxytZS';
const B = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const C = 'So11111111111111111111111111111111111111112';
const entries: RelayEntry[] = [
  entry(A, 'Halo Compute', [{ id: 'gpt-oss-120b', price: { input: 40_000, output: 160_000 } }, { id: 'bge-m3', price: { input: 1, output: 0 }, kind: 'embeddings' }], [{ share: 10, off: 2000 }, { share: 100, off: 3500 }]),
  entry(B, 'Ironbridge', [{ id: 'gpt-oss-120b', price: { input: 37_500, output: 140_000 } }, { id: 'kimi-k2', price: { input: 500_000, output: 2_000_000 }, holdersFirstUntil: '2999-01-01T00:00:00Z' }], [{ share: 10, off: 1500 }]),
  { address: C, account: { endpoint: 'https://quiet.example' }, manifest: null },
];

describe('asking from any wallet: the site carries questions and payments, and only to listed nodes', () => {
  it('picks the node serving a chat model at the lowest listed price, and says what it takes off for holders', () => {
    const p = pickNode(entries, 'gpt-oss-120b');
    assert.deepEqual(p, { address: B, name: 'Ironbridge', endpoint: 'https://ironbridge.example', model: 'gpt-oss-120b', price: { input: 37_500, output: 140_000 }, holderTiers: [{ share: 10, off: 1500 }], holdersFirst: false });
    assert.equal(pickNode(entries, 'kimi-k2')?.holdersFirst, true);
    assert.equal(pickNode(entries, 'bge-m3'), null);
    assert.equal(pickNode(entries, 'no-such-model'), null);
    assert.deepEqual(pickNode([entries[0]], 'gpt-oss-120b')?.holderTiers, [{ share: 100, off: 3500 }, { share: 10, off: 2000 }]);
  });

  it('relays only to a node on the list, never to an address it does not know', () => {
    assert.equal(listed(entries, B)?.manifest?.name, 'Ironbridge');
    assert.equal(listed(entries, C), null);
    assert.equal(listed(entries, '11111111111111111111111111111111'), null);
    assert.equal(isAddress(B), true);
    assert.equal(isAddress('https://evil.example'), false);
    assert.equal(isAddress(42), false);
    assert.equal(isVoucher(`120.${'ab'.repeat(32)}.${'3'.repeat(87)}`), true);
    assert.equal(isVoucher(`120.${'ab'.repeat(32)}`), false);
    assert.equal(isVoucher(`-1.${'ab'.repeat(32)}.${'3'.repeat(87)}`), false);
  });

  it('reads a streamed answer whole: the words, frames of several chunks, and what the node bills', () => {
    const sse = [
      'data: {"choices":[{"delta":{"role":"assistant"}}]}',
      'data: {"choices":[{"delta":{"content":"Paid "}}]}',
      'data: [{"choices":[{"delta":{"content":"per "}}]},{"choices":[{"delta":{"content":"answer."}}]}]',
      'event: orrery\ndata: {"requestId":"r1","model":"gpt-oss-120b","inputTokens":12,"outputTokens":5,"cost":"8","owed":"8","off":3500}',
      'data: [DONE]',
      '',
    ].join('\n\n');
    assert.deepEqual(readAnswer(sse), { answer: 'Paid per answer.', record: { requestId: 'r1', model: 'gpt-oss-120b', inputTokens: 12, outputTokens: 5, cost: '8' }, off: 3500 });
    assert.deepEqual(readAnswer('data: {"choices":[{"delta":{"content":"no bill"}}]}\n\n'), { answer: 'no bill', record: null, off: 0 });
    assert.equal(readAnswer('event: orrery\ndata: {"requestId":"r","model":"m","inputTokens":1,"outputTokens":1,"cost":"-5"}\n\n').record, null);
  });

  it('reads a blockhash at most once every 20 seconds however many wallets open channels, and tries again after a failed read', async () => {
    let reads = 0;
    let failNext = false;
    const h = new Blockhashes(async () => {
      reads += 1;
      if (failNext) {
        failNext = false;
        throw new Error('rpc down');
      }
      return `hash-${reads}`;
    });
    assert.deepEqual(await Promise.all([h.get(0), h.get(5), h.get(19_999)]), ['hash-1', 'hash-1', 'hash-1']);
    assert.equal(reads, 1);
    failNext = true;
    await assert.rejects(h.get(20_000), /rpc down/);
    assert.equal(await h.get(20_001), 'hash-3');
    assert.equal(reads, 3);
  });

  it('carries a question with the page’s channel and a payment as the page signed it, and passes on what the node said', async () => {
    const sent: { url: string; headers: Record<string, string>; body: string }[] = [];
    const ok = async (url: string, init: { headers: Record<string, string>; body: string }) => {
      sent.push({ url, headers: init.headers, body: init.body });
      return url.endsWith('/orrery/voucher')
        ? { status: 200, text: async () => '{"paid":"8","owed":"8"}' }
        : { status: 200, text: async () => 'data: {"choices":[{"delta":{"content":"Yes."}}]}\n\nevent: orrery\ndata: {"requestId":"r9","model":"gpt-oss-120b","inputTokens":3,"outputTokens":1,"cost":"8","owed":"8"}\n\ndata: [DONE]\n\n' };
    };
    const r = await relayAsk(ok, 'https://ironbridge.example/', B, 'gpt-oss-120b', 'Is it paid per answer?');
    assert.deepEqual(r, { ok: true, answer: 'Yes.', record: { requestId: 'r9', model: 'gpt-oss-120b', inputTokens: 3, outputTokens: 1, cost: '8' }, off: 0 });
    assert.equal(sent[0].url, 'https://ironbridge.example/v1/chat/completions');
    assert.equal(sent[0].headers['x-orrery-channel'], B);
    assert.deepEqual(JSON.parse(sent[0].body), { model: 'gpt-oss-120b', max_tokens: 600, stream: true, messages: [{ role: 'user', content: 'Is it paid per answer?' }] });
    const v = `8.${'ab'.repeat(32)}.${'3'.repeat(87)}`;
    assert.deepEqual(await relayVoucher(ok, 'https://ironbridge.example', B, v), { status: 200, paid: '8', owed: '8' });
    assert.deepEqual(JSON.parse(sent[1].body), { channel: B, voucher: v });
    assert.equal(sent[1].url, 'https://ironbridge.example/orrery/voucher');

    const unpaid = async () => ({ status: 402, text: async () => '{"error":{"code":"payment_required","message":"previous requests are not paid for","owed":"16","paid":"8"}}' });
    assert.deepEqual(await relayAsk(unpaid, 'https://x.example', B, 'gpt-oss-120b', 'q'), { ok: false, status: 402, code: 'payment_required', message: 'previous requests are not paid for', owed: '16', paid: '8' });
    const unbilled = async () => ({ status: 200, text: async () => 'data: {"choices":[{"delta":{"content":"free?"}}]}\n\n' });
    assert.equal((await relayAsk(unbilled, 'https://x.example', B, 'gpt-oss-120b', 'q') as { code: string }).code, 'no_record');
  });

  it('lets a few requests a window through from one address, then turns the rest away until the window moves on', () => {
    const allow = limiter(2, 1_000);
    assert.deepEqual([allow('a', 0), allow('a', 10), allow('a', 20), allow('b', 20), allow('a', 1_001)], [true, true, false, true, true]);
  });
});
