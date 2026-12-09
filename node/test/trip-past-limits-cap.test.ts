import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the router console marks a request that went past what other wallets get at its node, for holding $OREY', () => {
  it('says the tokens in or out and what others get, both when both, and nothing inside the usual limits', async () => {
    const { tripPastLimitsCap } = await import('../src/router/console.ts');
    assert.equal(tripPastLimitsCap({ inputTokens: 2_608, outputTokens: 16, roomierThan: 1_024 }), ' <span class=go>2,608 tokens in, past the 1,024 other wallets can send, for holding $OREY</span>');
    assert.equal(tripPastLimitsCap({ inputTokens: 20, outputTokens: 3_000, longerThan: 2_048 }), ' <span class=go>3,000 tokens out, past the 2,048 other wallets get, for holding $OREY</span>');
    assert.equal(tripPastLimitsCap({ inputTokens: 2_000, outputTokens: 3_000, roomierThan: 1_024, longerThan: 2_048 }), ' <span class=go>2,000 tokens in, past the 1,024 other wallets can send, for holding $OREY</span> <span class=go>3,000 tokens out, past the 2,048 other wallets get, for holding $OREY</span>');
    assert.equal(tripPastLimitsCap({ inputTokens: 1_024, outputTokens: 2_048, roomierThan: 1_024, longerThan: 2_048 }), '');
    assert.equal(tripPastLimitsCap({ inputTokens: 9_000, outputTokens: 9_000 }), '');
  });
});
