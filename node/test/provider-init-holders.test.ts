import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { draftConfig, holdersFirstNote, holdersFirstUntilIn, keepPlaceNote, MAX_HOLDERS_FIRST_HOURS } from '../src/provider/init.ts';
import { checkKeepPlaceSecs } from '../src/provider/slots.ts';
import { checkHoldersFirstUntil } from '../src/manifest.ts';

describe('orrery provider init --holders-first and --keep-place', () => {
  it('turns --holders-first hours into a time on the next whole minute, and refuses anything but whole hours up to 30 days', () => {
    const now = Date.parse('2026-12-06T19:41:12.345Z');
    assert.equal(holdersFirstUntilIn(24, now), '2026-12-07T19:42:00Z');
    assert.equal(holdersFirstUntilIn(1, Date.parse('2026-12-06T19:41:00Z')), '2026-12-06T20:41:00Z');
    assert.equal(holdersFirstUntilIn(MAX_HOLDERS_FIRST_HOURS, now), '2027-01-05T19:42:00Z');
    for (const bad of [0, -3, 1.5, 721, Number.NaN, '24', null]) assert.throws(() => holdersFirstUntilIn(bad, now), /^Error: --holders-first is a whole number of hours from 1 to 720 \(30 days\), how long every model is for \$OREY holders alone, not /);
  });

  it('writes the window and the kept place into provider.json only when init was given them', () => {
    const found = { name: 'vLLM', baseUrl: 'http://127.0.0.1:8000/v1', models: ['m1'] };
    const cfg = draftConfig(found, { slots: 4, holderSlots: 1, holdersFirstUntil: '2026-12-07T19:42:00Z', keepPlaceSecs: 10 });
    assert.equal(cfg.holdersFirstUntil, '2026-12-07T19:42:00Z');
    assert.equal(cfg.keepPlaceSecs, 10);
    const plain = draftConfig(found, { slots: 4 });
    assert.equal('holdersFirstUntil' in plain, false);
    assert.equal('keepPlaceSecs' in plain, false);
  });

  it('checks both as the node reads them at start, with the same words', () => {
    assert.equal(checkKeepPlaceSecs(10, 4, true), 10);
    assert.equal(checkKeepPlaceSecs(undefined, undefined, false), undefined);
    assert.throws(() => checkKeepPlaceSecs(21, 4, true), /^Error: "keepPlaceSecs" is a whole number of seconds from 1 to 20, not 21$/);
    assert.throws(() => checkKeepPlaceSecs(null, 4, true), /not null$/);
    assert.throws(() => checkKeepPlaceSecs(10, undefined, true), /^Error: "keepPlaceSecs" keeps a holder's slot between the steps of a long job: set "slots" and "holder" tiers too$/);
    assert.throws(() => checkKeepPlaceSecs(10, 4, false), /set "slots" and "holder" tiers too$/);
    assert.equal(checkHoldersFirstUntil('2026-12-07T19:42:00Z', true), '2026-12-07T19:42:00Z');
    assert.equal(checkHoldersFirstUntil(undefined, false), undefined);
    assert.throws(() => checkHoldersFirstUntil('soon', true), /^Error: "holdersFirstUntil" is a time, like "2026-12-12T00:00:00Z"$/);
    assert.throws(() => checkHoldersFirstUntil('2026-12-07T19:42:00Z', false), /^Error: "holdersFirstUntil" opens the node to wallets that get your holder price first: set "holder" tiers too$/);
  });

  it('says until when and for how long, and how long a holder keeps its place', () => {
    assert.equal(holdersFirstNote('2026-12-07T19:42:00Z', 24, 'provider.json'), 'holders first: until 7 Dec 19:42 UTC (24 hours from now) every model answers only wallets that get your $OREY holder price, then every wallet; register before then, or move "holdersFirstUntil" in provider.json');
    assert.equal(holdersFirstNote('2026-12-06T20:41:00Z', 1, 'node.json'), 'holders first: until 6 Dec 20:41 UTC (1 hour from now) every model answers only wallets that get your $OREY holder price, then every wallet; register before then, or move "holdersFirstUntil" in node.json');
    assert.equal(keepPlaceNote(10), 'keep your place: a $OREY holder whose request says more steps follow keeps its slot for 10 s after each answer, so the next step goes straight back in');
  });
});
