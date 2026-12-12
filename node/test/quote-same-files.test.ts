import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderQuote, sameFilesLines, type QuoteRow } from '../src/quote.ts';

const ROOT_A = 'a'.repeat(8) + '0'.repeat(52) + 'beef';
const ROOT_B = 'b'.repeat(8) + '1'.repeat(52) + 'cafe';
const row = (name: string, full: bigint, root?: string): QuoteRow => ({
  name, address: name, input: 0, output: 0, cachedInput: null, full, cached: null, enclave: false,
  weights: root ? { source: 'huggingface.co/openai/gpt-oss-120b', license: 'apache-2.0', root } : null,
});

describe('orrery quote names the nodes that state the same files root', () => {
  it('says two nodes stating one root serve the very same weight files, and which is cheaper', () => {
    assert.deepEqual(sameFilesLines('gpt-oss-120b', [row('Vault Nine', 165n, ROOT_A), row('Ironbridge Compute', 173n, ROOT_A)]),
      ['Vault Nine and Ironbridge Compute state one files root for gpt-oss-120b (aaaaaaaa…beef), so they say they serve the very same weight files; Vault Nine is the cheaper of the two, $0.000165 a request.']);
  });

  it('names three or more in price order, the cheapest first, and leaves out a node stating another root or none', () => {
    const rows = [row('Kestrel', 100n), row('Vault Nine', 165n, ROOT_A), row('Lone', 170n, ROOT_B), row('Ironbridge Compute', 173n, ROOT_A), row('Northwind', 200n, ROOT_A)];
    assert.deepEqual(sameFilesLines('gpt-oss-120b', rows),
      ['Vault Nine, Ironbridge Compute and Northwind state one files root for gpt-oss-120b (aaaaaaaa…beef), so they say they serve the very same weight files; Vault Nine is the cheapest of the 3, $0.000165 a request.']);
  });

  it('says nothing when no two nodes state the same root', () => {
    assert.deepEqual(sameFilesLines('gpt-oss-120b', [row('Vault Nine', 165n, ROOT_A), row('Lone', 170n, ROOT_B), row('Kestrel', 100n)]), []);
    assert.deepEqual(sameFilesLines('gpt-oss-120b', [row('Kestrel', 100n), row('Other', 120n)]), []);
  });

  it('is the last part of a quote, after what the cheapest node states', () => {
    const text = renderQuote('gpt-oss-120b', 1000, 1000, 0, [row('Vault Nine', 165n, ROOT_A), row('Ironbridge Compute', 173n, ROOT_A)]);
    const lines = text.split('\n');
    assert.equal(lines[lines.length - 1], sameFilesLines('gpt-oss-120b', [row('Vault Nine', 165n, ROOT_A), row('Ironbridge Compute', 173n, ROOT_A)])[0]);
    assert.ok(lines[lines.length - 2].startsWith('Vault Nine states the original weights (huggingface.co/openai/gpt-oss-120b)'));
  });

  it('reaches /orrery/quote and the quote tool of orrery mcp, which read the router\'s quote text', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /renderQuote\(model, inTokens, outTokens, cachedShare, shown, saw, about\)/);
    const mcp = readFileSync(new URL('../src/mcp.ts', import.meta.url), 'utf8');
    assert.match(mcp, /\/orrery\/quote\?\$\{q\}/);
  });
});
