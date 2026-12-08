import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('longer answers for $OREY holders, on the list of models', () => {
  it('orrery models says where holders get more tokens out, what others get, and whether this wallet does', async () => {
    const { holderLongerModelsNote } = await import('../src/quote.ts');
    assert.equal(holderLongerModelsNote({ nodes: 1, up_to: 8_192, others: 2_048, open_to_you: 1 }), '  \u00b7 $OREY holders get up to 8,192 tokens out at 1 node (2,048 for others), your wallet gets them');
    assert.equal(holderLongerModelsNote({ nodes: 3, up_to: 16_384, others: 4_096, open_to_you: 0 }, '  \u00b7  '), '  \u00b7  $OREY holders get up to 16,384 tokens out at 3 nodes (4,096 for others), not your wallet yet');
    assert.equal(holderLongerModelsNote(undefined), '');
    assert.equal(holderLongerModelsNote({ nodes: 1, up_to: 2_048, others: 2_048, open_to_you: 1 }), '');
  });
});
