import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enclaveRows, enclavesReport, privateFilesName } from '../src/router/enclaves.ts';

// orrery enclaves names, on each verified enclave, the model names that hold a private prompt to it and to the weight
// files it states, the same names that node's own orrery provider check gives.
const root = 'cdc1090ecdd619eeaa581559d6f39e0f2ca6a6de71a9e8a3c399cea9e3667168';
const entry = (address: string, name: string, verified: boolean, models: { id: string; weights?: unknown }[]) => ({
  address,
  manifest: { name, models },
  account: { teeKind: 1, teeMeasurement: Buffer.alloc(48, 0x5c), teeExpiresAt: BigInt(Math.floor(Date.now() / 1000) + 86_400) },
  tee: { verified, dev: false, reason: verified ? 'AMD SEV-SNP report verified' : 'report names another key' },
  teeAt: Date.now(),
}) as unknown as Parameters<typeof enclaveRows>[0][number];

describe('orrery enclaves on weight files', () => {
  it('names <model>:private:root-<first 8> for each model a verified enclave states a files root for', () => {
    assert.equal(privateFilesName('gpt-oss-120b', root), 'gpt-oss-120b:private:root-cdc1090e');
    const [row] = enclaveRows([entry('Vault', 'Vault Nine', true, [
      { id: 'qwen3-32b' },
      { id: 'gpt-oss-120b', weights: { source: 'huggingface.co/openai/gpt-oss-120b', license: 'apache-2.0', root } },
      { id: 'llama-3.3-70b', weights: { source: 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct', license: 'llama3.3' } },
      { id: 'mistral-small-24b', weights: { source: 'x', root: 'not-a-root' } },
    ])], []);
    assert.deepEqual(row.privateFiles, ['gpt-oss-120b:private:root-cdc1090e']);
    assert.deepEqual(row.privateModels, ['qwen3-32b', 'gpt-oss-120b', 'llama-3.3-70b', 'mistral-small-24b']);
  });

  it('names none on an enclave that did not pass, or that states no files root', () => {
    const rows = enclaveRows([
      entry('Bad', 'Bad Vault', false, [{ id: 'gpt-oss-120b', weights: { source: 'x', root } }]),
      entry('Plain', 'Plain Vault', true, [{ id: 'qwen3-32b' }]),
    ], []);
    assert.deepEqual(rows.map((r) => [r.node, r.privateFiles]), [['Plain Vault', []], ['Bad Vault', []]]);
  });

  it('says them on the enclave\u2019s line, right after what :private reaches, and nothing where there are none', () => {
    const rows = enclaveRows([
      entry('Vault', 'Vault Nine', true, [{ id: 'qwen3-32b' }, { id: 'gpt-oss-120b', weights: { source: 'x', root } }]),
      entry('Plain', 'Plain Vault', true, [{ id: 'qwen3-32b' }]),
    ], []);
    const lines = enclavesReport({ rows });
    assert.ok(lines.find((l) => l.startsWith('Vault Nine'))!.includes(':private reaches qwen3-32b, gpt-oss-120b  to its weight files: gpt-oss-120b:private:root-cdc1090e  0 sealed in 24h'));
    assert.ok(!lines.find((l) => l.startsWith('Plain Vault'))!.includes('weight files'));
  });

  it('shows nothing a router did not send as such a name, and nothing on a refused enclave', () => {
    const base = { node: 'Odd Vault', kind: 'AMD SEV-SNP', image: 'ab'.repeat(48), reason: 'ok', checkedAt: null, sealed24h: 0, privateModels: ['qwen3-32b'] };
    assert.ok(!enclavesReport({ rows: [{ ...base, verified: true, privateFiles: ['qwen3-32b', 'x:private:root-zz'] }] })[1].includes('weight files'));
    assert.ok(!enclavesReport({ rows: [{ ...base, verified: false, privateFiles: ['qwen3-32b:private:root-cdc1090e'] }] })[1].includes('weight files'));
  });
});
