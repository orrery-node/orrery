import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { claimUntil, privateClaims } from '../../web/src/lib/private-claims.ts';

const NOW = Date.parse('2026-12-16T18:00:00Z') / 1000;
const DAY = 86_400;
const entry = (name: string, teeKind: number, models: string[], teeExpiresAt?: bigint) => ({
  address: `${name.replace(/\s/g, '')}Address111111111111111`,
  account: { teeKind, teeMeasurement: Buffer.alloc(48, teeKind), active: true, ...(teeExpiresAt === undefined ? {} : { teeExpiresAt }) },
  manifest: { name, models: models.map((id) => ({ id })) },
});

describe('the private inference page says until when each enclave claim holds on chain', () => {
  it('gives each claim the day it holds until, and marks one that has run out', () => {
    const p = privateClaims([
      entry('Vault Nine', 3, ['qwen3-32b', 'gpt-oss-120b'], BigInt(NOW + 7 * DAY)),
      entry('Old Vault', 2, ['mistral-large'], BigInt(NOW - DAY)),
      entry('Ironbridge Compute', 0, ['deepseek-v3', 'gpt-oss-120b'], 0n),
    ], NOW);
    assert.deepEqual(p.claims.map((c) => [c.name, c.until, c.expired, claimUntil(c)]), [
      ['Vault Nine', NOW + 7 * DAY, false, 'until 2026-12-23'],
      ['Old Vault', NOW - DAY, true, 'expired 2026-12-15, so routers send it nothing sealed'],
    ]);
  });

  it('counts the models only a run-out claim lists among those a :private request has no node for', () => {
    const p = privateClaims([
      entry('Vault Nine', 3, ['qwen3-32b'], BigInt(NOW + DAY)),
      entry('Old Vault', 2, ['mistral-large', 'qwen3-32b'], BigInt(NOW - 1)),
      entry('Ironbridge Compute', 0, ['deepseek-v3'], 0n),
    ], NOW);
    assert.deepEqual(p.outside, ['deepseek-v3', 'mistral-large']);
    const at = privateClaims([entry('Edge Vault', 1, ['bge-m3'], BigInt(NOW))], NOW);
    assert.equal(at.claims[0].expired, true, 'a claim is out at the very second it ends, as a router reads it');
    assert.deepEqual(at.outside, ['bge-m3']);
  });

  it('says so when an account states no end, and treats that claim as live', () => {
    const p = privateClaims([entry('Quiet Vault', 1, ['bge-m3'])], NOW);
    assert.deepEqual([p.claims[0].until, p.claims[0].expired, claimUntil(p.claims[0])], [null, false, 'not stated']);
    assert.deepEqual(p.outside, []);
  });
});
