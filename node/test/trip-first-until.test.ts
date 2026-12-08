import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tripKeptCap } from '../src/router/console.ts';
import { firstUntilOf } from '../src/router/server.ts';

describe('an answer from a node that opens to $OREY holders first', () => {
  it('says in the console list until when the holder got in early', () => {
    assert.equal(tripKeptCap({ holdersOnly: true, firstUntil: '2026-12-08T14:00:00.000Z' }), ' <span class=cap>in early: holders first here until 8 Dec 14:00 UTC</span>');
    assert.equal(tripKeptCap({ holdersOnly: true, firstUntil: '2027-01-31T09:05:00.000Z' }), ' <span class=cap>in early: holders first here until 31 Jan 09:05 UTC</span>');
    assert.equal(tripKeptCap({ holdersOnly: true, firstUntil: '<b>soon</b>' }), ' <span class=cap>a model kept for holders</span>');
    assert.equal(tripKeptCap({ holdersOnly: true }), ' <span class=cap>a model kept for holders</span>');
    assert.equal(tripKeptCap({ firstUntil: '2026-12-08T14:00:00.000Z' }), '');
  });

  it('takes the time from the list the router already holds, as an ISO time, only for a model kept for holders by the window', () => {
    const listedManifest = { holdersFirstUntil: '2026-12-08T14:00:00Z', models: [{ id: 'early-model' }, { id: 'kept-model', holdersOnly: true }] };
    const e = { listedManifest } as unknown as Parameters<typeof firstUntilOf>[0];
    assert.equal(firstUntilOf(e, 'early-model'), '2026-12-08T14:00:00.000Z');
    assert.equal(firstUntilOf(e, 'kept-model'), null);
    assert.equal(firstUntilOf({ listedManifest: undefined } as unknown as Parameters<typeof firstUntilOf>[0], 'early-model'), null);
  });
});
