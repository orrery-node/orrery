import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weightsQuoteLines, type QuoteRow } from '../src/quote.ts';
import type { Weights } from '../src/manifest.ts';

const ORIGINAL: Weights = { source: 'hf:meta-llama/Llama-3.1-8B-Instruct' };
const QUANT: Weights = { source: 'hf:someone/llama-q4', derivedFrom: 'hf:meta-llama/Llama-3.1-8B-Instruct' };
const r = (name: string, full: bigint, weights: Weights | null): QuoteRow => ({ name, address: name, input: 0, output: 0, cachedInput: null, full, cached: null, enclave: false, weights });

test('a free cheapest node gives no ratio, rather than a price “Infinity×” or “NaN×” the cheapest', () => {
  const lines = weightsQuoteLines('llama', [r('Free Node', 0n, null), r('Iron', 2_500n, ORIGINAL)]);
  assert.deepEqual(lines, ['Free Node states no weights for llama.', `with :open or :original: Iron states the original weights (${ORIGINAL.source}), $0.002500 a request.`]);
  assert.ok(!lines.join(' ').includes('×'));
});

test('where only derived builds are stated, :open is priced and nothing claims an :original', () => {
  assert.deepEqual(weightsQuoteLines('llama', [r('Vault', 1_000n, QUANT), r('Kestrel', 2_000n, null)]), [`Vault states a build derived from ${QUANT.derivedFrom} (${QUANT.source}), so :open costs the same.`]);
  assert.deepEqual(weightsQuoteLines('llama', [r('Kestrel', 1_000n, null), r('Vault', 2_000n, QUANT)]), [
    'Kestrel states no weights for llama.',
    `with :open: Vault states a build derived from ${QUANT.derivedFrom} (${QUANT.source}), $0.002000 a request (2.0× the cheapest).`,
  ]);
});
