import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the list of models says where nodes keep every model for $OREY holders at set hours', () => {
  it('says the hours in UTC, at how many nodes, how many are in them now and whether this wallet gets in, and nothing for a model without', async () => {
    const { holderHoursModelsNote } = await import('../src/quote.ts');
    assert.equal(holderHoursModelsNote({ nodes: 1, hours: [{ from: '13:00', to: '15:00' }], in_now: 1, open_to_you: 1 }), '  · $OREY holders only from 13:00 to 15:00 UTC every day at 1 node (in them now), your wallet gets in');
    assert.equal(holderHoursModelsNote({ nodes: 3, hours: [{ from: '13:00', to: '15:00' }, { from: '22:00', to: '02:00' }], in_now: 2, open_to_you: 0 }, ' | '), ' | $OREY holders only from 13:00 to 15:00 or from 22:00 to 02:00 UTC every day at 3 nodes (2 in them now), not your wallet yet');
    assert.equal(holderHoursModelsNote({ nodes: 2, hours: [{ from: '22:00', to: '02:00' }], in_now: 0, open_to_you: 2 }), '  · $OREY holders only from 22:00 to 02:00 UTC every day at 2 nodes, your wallet gets in');
    assert.equal(holderHoursModelsNote({ nodes: 1, hours: [{ from: '25:00', to: '02:00' }, { from: '13:00', to: '15:00' }], in_now: 0, open_to_you: 0 }), '  · $OREY holders only from 13:00 to 15:00 UTC every day at 1 node, not your wallet yet');
    assert.equal(holderHoursModelsNote(undefined) + holderHoursModelsNote({ nodes: 0, hours: [{ from: '13:00', to: '15:00' }], in_now: 0, open_to_you: 0 }) + holderHoursModelsNote({ nodes: 1, hours: [{ from: 'x', to: '15:00' }], in_now: 0, open_to_you: 0 }), '');
  });
});
