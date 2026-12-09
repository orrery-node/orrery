import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the router console says what this wallet\'s $OREY gets it on the map right now', () => {
  it('counts the nodes for each thing holding gets the wallet, and says nothing when it gets none', async () => {
    const { perksOnMapSentence } = await import('../src/router/console.ts');
    const rate = { yourOff: 3500, walletCap: { perMinute: 2, holders: 5, yours: 5 } };
    const lanes = { yourOff: 2000, holderSlots: { kept: 1, of: 2 } };
    const dawn = { yourOff: 3500, holdersFirst: { until: '2026-12-08T14:00:00.000Z', youGetIn: true }, holdersOnly: { models: ['qwen3-8b-dawn'], youGetIn: true } };
    const long = { yourOff: 3500, holderLonger: { models: [{ model: 'qwen3-long', upTo: 8192, others: 2048 }], youGetIt: true } };
    const plain = { yourOff: 0, holderSlots: { kept: 1, of: 2 }, walletCap: { perMinute: 2, holders: 5, yours: 2 } };
    assert.equal(perksOnMapSentence({ providers: [rate, lanes, dawn, long, plain, {}] }), 'What this wallet\u2019s $OREY gets it on the map right now: the holder price at 4 nodes, up to \u221235% \u00b7 slots kept for holders at 1 node \u00b7 models kept for holders at 1 node \u00b7 in early at 1 node \u00b7 longer answers at 1 node, up to 8,192 tokens out \u00b7 more requests a minute at 1 node.');
    assert.equal(perksOnMapSentence({ providers: [rate] }), 'What this wallet\u2019s $OREY gets it on the map right now: the holder price at 1 node, up to \u221235% \u00b7 more requests a minute at 1 node.');
    assert.equal(perksOnMapSentence({ providers: [plain, {}] }), '');
    assert.equal(perksOnMapSentence({}), '');
  });
});
