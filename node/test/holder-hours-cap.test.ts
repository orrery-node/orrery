import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('the router console marks a node\'s holder hours on its row in the list of nodes', () => {
  it('says the hours of every day and whether this wallet gets in then, and nothing for a node without them', async () => {
    const { holderHoursCap } = await import('../src/router/console.ts');
    assert.equal(holderHoursCap({ holderHours: { from: '14:00', to: '16:00', youGetIn: true } }), ' <span class=cap>keeps every model for $OREY holders from 14:00 to 16:00 UTC every day, your wallet gets in</span>');
    assert.equal(holderHoursCap({ holderHours: { from: '22:00', to: '02:00', youGetIn: false } }), ' <span class=cap>keeps every model for $OREY holders from 22:00 to 02:00 UTC every day, not open to your wallet then</span>');
    assert.equal(holderHoursCap({}), '');
    assert.equal(holderHoursCap({ holderHours: { from: 'noon', to: '16:00', youGetIn: true } }), '');
  });
});
