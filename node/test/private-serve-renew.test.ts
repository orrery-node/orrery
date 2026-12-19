import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { CLAIM_READ_EVERY_MS, claimStep } from '../src/provider/claim-renew.ts';
import { SERVE_ROWS } from '../../web/src/lib/private-serve.ts';

// The private inference page says what tee.renew does for a provider: it renews a claim about to run out, and it replaces
// a claim that names another key or report than the enclave runs with, at the node's hourly read, saying when routers
// come back. Held here to the node's own code.
describe('the private inference page on tee.renew', () => {
  const row = SERVE_ROWS.find((r) => r.key === 'tee.renew');
  const now = Date.UTC(2026, 11, 19, 14);
  const end = now + 3 * 86_400_000;

  it('says it replaces a claim that names another key or report, at the next hourly read, and says when routers come back', () => {
    assert.ok(row);
    assert.match(row!.does, /^keeps the claim on chain going: inside its last day, the node posts the next week-long claim itself, and when its enclave starts again with a new key or report, it replaces the claim at its next hourly read and says when routers seal to it again$/);
  });

  it('does it: with renew a stale claim is replaced at once, days before its end; without, the node only says so', () => {
    assert.equal(claimStep({ renew: true, end, now, warnedFor: null, stale: 'key' }).act, 'renew');
    assert.equal(claimStep({ renew: true, end, now, warnedFor: null, stale: 'report' }).act, 'renew');
    assert.equal(claimStep({ renew: true, end, now, warnedFor: null }).act, 'none');
    assert.equal(claimStep({ renew: false, end, now, warnedFor: null, stale: 'key' }).act, 'warn');
    assert.equal(CLAIM_READ_EVERY_MS, 3_600_000);
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(node, /if \(step\.stale\) this\.log\(routersBackLine\(step\.stale\)\);/);
  });
});
