import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { askDeposit, askTxReply, BLINK_MAX_TOKENS, forAnyWallet, PendingAsks, type PendingAsk } from '../../web/src/lib/actionpay.ts';
import { ins, pda } from '../src/chain/program.ts';
import { costOf, estimateInputTokens } from '../src/pricing.ts';

const addr = () => Keypair.generate().publicKey.toBase58();
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
type M = { id: string; price: { input: number; output: number }; holdersOnly?: true; holdersFirstUntil?: string; kind?: string };
const node = (address: string, name: string, models: M[]) => ({ address, account: { endpoint: `http://${name}` }, manifest: { name, models } });
const now = Date.parse('2026-12-11T13:00:00Z');

describe('the transaction behind the ask card', () => {
  it('sizes the deposit to the most this question can cost, counted the way the node counts it, and never under the program minimum', () => {
    const price = { input: 885_000, output: 1_185_000 };
    const question = 'What is the capital of Mongolia, and how cold does it get in January?';
    const body = { model: 'deepseek-v3', max_tokens: BLINK_MAX_TOKENS, stream: true, messages: [{ role: 'user', content: question }] };
    const atNode = costOf(price, estimateInputTokens(body), BLINK_MAX_TOKENS);
    assert.ok(atNode > 0n);
    assert.equal(askDeposit(price, question, 0n), atNode);
    assert.equal(askDeposit(price, question, 10_000n), atNode > 10_000n ? atNode : 10_000n);
    assert.equal(askDeposit(price, question, 50_000n), 50_000n);
  });

  it('opens the channel and starts closing it in one transaction the wallet pays for, and says where to post once it lands', () => {
    const wallet = addr();
    const session = addr();
    const cheap = addr();
    const dear = addr();
    const held = addr();
    const entries = [
      node(dear, 'Long Haul', [{ id: 'deepseek-v3', price: { input: 900_000, output: 1_200_000 } }]),
      node(cheap, 'Orrery Seed', [{ id: 'deepseek-v3', price: { input: 885_000, output: 1_185_000 } }]),
      node(held, 'Beacon Lanes', [{ id: 'deepseek-v3', price: { input: 100_000, output: 100_000 }, holdersFirstUntil: '2026-12-12T00:00:00Z' }]),
    ];
    const question = 'Explain a payment channel in two sentences.';
    const r = askTxReply({ wallet, model: 'deepseek-v3', question, entries, blockhash: Keypair.generate().publicKey.toBase58(), minDeposit: 10_000n, graceSecs: 3_600, mint: USDC, session, id: 42n, now });
    assert.equal(r.reply.status, 200);
    assert.ok(r.open);
    assert.equal(r.open.node.address, cheap, 'the cheapest node serving the model to any wallet; the one keeping it for holders right now is left out');
    const deposit = askDeposit({ input: 885_000, output: 1_185_000 }, question, 10_000n);
    assert.equal(r.open.deposit, deposit);
    const channel = pda.channel(new PublicKey(wallet), new PublicKey(cheap), 42n).toBase58();
    assert.equal(r.open.channel, channel);
    const tx = Transaction.from(Buffer.from(String(r.reply.body.transaction), 'base64'));
    assert.equal(tx.feePayer?.toBase58(), wallet);
    assert.equal(tx.instructions.length, 2);
    const open = ins.openChannel(new PublicKey(wallet), new PublicKey(cheap), new PublicKey(USDC), 42n, deposit, new PublicKey(session));
    const close = ins.requestClose(new PublicKey(wallet), new PublicKey(channel));
    assert.deepEqual(Buffer.from(tx.instructions[0].data), Buffer.from(open.data));
    assert.deepEqual(tx.instructions[0].keys.map((k) => k.pubkey.toBase58()), open.keys.map((k) => k.pubkey.toBase58()));
    assert.deepEqual(Buffer.from(tx.instructions[1].data), Buffer.from(close.data));
    assert.deepEqual(tx.instructions[1].keys.map((k) => k.pubkey.toBase58()), close.keys.map((k) => k.pubkey.toBase58()));
    assert.ok(tx.signatures.every((s) => s.signature === null), 'the site signs nothing; the wallet signs and sends');
    assert.equal(r.reply.body.type, 'transaction');
    assert.deepEqual(r.reply.body.links, { next: { type: 'post', href: `/api/actions/ask/answer?channel=${channel}` } });
    const usd = `$0.${deposit.toString().padStart(6, '0').replace(/0+$/, '')}`;
    assert.equal(r.reply.body.message, `Opens a payment channel to Orrery Seed with ${usd} and starts closing it, in one signature. Orrery Seed is paid only what it bills for this answer, and the rest comes back to your wallet on its own about an hour later.`);
  });

  it('says why when it cannot: no wallet, no question, too long, no Solana, no node for any wallet, a deposit past the page limit', () => {
    const base = { wallet: addr(), model: 'qwen3-235b', question: 'hi', entries: [node(addr(), 'Seed', [{ id: 'qwen3-235b', price: { input: 100_000, output: 400_000 } }])], blockhash: addr(), minDeposit: 10_000n, graceSecs: 3_600, mint: USDC, session: addr(), id: 1n, now };
    const m = (o: Partial<Parameters<typeof askTxReply>[0]>) => { const r = askTxReply({ ...base, ...o }); return [r.reply.status, r.reply.body.message, r.open]; };
    assert.deepEqual(m({ wallet: 'nope' }), [400, 'A wallet address is needed.', null]);
    assert.deepEqual(m({ question: '   ' }), [400, 'Type a question first.', null]);
    assert.deepEqual(m({ question: 'x'.repeat(2_001) }), [400, 'A question is at most 2,000 characters.', null]);
    assert.deepEqual(m({ blockhash: null }), [503, 'The site cannot reach Solana right now. Try again in a moment.', null]);
    assert.deepEqual(m({ minDeposit: null }), [503, 'The site cannot reach Solana right now. Try again in a moment.', null]);
    assert.deepEqual(m({ entries: [node(addr(), 'Held', [{ id: 'qwen3-235b', price: { input: 1, output: 1 }, holdersOnly: true }])] }), [404, 'No node on the network serves qwen3-235b to any wallet right now.', null]);
    assert.deepEqual(m({ entries: [node(addr(), 'Pricey', [{ id: 'qwen3-235b', price: { input: 1_000_000_000, output: 9_000_000_000 } }])] }), [400, 'This question could cost more than $5 at Pricey. Ask a shorter one.', null]);
    assert.equal(askTxReply({ ...base, graceSecs: null }).reply.body.message?.toString().endsWith('the rest comes back to your wallet on its own once the channel closes.'), true);
  });

  it('keeps a node list entry whole except the models kept for holders', () => {
    const a = addr();
    const out = forAnyWallet([node(a, 'A', [
      { id: 'open', price: { input: 1, output: 1 } },
      { id: 'kept', price: { input: 1, output: 1 }, holdersOnly: true },
      { id: 'first-now', price: { input: 1, output: 1 }, holdersFirstUntil: '2026-12-12T00:00:00Z' },
      { id: 'first-over', price: { input: 1, output: 1 }, holdersFirstUntil: '2026-12-10T00:00:00Z' },
    ]), { address: addr(), account: { endpoint: 'http://b' }, manifest: null }], now);
    assert.deepEqual(out[0].manifest?.models.map((m) => m.id), ['open', 'first-over']);
    assert.equal(out[0].manifest?.name, 'A');
    assert.equal(out[1].manifest, null);
  });
});

describe('the asks waiting for a signature', () => {
  const ask = (channel: string, wallet: string, at: number): PendingAsk => ({
    wallet, channel, node: { address: 'n', name: 'N' }, model: 'm', price: { input: 1, output: 1 }, holderTiers: [], deposit: '10000', question: 'q',
    session: { privateKey: {} as CryptoKey, address: 's' }, at,
  });

  it('hands an ask over once, only to the wallet that signed for it, and not after ten minutes', () => {
    const p = new PendingAsks();
    p.put(ask('c1', 'w1', now), now);
    assert.equal(p.take('c1', 'w2', now + 1_000), null);
    assert.equal(p.take('c1', 'w1', now + 1_000)?.channel, 'c1');
    assert.equal(p.take('c1', 'w1', now + 2_000), null);
    p.put(ask('c2', 'w1', now), now);
    assert.equal(p.take('c2', 'w1', now + 10 * 60_000 + 1), null);
    assert.equal(p.size, 0);
  });

  it('drops what is past its ten minutes, and the oldest first when it is full', () => {
    const p = new PendingAsks(10 * 60_000, 3);
    p.put(ask('old', 'w', now - 11 * 60_000), now - 11 * 60_000);
    p.put(ask('a', 'w', now), now);
    assert.equal(p.size, 1);
    p.put(ask('b', 'w', now), now);
    p.put(ask('c', 'w', now), now);
    p.put(ask('d', 'w', now), now);
    assert.equal(p.size, 3);
    assert.equal(p.take('a', 'w', now), null);
    assert.equal(p.take('d', 'w', now)?.channel, 'd');
  });
});
