import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { ENCLAVE_KEY_MOVED, EnclaveKeyMoved, enclaveKeyMovedLine } from '../src/router/enclave-moved.ts';
import { Registry, type ProviderEntry } from '../src/router/registry.ts';

const entry = (name: string, verified: boolean): ProviderEntry =>
  ({
    address: `${name.replace(/\s/g, '')}Address1111111111111111`,
    account: { active: true, teeKind: 3, teeExpiresAt: BigInt(Math.floor(Date.now() / 1000) + 3_600), teeMeasurement: Buffer.alloc(48, 3), teeKey: Buffer.alloc(32, 7) },
    manifest: { name, models: [{ id: 'qwen3-32b' }] },
    problem: null,
    checkedAt: Date.now(),
    tee: { verified, dev: true, reason: verified ? 'dev report accepted' : 'dev reports are refused', enclaveKey: Buffer.alloc(32, 7) },
  }) as unknown as ProviderEntry;

const registryWith = (...es: ProviderEntry[]) => {
  const r = new Registry({} as never, { allowDev: true, measurements: [] });
  for (const e of es) r.entries.set(e.address, e);
  return r;
};

// A node in an enclave that answers 409 enclave_key holds another key than the claim the router read. The router seals
// nothing more to it until its next read of the map, asks the next enclave, and does not count it against the node.
describe('a router whose sealed request comes back 409 enclave_key', () => {
  it('takes that enclave out until the next read of the map, once, and leaves the others', () => {
    const moved = entry('Vault Nine', true);
    const other = entry('Halo Vault', true);
    const refused = entry('Dev Vault', false);
    const r = registryWith(moved, other, refused);
    assert.equal(r.enclaveKeyMoved(moved.address), true);
    assert.deepEqual([moved.tee?.verified, moved.tee?.reason, moved.tee?.enclaveKey.equals(Buffer.alloc(32, 7))], [false, ENCLAVE_KEY_MOVED, true]);
    assert.equal(r.enclaveKeyMoved(moved.address), false);
    assert.equal(r.enclaveKeyMoved(refused.address), false);
    assert.equal(refused.tee?.reason, 'dev reports are refused');
    assert.equal(r.enclaveKeyMoved('NoSuchNode1111111111111111111111'), false);
    assert.deepEqual(r.usable().filter((e) => e.tee?.verified).map((e) => e.manifest?.name), ['Halo Vault']);
  });

  it('reads nothing to do it: the next refresh of the map checks the claim and the report again', () => {
    const reg = readFileSync(new URL('../src/router/registry.ts', import.meta.url), 'utf8');
    const start = reg.indexOf('  enclaveKeyMoved(address: string): boolean {');
    const body = reg.slice(start, reg.indexOf('\n  }\n', start) + 4);
    assert.doesNotMatch(body, /await|fetch|getAccount|rpc/i);
    assert.match(reg, /entry\.tee = await this\.checkTee\(entry\);\n\s+entry\.teeAt = Date\.now\(\);/);
    assert.match(ENCLAVE_KEY_MOVED, /checked again on the next read of the map$/);
  });

  it('sends the request on to the next enclave and counts nothing against the node', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /if \(code === 'enclave_key' && cand\.sealed\) \{\n\s+if \(this\.o\.registry\.enclaveKeyMoved\(address\)\) this\.log\(enclaveKeyMovedLine\(cand\.entry\.manifest\?\.name \?\? address\.slice\(0, 6\)\)\);\n\s+throw new EnclaveKeyMoved\(\);/);
    const caught = server.indexOf('if (err instanceof EnclaveKeyMoved) {');
    assert.ok(caught > 0);
    const branch = server.slice(caught, caught + 300);
    assert.match(branch, /allAway = false;\n\s+continue;/);
    assert.ok(caught < server.indexOf('this.stats.fail(cand.entry.address);', caught), 'handled before a failure is counted');
    assert.match(new EnclaveKeyMoved().message, /\(409 enclave_key\); nothing more is sealed to it until the next read of the map$/);
  });

  it('says why in one log line', () => {
    assert.equal(
      enclaveKeyMovedLine('Vault Nine'),
      'Vault Nine holds another enclave key than the claim this router read (409 enclave_key): nothing more is sealed to it until the next read of the map checks its claim and report again, and the request goes to the next enclave this router verified; nothing is counted against the node',
    );
  });
});
