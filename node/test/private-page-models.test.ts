import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { privateClaims, privateModels } from '../../web/src/lib/private-claims.ts';

// The private inference page lists the models a :private request can go to: the ones a node with a live enclave
// claim lists, counted by node.
const READ = Date.parse('2026-12-18T03:00:00Z') / 1000;
const entry = (name: string, teeKind: number, until: number, models: string[] | null) => ({
  address: `${name.replace(/\s/g, '')}Address111111111111111`,
  account: { teeKind, teeMeasurement: Buffer.alloc(48, 0xa1), active: true, teeExpiresAt: BigInt(until) },
  manifest: models ? { name, models: models.map((id) => ({ id })) } : null,
});
const entries = [
  entry('Larkspur', 1, READ + 86_400, ['qwen3-32b', 'llama-3.3-70b']),
  entry('Vault Nine', 1, READ + 3_600, ['qwen3-32b', 'qwen3-32b']),
  entry('Edge Vault', 2, READ + 86_400, ['qwen3-32b', 'gemma-3-27b']),
  entry('Quartz Bay', 1, READ - 60, ['deepseek-r1']),
  entry('Unread Vault', 1, READ + 86_400, null),
  entry('Ironbridge Compute', 0, 0, ['mistral-small']),
];

describe('the models a :private request can go to on the private inference page', () => {
  it('each model a live enclave claim lists, with its nodes and hardware, most nodes first', () => {
    assert.deepEqual(privateModels(privateClaims(entries, READ).claims), [
      { model: 'qwen3-32b', nodes: ['Edge Vault', 'Larkspur', 'Vault Nine'], kinds: ['AMD SEV-SNP', 'Intel TDX'] },
      { model: 'gemma-3-27b', nodes: ['Edge Vault'], kinds: ['AMD SEV-SNP'] },
      { model: 'llama-3.3-70b', nodes: ['Larkspur'], kinds: ['Intel TDX'] },
    ]);
  });

  it('a claim that has run out, a node outside an enclave and an unread price list add no model', () => {
    const models = privateModels(privateClaims(entries, READ).claims).map((m) => m.model);
    assert.ok(!models.includes('deepseek-r1'));
    assert.ok(!models.includes('mistral-small'));
  });

  it('a claim that runs out drops its node from the count, and the model with it when no other node lists it', () => {
    assert.deepEqual(privateModels(privateClaims(entries, READ + 7_200).claims), [
      { model: 'qwen3-32b', nodes: ['Edge Vault', 'Larkspur'], kinds: ['AMD SEV-SNP', 'Intel TDX'] },
      { model: 'gemma-3-27b', nodes: ['Edge Vault'], kinds: ['AMD SEV-SNP'] },
      { model: 'llama-3.3-70b', nodes: ['Larkspur'], kinds: ['Intel TDX'] },
    ]);
    assert.deepEqual(privateModels(privateClaims(entries, READ + 2 * 86_400).claims), []);
    assert.deepEqual(privateModels([]), []);
  });
});
