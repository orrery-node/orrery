import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { weightsProblem } from '../src/manifest.ts';
import { cardFields, snapshotWeights, weightsFiles, weightsRoot, weightsRootText } from '../src/weights-root.ts';

const REV = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const ROOT = 'ab'.repeat(32);

function snapshot(repo: string, card: string | null, rev = REV): string {
  const dir = join(mkdtempSync(join(tmpdir(), 'orrery-hub-')), `models--${repo.replace('/', '--')}`, 'snapshots', rev);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'model.safetensors'), Buffer.alloc(64, 7));
  if (card !== null) writeFileSync(join(dir, 'README.md'), card);
  return dir;
}

describe('orrery provider weights reads a Hugging Face snapshot and prints the whole statement', () => {
  it('reads a model card front matter: values, lists under a key, inline lists, quotes', () => {
    const f = cardFields('---\nlicense: "llama3.3"\nbase_model:\n  - meta-llama/Llama-3.3-70B-Instruct\n  - other/thing\ntags: [awq, 4bit]\nlibrary_name: transformers\n---\n# card\nlicense: not this\n');
    assert.deepEqual(f.license, ['llama3.3']);
    assert.deepEqual(f.base_model, ['meta-llama/Llama-3.3-70B-Instruct', 'other/thing']);
    assert.deepEqual(f.tags, ['awq', '4bit']);
    assert.deepEqual(f.library_name, ['transformers']);
    assert.deepEqual(cardFields('# no front matter\nlicense: mit\n'), {});
  });

  it('another maker’s quant of a model is derived from it, with source, revision, license and root', () => {
    const s = snapshotWeights(snapshot('casperhansen/llama-3.3-70b-instruct-awq', '---\nlicense: llama3.3\nbase_model:\n- meta-llama/Llama-3.3-70B-Instruct\n---\n'), ROOT)!;
    assert.deepEqual(s, { weights: { source: 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq', revision: REV, license: 'llama3.3', derivedFrom: 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct', root: ROOT } });
    assert.equal(weightsProblem(s.weights), null);
  });

  it('the maker’s own release reads as the original, with its base named in a note; a license named "other" uses license_name', () => {
    const s = snapshotWeights(snapshot('meta-llama/Llama-3.3-70B-Instruct', '---\nlicense: other\nlicense_name: llama3.3\nbase_model: meta-llama/Llama-3.1-70B\n---\n'), ROOT)!;
    assert.deepEqual(s, { weights: { source: 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct', revision: REV, license: 'llama3.3', root: ROOT }, sameMakerBase: 'meta-llama/Llama-3.1-70B' });
  });

  it('no card still gives source, revision and root; a card naming the repo itself as base adds nothing; a bad license is left out', () => {
    assert.deepEqual(snapshotWeights(snapshot('Qwen/Qwen3-32B', null), ROOT), { weights: { source: 'huggingface.co/Qwen/Qwen3-32B', revision: REV, root: ROOT } });
    assert.deepEqual(snapshotWeights(snapshot('Qwen/Qwen3-32B', '---\nbase_model: Qwen/Qwen3-32B\n---\n'), ROOT), { weights: { source: 'huggingface.co/Qwen/Qwen3-32B', revision: REV, root: ROOT } });
    assert.deepEqual(snapshotWeights(snapshot('Qwen/Qwen3-32B', `---\nlicense: ${'x'.repeat(80)}\n---\n`), ROOT)?.weights.license, undefined);
  });

  it('one file inside a snapshot reads the same; a folder that is not a snapshot gives nothing', () => {
    const dir = snapshot('bartowski/Llama-3.3-70B-Instruct-GGUF', '---\nbase_model: meta-llama/Llama-3.3-70B-Instruct\n---\n');
    assert.equal(snapshotWeights(join(dir, 'model.safetensors'), ROOT)?.weights.derivedFrom, 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct');
    const plain = mkdtempSync(join(tmpdir(), 'orrery-plain-'));
    writeFileSync(join(plain, 'model.gguf'), 'x');
    assert.equal(snapshotWeights(plain, ROOT), null);
    const deeper = join(dir, 'sub');
    mkdirSync(deeper);
    writeFileSync(join(deeper, 'a.bin'), 'x');
    assert.equal(snapshotWeights(deeper, ROOT), null);
  });

  it('the printed statement pastes as it is, and a plain folder prints what it always did', async () => {
    const dir = snapshot('casperhansen/llama-3.3-70b-instruct-awq', '---\nlicense: llama3.3\nbase_model:\n- meta-llama/Llama-3.3-70B-Instruct\n---\n');
    const files = await weightsFiles(dir);
    const root = weightsRoot(files);
    const snap = snapshotWeights(dir, root)!;
    const text = weightsRootText(dir, files, root, undefined, snap);
    const line = text.split('\n').find((l) => l.startsWith('"weights": '))!;
    assert.deepEqual((JSON.parse(`{${line}}`) as { weights: unknown }).weights, snap.weights);
    assert.ok(text.includes(`A Hugging Face snapshot of casperhansen/llama-3.3-70b-instruct-awq at ${REV}, llama3.3 license, derived from meta-llama/Llama-3.3-70B-Instruct (the base_model its card names, another maker's). Put this in the model in provider.json:`));
    assert.ok(text.endsWith('Anyone with the same files gets the same root.'));
    const own = snapshotWeights(snapshot('meta-llama/Llama-3.3-70B-Instruct', '---\nbase_model: meta-llama/Llama-3.1-70B\n---\n'), root)!;
    assert.ok(weightsRootText(dir, files, root, undefined, own).includes('Its card names meta-llama/Llama-3.1-70B as its base_model, from the same maker, so this reads as the original; add "derivedFrom" if these weights are not.'));
    assert.equal(weightsRootText(dir, files, root).split('\n').at(-1), `Put it in the model's weights in provider.json: "root": "${root}". Anyone with the same files gets the same root.`);
    assert.equal(weightsRootText(dir, files, root, root, snap).split('\n').at(-1), `The same files as the root ${root.slice(0, 8)}…${root.slice(-4)}.`);
  });
});
