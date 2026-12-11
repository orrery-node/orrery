import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { answerReply, PendingAsks } from '../../web/src/lib/actionpay.ts';
import { newSessionKey } from '../../web/src/lib/walletpay.ts';
import type { Reply } from '../../web/src/lib/walletrelay.ts';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const addr = () => Keypair.generate().publicKey.toBase58();
const now = Date.parse('2026-12-11T17:30:00Z');
const META = 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct';
const SHA = '3b02c9c19444982878f5aac6985cffe9544aa5521a044e6ebb0c6f2b4ff2ced8';

async function card(weights: unknown) {
  const wallet = addr();
  const channel = addr();
  const nodeAddress = addr();
  const asks = new PendingAsks();
  asks.put({
    wallet, channel, node: { address: nodeAddress, name: 'Ironbridge Compute' }, model: 'llama-3.3-70b', price: { input: 100_000, output: 400_000 },
    holderTiers: [], deposit: '100000', question: 'Name one open model.', session: await newSessionKey(subtle), at: now,
  }, now);
  const entries = [{ address: nodeAddress, account: { endpoint: 'http://iron' }, manifest: { name: 'Ironbridge Compute', models: [
    { id: 'qwen3-32b', price: { input: 1, output: 1 }, weights: { source: 'huggingface.co/Qwen/Qwen3-32B' } },
    { id: 'llama-3.3-70b', price: { input: 100_000, output: 400_000 }, ...(weights === undefined ? {} : { weights }) },
  ] } }];
  const answered: Reply = { status: 200, body: { answer: 'Llama.', record: { requestId: 'r1', model: 'llama-3.3-70b', inputTokens: 9, outputTokens: 3, cost: '120' }, off: 0, node: 'Ironbridge Compute' } };
  const r = await answerReply({
    channel, account: wallet, asks, entries, site: 'https://orrerynode.com', graceSecs: 3_600, subtle, now,
    ask: async () => answered, voucher: async (_n, _ch, v) => ({ status: 200, body: { paid: v.split('.')[0] } }),
  });
  return String(r.body.description);
}

describe('the weights behind a blink answer', () => {
  it('says where the answering node states the weights come from, in the price page words, last in the card', async () => {
    const d = await card({ source: META, revision: '6f6073b', sha256: SHA, license: 'llama3.3' });
    assert.ok(d.startsWith('Llama.\n\nIronbridge Compute billed $0.00012 for this answer, paid from your channel. The other $0.09988 comes back to your wallet on its own about an hour after it was opened.'));
    assert.ok(d.endsWith(`\n\nIronbridge Compute states its weights for llama-3.3-70b: original: ${META} at 6f6073b, sha256 3b02c9c1…ced8, llama3.3 license.`), d);
  });

  it('names what a derived build comes from, with its files root', async () => {
    const d = await card({ source: 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq', derivedFrom: META, root: 'a'.repeat(60) + 'b9c1', license: 'llama3.3' });
    assert.ok(d.endsWith(`states its weights for llama-3.3-70b: derived from ${META}: huggingface.co/casperhansen/llama-3.3-70b-instruct-awq, files root aaaaaaaa…b9c1, llama3.3 license.`), d);
  });

  it('adds nothing when the node states nothing for that model, or what it states does not read as weights', async () => {
    for (const w of [undefined, null, {}, { source: '' }, 'original']) {
      const d = await card(w);
      assert.ok(d.endsWith('about an hour after it was opened.'), `${JSON.stringify(w)}: ${d}`);
      assert.equal(d.includes('states its weights'), false);
    }
  });
});
