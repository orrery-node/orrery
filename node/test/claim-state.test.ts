import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { claimStateSentence, type ClaimState } from '../src/provider/claim-renew.ts';

const now = Date.parse('2026-12-18T00:30:00Z');
const until = Date.parse('2026-12-24T21:30:00Z');
const base: ClaimState = { until, stale: null, renew: false, readAt: now };

describe('what a node in an enclave says about its claim on chain in its status and console', () => {
  it('says until when the claim holds and who posts the next one', () => {
    assert.equal(claimStateSentence(base, now), 'holds until 24 Dec 21:30 UTC, so routers seal :private requests to this node; orrery provider attest posts the next one');
    assert.equal(claimStateSentence({ ...base, renew: true }, now), 'holds until 24 Dec 21:30 UTC, so routers seal :private requests to this node; this node posts the next one itself');
  });

  it('says when the claim names another key or report, ran out, or was never posted, and nothing for a node outside an enclave', () => {
    assert.equal(claimStateSentence({ ...base, stale: 'key' }, now), 'names another enclave key than this node runs with, so routers refuse it until a claim for this one is posted; orrery provider attest posts the next one');
    assert.match(claimStateSentence({ ...base, stale: 'report', renew: true }, now)!, /^names another hardware report than this node runs with, .*this node posts the next one itself$/);
    assert.equal(claimStateSentence({ ...base, until: now - 60_000 }, now), 'ran out at 18 Dec 00:29 UTC: routers seal nothing to this node until a new one is posted; orrery provider attest posts the next one');
    assert.equal(claimStateSentence({ ...base, until: null }, now), 'none on chain yet: routers seal nothing to this node until orrery provider attest posts one');
    assert.equal(claimStateSentence(null, now), null);
  });

  it('runs on its own, as the console page inlines it', () => {
    const inlined = new Function(`const claimStateSentence=${claimStateSentence.toString()}; return claimStateSentence;`)() as typeof claimStateSentence;
    assert.equal(inlined({ ...base, stale: 'key' }, now), claimStateSentence({ ...base, stale: 'key' }, now));
    assert.equal(inlined(base, now), claimStateSentence(base, now));
  });
});
