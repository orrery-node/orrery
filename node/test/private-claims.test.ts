import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { modelsShort, privateClaims } from '../../web/src/lib/private-claims.ts';

const entry = (name: string, teeKind: number, models: string[] | null, active = true) => ({
  address: `${name.replace(/\s/g, '')}Address111111111111111`,
  account: { teeKind, teeMeasurement: Buffer.alloc(48, teeKind), active },
  manifest: models ? { name, models: models.map((id) => ({ id })) } : null,
});

describe('the private inference page lists the models behind each enclave claim', () => {
  it('gives each node claiming an enclave its models, and names the models only nodes outside one list', () => {
    const p = privateClaims([
      entry('Vault Nine', 2, ['qwen3-32b', 'gpt-oss-120b', 'qwen3-32b']),
      entry('Ironbridge Compute', 0, ['deepseek-v3', 'bge-m3', 'gpt-oss-120b']),
      entry('Kestrel GPU Co-op', 0, ['llama-3.3-70b', 'qwen3-32b']),
      entry('Gone Node', 0, ['mistral-large'], false),
    ]);
    assert.equal(p.nodes, 3);
    assert.deepEqual(p.claims.map((c) => [c.name, c.kind, c.models]), [['Vault Nine', 'AMD SEV-SNP', ['gpt-oss-120b', 'qwen3-32b']]]);
    assert.equal(p.claims[0].image, '02'.repeat(48));
    assert.deepEqual(p.outside, ['bge-m3', 'deepseek-v3', 'llama-3.3-70b']);
  });

  it('says a claim whose price list was not read lists nothing yet, and counts none of its models as inside', () => {
    const p = privateClaims([entry('Halo Compute', 1, null), entry('Ironbridge Compute', 0, ['deepseek-v3'])]);
    assert.deepEqual(p.claims.map((c) => [c.name.length > 0, c.kind, c.models]), [[true, 'Intel TDX', null]]);
    assert.deepEqual(p.outside, ['deepseek-v3']);
  });

  it('shortens a long list to the first few and how many more', () => {
    assert.equal(modelsShort(['a', 'b', 'c', 'd', 'e', 'f']), 'a, b, c, d and 2 more');
    assert.equal(modelsShort(['a', 'b']), 'a, b');
    assert.equal(modelsShort([]), 'none listed');
  });
});
