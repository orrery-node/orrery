import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { ANSWER_SHOWN_MAX, answerReply, PendingAsks, shownAnswer } from '../../web/src/lib/actionpay.ts';
import { newSessionKey } from '../../web/src/lib/walletpay.ts';
import type { Reply } from '../../web/src/lib/walletrelay.ts';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const addr = () => Keypair.generate().publicKey.toBase58();
const now = Date.parse('2026-12-11T14:00:00Z');
const SITE = 'https://orrerynode.com';

async function setup(o: { listed?: boolean } = {}) {
  const wallet = addr();
  const channel = addr();
  const nodeAddress = addr();
  const session = await newSessionKey(subtle);
  const asks = new PendingAsks();
  asks.put({
    wallet, channel, node: { address: nodeAddress, name: 'Quick Step' }, model: 'mistral-small-steps', price: { input: 100_000, output: 400_000 },
    holderTiers: [], deposit: '100000', question: 'What does a payment channel save you?', session, at: now,
  }, now);
  const entries = o.listed === false ? [] : [{ address: nodeAddress, account: { endpoint: 'http://quick' }, manifest: { name: 'Quick Step', models: [{ id: 'mistral-small-steps', price: { input: 100_000, output: 400_000 } }] } }];
  return { wallet, channel, asks, entries };
}

const billed = (answer: string, cost = '150'): Reply => ({ status: 200, body: { answer, record: { requestId: 'r1', model: 'mistral-small-steps', inputTokens: 12, outputTokens: 30, cost }, off: 0, node: 'Quick Step' } });

describe('the answer a blink brings back into the post', () => {
  it('asks once with the kept key, pays exactly what the node billed, and shows the answer with what comes back', async () => {
    const s = await setup();
    const asked: string[] = [];
    const vouchers: string[] = [];
    const r = await answerReply({
      channel: s.channel, account: s.wallet, asks: s.asks, entries: s.entries, site: SITE, graceSecs: 3_600, subtle, now,
      ask: async (_n, ch, model, prompt) => { asked.push(`${ch}|${model}|${prompt}`); return billed('A channel lets you pay per answer without a transaction each time.'); },
      voucher: async (_n, _ch, v) => { vouchers.push(v); return { status: 200, body: { paid: v.split('.')[0], owed: v.split('.')[0] } }; },
    });
    assert.equal(r.status, 200);
    assert.deepEqual(asked, [`${s.channel}|mistral-small-steps|What does a payment channel save you?`]);
    assert.equal(vouchers.length, 1);
    assert.match(vouchers[0], /^150\.[0-9a-f]{64}\.[1-9A-HJ-NP-Za-km-z]{80,90}$/);
    assert.deepEqual(r.body, {
      type: 'completed', icon: 'https://orrerynode.com/og.jpg', title: 'mistral-small-steps, answered by Quick Step', label: 'Answered',
      description: 'A channel lets you pay per answer without a transaction each time.\n\nQuick Step billed $0.00015 for this answer, paid from your channel. The other $0.09985 comes back to your wallet on its own about an hour after it was opened.',
    });
    const again = await answerReply({ channel: s.channel, account: s.wallet, asks: s.asks, entries: s.entries, site: SITE, graceSecs: 3_600, subtle, now, ask: async () => billed('x'), voucher: async () => ({ status: 200, body: {} }) });
    assert.equal(again.status, 404);
    assert.equal(again.body.message, 'The site holds no key for this channel now: its answer was already given, or ten minutes passed. Nothing more can be paid from it, and what is left comes back to your wallet on its own about an hour after it was opened.');
  });

  it('keeps asking while Solana confirms the channel, then answers', async () => {
    const s = await setup();
    const waits: number[] = [];
    let n = 0;
    const r = await answerReply({
      channel: s.channel, account: s.wallet, asks: s.asks, entries: s.entries, site: SITE, graceSecs: 3_600, subtle, now,
      sleep: async (ms) => { waits.push(ms); },
      ask: async () => (++n < 3 ? { status: 404, body: { code: 'unknown_channel', error: 'unknown channel' } } : billed('Yes.')),
      voucher: async (_n, _ch, v) => ({ status: 200, body: { paid: v.split('.')[0] } }),
    });
    assert.deepEqual(waits, [1_500, 3_000]);
    assert.equal(r.body.type, 'completed');
    assert.equal(String(r.body.description).startsWith('Yes.\n\nQuick Step billed $0.00015'), true);
  });

  it('says why there is no answer and that the whole deposit comes back, paying nothing', async () => {
    const s = await setup();
    let vouchers = 0;
    const r = await answerReply({
      channel: s.channel, account: s.wallet, asks: s.asks, entries: s.entries, site: SITE, graceSecs: 3_600, subtle, now,
      ask: async () => ({ status: 503, body: { error: 'Quick Step is busy.', code: 'busy' } }),
      voucher: async () => { vouchers++; return { status: 200, body: {} }; },
    });
    assert.equal(vouchers, 0);
    assert.deepEqual([r.body.title, r.body.description], ['No answer', 'Quick Step is busy. Nothing was paid, and all $0.10 comes back to your wallet on its own about an hour after it was opened.']);
  });

  it('hands the key only to the wallet that signed, and asks no node that has left the list', async () => {
    const s = await setup();
    const stranger = await answerReply({ channel: s.channel, account: addr(), asks: s.asks, entries: s.entries, site: SITE, graceSecs: 3_600, subtle, now, ask: async () => billed('x'), voucher: async () => ({ status: 200, body: {} }) });
    assert.equal(stranger.status, 404);
    assert.equal(s.asks.size, 1);
    const gone = await setup({ listed: false });
    let asked = 0;
    const r = await answerReply({ channel: gone.channel, account: gone.wallet, asks: gone.asks, entries: gone.entries, site: SITE, graceSecs: null, subtle, now, ask: async () => { asked++; return billed('x'); }, voucher: async () => ({ status: 200, body: {} }) });
    assert.equal(asked, 0);
    assert.deepEqual([r.body.title, r.body.description], ['No answer', 'Quick Step left the network list before it answered, so the site did not ask it and nothing was paid. All $0.10 comes back to your wallet on its own once the channel closes.']);
    assert.deepEqual((await answerReply({ channel: 'x', account: gone.wallet, asks: gone.asks, entries: [], site: SITE, graceSecs: null, subtle, now, ask: async () => billed('x'), voucher: async () => ({ status: 200, body: {} }) })).body, { message: 'A channel and a wallet address are needed.' });
  });

  it('when the node does not take the payment, tries once more and promises no more than what is sure to come back', async () => {
    const s = await setup();
    let tries = 0;
    const r = await answerReply({
      channel: s.channel, account: s.wallet, asks: s.asks, entries: s.entries, site: SITE, graceSecs: 3_600, subtle, now,
      ask: async () => billed('Short.'), voucher: async () => { tries++; return { status: 502, body: { paid: null } }; },
    });
    assert.equal(tries, 2);
    assert.equal(String(r.body.description).endsWith('Quick Step billed $0.00015 for this answer, paid from your channel. At least $0.09985 of the $0.10 comes back to your wallet on its own about an hour after it was opened.'), true);
  });

  it('shows a long answer up to the limit, cut at a word', () => {
    assert.equal(shownAnswer('  '), '(The model answered with no text.)');
    assert.equal(shownAnswer(' short '), 'short');
    const long = 'word '.repeat(600);
    const shown = shownAnswer(long);
    assert.ok(shown.length <= ANSWER_SHOWN_MAX + 1);
    assert.ok(shown.endsWith('word…'));
  });
});
