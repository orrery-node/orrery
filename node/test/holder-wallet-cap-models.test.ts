import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('a model at nodes that take more requests a minute from $OREY holders, before an agent asks', () => {
  it('orrery models and the models tool of orrery mcp say how many, where, and whether this wallet can', async () => {
    const { holderWalletCapModelsNote } = await import('../src/quote.ts');
    assert.equal(holderWalletCapModelsNote({ nodes: 1, up_to: 5, others: 2, open_to_you: 1 }), '  \u00b7 $OREY holders can send up to 5 requests a minute at 1 node (2 for others), your wallet can');
    assert.equal(holderWalletCapModelsNote({ nodes: 3, up_to: 1_200, others: 60, open_to_you: 0 }, '  \u00b7  '), '  \u00b7  $OREY holders can send up to 1,200 requests a minute at 3 nodes (60 for others), not your wallet yet');
    assert.equal(holderWalletCapModelsNote({ nodes: 1, up_to: 2, others: 2, open_to_you: 1 }), '');
    assert.equal(holderWalletCapModelsNote(undefined), '');
  });
});
