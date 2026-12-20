import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enclaveHolderPrices, enclavesStatusText } from '../src/mcp.ts';

const row = (node: string, verified: boolean, holderOff: number | null, privateModels = ['m']) => ({ node, verified, holderOff, privateModels });

test('names the verified enclaves whose holder price takes something off for this wallet, most off first', () => {
  assert.deepEqual(enclaveHolderPrices([row('Ash', true, 2_000), row('Cinder Vault', true, 3_500), row('Birch', true, 3_500), row('Vault Nine', true, 0), row('Refused', false, 3_500), row('Old', true, null), null, { node: 'Odd', verified: true, holderOff: '3500' }]),
    ['Birch \u221235%', 'Cinder Vault \u221235%', 'Ash \u221220%']);
  assert.deepEqual(enclaveHolderPrices([]), []);
});

test('the status tool says it right after the models a :private prompt can reach', () => {
  const text = enclavesStatusText({ line: 'L', rows: [row('Vault Nine', true, 0, ['qwen3-32b']), row('Cinder Vault', true, 3_500, ['mistral-small-24b'])], ending: { line: 'E' } });
  assert.equal(text, "enclaves: L\nmodels a :private prompt can reach: qwen3-32b, mistral-small-24b\nholder prices inside the seal: Cinder Vault \u221235%, for this router's wallet's $OREY\nrunning out: E");
});

test('says nothing of holder prices when no verified enclave gives this wallet one, or from a router older than the field', () => {
  assert.equal(enclavesStatusText({ line: 'L', rows: [row('Vault Nine', true, 0, ['a']), row('Refused', false, 3_500, ['b'])] }), 'enclaves: L\nmodels a :private prompt can reach: a');
  assert.equal(enclavesStatusText({ line: 'L', rows: [{ node: 'Vault Nine', verified: true, privateModels: ['a'] }] }), 'enclaves: L\nmodels a :private prompt can reach: a');
});
