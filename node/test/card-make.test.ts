import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARD_A_MAX, CARD_Q_MAX, makeCard, type AnswerCard } from '../src/card.ts';

const card = (c: Partial<AnswerCard>): AnswerCard => ({ q: 'What is 2+2?', a: 'Four.', model: 'qwen3-32b', gpu: 'H100', paid: '0.000120', off: 0, at: 1_797_000_000_000, payer: 'PayerKey111', ...c });

test('a card keeps its question and answer whole when short, with spacing folded, and names its node and channel only when given', () => {
  const c = makeCard(card({ q: '  What   is\n2+2? ', node: 'Kestrel', ch: '7oLJE1' }));
  assert.equal(c.q, 'What is 2+2?');
  assert.equal(c.a, 'Four.');
  assert.equal(c.node, 'Kestrel');
  assert.equal(c.ch, '7oLJE1');
  assert.ok(!('node' in makeCard(card({}))) && !('ch' in makeCard(card({}))));
});

test('a long question and answer are cut at a word, within the card\u2019s limits, ending in an ellipsis', () => {
  const c = makeCard(card({ q: 'word '.repeat(100), a: 'answer '.repeat(200) }));
  assert.ok(c.q.length <= CARD_Q_MAX && c.q.endsWith('word\u2026'));
  assert.ok(c.a.length <= CARD_A_MAX && c.a.endsWith('answer\u2026'));
});

test('what a card says it paid must be a dollar amount to at most six places, or it says nothing was paid', () => {
  assert.equal(makeCard(card({ paid: '0.000120' })).paid, '0.000120');
  assert.equal(makeCard(card({ paid: '12.5' })).paid, '12.5');
  for (const paid of ['1', '0.0000001', '-0.10', '1e-3', '$0.10', '0.10 USDC']) assert.equal(makeCard(card({ paid })).paid, '0.000000');
});

test('the holder share a card shows is a whole number of basis points from 0 to 10,000, and long names are cut', () => {
  assert.deepEqual([-5, 2_000.9, 99_999, Number.NaN].map((off) => makeCard(card({ off })).off), [0, 2_000, 10_000, 0]);
  assert.equal(makeCard(card({ at: 1_797_000_000_000.7 })).at, 1_797_000_000_000);
  assert.equal(makeCard(card({ model: 'm'.repeat(120), gpu: 'g'.repeat(120) })).model.length, 80);
  assert.equal(makeCard(card({ gpu: 'g'.repeat(120) })).gpu.length, 80);
});
