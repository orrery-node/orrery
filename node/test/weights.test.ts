import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Connection } from '@solana/web3.js';
import { checkManifest, weightsLine, weightsProblem, weightsSay, type Weights } from '../src/manifest.ts';
import { Registry, type ProviderEntry } from '../src/router/registry.ts';
import { handle } from '../src/mcp.ts';
import { stripWeights, weightsFit, weightsQuoteLine, weightsRefusal } from '../src/router/policy.ts';
import { cpSync, mkdirSync, mkdtempSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { weightsFiles, weightsRoot, weightsRootText } from '../src/weights-root.ts';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair } from '@solana/web3.js';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';

const META = 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct';
const original: Weights = { source: META, revision: '6f6073b', sha256: '3b02c9c19444982878f5aac6985cffe9544aa5521a044e6ebb0c6f2b4ff2ced8', license: 'llama3.3' };
const awq: Weights = { source: 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq', sha256: 'bf2e727a9e79f5575bafa1df3e596fe58e0415d9a66b74c3f8f09045cce1fd23', license: 'llama3.3', derivedFrom: META };
const list = (weights?: unknown) => ({ v: 1, name: 'n', authority: 'a', nodeKey: 'k', models: [{ id: 'llama-3.3-70b', context: 131_072, maxOutput: 4_096, price: { input: 1, output: 1 }, ...(weights === undefined ? {} : { weights }) }] });

describe('the weights a node states for a model', () => {
  it('takes where they are published, the revision, the sha256, the license and what they were made from, and refuses anything else', () => {
    assert.equal(weightsProblem(undefined), null);
    assert.equal(weightsProblem(original), null);
    assert.equal(weightsProblem(awq), null);
    assert.equal(weightsProblem({ source: META }), null);
    assert.match(weightsProblem('Llama-3.3-70B')!, /object with at least "source"/);
    assert.match(weightsProblem({ revision: 'main' })!, /"source" is where the weights are published/);
    assert.match(weightsProblem({ source: 'hf repo with spaces' })!, /"source"/);
    assert.match(weightsProblem({ source: META, revision: 'main branch' })!, /"revision"/);
    assert.match(weightsProblem({ source: META, sha256: original.sha256!.toUpperCase() })!, /64 lowercase hex/);
    assert.match(weightsProblem({ source: META, sha256: 'abc123' })!, /64 lowercase hex/);
    assert.match(weightsProblem({ source: META, license: 'x'.repeat(65) })!, /"license"/);
    assert.match(weightsProblem({ source: META, derivedFrom: META })!, /other than "source"/);
    assert.equal(weightsProblem({ source: META, hash: original.sha256 }), 'it takes source, revision, sha256, license, derivedFrom, root, not hash');
  });

  it('is part of the price list: a list whose weights cannot be read is refused, and one without them reads as before', () => {
    assert.doesNotThrow(() => checkManifest(list()));
    assert.deepEqual(checkManifest(list(original)).models[0].weights, original);
    assert.throws(() => checkManifest(list({ source: META, sha256: 'abc123' })), /^Error: manifest: weights for llama-3\.3-70b: "sha256" is the sha256 of the weights file/);
  });

  it('reads as the original or as derived from another model, with the start of the sha256', () => {
    assert.equal(weightsSay(original), `original: ${META} at 6f6073b, sha256 3b02c9c1…ced8, llama3.3 license`);
    assert.equal(weightsSay(awq), `derived from ${META}: huggingface.co/casperhansen/llama-3.3-70b-instruct-awq, sha256 bf2e727a…fd23, llama3.3 license`);
    assert.equal(weightsSay({ source: META }), `original: ${META}`);
  });
});

describe('a router says what the nodes serving a model state about its weights', () => {
  const reg = new Registry({} as unknown as Connection, { allowDev: true, measurements: [] });
  const node = (address: string, weights?: Weights) => reg.entries.set(address, { address, account: { active: true, endpoint: 'x' }, manifest: checkManifest(list(weights)), problem: null, checkedAt: 1, tee: null } as unknown as ProviderEntry);
  node('one', original);
  node('two', { ...original });
  node('three', awq);
  node('four');

  it('counts each statement once per node that makes it, the original apart from what is derived, and the nodes that state nothing', () => {
    const [m] = reg.catalog();
    assert.equal(m.providers, 4);
    assert.deepEqual(m.weights, { stated: 3, original: 2, derived: 1, sources: [{ ...original, nodes: 2 }, { ...awq, nodes: 1 }] });
    assert.equal(weightsLine(m.weights, m.providers), `weights: original: ${META} at 6f6073b, sha256 3b02c9c1…ced8, llama3.3 license (2 nodes) · derived from ${META}: huggingface.co/casperhansen/llama-3.3-70b-instruct-awq, sha256 bf2e727a…fd23, llama3.3 license (1 node) · not stated at 1 node; as each node states it`);
  });

  it('says nothing when no node serving the model states its weights, and counts the statements past the first three', () => {
    assert.equal(weightsLine(null, 3), null);
    assert.equal(weightsLine({ stated: 0, original: 0, derived: 0, sources: [] }, 3), null);
    const more = { stated: 5, original: 5, derived: 0, sources: [{ source: 'a.example/one', nodes: 2 }, { source: 'a.example/two', nodes: 1 }, { source: 'a.example/three', nodes: 1 }] };
    assert.equal(weightsLine(more, 5), 'weights: original: a.example/one (2 nodes) · original: a.example/two (1 node) · original: a.example/three (1 node) · 1 more node states other weights; as each node states it');
  });

  it('the models tool of orrery mcp puts the weights beside each model', async () => {
    const [m] = reg.catalog();
    const data = [{ id: m.id, providers: m.providers, weights: { ...m.weights!, of: m.providers }, pricing: { prompt_per_million: 0.1, completion_per_million: 0.3 } }, { id: 'phi-4', providers: 1, pricing: { prompt_per_million: 0.05, completion_per_million: 0.1 } }];
    const fetchFn = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) });
    const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'models', arguments: {} } }, 'http://r', fetchFn as never, '0')) as { result: { content: { text: string }[] } };
    const [llama, phi] = r.result.content[0].text.split('\n');
    assert.match(llama, /^llama-3\.3-70b {2}· {2}4 providers .* {2}· {2}weights: original: huggingface\.co\/meta-llama\/Llama-3\.3-70B-Instruct at 6f6073b, .* \(2 nodes\) · derived from .* \(1 node\) · not stated at 1 node; as each node states it$/);
    assert.match(phi, /^phi-4 /);
    assert.doesNotMatch(phi, /weights/);
  });
});

describe('a node whose provider.json states weights it cannot read', () => {
  const cfg = (weights: unknown): ProviderConfig => ({
    name: 'Weights node', listen: 0, publicUrl: 'https://node.example.com', rpcUrl: 'http://127.0.0.1:1', settleMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', authority: Keypair.generate().publicKey.toBase58(),
    dataDir: mkdtempSync(join(tmpdir(), 'orrery-weights-')), upstream: { baseUrl: 'http://127.0.0.1:1/v1' },
    models: [{ id: 'llama-3.3-70b', context: 131_072, maxOutput: 4_096, price: { input: 1, output: 1 }, weights }],
  } as ProviderConfig);

  it('refuses to start and names the model and the field, and lists them on its price list when they can be read', () => {
    assert.throws(() => new ProviderNode(cfg({ source: META, sha256: 'abc123' })), /^Error: "weights" for llama-3\.3-70b: "sha256" is the sha256 of the weights file, 64 lowercase hex digits$/);
    assert.throws(() => new ProviderNode(cfg({ source: META, derivedFrom: META })), /"weights" for llama-3\.3-70b: "derivedFrom"/);
    assert.deepEqual(new ProviderNode(cfg(awq)).manifest.models[0].weights, awq);
  });
});

describe(':open and :original on a model name', () => {
  it('come off the name among the other suffixes, and leave a model\'s own name alone', () => {
    assert.deepEqual(stripWeights('llama-3.3-70b:open'), { raw: 'llama-3.3-70b', weights: 'open' });
    assert.deepEqual(stripWeights('llama-3.3-70b:original:cheap'), { raw: 'llama-3.3-70b:cheap', weights: 'original' });
    assert.deepEqual(stripWeights('llama-3.3-70b:Open:holder'), { raw: 'llama-3.3-70b:holder', weights: 'open' });
    assert.deepEqual(stripWeights('llama-3.3-70b:holder:original'), { raw: 'llama-3.3-70b:holder', weights: 'original' });
    assert.deepEqual(stripWeights('llama-3.3-70b:lan:open:private'), { raw: 'llama-3.3-70b:lan:private', weights: 'open' });
    assert.deepEqual(stripWeights('llama3.1:8b'), { raw: 'llama3.1:8b', weights: null });
    assert.deepEqual(stripWeights('some-model:open:8b'), { raw: 'some-model:open:8b', weights: null });
    assert.deepEqual(stripWeights('open'), { raw: 'open', weights: null });
  });

  it(':open takes a node that states any weights, :original only one that states the original', () => {
    assert.equal(weightsFit({ weights: original }, 'open'), true);
    assert.equal(weightsFit({ weights: original }, 'original'), true);
    assert.equal(weightsFit({ weights: awq }, 'open'), true);
    assert.equal(weightsFit({ weights: awq }, 'original'), false);
    assert.equal(weightsFit({}, 'open'), false);
    assert.equal(weightsFit({}, 'original'), false);
  });

  it('when no node fits, says what the nodes serving the model state and where else the request can go', () => {
    assert.equal(weightsRefusal('qwen3-32b', 'open', [{}, {}]), 'none of the 2 nodes serving qwen3-32b states where its weights come from, so :open has no node to ask; without :open the request goes to any of them');
    assert.equal(weightsRefusal('qwen3-32b', 'open', [{}]), 'the one node serving qwen3-32b does not state where its weights come from, so :open has no node to ask; without :open the request goes to it');
    assert.equal(weightsRefusal('qwen3-32b', 'original', [{}, {}]), 'none of the 2 nodes serving qwen3-32b states where its weights come from, so :original has no node to ask; without :original the request goes to any of them');
    assert.equal(weightsRefusal('llama-3.3-70b', 'original', [{ weights: awq }, {}, {}]), `none of the 3 nodes serving llama-3.3-70b states the original weights (1 states a build derived from ${META}, 2 state nothing), so :original has no node to ask; :open asks the one that states its weights, and without a suffix the request goes to any of them`);
    assert.equal(weightsRefusal('llama-3.3-70b', 'original', [{ weights: awq }]), `the one node serving llama-3.3-70b does not state the original weights (1 states a build derived from ${META}), so :original has no node to ask; :open asks the one that states its weights, and without a suffix the request goes to it`);
  });

  it('a quote with either says how many of the nodes serving the model it prices', () => {
    assert.equal(weightsQuoteLine('original', 1, 3), ':original: priced at the 1 of 3 nodes serving it that state the original weights, as each node states it');
    assert.equal(weightsQuoteLine('open', 2, 2), ':open: all 2 nodes serving it state where its weights come from');
    assert.equal(weightsQuoteLine('open', 1, 1), ':open: all 1 node serving it states where its weights come from');
  });
});

describe('the root of the files a model is served from', () => {
  const h = (...parts: Buffer[]) => createHash('sha256').update(Buffer.concat(parts)).digest();
  const leaf = (path: string, data: Buffer) => { const size = Buffer.alloc(8); size.writeBigUInt64BE(BigInt(data.length)); return h(Buffer.from([0]), h(Buffer.from(path)), size, h(data)); };
  const one = Buffer.alloc(3000, 1);
  const two = Buffer.alloc(1200, 2);
  const cfg = Buffer.from('{"architectures":["LlamaForCausalLM"]}');
  const tok = Buffer.from('{"version":"1.0"}');
  const folder = () => {
    const d = mkdtempSync(join(tmpdir(), 'orrery-weights-'));
    mkdirSync(join(d, '.cache', 'huggingface'), { recursive: true });
    mkdirSync(join(d, 'tokenizer'));
    writeFileSync(join(d, 'model-00002-of-00002.safetensors'), two);
    writeFileSync(join(d, 'config.json'), cfg);
    writeFileSync(join(d, 'model-00001-of-00002.safetensors'), one);
    writeFileSync(join(d, 'tokenizer', 'tokenizer.json'), tok);
    writeFileSync(join(d, '.cache', 'huggingface', 'download.lock'), 'not weights');
    return d;
  };
  const byHand = (files: [string, Buffer][]) => {
    let level: Buffer[] = files.map(([p, b]) => leaf(p, b));
    while (level.length > 1) { const next: Buffer[] = []; for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? h(Buffer.from([1]), level[i], level[i + 1]) : level[i]); level = next; }
    return level[0].toString('hex');
  };
  const expected = byHand([['config.json', cfg], ['model-00001-of-00002.safetensors', one], ['model-00002-of-00002.safetensors', two], ['tokenizer/tokenizer.json', tok]]);

  it('hashes every file under the folder in path order, leaves out names starting with a dot, and follows symlinks', async () => {
    const d = folder();
    const files = await weightsFiles(d);
    assert.deepEqual(files.map((f) => [f.path, f.size]), [['config.json', cfg.length], ['model-00001-of-00002.safetensors', 3000], ['model-00002-of-00002.safetensors', 1200], ['tokenizer/tokenizer.json', tok.length]]);
    assert.equal(files[1].sha256, h(one).toString('hex'));
    assert.equal(weightsRoot(files), expected);
    assert.equal(weightsRoot([...files].reverse()), expected);
    const linked = mkdtempSync(join(tmpdir(), 'orrery-weights-'));
    for (const f of files) { mkdirSync(join(linked, f.path, '..'), { recursive: true }); symlinkSync(join(d, f.path), join(linked, f.path)); }
    symlinkSync(linked, join(linked, 'tokenizer', 'loop'));
    assert.equal(weightsRoot(await weightsFiles(linked)), expected);
    const single = await weightsFiles(join(d, 'model-00001-of-00002.safetensors'));
    assert.equal(weightsRoot(single), byHand([['model-00001-of-00002.safetensors', one]]));
  });

  it('is another root when one byte, one name or one file changes', async () => {
    const d = folder();
    const changed = mkdtempSync(join(tmpdir(), 'orrery-weights-'));
    cpSync(d, changed, { recursive: true });
    writeFileSync(join(changed, 'model-00002-of-00002.safetensors'), Buffer.concat([two.subarray(0, 1199), Buffer.from([3])]));
    assert.notEqual(weightsRoot(await weightsFiles(changed)), expected);
    const renamed = mkdtempSync(join(tmpdir(), 'orrery-weights-'));
    cpSync(d, renamed, { recursive: true });
    renameSync(join(renamed, 'config.json'), join(renamed, 'config.json.bak'));
    assert.notEqual(weightsRoot(await weightsFiles(renamed)), expected);
    const more = mkdtempSync(join(tmpdir(), 'orrery-weights-'));
    cpSync(d, more, { recursive: true });
    writeFileSync(join(more, 'generation_config.json'), '{}');
    assert.notEqual(weightsRoot(await weightsFiles(more)), expected);
    writeFileSync(join(d, '.cache', 'huggingface', 'download.lock'), 'changed, and still not weights');
    assert.equal(weightsRoot(await weightsFiles(d)), expected);
  });

  it('refuses a folder with no files and a list naming a file twice', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'orrery-weights-'));
    mkdirSync(join(empty, '.git'));
    writeFileSync(join(empty, '.git', 'HEAD'), 'ref');
    await assert.rejects(weightsFiles(empty), /^Error: no files under /);
    assert.throws(() => weightsRoot([]), /no files to hash/);
    const f = { path: 'a.safetensors', size: 1, sha256: h(Buffer.from('a')).toString('hex') };
    assert.throws(() => weightsRoot([f, { ...f }]), /a\.safetensors is listed twice/);
  });

  it('prints each file and the root, and says whether it is the same as a root someone states', async () => {
    const d = folder();
    const files = await weightsFiles(d);
    const text = weightsRootText(d, files, expected);
    assert.match(text, /^4 files, 4\.3 kB, under /);
    assert.ok(text.includes(`\nroot ${expected}\n`));
    assert.ok(text.endsWith(`Put it in the model's weights in provider.json: "root": "${expected}". Anyone with the same files gets the same root.`));
    assert.ok(weightsRootText(d, files, expected, expected).endsWith(`The same files as the root ${expected.slice(0, 8)}\u2026${expected.slice(-4)}.`));
    const other = 'ab'.repeat(32);
    assert.ok(weightsRootText(d, files, expected, other).endsWith(`Not the same files as the root abababab\u2026abab: these give ${expected.slice(0, 8)}\u2026${expected.slice(-4)}.`));
  });

  it('goes in a model\'s weights as "root": routers group the nodes that state the same one and show its start', () => {
    assert.equal(weightsProblem({ source: META, root: expected }), null);
    assert.match(weightsProblem({ source: META, root: 'abc' })!, /"root" is the root of the weight files as orrery provider weights <folder> prints it/);
    assert.equal(weightsSay({ ...original, root: expected }), `original: ${META} at 6f6073b, sha256 3b02c9c1\u2026ced8, files root ${expected.slice(0, 8)}\u2026${expected.slice(-4)}, llama3.3 license`);
    const reg = new Registry({} as unknown as Connection, { allowDev: true, measurements: [] });
    const node = (address: string, weights?: Weights) => reg.entries.set(address, { address, account: { active: true, endpoint: 'x' }, manifest: checkManifest(list(weights)), problem: null, checkedAt: 1, tee: null } as unknown as ProviderEntry);
    node('one', { source: META, root: expected });
    node('two', { source: META, root: expected });
    node('three', { source: META, root: 'cd'.repeat(32) });
    const [m] = reg.catalog();
    assert.deepEqual(m.weights?.sources, [{ source: META, root: expected, nodes: 2 }, { source: META, root: 'cd'.repeat(32), nodes: 1 }]);
  });
});
