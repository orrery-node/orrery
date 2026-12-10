import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify as edVerify } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { CARD_A_MAX, CARD_PREFIX, CARD_Q_MAX, cardHolder, cardMoney, cardPaidLine, cardSignedLine, cardWhen, readCard, signCard, type AnswerCard } from '../../web/src/lib/card.ts';

const payer = Keypair.fromSeed(new Uint8Array(32).fill(7));
const other = Keypair.fromSeed(new Uint8Array(32).fill(9));
const base: AnswerCard = {
  q: 'How does a payment channel settle on Solana?',
  a: 'The router signs a running total for each answer. The provider redeems the latest one on chain.',
  model: 'gpt-oss-120b',
  gpu: 'Halo Compute',
  paid: '0.000120',
  off: 3500,
  at: 1_765_396_800,
  payer: payer.publicKey.toBase58(),
  node: other.publicKey.toBase58(),
  ch: Keypair.fromSeed(new Uint8Array(32).fill(3)).publicKey.toBase58(),
};
const b64u = (b: Buffer) => b.toString('base64url');

describe('every answer, a card', () => {
  it('carries the whole answer in its link, signed by the wallet that paid for it, and reads back the same', () => {
    const token = signCard(base, payer.secretKey);
    const r = readCard(token);
    assert.ok(r);
    assert.equal(r.signed, true);
    assert.deepEqual(r.card, base);
    assert.equal(cardSignedLine(r), `Signed by the wallet that paid for this answer, ${base.payer.slice(0, 4)}…${base.payer.slice(-4)}.`);
  });

  it('signs bytes that start with orrery/card/1, so the signature is no good for anything else', () => {
    const token = signCard(base, payer.secretKey);
    const [payload, sig] = token.split('.');
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b64u(Buffer.from(payer.publicKey.toBytes())) }, format: 'jwk' });
    assert.equal(edVerify(null, Buffer.from(CARD_PREFIX + payload), key, Buffer.from(sig, 'base64url')), true);
    assert.equal(edVerify(null, Buffer.from(payload), key, Buffer.from(sig, 'base64url')), false);
  });

  it('a card whose words were changed, or signed by another wallet than the one it names, says nothing on it is vouched for', () => {
    const token = signCard(base, payer.secretKey);
    const [, sig] = token.split('.');
    const changed = `${b64u(Buffer.from(JSON.stringify({ ...base, paid: '0.000001' })))}.${sig}`;
    const r = readCard(changed);
    assert.ok(r);
    assert.equal(r.signed, false);
    assert.equal(cardSignedLine(r), 'The signature on this card does not match the wallet it names; nothing on it is vouched for.');
    const byOther = signCard({ ...base, payer: other.publicKey.toBase58() }, other.secretKey);
    const swapped = `${b64u(Buffer.from(JSON.stringify(base)))}.${byOther.split('.')[1]}`;
    assert.equal(readCard(swapped)?.signed, false);
    assert.throws(() => signCard(base, other.secretKey), /signed by the wallet that paid for it/);
  });

  it('turns away a link that holds no card', () => {
    const token = signCard(base, payer.secretKey);
    for (const bad of ['', 'abc', `${token}.x`, `!!.${token.split('.')[1]}`, `${b64u(Buffer.from('not json'))}.${token.split('.')[1]}`, `${b64u(Buffer.from(JSON.stringify({ ...base, payer: 'nope' })))}.${token.split('.')[1]}`, `${b64u(Buffer.from(JSON.stringify({ q: 'only a question' })))}.${token.split('.')[1]}`, 'a'.repeat(5_000)]) {
      assert.equal(readCard(bad), null, bad.slice(0, 40));
    }
  });

  it('keeps a long question and answer to the card’s length, cut at a word, and the link short enough to post', () => {
    const long = signCard({ ...base, q: 'why '.repeat(120), a: 'because the GPU that answered was paid per answer, on chain, '.repeat(20) }, payer.secretKey);
    const r = readCard(long)!;
    assert.ok(r.card.q.length <= CARD_Q_MAX && r.card.q.endsWith('…') && !r.card.q.endsWith(' …'));
    assert.ok(r.card.a.length <= CARD_A_MAX && r.card.a.endsWith('…'));
    assert.equal(r.signed, true);
    assert.ok(long.length < 2_000, `${long.length} characters`);
  });

  it('says what was paid, to whom, when, and that a $OREY holder asked', () => {
    assert.equal(cardMoney('0.000120'), '$0.00012');
    assert.equal(cardMoney('0.500000'), '$0.50');
    assert.equal(cardPaidLine(base), '$0.00012 USDC paid to Halo Compute on Solana');
    assert.equal(cardHolder(3500, 'OREY'), 'Asked by a $OREY holder, at 35% off');
    assert.equal(cardHolder(0, 'OREY'), null);
    assert.equal(cardWhen(base.at), '2025-12-10 20:00 UTC');
  });
});
