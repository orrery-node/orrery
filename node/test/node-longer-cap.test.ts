import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the node console marks an answer it let a $OREY holder run past the tokens out everyone else gets', () => {
  it('says how many tokens went out and what others get, and nothing for an answer within the usual limit', async () => {
    const { nodeLongerCap } = await import('../src/provider/console.ts');
    assert.equal(nodeLongerCap({ outputTokens: 3000, longerThan: 2048 }), ' <span class=go>3,000 tokens out for a holder, 2,048 for others</span>');
    assert.equal(nodeLongerCap({ outputTokens: 2048, longerThan: 2048 }), '');
    assert.equal(nodeLongerCap({ outputTokens: 500 }), '');
  });
});
