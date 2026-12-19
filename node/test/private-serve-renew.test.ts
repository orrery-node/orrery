import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { CLAIM_READ_EVERY_MS, claimStep, replaceFailedLine } from '../src/provider/claim-renew.ts';
import { SERVE_ROWS } from '../../web/src/lib/private-serve.ts';

// The private inference page says what tee.renew does for a provider: it renews a claim about to run out, and it replaces
// a claim that names another key or report than the enclave runs with, as soon as the node starts or at its hourly
// read, saying when routers come back, and what a failed post means. Held here to the node's own code.
describe('the private inference page on tee.renew', () => {
  const row = SERVE_ROWS.find((r) => r.key === 'tee.renew');
  const now = Date.UTC(2026, 11, 19, 14);
  const end = now + 3 * 86_400_000;

  it('says it replaces a claim that names another key or report as soon as it starts or at the next hourly read, says when routers come back, and what a failed post means', () => {
    assert.ok(row);
    assert.match(row!.does, /^keeps the claim on chain going: inside its last day, the node posts the next week-long claim itself, and when its enclave starts again with a new key or report, it replaces the claim as soon as it starts, or at its next hourly read, and says when routers seal to it again; if that post fails, it says routers refuse it until one goes through$/);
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

  it('does it at start too, and a failed replacement says routers refuse it until a claim is posted', () => {
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    const first = node.indexOf('void this.claimTick().catch(() => undefined);');
    const every = node.indexOf('this.claimTimer = setInterval(() => void this.claimTick().catch(() => undefined), CLAIM_READ_EVERY_MS);');
    assert.ok(first > 0 && every > first);
    assert.match(node, /const line = step\.stale \? replaceFailedLine\(\{ stale: step\.stale, error \}\) : renewFailedLine\(/);
    const failed = replaceFailedLine({ stale: 'key', error: 'insufficient funds' });
    assert.match(failed, /routers refuse it/);
    assert.match(failed, /until a claim for this one is posted/);
  });
});
