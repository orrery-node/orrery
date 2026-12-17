import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { claimCheckLine } from '../src/provider/check.ts';

const NOW = Date.parse('2026-12-17T05:00:00Z');
const at = (ms: number) => ({ teeKind: 2, teeExpiresAt: BigInt(Math.floor(ms / 1000)) });
const tee = { tee: { mode: 'tdx' } };

describe('orrery provider check says until when a node\'s enclave claim on chain holds', () => {
  it('passes a claim with more than a day left, naming its end', () => {
    assert.deepEqual(claimCheckLine(tee, at(NOW + 6 * 86_400_000 + 9 * 3_600_000), NOW), {
      ok: true, what: 'enclave claim', detail: 'holds on chain until 23 Dec 14:00 UTC, 6 days from now; routers seal :private requests to this node until then',
    });
    assert.equal(claimCheckLine(tee, at(NOW + 30 * 3_600_000), NOW)?.detail.startsWith('holds on chain until 18 Dec 11:00 UTC, 30 h from now'), true);
  });

  it('notes a claim with less than a day left, in hours and then minutes, and says what posts a new one', () => {
    assert.deepEqual(claimCheckLine(tee, at(NOW + 5 * 3_600_000 + 20 * 60_000), NOW), {
      ok: null, what: 'enclave claim', detail: 'runs out on chain in 5 h, at 17 Dec 10:20 UTC: from then routers send this node nothing sealed; orrery provider attest --config \u2026 posts a new one before then',
    });
    assert.equal(claimCheckLine(tee, at(NOW + 42 * 60_000), NOW)?.detail.startsWith('runs out on chain in 42 min, at 17 Dec 05:42 UTC'), true);
    assert.equal(claimCheckLine(tee, at(NOW + 20_000), NOW)?.detail.startsWith('runs out on chain in 1 min,'), true);
  });

  it('fails a claim that has run out, from the very second it ends, as routers do', () => {
    for (const end of [NOW, NOW - 86_400_000]) {
      const l = claimCheckLine(tee, at(end), NOW);
      assert.equal(l?.ok, false);
      assert.ok(l?.detail.endsWith(': routers send this node nothing sealed until a new one is posted; orrery provider attest --config \u2026 posts a new one'), l?.detail);
    }
    assert.ok(claimCheckLine(tee, at(NOW - 86_400_000), NOW)?.detail.startsWith('ran out on chain at 16 Dec 05:00 UTC'));
  });

  it('says nothing for a node with no enclave in provider.json, no listing, or no claim on chain', () => {
    assert.equal(claimCheckLine({}, at(NOW + 86_400_000), NOW), null);
    assert.equal(claimCheckLine({ tee: null }, at(NOW - 1), NOW), null);
    assert.equal(claimCheckLine(tee, null, NOW), null);
    assert.equal(claimCheckLine(tee, { teeKind: 0, teeExpiresAt: 0n }, NOW), null);
  });
});
