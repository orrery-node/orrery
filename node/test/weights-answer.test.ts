import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseWeightsHeader, weightsHeader, type Weights } from '../src/manifest.ts';
import { handle } from '../src/mcp.ts';

const META = 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct';
const SHA = '3b02c9c19444982878f5aac6985cffe9544aa5521a044e6ebb0c6f2b4ff2ced8';
const ROOT = 'e6c16381'.repeat(7) + '0000a563';

describe('the weights on every answer', () => {
  it('go into one header and come back out the same', () => {
    const original: Weights = { source: META, revision: '6f6073b', sha256: SHA, license: 'llama3.3' };
    assert.equal(weightsHeader(original), `source=${META}; revision=6f6073b; sha256=${SHA}; license=llama3.3`);
    assert.deepEqual(parseWeightsHeader(weightsHeader(original)), original);
    const derived: Weights = { source: 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq', license: 'Apache 2.0; see NOTICE 100%', derivedFrom: META, root: ROOT };
    assert.equal(weightsHeader(derived), `source=huggingface.co/casperhansen/llama-3.3-70b-instruct-awq; license=Apache 2.0%3B see NOTICE 100%25; derivedFrom=${META}; root=${ROOT}`);
    assert.deepEqual(parseWeightsHeader(weightsHeader(derived)), derived);
    const odd: Weights = { source: 'example.org/a;b%3Bc' };
    assert.deepEqual(parseWeightsHeader(weightsHeader(odd)), odd);
  });

  it('is not sent for a model whose node states nothing readable, and not read from a header that says what a price list could not', () => {
    for (const w of [undefined, null, {} as Weights, { source: '' }, { source: META, sha256: 'abc' }]) assert.equal(weightsHeader(w as Weights | undefined), null, JSON.stringify(w));
    for (const h of [null, undefined, '', 'source=', `revision=6f6073b`, `source=${META}; source=${META}`, `source=${META}; color=blue`, `=x; source=${META}`, `source=${META}; sha256=nothex`]) {
      assert.equal(parseWeightsHeader(h), null, String(h));
    }
  });
});

describe('orrery mcp puts the weights under the answer', () => {
  const asked = (weights?: string) => handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'llama-3.3-70b', prompt: 'hi' } } }, 'http://r', async () => ({
    ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Hello.' } }] }),
    headers: { get: (n: string) => ({ 'x-orrery-provider': '76UdbaSy69', 'x-orrery-cost': '0.000020', 'x-orrery-wire': '1', 'x-orrery-payment': 'inside', ...(weights === undefined ? {} : { 'x-orrery-weights': weights }) } as Record<string, string>)[n.toLowerCase()] ?? null },
  }), '0') as Promise<{ result: { content: { text: string }[] } }>;

  it('in the words the price page uses, right after how the request traveled', async () => {
    const out = (await asked(`source=${META}; revision=6f6073b; sha256=${SHA}; root=${ROOT}; license=llama3.3`)).result.content[0].text;
    assert.match(out, /\n— traveled sealed to the node’s own key, payment inside the seal\n— weights: original: huggingface\.co\/meta-llama\/Llama-3\.3-70B-Instruct at 6f6073b, sha256 3b02c9c1…ced8, files root e6c16381…a563, llama3\.3 license, as the node states them on its price list/);
    const derived = (await asked(`source=huggingface.co/casperhansen/llama-3.3-70b-instruct-awq; derivedFrom=${META}`)).result.content[0].text;
    assert.match(derived, /\n— weights: derived from huggingface\.co\/meta-llama\/Llama-3\.3-70B-Instruct: huggingface\.co\/casperhansen\/llama-3\.3-70b-instruct-awq, as the node states them on its price list/);
  });

  it('says nothing about weights when the answer carries none, or a header it cannot read', async () => {
    for (const h of [undefined, '', 'revision=6f6073b']) {
      const out = (await asked(h)).result.content[0].text;
      assert.equal(out.includes('— weights:'), false, `${h}: ${out}`);
      assert.match(out, /^Hello\.\n\n— answered by /);
    }
  });
});
