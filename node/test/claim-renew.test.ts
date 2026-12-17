import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { claimStep, renewedLine, renewFailedLine, RENEW_WITHIN_MS } from '../src/provider/claim-renew.ts';

const now = Date.parse('2026-12-17T07:40:00Z');
const hour = 3_600_000;

describe('a node in an enclave and the end of its claim on chain', () => {
  it('does nothing while the claim has more than a day to run, or when there is no claim', () => {
    assert.deepEqual(claimStep({ renew: true, end: now + RENEW_WITHIN_MS + 1, now, warnedFor: null }), { act: 'none', line: null });
    assert.deepEqual(claimStep({ renew: false, end: now + 3 * 86_400_000, now, warnedFor: null }), { act: 'none', line: null });
    assert.deepEqual(claimStep({ renew: true, end: null, now, warnedFor: null }), { act: 'none', line: null });
  });

  it('renews inside the last day with tee.renew, and also once the claim has run out', () => {
    assert.equal(claimStep({ renew: true, end: now + 2 * hour, now, warnedFor: null }).act, 'renew');
    assert.equal(claimStep({ renew: true, end: now - hour, now, warnedFor: now - hour }).act, 'renew', 'a node that warned before renew was set still renews');
  });

  it('without tee.renew says once per claim when it runs out, ahead or after', () => {
    const ahead = claimStep({ renew: false, end: now + 2 * hour, now, warnedFor: null });
    assert.equal(ahead.act, 'warn');
    assert.equal(ahead.line, 'enclave claim on chain runs out at 17 Dec 09:40 UTC: from then routers seal no :private request to this node; post a new one with orrery provider attest, or set "renew": true under tee in provider.json and the node posts it itself');
    assert.deepEqual(claimStep({ renew: false, end: now + 2 * hour, now: now + hour, warnedFor: now + 2 * hour }), { act: 'none', line: null }, 'said once for that claim');
    const after = claimStep({ renew: false, end: now - hour, now, warnedFor: null });
    assert.ok(after.line!.startsWith('enclave claim on chain ran out at 17 Dec 06:40 UTC: routers seal nothing to this node until it posts a new one; '));
    assert.equal(claimStep({ renew: false, end: now + 30 * hour, now: now + 7 * hour, warnedFor: now + 2 * hour }).act, 'warn', 'a new claim that comes to its last day is said again');
  });

  it('says what a renewal did, or why it failed and when routers stop', () => {
    assert.equal(renewedLine({ was: now + 2 * hour, until: now + 7 * 86_400_000, tx: '5ZtJxVQ8n3dPq2mL7wRk' }),
      'enclave claim on chain renewed: it holds until 24 Dec 07:40 UTC (it was to run out at 17 Dec 09:40 UTC)  tx 5ZtJxVQ8n3dP\u2026');
    assert.equal(renewFailedLine({ was: now + 2 * hour, now, error: 'insufficient funds for fee' }),
      'could not renew the enclave claim on chain: insufficient funds for fee; routers stop sealing :private requests to this node at 17 Dec 09:40 UTC. The node tries again in an hour');
    assert.ok(renewFailedLine({ was: now - hour, now, error: 'x' }).includes('it ran out at 17 Dec 06:40 UTC, so routers seal nothing to this node'));
  });
});
