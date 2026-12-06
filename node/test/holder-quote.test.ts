import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as policy from '../src/router/policy.ts';

const p = policy as unknown as { holderPriceQuoteLine?: (model: string, ticker: string, got: { name: string; off: number; full: bigint; paid: bigint }[], offered: { name: string; share: number; off: number }[]) => string };

describe('a quote asked without :holder, on what this wallet\u2019s $OREY does for the model', () => {
  it('puts the holder price beside the list price at each node that gives it, cheapest first', () => {
    assert.equal(typeof p.holderPriceQuoteLine, 'function', 'policy.ts has the quote\u2019s holder price line');
    assert.equal(p.holderPriceQuoteLine!('gemma-3-27b', 'OREY', [{ name: 'Halo Compute', off: 3500, full: 640n, paid: 416n }], [{ name: 'Halo Compute', share: 10, off: 2000 }]),
      'at your $OREY holder price: Halo Compute \u221235%, $0.000416 instead of $0.000640');
    assert.equal(p.holderPriceQuoteLine!('gemma-3-27b', 'OREY', [{ name: 'A', off: 2000, full: 1000n, paid: 800n }, { name: 'B', off: 3500, full: 1000n, paid: 650n }], []),
      'at your $OREY holder price: B \u221235%, $0.000650 instead of $0.001000; A \u221220%, $0.000800 instead of $0.001000');
  });

  it('names the smallest share of the supply that gets one when the wallet has none, and nothing when no node lists one', () => {
    assert.equal(p.holderPriceQuoteLine!('gemma-3-27b', 'OREY', [], [{ name: 'Lantern', share: 50, off: 3000 }, { name: 'Halo Compute', share: 10, off: 2000 }]),
      'no $OREY holder price for this wallet on gemma-3-27b yet: Halo Compute takes \u221220% from 0.1% of the supply');
    assert.equal(p.holderPriceQuoteLine!('llama-3.3-70b', 'OREY', [], []), '');
  });
});

describe('orrery quote answered by the router running on this computer', () => {
  it('says where the prices came from, and that nothing was read from the chain', async () => {
    const q = (await import('../src/quote.ts')) as unknown as { routerQuoteNote?: (at: string) => string };
    assert.equal(typeof q.routerQuoteNote, 'function', 'quote.ts says a quote came from the running router');
    assert.equal(q.routerQuoteNote!('http://127.0.0.1:7171'), 'asked the router running at http://127.0.0.1:7171: its price lists, with nothing read from the chain (--chain reads them instead)');
  });
});

describe('orrery models answered by the router running on this computer', () => {
  it('marks a model where this wallet gets its $OREY holder price, at how many nodes and the most it takes off', async () => {
    const q = (await import('../src/quote.ts')) as unknown as { holderPriceModelsNote?: (h?: { nodes: number; best_off: number }) => string };
    assert.equal(typeof q.holderPriceModelsNote, 'function', 'quote.ts marks a model with a holder price');
    assert.equal(q.holderPriceModelsNote!({ nodes: 1, best_off: 3500 }), '  \u00b7 your $OREY holder price at 1 node, \u221235%');
    assert.equal(q.holderPriceModelsNote!({ nodes: 3, best_off: 2000 }), '  \u00b7 your $OREY holder price at 3 nodes, up to \u221220%');
    assert.equal(q.holderPriceModelsNote!(undefined), '');
    assert.equal(q.holderPriceModelsNote!({ nodes: 0, best_off: 0 }), '');
  });
});

describe('orrery providers answered by the router running on this computer', () => {
  it('marks a node where this wallet gets its $OREY holder price, and says where it asked', async () => {
    const q = (await import('../src/quote.ts')) as unknown as { holderPriceProviderNote?: (off?: number) => string; routerProvidersNote?: (at: string) => string };
    assert.equal(typeof q.holderPriceProviderNote, 'function', 'quote.ts marks a node with a holder price');
    assert.equal(q.holderPriceProviderNote!(3500), 'your $OREY holder price here: \u221235%  ');
    assert.equal(q.holderPriceProviderNote!(0), '');
    assert.equal(q.holderPriceProviderNote!(undefined), '');
    assert.equal(typeof q.routerProvidersNote, 'function', 'quote.ts says the list came from the running router');
    assert.equal(q.routerProvidersNote!('http://127.0.0.1:7171'), 'asked the router running at http://127.0.0.1:7171: its record of every node, with nothing read from the chain and no node asked (--chain reads the chain and asks each node instead)');
  });
});
