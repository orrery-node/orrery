import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the list of models says where $OREY holders can send longer prompts', () => {
  it('says up to how many tokens in, at how many nodes, what others get and whether this wallet can, and nothing for a model without', async () => {
    const { holderContextModelsNote } = await import('../src/quote.ts');
    assert.equal(holderContextModelsNote({ nodes: 1, up_to: 4_096, others: 1_024, open_to_you: 1 }), '  \u00b7 $OREY holders can send prompts of up to 4,096 tokens at 1 node (1,024 for others), your wallet can');
    assert.equal(holderContextModelsNote({ nodes: 3, up_to: 131_072, others: 32_768, open_to_you: 0 }, ' | '), ' | $OREY holders can send prompts of up to 131,072 tokens at 3 nodes (32,768 for others), not your wallet yet');
    assert.equal(holderContextModelsNote(undefined), '');
    assert.equal(holderContextModelsNote({ nodes: 1, up_to: 1_024, others: 1_024, open_to_you: 1 }), '');
  });
});
