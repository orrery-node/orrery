import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enclaveRows, enclavesReport, keyPinShown } from '../src/router/enclaves.ts';
import { holdsOneOf, parseKeyPin } from '../src/router/key-pin.ts';

const NOW = Date.UTC(2026, 11, 20, 14, 30);
const IMG = Buffer.from('9b917751' + '00'.repeat(40) + '0a70', 'hex');
const KEY = Buffer.from('3f9a0b7c5d1e2f60' + '41'.repeat(24), 'hex');
const entry = (address: string, name: string, teeKey?: Uint8Array) => ({
  address,
  account: { teeKind: 3, teeMeasurement: IMG, ...(teeKey ? { teeKey } : {}) } as never,
  manifest: { name, models: [{ id: 'qwen3-32b' }] } as never,
  tee: { verified: true, dev: false, reason: 'Intel TDX quote verified', enclaveKey: Buffer.alloc(32) },
  teeAt: NOW - 60_000,
});

describe('orrery enclaves names the key on each enclave\u2019s claim', () => {
  it('gives each row the key its claim on chain names, whole, and none when the claim names none', () => {
    const rows = enclaveRows([entry('Vaul111111', 'Vault Nine', KEY), entry('Harb111111', 'Harbor Nine', Buffer.alloc(32)), entry('Quie111111', 'Quiet Vault')], [], NOW);
    assert.deepEqual(rows.map((r) => [r.node, r.key]), [['Harbor Nine', null], ['Quiet Vault', null], ['Vault Nine', KEY.toString('hex')]]);
  });

  it('shows its first 16 characters after the image, a value x-orrery-enclave-key takes as it is and that holds to this key', () => {
    const [row] = enclaveRows([entry('Vaul111111', 'Vault Nine', KEY)], [], NOW);
    const [, line] = enclavesReport({ line: 'L', rows: [row] }, NOW);
    assert.ok(line.startsWith('Vault Nine  Intel TDX + NVIDIA CC  image 9b917751\u20260a70  key 3f9a0b7c5d1e2f60  verified: Intel TDX quote verified  '), line);
    const shown = /  key ([0-9a-f]+)  /.exec(line)?.[1] ?? '';
    assert.equal(shown, keyPinShown(KEY.toString('hex')));
    const pin = parseKeyPin(shown);
    assert.deepEqual(pin, ['3f9a0b7c5d1e2f60']);
    assert.equal(holdsOneOf(KEY, pin!), true);
    assert.equal(holdsOneOf(Buffer.alloc(32, 0x41), pin!), false);
  });

  it('says nothing of a key for a row without one, as an older router serves them, or one that is not a key in hex', () => {
    const base = { node: 'Vault Nine', kind: 'AMD SEV-SNP', image: 'ab'.repeat(48), verified: true, reason: 'dev report accepted', checkedAt: null, privateModels: [], sealed24h: 0 };
    for (const key of [undefined, null, '', 'zz'.repeat(32), '3f9a0b7c']) {
      const [, line] = enclavesReport({ rows: [{ ...base, key }] }, NOW);
      assert.ok(!line.includes('  key '), `${String(key)}: ${line}`);
    }
  });
});
