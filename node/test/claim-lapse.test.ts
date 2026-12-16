import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { claimLapsedLine, enclavesReport } from '../src/router/enclaves.ts';
import { Registry, type ProviderEntry } from '../src/router/registry.ts';

const NOW = Date.parse('2026-12-16T19:30:00Z');
const secs = (ms: number) => BigInt(Math.floor(ms / 1000));

const entry = (name: string, end: bigint, verified: boolean): ProviderEntry =>
  ({
    address: `${name.replace(/\s/g, '')}Address1111111111111111`,
    account: { active: true, teeKind: 3, teeExpiresAt: end, teeMeasurement: Buffer.alloc(48, 3), teeKey: Buffer.alloc(32, 7) },
    manifest: { name, models: [{ id: 'qwen3-32b' }] },
    problem: null,
    checkedAt: NOW,
    tee: { verified, dev: true, reason: verified ? 'dev report accepted' : 'dev reports are refused', enclaveKey: Buffer.alloc(32, 7) },
  }) as unknown as ProviderEntry;

const registryWith = (...es: ProviderEntry[]) => {
  const r = new Registry({} as never, { allowDev: true, measurements: [] });
  for (const e of es) r.entries.set(e.address, e);
  return r;
};

describe('a router refuses an enclave the second its claim on chain runs out, not at its next refresh', () => {
  it('refuses a verified enclave whose claim ended since the last refresh, says so once, and leaves the rest', () => {
    const ran = entry('Vault Nine', secs(NOW) - 1n, true);
    const live = entry('Halo Vault', secs(NOW) + 3_600n, true);
    const refused = entry('Dev Vault', secs(NOW) - 60n, false);
    const r = registryWith(ran, live, refused);
    const said: string[] = [];
    r.onLapsed = (e, ended) => said.push(claimLapsedLine(e.manifest?.name ?? e.address, ended));
    assert.deepEqual(r.lapseClaims(NOW).map((e) => e.manifest?.name), ['Vault Nine']);
    assert.deepEqual([ran.tee?.verified, ran.tee?.reason, ran.tee?.enclaveKey.equals(Buffer.alloc(32, 7))], [false, 'attestation expired', true]);
    assert.deepEqual([live.tee?.verified, refused.tee?.reason], [true, 'dev reports are refused']);
    assert.deepEqual(r.lapseClaims(NOW + 60_000), []);
    assert.deepEqual(said, ["Vault Nine's enclave claim on chain ran out at 16 Dec 19:29 UTC: nothing more is sealed to it until it posts a new one"]);
  });

  it('counts a claim as run out at the very second it ends, as the router\'s own check of a report does', () => {
    const at = entry('Edge Vault', secs(NOW), true);
    assert.equal(registryWith(at).lapseClaims(NOW).length, 1);
    assert.equal(at.tee?.verified, false);
  });

  it('runs before every list of usable nodes, so a :private request never picks an enclave whose claim has ended', () => {
    const ran = entry('Vault Nine', secs(Date.now()) - 1n, true);
    const r = registryWith(ran);
    assert.equal(r.usable().filter((e) => e.tee?.verified).length, 0);
    assert.equal(ran.tee?.reason, 'attestation expired');
  });
});

describe('orrery enclaves says until when each claim on chain holds', () => {
  const row = (claimUntil: unknown) => ({ node: 'Vault Nine', kind: 'Intel TDX + NVIDIA CC', image: 'ab'.repeat(48), verified: true, reason: 'dev report accepted', checkedAt: '2026-12-16T19:00:00.000Z', claimUntil, privateModels: ['qwen3-32b'], sealed24h: 3, cachePerWallet: null });
  it('names the minute a live claim holds until, and the minute one ran out', () => {
    const [, until] = enclavesReport({ rows: [row('2026-12-23T14:20:47.000Z')] }, NOW);
    assert.equal(until, `Vault Nine  Intel TDX + NVIDIA CC  image abababab…abab  verified: dev report accepted  checked 2026-12-16 19:00:00 UTC  claim until 23 Dec 14:20 UTC  :private reaches qwen3-32b  3 sealed in 24h`);
    const [, ran] = enclavesReport({ rows: [{ ...row('2026-12-15T10:00:00.000Z'), verified: false, reason: 'attestation expired', privateModels: [] }] }, NOW);
    assert.ok(ran.includes('refused: attestation expired  checked 2026-12-16 19:00:00 UTC  claim ran out 15 Dec 10:00 UTC  :private reaches nothing'), ran);
  });
  it('says nothing of the claim when a router older than this one serves no end', () => {
    for (const v of [undefined, 'soon', 7]) assert.ok(!enclavesReport({ rows: [row(v)] }, NOW)[1].includes('claim'), String(v));
  });
});
