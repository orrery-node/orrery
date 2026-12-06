import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { keepPlaceDoctorLine } from '../src/doctor.ts';

describe('orrery doctor on a router that keeps its place', () => {
  it('says nothing when the router does not ask for its place', () => {
    assert.equal(keepPlaceDoctorLine(null), null);
    assert.equal(keepPlaceDoctorLine({ keepPlace: false, holderPriceModels: ['a'] }), null);
  });

  it('names the models the wallet gets a holder price on, since nodes keep places for holders', () => {
    const lead = "every request asks a busy node to hold this wallet's slot for its next step; nodes keep places for wallets at their $OREY holder price, which this wallet gets on ";
    assert.deepEqual(keepPlaceDoctorLine({ keepPlace: true, holderPriceModels: ['gemma-3-27b'] }), { ok: true, what: '  keep your place', detail: `${lead}gemma-3-27b` });
    assert.equal(keepPlaceDoctorLine({ keepPlace: true, holderPriceModels: ['a', 'b'] })?.detail, `${lead}a and b`);
    assert.equal(keepPlaceDoctorLine({ keepPlace: true, holderPriceModels: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })?.detail, `${lead}a, b, c, d, e and 2 more`);
  });

  it('fails the check when no node gives the wallet a holder price yet', () => {
    assert.deepEqual(keepPlaceDoctorLine({ keepPlace: true, holderPriceModels: [] }), { ok: false, what: '  keep your place', detail: 'every request asks for its place, but nodes keep places for wallets at their $OREY holder price and no node gives this wallet one yet' });
    assert.equal(keepPlaceDoctorLine({ keepPlace: true })?.ok, false);
  });
});
