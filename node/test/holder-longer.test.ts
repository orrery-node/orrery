import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkManifest } from '../src/manifest.ts';

const listing = (o: Record<string, unknown>, holder = true) => ({ v: 1, name: 'Long Bench', models: [{ id: 'qwen3-long', context: 32_768, maxOutput: 2_048, price: { input: 90_000, output: 360_000 }, ...o }], ...(holder ? { holder: { tiers: [{ share: 100, off: 3_500 }] } } : {}) });

describe('longer answers for $OREY holders', () => {
  it('a wallet that gets the holder price may ask for up to holderMaxOutput tokens out; everyone else up to maxOutput', async () => {
    const { outCap } = await import('../src/manifest.ts');
    const offer = { maxOutput: 2_048, holderMaxOutput: 8_192 };
    assert.equal(outCap(offer, 3_500), 8_192);
    assert.equal(outCap(offer, 0), 2_048);
    assert.equal(outCap({ maxOutput: 2_048 }, 3_500), 2_048);
  });

  it('a listing gives holders more tokens out than everyone else, or none, and only with holder tiers', () => {
    assert.doesNotThrow(() => checkManifest(listing({ holderMaxOutput: 8_192 })));
    assert.throws(() => checkManifest(listing({ holderMaxOutput: 2_048 })), /holderMaxOutput for qwen3-long/);
    assert.throws(() => checkManifest(listing({ holderMaxOutput: 8_192 }, false)), /needs holder tiers/);
  });

  it('the node console and orrery provider status say what the node gives holders, longer answers included', async () => {
    const { nodeOffersSentence } = await import('../src/provider/console.ts');
    assert.equal(nodeOffersSentence({ tiers: [{ share: 100, off: 3_500 }], longer: [{ model: 'qwen3-long', upTo: 8_192, others: 2_048 }] }),
      '\u221235% with 1% of $OREY\u2019s supply; up to 8,192 tokens out on qwen3-long (2,048 for others)');
  });

  it('the router console marks the node, and whether this wallet gets them', async () => {
    const { holderLongerCap } = await import('../src/router/console.ts');
    const models = [{ model: 'qwen3-long', upTo: 8_192, others: 2_048 }];
    assert.equal(holderLongerCap({ holderLonger: { models, youGetIt: true } }), ' <span class=cap>longer answers for $OREY holders: up to 8,192 tokens out on qwen3-long (2,048 for others), your wallet gets them</span>');
    assert.equal(holderLongerCap({ holderLonger: { models, youGetIt: false } }), ' <span class=cap>longer answers for $OREY holders: up to 8,192 tokens out on qwen3-long (2,048 for others), not your wallet yet</span>');
    assert.equal(holderLongerCap({}), '');
  });
});
