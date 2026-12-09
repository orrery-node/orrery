import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the router console marks a node that takes longer prompts from $OREY holders', () => {
  it('says up to how many tokens in on each model, what others send, and whether this wallet can, and nothing for a node without', async () => {
    const { holderRoomCap } = await import('../src/router/console.ts');
    const models = [{ model: 'qwen3-roomy', upTo: 4_096, others: 1_024 }];
    assert.equal(holderRoomCap({ holderRoom: { models, youGetIt: true } }), ' <span class=cap>longer prompts for $OREY holders: up to 4,096 tokens in on qwen3-roomy (1,024 for others), your wallet can send them</span>');
    assert.equal(holderRoomCap({ holderRoom: { models: [...models, { model: 'llama-long', upTo: 131_072, others: 32_768 }], youGetIt: false } }), ' <span class=cap>longer prompts for $OREY holders: up to 4,096 tokens in on qwen3-roomy (1,024 for others), up to 131,072 tokens in on llama-long (32,768 for others), not your wallet yet</span>');
    assert.equal(holderRoomCap({}), '');
    assert.equal(holderRoomCap({ holderRoom: { models: [], youGetIt: true } }), '');
  });
});
