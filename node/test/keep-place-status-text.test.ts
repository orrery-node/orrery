import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepPlaceStatusText } from '../src/mcp.ts';

test('the status tool’s keep-your-place line is said only on a router that asks for it, and says when it cannot help yet', () => {
  assert.equal(keepPlaceStatusText(null), '');
  assert.equal(keepPlaceStatusText({ keepPlace: false, holderPriceModels: ['qwen3-8b'] }), '');
  assert.equal(keepPlaceStatusText({ keepPlace: true }), 'keep your place: every request asks for its place, but nodes keep places for wallets at their $OREY holder price and no node gives this wallet one yet');
  assert.equal(keepPlaceStatusText({ keepPlace: true, holderPriceModels: ['qwen3-8b', 'llama', 'bge-m3'] }), "keep your place: every request asks a busy node to hold this wallet's slot for its next step; nodes keep places for wallets at their $OREY holder price, which this wallet gets on qwen3-8b, llama and bge-m3");
  assert.match(keepPlaceStatusText({ keepPlace: true, holderPriceModels: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }), /gets on a, b, c, d, e and 2 more$/);
});
