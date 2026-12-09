import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('orrery spend counts the answers a router got past what other wallets get at a node, for holding $OREY', () => {
  it('says each among what holding did, in the window, and nothing without them', async () => {
    const { holderLines, longerLine, roomierLine } = await import('../src/spend.ts');
    const now = 1_000_000_000;
    const trip = (x: object) => ({ at: now - 60_000, model: 'qwen3-roomy', provider: 'p', providerName: 'p', inputTokens: 10, outputTokens: 10, cost: '0', ...x });
    const trips = [trip({ roomierThan: 1_024 }), trip({ model: 'qwen3-long', longerThan: 2_048 }), trip({ model: 'qwen3-long', longerThan: 2_048 }), trip({}), trip({ at: now - 3 * 86_400_000, roomierThan: 1_024 })] as Parameters<typeof holderLines>[0];
    assert.equal(roomierLine(1), 'One of these answers came from a node that took a prompt longer than other wallets can send, for holding $OREY.');
    assert.equal(roomierLine(3), '3 of these answers came from nodes that took prompts longer than other wallets can send, for holding $OREY.');
    assert.equal(longerLine(1), 'One of these answers ran past the tokens out its node gives other wallets, for holding $OREY.');
    assert.equal(longerLine(2), '2 of these answers ran past the tokens out their nodes give other wallets, for holding $OREY.');
    assert.equal(roomierLine(0) + longerLine(0), '');
    const lines = holderLines(trips, 86_400_000, now);
    assert.ok(lines.includes(roomierLine(1)) && lines.includes(longerLine(2)), lines.join(' | '));
    assert.ok(!holderLines([trip({})] as Parameters<typeof holderLines>[0], 86_400_000, now).some((l) => /longer than other wallets|ran past the tokens out/.test(l)));
  });
});
