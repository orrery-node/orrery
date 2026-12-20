import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { enclaveRows, enclavesReport, holderInsideSeal } from '../src/router/enclaves.ts';

// orrery enclaves says on each verified enclave what its $OREY holder price takes off for this router's wallet, from
// what the router worked out while routing, so the list reads nothing more of the chain.
const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
const entry = (address: string, name: string, verified: boolean) => ({
  address,
  manifest: { name, models: [{ id: 'mistral-small-24b' }] },
  account: { teeKind: 1, teeMeasurement: Buffer.alloc(48, 0x5c), teeExpiresAt: BigInt(Math.floor(Date.now() / 1000) + 86_400) },
  tee: { verified, dev: false, reason: verified ? 'AMD SEV-SNP report verified' : 'report names another key' },
  teeAt: Date.now(),
}) as unknown as Parameters<typeof enclaveRows>[0][number];

describe('orrery enclaves on holder prices', () => {
  it('takes each node off the router’s own book of holder prices, null before the router looked', () => {
    const entries = [entry('Cinder', 'Cinder Vault', true), entry('Vault', 'Vault Nine', true), entry('Fresh', 'Fresh Node', true)];
    const rows = enclaveRows(entries, [], Date.now(), new Map(), null, new Map([['Cinder', 3_500], ['Vault', 0]]));
    assert.deepEqual(rows.map((r) => [r.node, r.holderOff]), [['Cinder Vault', 3_500], ['Fresh Node', null], ['Vault Nine', 0]]);
    assert.deepEqual(enclaveRows(entries, []).map((r) => r.holderOff), [null, null, null]);
    assert.match(server, /enAt \+ nextReadSecs\(this\.o\.registry\.refreshedAt, this\.o\.refreshSecs \?\? DEFAULT_REFRESH_SECS, enAt\) \* 1000, this\.holderKnown\);/);
  });

  it('says the discount on a verified enclave that gives one, and nothing where there is none or the check failed', () => {
    const rows = enclaveRows([entry('Cinder', 'Cinder Vault', true), entry('Vault', 'Vault Nine', true), entry('Bad', 'Bad Vault', false)], [], Date.now(), new Map(), null, new Map([['Cinder', 3_500], ['Vault', 0], ['Bad', 2_000]]));
    const lines = enclavesReport({ rows });
    assert.equal(holderInsideSeal(3_500), "holder \u221235% for this wallet's $OREY, sealed answers too");
    assert.ok(lines.find((l) => l.startsWith('Cinder Vault'))!.includes(`:private reaches mistral-small-24b  ${holderInsideSeal(3_500)}  0 sealed in 24h`));
    assert.ok(!lines.find((l) => l.startsWith('Vault Nine'))!.includes('holder'));
    assert.ok(!lines.find((l) => l.startsWith('Bad Vault'))!.includes('holder'));
  });
});
