import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feeExample, notifyLine, payoutsFor } from '../src/provider/check.ts';

test('one payout is one transaction at the base fee, so a little SOL is said as a number of payouts', () => {
  assert.equal(payoutsFor(10_000_000), 2_000);
  assert.equal(payoutsFor(5_000), 1);
  assert.equal(payoutsFor(4_999), 0);
  assert.equal(payoutsFor(0), 0);
});

test('0.01 SOL is said as about 2,000 payouts, and with a wallet\u2019s USDC account still to open, as that and the payouts left', () => {
  assert.equal(feeExample(null), '0.01 SOL pays for about 2,000 payouts');
  assert.equal(feeExample(0), '0.01 SOL pays for about 2,000 payouts');
  assert.equal(feeExample(2_039_280), '0.01 SOL pays for that and about 1,600 payouts');
  assert.equal(feeExample(12_000_000), '0.01 SOL pays for that and about 0 payouts');
});

const webhook = 'https://hooks.example.com/services/T000/B000/s3cr3t-path';
const answering = (status: number) => (async (_url: string, init?: RequestInit) => { sent.push(String(init?.body)); return new Response(null, { status }); }) as typeof fetch;
const sent: string[] = [];

test('a webhook that takes the test notice passes, and the notice says what each payout will post', async () => {
  const l = await notifyLine(webhook, 'Kestrel', answering(204));
  assert.deepEqual(l, { ok: true, what: 'payout notices', detail: 'a test notice reached hooks.example.com (HTTP 204); each payout\'s arrival will be posted there' });
  const body = JSON.parse(sent[sent.length - 1]) as { text: string; content: string; payout: null };
  assert.equal(body.text, 'Kestrel: orrery provider check says hello. Each payout\'s arrival in your wallet, read back from the chain, will be posted here.');
  assert.equal(body.content, body.text);
  assert.equal(body.payout, null);
});

test('a webhook that refuses or cannot be reached fails, naming its host and never the secret path', async () => {
  const refused = await notifyLine(webhook, 'Kestrel', answering(404));
  assert.equal(refused.ok, false);
  assert.equal(refused.detail, 'hooks.example.com answered 404 to a test notice; check the webhook address');
  const gone = await notifyLine(webhook, 'Kestrel', (async () => { throw new Error('ECONNREFUSED'); }) as typeof fetch);
  assert.equal(gone.ok, false);
  assert.equal(gone.detail, 'hooks.example.com could not be reached; payouts are still in the log and the console');
  for (const l of [refused, gone]) assert.ok(!l.detail.includes('s3cr3t') && !l.detail.includes('/services/'));
});
