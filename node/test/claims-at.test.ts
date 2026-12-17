import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { claimsAt, privateClaims } from '../../web/src/lib/private-claims.ts';

const READ = Date.parse('2026-12-17T05:00:00Z') / 1000;
const entry = (name: string, teeKind: number, models: string[], teeExpiresAt?: bigint) => ({
  address: `${name.replace(/\s/g, '')}Address111111111111111`,
  account: { teeKind, teeMeasurement: Buffer.alloc(48, teeKind), active: true, ...(teeExpiresAt === undefined ? {} : { teeExpiresAt }) },
  manifest: { name, models: models.map((id) => ({ id })) },
});
const entries = [
  entry('Vault Nine', 3, ['qwen3-32b', 'gpt-oss-120b'], BigInt(READ + 1800)),
  entry('Edge Vault', 1, ['qwen3-32b'], BigInt(READ + 7 * 86_400)),
  entry('Old Vault', 2, ['mistral-large'], BigInt(READ - 60)),
  entry('Quiet Vault', 1, ['bge-m3']),
  entry('Ironbridge Compute', 0, ['deepseek-v3', 'gpt-oss-120b'], 0n),
];

describe('the private inference page checks each claim against the time of the visit, not of its hourly read', () => {
  it('shows at any second of the hour what a read of the chain at that second would show', () => {
    const read = privateClaims(entries, READ);
    for (const t of [READ, READ + 1799, READ + 1800, READ + 3599]) assert.deepEqual(claimsAt(read, t), privateClaims(entries, t), `${t - READ} s after the read`);
  });

  it('marks a claim that ends inside the hour as run out from that second, and moves only the models no live claim lists', () => {
    const read = privateClaims(entries, READ);
    const later = claimsAt(read, READ + 1800);
    assert.deepEqual(read.claims.map((c) => [c.name, c.expired]), [['Vault Nine', false], ['Edge Vault', false], ['Old Vault', true], ['Quiet Vault', false]]);
    assert.deepEqual(later.claims.map((c) => [c.name, c.expired]), [['Vault Nine', true], ['Edge Vault', false], ['Old Vault', true], ['Quiet Vault', false]]);
    assert.deepEqual(read.outside, ['deepseek-v3', 'mistral-large']);
    assert.deepEqual(later.outside, ['deepseek-v3', 'gpt-oss-120b', 'mistral-large'], 'qwen3-32b stays: Edge Vault still lists it');
  });

  it('keeps the rest of what was read, and changes nothing before a claim ends', () => {
    const read = { checked: true, at: '2026-12-17T05:00:00.000Z', ...privateClaims(entries, READ) };
    assert.deepEqual(claimsAt(read, READ + 1799), read);
    const later = claimsAt(read, READ + 1800);
    assert.deepEqual([later.checked, later.at, later.nodes], [true, '2026-12-17T05:00:00.000Z', 5]);
  });
});
