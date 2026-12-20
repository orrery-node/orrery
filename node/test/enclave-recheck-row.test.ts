import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { enclaveRows, enclavesReport, recheckInLine } from '../src/router/enclaves.ts';
import { ENCLAVE_KEY_MOVED, nextReadSecs } from '../src/router/enclave-moved.ts';

// A node that refused a sealed request with 409 enclave_key waits for the router's next read of the map. The enclaves
// list says when that is, the same second a :private refusal's Retry-After counts to, and says nothing for other nodes.
const NOW = Date.UTC(2026, 11, 19, 18, 20, 0);
const entry = (address: string, name: string, reason: string, verified: boolean) => ({
  address,
  account: { teeKind: 1, teeMeasurement: new Uint8Array(48).fill(7), teeExpiresAt: BigInt(Math.floor(NOW / 1000) + 7 * 86_400) },
  manifest: { name, models: [{ id: 'llama-3.3-70b' }] },
  tee: { verified, dev: false, reason },
  teeAt: NOW - 23_000,
}) as never;

describe('the enclaves list on a node waiting for its recheck after 409 enclave_key', () => {
  const refreshedAt = NOW - 23_000;
  const next = NOW + nextReadSecs(refreshedAt, 60, NOW) * 1000;
  const rows = enclaveRows([entry('Vaul111111', 'Vault Nine', ENCLAVE_KEY_MOVED, false), entry('Harb222222', 'Harbor Nine', 'report verified', true)], [], NOW, new Map(), next);

  it('gives the moved node the second of the next read, and no other node one', () => {
    const vault = rows.find((r) => r.node === 'Vault Nine')!;
    const harbor = rows.find((r) => r.node === 'Harbor Nine')!;
    assert.equal(vault.recheckAt, new Date(NOW + 37_000).toISOString());
    assert.equal(harbor.recheckAt, null);
    assert.equal(enclaveRows([entry('Vaul111111', 'Vault Nine', ENCLAVE_KEY_MOVED, false)], [], NOW).map((r) => r.recheckAt)[0], null, 'a caller that passed no next read knows none');
  });

  it('says it in orrery enclaves as the seconds Retry-After gives', () => {
    const lines = enclavesReport({ line: 'x', rows }, NOW);
    const vault = lines.find((l) => l.startsWith('Vault Nine'))!;
    assert.match(vault, /checked again in 37 s/);
    assert.equal(String(nextReadSecs(refreshedAt, 60, NOW)), '37');
    assert.ok(!lines.find((l) => l.startsWith('Harbor Nine'))!.includes('checked again in'));
    assert.equal(recheckInLine(NOW - 1, NOW), 'checked again on this read of the map');
    assert.equal(recheckInLine(NOW + 400, NOW), 'checked again in 1 s');
  });

  it('is what /orrery/enclaves passes: the next read from the same refresh the Retry-After uses', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /enAt \+ nextReadSecs\(this\.o\.registry\.refreshedAt, this\.o\.refreshSecs \?\? DEFAULT_REFRESH_SECS, enAt\) \* 1000, this\.holderKnown\);/);
    assert.match(server, /'retry-after': String\(nextReadSecs\(this\.o\.registry\.refreshedAt, this\.o\.refreshSecs \?\? DEFAULT_REFRESH_SECS, Date\.now\(\)\)\)/);
  });
});
