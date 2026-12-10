import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { handle } from '../src/mcp.ts';
import * as node from '../src/card.ts';
import * as site from '../../web/src/lib/card.ts';

const payer = Keypair.fromSeed(new Uint8Array(32).fill(11));
const base = {
  q: 'What does a router pay a node for one answer?',
  a: 'The tokens it used, at the prices the node listed on Solana, through a payment channel.',
  model: 'gpt-oss-120b',
  gpu: 'Halo Compute',
  paid: '0.000084',
  off: 2500,
  at: 1_765_400_000,
  payer: payer.publicKey.toBase58(),
  node: Keypair.fromSeed(new Uint8Array(32).fill(12)).publicKey.toBase58(),
  ch: Keypair.fromSeed(new Uint8Array(32).fill(13)).publicKey.toBase58(),
};

type Reply = { ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> };
const reply = (body: unknown, headers: Record<string, string> = {}): Reply => ({ ok: true, status: 200, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null }, json: async () => body });
const answer = { choices: [{ message: { content: 'Paid per answer.' }, finish_reason: 'stop' }] };
const ask = async (args: Record<string, unknown>, headers: Record<string, string>) => {
  const sent: Record<string, string>[] = [];
  const fetchFn = async (_url: string, init?: { headers?: Record<string, string> }) => {
    sent.push(init?.headers ?? {});
    return reply(answer, headers);
  };
  const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'gpt-oss-120b', prompt: 'q', ...args } } }, 'http://r', fetchFn as never, '0')) as { result: { content: { text: string }[] } };
  return { text: out.result.content[0].text, sent: sent.at(-1) ?? {} };
};

describe('every answer, a card, from your own router', () => {
  it('signs cards the site reads, and reads cards the site signs: one format in both places', () => {
    assert.equal(node.CARD_PREFIX, site.CARD_PREFIX);
    assert.deepEqual([node.CARD_Q_MAX, node.CARD_A_MAX, node.CARD_TOKEN_MAX], [site.CARD_Q_MAX, site.CARD_A_MAX, site.CARD_TOKEN_MAX]);
    const fromRouter = node.signCard(base, payer.secretKey);
    assert.equal(fromRouter, site.signCard(base, payer.secretKey));
    assert.deepEqual(site.readCard(fromRouter), { card: base, signed: true });
    const long = { ...base, q: 'how '.repeat(90), a: 'a node is paid for the answer it gave, on Solana, '.repeat(15) };
    assert.equal(node.signCard(long, payer.secretKey), site.signCard(long, payer.secretKey));
    assert.deepEqual(node.readCard(site.signCard(long, payer.secretKey)), site.readCard(node.signCard(long, payer.secretKey)));
    assert.equal(node.clip('x '.repeat(300), 50), site.clip('x '.repeat(300), 50));
    assert.equal(node.cardUrl(fromRouter), `https://orrerynode.com/a/${fromRouter}`);
  });

  it('takes the question from the last thing the user asked', () => {
    assert.equal(node.askedText([{ role: 'system', content: 's' }, { role: 'user', content: 'first' }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'second' }]), 'second');
    assert.equal(node.askedText([{ role: 'user', content: [{ type: 'text', text: 'look at' }, { type: 'image_url', image_url: { url: 'x' } }, { type: 'text', text: 'this' }] }]), 'look at this');
    assert.equal(node.askedText([{ role: 'assistant', content: 'only an answer' }]), '');
    assert.equal(node.askedText(undefined), '');
  });

  it('orrery mcp asks for a card only when told to, and gives its link or says why there is none', async () => {
    const token = node.signCard(base, payer.secretKey);
    const plain = await ask({}, { 'x-orrery-card': token });
    assert.equal(plain.sent['x-orrery-card'], undefined);
    assert.doesNotMatch(plain.text, /card/);

    const carded = await ask({ card: true }, { 'x-orrery-card': token });
    assert.equal(carded.sent['x-orrery-card'], '1');
    assert.ok(carded.text.endsWith(`\n— this answer as a card, signed by the wallet that paid for it: https://orrerynode.com/a/${token}`), carded.text);

    assert.ok((await ask({ card: true }, { 'x-orrery-card-none': 'no-wallet' })).text.endsWith('\n— no card: this router has no wallet of its own to sign one'));
    assert.ok((await ask({ card: true }, { 'x-orrery-card-none': 'no-text' })).text.endsWith('\n— no card: a card holds a written question and answer'));
    assert.ok((await ask({ card: true }, {})).text.endsWith('\n— no card: the router did not make one (an older router?)'));
    assert.equal(node.cardLine(null, 'streamed'), '\n— no card: the answer was streamed, and a card comes with an answer sent whole');
  });
});
