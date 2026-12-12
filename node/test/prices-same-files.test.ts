import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quote, sameFilesLines as quoteSameFiles } from '../src/quote.ts';
import type { ProviderEntry } from '../src/router/registry.ts';
import { listingsOf, requestCost, type Entry } from '../../web/src/lib/listings.ts';
import { sameFilesLines, statedRoot } from '../../web/src/lib/weights.ts';

const ROOT_A = '1db62946' + '0'.repeat(52) + '3262';
const ROOT_B = 'b'.repeat(8) + '1'.repeat(52) + 'cafe';
const stated = (root?: string) => ({ source: 'huggingface.co/openai/gpt-oss-120b', license: 'apache-2.0', ...(root ? { root } : {}) });
const entry = (name: string, input: number, output: number, root?: string, other = false): Entry => ({
  address: name.replace(/\W/g, '').padEnd(32, '1').slice(0, 32), tee: null,
  manifest: { name, models: [{ id: 'gpt-oss-120b', context: 131_072, price: { input, output }, ...(root || other ? { weights: stated(root) } : {}) }] },
});

// The page's rows for a request, cheapest first, the way the calculator builds them.
const pageLines = (entries: Entry[], inTok: number, outTok: number) =>
  sameFilesLines('gpt-oss-120b', listingsOf(entries).filter((l) => l.model === 'gpt-oss-120b').map((l) => ({ provider: l.provider, root: l.root, one: requestCost(l, inTok, outTok, 0) })).sort((a, b) => a.one - b.one));
const quoteLines = (entries: Entry[], inTok: number, outTok: number) => quoteSameFiles('gpt-oss-120b', quote(entries as unknown as ProviderEntry[], 'gpt-oss-120b', inTok, outTok, 0));

describe('the price page names the nodes that state the same files root', () => {
  it('says what orrery quote says about the same nodes, word for word and to the millionth of a dollar', () => {
    const two = [entry('Ironbridge Compute', 60_000, 240_000, ROOT_A), entry('Vault Nine', 50_000, 80_000, ROOT_A), entry('Kestrel', 10_000, 20_000)];
    assert.deepEqual(pageLines(two, 2000, 500), quoteLines(two, 2000, 500));
    assert.deepEqual(pageLines(two, 2000, 500), ['Vault Nine and Ironbridge Compute state one files root for gpt-oss-120b (1db62946…3262), so they say they serve the very same weight files; Vault Nine is the cheaper of the two, $0.000140 a request.']);
    const three = [...two, entry('Northwind', 70_000, 300_000, ROOT_A), entry('Lone', 1_000, 1_000, ROOT_B)];
    assert.deepEqual(pageLines(three, 12_000, 800), quoteLines(three, 12_000, 800));
    assert.match(pageLines(three, 12_000, 800)[0], /^Vault Nine, Ironbridge Compute and Northwind state one files root .* Vault Nine is the cheapest of the 3, \$0\.000664 a request\.$/);
  });

  it('says nothing when no two nodes state the same root, or a node states weights without a root', () => {
    assert.deepEqual(pageLines([entry('Vault Nine', 50_000, 80_000, ROOT_A), entry('Lone', 1_000, 1_000, ROOT_B), entry('Kestrel', 10_000, 20_000)], 2000, 500), []);
    assert.deepEqual(pageLines([entry('Vault Nine', 50_000, 80_000, undefined, true), entry('Ironbridge Compute', 60_000, 240_000, undefined, true)], 2000, 500), []);
  });

  it('reads the root from what the node states, and nothing from a statement without a source', () => {
    assert.equal(statedRoot(stated(ROOT_A)), ROOT_A);
    for (const w of [undefined, null, stated(), { root: ROOT_A }, { source: '', root: ROOT_A }, { source: 'x', root: '' }, { source: 'x', root: 7 }]) assert.equal(statedRoot(w), null);
    const [l] = listingsOf([entry('Vault Nine', 50_000, 80_000, ROOT_A)]);
    assert.equal(l.root, ROOT_A);
    assert.equal(l.weights?.build, 'original');
    assert.equal(listingsOf([entry('Kestrel', 10_000, 20_000)])[0].root, null);
  });

  it('is built from the price lists the page already reads, and shown under the weights line for every node but yours', () => {
    const prices = readFileSync(new URL('../../web/src/lib/prices.ts', import.meta.url), 'utf8');
    assert.match(prices, /listings: listingsOf\(registry\.usable\(\)\)/);
    const calc = readFileSync(new URL('../../web/src/components/PriceCalc.tsx', import.meta.url), 'utf8');
    assert.match(calc, /sameFilesLines\(model, rows\.filter\(\(r\) => r\.l\.address !== 'you'\)\.map\(\(r\) => \(\{ provider: r\.l\.provider, root: r\.l\.root \?\? null, one: r\.one \}\)\)\)/);
    assert.match(calc, /\{same\.map\(\(line\) => \(\n\s+<p key=\{line\} className="pc__weights pc__same">\{line\}<\/p>/);
  });
});
