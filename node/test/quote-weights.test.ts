import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { quote, renderQuote } from '../src/quote.ts';

const ORIGINAL = { source: 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct', revision: '6f6073b', license: 'llama3.3' };
const QUANT = { source: 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq', derivedFrom: 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct' };

const entry = (name: string, address: string, input: number, weights?: unknown) =>
  ({ address, manifest: { name, models: [{ id: 'llama', price: { input, output: input * 2 }, ...(weights ? { weights } : {}) }] }, tee: null }) as never;
const tail = (rows: ReturnType<typeof quote>) => renderQuote('llama', 2000, 500, 0.8, rows).split('\n').slice(rows.length + 3);

describe('orrery quote says what weights the nodes state', () => {
  it('a quote where no node states weights reads as it did, and each row carries the statement or null', () => {
    const rows = quote([entry('Kestrel', 'k', 120_000), entry('Iron', 'i', 200_000)], 'llama', 2000, 500, 0.8);
    assert.deepEqual(rows.map((r) => r.weights), [null, null]);
    assert.match(renderQuote('llama', 2000, 500, 0.8, rows).split('\n').at(-1)!, /^cheapest: Kestrel/);
  });

  it('when the cheapest node states none, prices :open and :original at the cheapest node that states them', () => {
    const rows = quote([entry('Kestrel', 'k', 120_000), entry('Iron', 'i', 200_000, ORIGINAL), entry('Vault', 'v', 250_000, QUANT)], 'llama', 2000, 500, 0.8);
    assert.deepEqual(rows[1].weights, ORIGINAL);
    assert.deepEqual(tail(rows).map((l) => l.replace(/\$[\d.]+ a request/, '$X a request')), [
      'Kestrel states no weights for llama.',
      `with :open or :original: Iron states the original weights (${ORIGINAL.source}), $X a request (1.7× the cheapest).`,
    ]);
    const ironAlone = /cheapest: Iron, (\$[\d.]+) a request/.exec(renderQuote('llama', 2000, 500, 0.8, [rows[1]]))?.[1];
    assert.ok(ironAlone && tail(rows)[1].includes(`, ${ironAlone} a request`), `the price is Iron's own: ${ironAlone}`);
    const cheapQuant = quote([entry('Kestrel', 'k', 120_000), entry('Vault', 'v', 150_000, QUANT), entry('Iron', 'i', 200_000, ORIGINAL)], 'llama', 2000, 500, 0.8);
    assert.deepEqual(tail(cheapQuant).map((l) => l.replace(/\$[\d.]+ a request/, '$X a request')), [
      'Kestrel states no weights for llama.',
      `with :open: Vault states a build derived from ${QUANT.derivedFrom} (${QUANT.source}), $X a request (1.3× the cheapest).`,
      `with :original: Iron states the original weights (${ORIGINAL.source}), $X a request (1.7× the cheapest).`,
    ]);
  });

  it('when the cheapest node states a derived build, :open costs the same and :original is priced; when it states the original, both cost the same', () => {
    const derived = quote([entry('Vault', 'v', 120_000, QUANT), entry('Iron', 'i', 240_000, ORIGINAL)], 'llama', 2000, 500, 0.8);
    assert.deepEqual(tail(derived).map((l) => l.replace(/\$[\d.]+ a request/, '$X a request')), [
      `Vault states a build derived from ${QUANT.derivedFrom} (${QUANT.source}), so :open costs the same.`,
      `with :original: Iron states the original weights (${ORIGINAL.source}), $X a request (2.0× the cheapest).`,
    ]);
    const original = quote([entry('Iron', 'i', 120_000, ORIGINAL), entry('Kestrel', 'k', 200_000)], 'llama', 2000, 500, 0.8);
    assert.deepEqual(tail(original), [`Iron states the original weights (${ORIGINAL.source}), so :open and :original cost the same.`]);
  });

  it('a statement that does not hold together is left out, as routers read it', () => {
    const rows = quote([entry('Kestrel', 'k', 120_000, { source: 'x' }), entry('Iron', 'i', 200_000, { source: ORIGINAL.source, colour: 'red' })], 'llama', 2000, 500, 0.8);
    assert.deepEqual(rows.map((r) => r.weights), [null, null]);
    assert.deepEqual(tail(rows), []);
  });
});
