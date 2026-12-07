import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { couldTodayDoctorLine } from '../src/doctor.ts';

describe('orrery doctor on a router without the $OREY holder price', () => {
  it('says what holder prices would have taken off today, in the status tool\'s words', () => {
    assert.deepEqual(couldTodayDoctorLine({ couldToday: { answers: 1, usd: '0.000004' } }), { ok: null, what: '  holder price today', detail: "up to $0.000004 would have come off one of today's answers (UTC), at its node's $OREY holder price" });
    assert.equal(couldTodayDoctorLine({ heldToday: { answers: 0 }, couldToday: { answers: 1200, usd: '0.48' } })?.detail, "up to $0.48 would have come off 1,200 of today's answers (UTC), at their nodes' $OREY holder prices");
  });

  it('says nothing when holding took something off today, or with nothing to say', () => {
    assert.equal(couldTodayDoctorLine({ heldToday: { answers: 2 }, couldToday: { answers: 1, usd: '0.000004' } }), null);
    assert.equal(couldTodayDoctorLine(null), null);
    assert.equal(couldTodayDoctorLine({ couldToday: null }), null);
    assert.equal(couldTodayDoctorLine({ couldToday: { answers: 1, usd: '0.000000' } }), null);
  });
});
