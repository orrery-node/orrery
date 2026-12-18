import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { privateFitAt, privateOnlyModelRows } from '../src/router/policy.ts';
import { IMAGE_TOKENS } from '../src/manifest.ts';

// A router started with --private-only seals every request or refuses it, so its /v1/models lists only the models a
// node in an enclave it verified serves, counted and priced at those nodes.
const node = (verified: boolean, models: { id: string; input: number; output: number; context: number }[]) => ({
  tee: verified ? { verified: true } : null,
  manifest: { models: models.map((m) => ({ id: m.id, price: { input: m.input, output: m.output }, context: m.context })) },
});
type Row = { id: string; object: string; providers: number; private_providers: number; lan_providers: number; lan_names?: string[]; kind?: string; context_length: number; pricing: Record<string, number> };
const listed: Row[] = [
  { id: 'llama-3.3-70b', object: 'model', providers: 3, private_providers: 2, lan_providers: 1, lan_names: ['Shelf'], context_length: 131_072, pricing: { prompt_per_million: 0.1, completion_per_million: 0.2, cached_prompt_per_million: 0.05 } },
  { id: 'deepseek-v3', object: 'model', providers: 2, private_providers: 0, lan_providers: 0, context_length: 65_536, pricing: { prompt_per_million: 0.3, completion_per_million: 0.9 } },
  { id: 'flux-1', object: 'model', providers: 1, private_providers: 1, lan_providers: 0, kind: 'image', context_length: 512, pricing: { prompt_per_million: 0, completion_per_million: 1, per_image: 0.001 } },
];
const fit = privateFitAt([
  node(true, [{ id: 'llama-3.3-70b', input: 400_000, output: 600_000, context: 32_768 }, { id: 'flux-1', input: 0, output: 2_000_000, context: 512 }]),
  node(true, [{ id: 'llama-3.3-70b', input: 300_000, output: 500_000, context: 65_536 }]),
  node(false, [{ id: 'llama-3.3-70b', input: 100_000, output: 200_000, context: 131_072 }, { id: 'deepseek-v3', input: 300_000, output: 900_000, context: 65_536 }]),
]);

describe('/v1/models under --private-only', () => {
  it('keeps only the models a verified enclave serves, and says how many of all', () => {
    const { rows, of } = privateOnlyModelRows(listed, fit);
    assert.deepEqual(rows.map((r) => r.id), ['llama-3.3-70b', 'flux-1']);
    assert.equal(of, 3);
  });

  it('counts and prices each at the enclave nodes only, with the longest context among them', () => {
    const llama = privateOnlyModelRows(listed, fit).rows[0];
    assert.equal(llama.providers, 2);
    assert.equal(llama.context_length, 65_536);
    assert.deepEqual(llama.pricing, { prompt_per_million: 0.3, completion_per_million: 0.5 });
    assert.equal(llama.sealed, true);
    assert.ok(!('private_providers' in llama) && !('lan_providers' in llama) && !('lan_names' in llama));
  });

  it('keeps an image model priced per image, from the enclave node price', () => {
    const flux = privateOnlyModelRows(listed, fit).rows[1];
    assert.equal(flux.kind, 'image');
    assert.equal(flux.pricing.per_image, (2_000_000 * IMAGE_TOKENS) / 1e12);
  });

  it('lists nothing when no verified enclave serves any model', () => {
    const { rows, of } = privateOnlyModelRows(listed, privateFitAt([node(false, [{ id: 'llama-3.3-70b', input: 1, output: 1, context: 1 }])]));
    assert.deepEqual(rows, []);
    assert.equal(of, 3);
  });
});
