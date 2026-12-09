import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkManifest } from '../src/manifest.ts';

const listing = (o: Record<string, unknown>, holder = true) => ({ v: 1, name: 'Long Bench', models: [{ id: 'qwen3-roomy', context: 1_024, maxOutput: 256, price: { input: 90_000, output: 360_000 }, ...o }], ...(holder ? { holder: { tiers: [{ share: 100, off: 3_500 }] } } : {}) });

describe('longer prompts for $OREY holders', () => {
  it('a wallet that gets the holder price may send up to holderContext tokens in, everyone else up to context; a listing gives holders more or none, only with holder tiers', async () => {
    const { inCap } = await import('../src/manifest.ts');
    assert.equal(inCap({ context: 1_024, holderContext: 4_096 }, 3_500), 4_096);
    assert.equal(inCap({ context: 1_024, holderContext: 4_096 }, 0), 1_024);
    assert.equal(inCap({ context: 1_024 }, 3_500), 1_024);
    assert.doesNotThrow(() => checkManifest(listing({ holderContext: 4_096 })));
    assert.throws(() => checkManifest(listing({ holderContext: 1_024 })), /holderContext for qwen3-roomy/);
    assert.throws(() => checkManifest(listing({ holderContext: 4_096 }, false)), /longer prompts for holders, which needs holder tiers/);
  });

  it('the node refuses a prompt clearly past what this wallet gets, saying what holders can send, and measures nothing on a model without holderContext', async () => {
    const { holderContextRefusal } = await import('../src/manifest.ts');
    const offer = { context: 1_024, holderContext: 4_096 };
    assert.equal(holderContextRefusal(offer, 0, 2_000, 'OREY'),
      "This model's maximum context length is 1024 tokens. However, your messages resulted in at least 2000 tokens. Please reduce the length of the messages. A wallet that gets the $OREY holder price can send up to 4,096 tokens to this model at this node.");
    assert.equal(holderContextRefusal(offer, 3_500, 2_000, 'OREY'), null);
    assert.equal(holderContextRefusal(offer, 3_500, 5_000, 'OREY'),
      "This model's maximum context length is 4096 tokens. However, your messages resulted in at least 5000 tokens. Please reduce the length of the messages.");
    assert.equal(holderContextRefusal(offer, 0, 1_024, 'OREY'), null);
    assert.equal(holderContextRefusal({ context: 1_024 }, 0, 9_000, 'OREY'), null);
  });
});
