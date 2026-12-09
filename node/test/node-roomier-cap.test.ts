import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the node console marks an answer where the node took a $OREY holder\'s prompt past the context others get', () => {
  it('says the tokens in and what others can send, and nothing for a prompt inside the context or without the mark', async () => {
    const { nodeRoomierCap } = await import('../src/provider/console.ts');
    assert.equal(nodeRoomierCap({ inputTokens: 2_601, roomierThan: 1_024 }), ' <span class=go>2,601 tokens in for a holder, 1,024 for others</span>');
    assert.equal(nodeRoomierCap({ inputTokens: 1_024, roomierThan: 1_024 }), '');
    assert.equal(nodeRoomierCap({ inputTokens: 5_000 }), '');
  });
});
