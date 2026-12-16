import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enclaveRows, enclavesReport } from '../src/router/enclaves.ts';

const NOW = Date.UTC(2026, 11, 16, 16, 30);
const IMG = Buffer.from('9b917751' + '00'.repeat(40) + '0a70', 'hex');
const entry = (address: string, name: string) => ({
  address,
  account: { teeKind: 3, teeMeasurement: IMG } as never,
  manifest: { name, models: [{ id: 'qwen3-32b' }] } as never,
  tee: { verified: true, dev: false, reason: 'Intel TDX quote verified', enclaveKey: Buffer.alloc(32) },
  teeAt: NOW - 60_000,
});

test('each enclave row says what its last sealed chat answer said of its prompt cache, and nothing before one came', () => {
  const rows = enclaveRows([entry('Vaul111111', 'Vault Nine'), entry('Quie111111', 'Quiet Vault'), entry('Harb111111', 'Harbor Nine')], [], NOW,
    new Map([['Vaul111111', true], ['Quie111111', false]]));
  assert.deepEqual(rows.map((r) => [r.node, r.cachePerWallet]), [['Harbor Nine', null], ['Quiet Vault', false], ['Vault Nine', true]]);
  assert.deepEqual(enclaveRows([entry('Vaul111111', 'Vault Nine')], [], NOW).map((r) => r.cachePerWallet), [null], 'a router that passed no cache map knows nothing yet');
});

test('orrery enclaves ends a row with the prompt cache, only once a sealed chat answer has said something of it', () => {
  const rows = enclaveRows([entry('Vaul111111', 'Vault Nine'), entry('Quie111111', 'Quiet Vault'), entry('Harb111111', 'Harbor Nine')], [], NOW,
    new Map([['Vaul111111', true], ['Quie111111', false]]));
  const lines = enclavesReport({ line: 'x', rows });
  const of = (n: string) => lines.find((l) => l.startsWith(`${n}  `)) ?? '';
  assert.ok(of('Vault Nine').endsWith("0 sealed in 24h  keeps each wallet's prompt cache apart"), of('Vault Nine'));
  assert.ok(of('Quiet Vault').endsWith('0 sealed in 24h  said nothing of a per-wallet prompt cache'), of('Quiet Vault'));
  assert.ok(of('Harbor Nine').endsWith('0 sealed in 24h'), of('Harbor Nine'));
  assert.ok(enclavesReport({ line: 'x', rows: [{ ...rows[0], cachePerWallet: 'yes' }] })[1].endsWith('0 sealed in 24h'), 'anything but true or false says nothing');
});
