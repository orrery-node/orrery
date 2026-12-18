import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_REFRESH_SECS } from '../src/router/server.ts';
import { privateChangeLines, type EnclaveAtStart } from '../src/router/private-start.ts';
import { STALE_AFTER_READS, expireChecks, staleAfterMs, staleReason } from '../src/router/stale-check.ts';

// A router seals a prompt only on an enclave check it made at a recent read of the map. When the reads keep failing,
// the check it holds goes stale and the enclave fails, with the reason, until a read works again.
describe('an enclave check that is too old to seal on', () => {
  const now = Date.parse('2026-12-18T13:30:00.000Z');
  const tee = (verified = true) => ({ verified, dev: false, reason: verified ? 'verified' : 'report names another key' });

  it('allows five missed reads of the map: five minutes at the default refresh', () => {
    assert.equal(STALE_AFTER_READS, 5);
    assert.equal(staleAfterMs(DEFAULT_REFRESH_SECS), 300_000);
    assert.equal(staleAfterMs(10), 50_000);
  });

  it('fails only an enclave that passed a check older than that, and says how old', () => {
    const old = { tee: tee(), teeAt: now - 360_000 };
    const fresh = { tee: tee(), teeAt: now - 299_000 };
    const failed = { tee: tee(false), teeAt: now - 3_600_000 };
    const never = { tee: tee() as { verified: boolean; reason: string } | null };
    const none = { tee: null, teeAt: now - 3_600_000 };
    assert.equal(expireChecks([old, fresh, failed, never, none], now, staleAfterMs(DEFAULT_REFRESH_SECS)), 1);
    assert.equal(old.tee.verified, false);
    assert.equal(old.tee.reason, 'its last check was 6 min ago and the map could not be read since');
    assert.equal(fresh.tee.verified, true);
    assert.equal(failed.tee.reason, 'report names another key');
    assert.equal(never.tee?.verified, true);
    assert.equal(expireChecks([old], now + 60_000, staleAfterMs(DEFAULT_REFRESH_SECS)), 0);
  });

  it('is said the way any enclave that stops passing is', () => {
    const vault: EnclaveAtStart = { address: 'Vault111', name: 'Vault Nine', models: ['llama-3.3-70b'], tee: { verified: true } };
    const lines = privateChangeLines([vault], [{ ...vault, tee: { verified: false, reason: staleReason(360_000, now) } }]);
    assert.equal(lines[0], "private inference: Vault Nine no longer passes this router's checks (its last check was 6 min ago and the map could not be read since), so nothing more is sealed to it");
  });
});
