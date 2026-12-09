import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the node console says the node takes longer prompts from $OREY holders', () => {
  it('says up to how many tokens in on each model and what others send, before longer answers, and nothing without', async () => {
    const { nodeOffersSentence } = await import('../src/provider/console.ts');
    const tiers = [{ share: 10, off: 2_000 }];
    assert.equal(nodeOffersSentence({ tiers, room: [{ model: 'qwen3-roomy', upTo: 4_096, others: 1_024 }] }), '\u221220% with 0.1% of $OREY\u2019s supply; prompts of up to 4,096 tokens in on qwen3-roomy (1,024 for others)');
    assert.ok(nodeOffersSentence({ tiers, room: [{ model: 'qwen3-roomy', upTo: 4_096, others: 1_024 }, { model: 'llama-long', upTo: 131_072, others: 32_768 }], longer: [{ model: 'qwen3-long', upTo: 8_192, others: 2_048 }] })
      .endsWith('; prompts of up to 4,096 tokens in on qwen3-roomy (1,024 for others), prompts of up to 131,072 tokens in on llama-long (32,768 for others); up to 8,192 tokens out on qwen3-long (2,048 for others)'));
    assert.ok(!nodeOffersSentence({ tiers, room: [] }).includes('prompts'));
    assert.ok(!nodeOffersSentence({ tiers }).includes('prompts'));
  });
});
