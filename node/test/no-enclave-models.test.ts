import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { enclavesReport, noEnclaveModels } from '../src/router/enclaves.ts';

const node = (verified: boolean | null, models: string[]) => ({ tee: verified === null ? null : { verified }, manifest: { models: models.map((id) => ({ id })) } });

describe('the models no verified enclave on a router\'s map serves', () => {
  it('names the models only nodes without a verified enclave serve, whatever else serves them', () => {
    const n = noEnclaveModels([
      node(true, ['qwen3-32b', 'gpt-oss-120b']),
      node(null, ['deepseek-v3', 'gpt-oss-120b', 'bge-m3']),
      node(false, ['llama-3.3-70b', 'qwen3-32b']),
    ]);
    assert.deepEqual(n.models, ['bge-m3', 'deepseek-v3', 'llama-3.3-70b']);
    assert.equal(n.line, 'No enclave this router verified serves bge-m3, deepseek-v3 and llama-3.3-70b, so a :private request for any of them is refused until one does.');
  });

  it('says it of one model, shortens a long list, and says nothing when every model has a verified enclave', () => {
    assert.equal(noEnclaveModels([node(null, ['deepseek-v3'])]).line, 'No enclave this router verified serves deepseek-v3, so a :private request for it is refused until one does.');
    const many = noEnclaveModels([node(null, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'])]);
    assert.equal(many.line, 'No enclave this router verified serves a, b, c, d, e, f and 4 more, so a :private request for any of them is refused until one does.');
    assert.deepEqual(noEnclaveModels([node(true, ['qwen3-32b']), node(null, ['qwen3-32b'])]), { models: [], line: null });
    assert.deepEqual(noEnclaveModels([]), { models: [], line: null });
  });

  it('orrery enclaves gives that line after the rows and before the refused line', () => {
    const row = { node: 'Vault Nine', kind: 'AMD SEV-SNP', image: 'ab'.repeat(48), verified: true, reason: 'ok', checkedAt: null, privateModels: ['qwen3-32b'], sealed24h: 3 };
    const out = enclavesReport({ line: 'head', rows: [row], noEnclave: { line: 'no enclave line' }, refused: { line: 'refused line' } });
    assert.equal(out.length, 4);
    assert.deepEqual([out[0], out[2], out[3]], ['head', 'no enclave line', 'refused line']);
    assert.equal(enclavesReport({ line: 'head', rows: [row], noEnclave: { line: null } }).length, 2);
  });
});
