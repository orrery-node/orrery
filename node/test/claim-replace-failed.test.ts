import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { claimStep, renewFailedLine, replaceFailedLine } from '../src/provider/claim-renew.ts';

// A node in an enclave whose claim names another key or report posts a claim for its own at once. When it cannot, the
// line says what holds now: routers refuse it already, whatever the old claim's end, and the node tries again in an hour.
describe('a node that could not replace a claim naming another key or report', () => {
  it('says routers refuse it now, with the reason they give, and when it tries again', () => {
    assert.equal(replaceFailedLine({ stale: 'key', error: 'insufficient funds for fee' }), 'could not replace the enclave claim on chain: insufficient funds for fee; it still names another enclave key than this node runs with, so routers refuse it ("report names another key") until a claim for this one is posted. The node tries again in an hour');
    assert.match(replaceFailedLine({ stale: 'report', error: 'x' }), /it still names another hardware report than this node runs with, so routers refuse it \("report does not match the on-chain hash"\)/);
  });

  it('never talks of the old claim\u2019s end, which may be days away', () => {
    const now = Date.UTC(2026, 11, 19, 16);
    const step = claimStep({ renew: true, end: now + 5 * 86_400_000, now, warnedFor: null, stale: 'key' });
    assert.equal(step.act, 'renew');
    assert.equal(step.stale, 'key');
    assert.doesNotMatch(replaceFailedLine({ stale: step.stale!, error: 'x' }), /UTC|run out|ran out/);
    assert.match(renewFailedLine({ was: now + 5 * 86_400_000, now, error: 'x' }), /routers stop sealing :private requests to this node at 24 Dec 16:00 UTC/);
  });

  it('is what the node logs when posting the replacing claim fails, and the renewal line stays for a claim running out', () => {
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(node, /const error = \(err as Error\)\.message\.split\('\\n'\)\[0\];\n\s+const line = step\.stale \? replaceFailedLine\(\{ stale: step\.stale, error \}\) : renewFailedLine\(\{ was: end, now, error \}\);\n\s+this\.log\(line\);/);
  });
});
