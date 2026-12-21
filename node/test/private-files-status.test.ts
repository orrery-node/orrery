import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { privateFilesStatusSentence } from '../src/provider/sealed-only.ts';
import { privateFilesNames } from '../src/router/enclaves.ts';

const root = (c: string) => c.repeat(64);

test('the names that reach an enclave held to weight files come from each model that states a whole files root', () => {
  assert.deepEqual(privateFilesNames([
    { id: 'gpt-oss-120b', weights: { source: 'huggingface.co/openai/gpt-oss-120b', root: root('c') } },
    { id: 'qwen3-32b' },
    { id: 'llama-3.3-70b', weights: { root: 'cdc1090e' } },
    { id: 'bge-m3', weights: { root: root('A') } },
    { id: 'flux-schnell', weights: { root: root('0') } },
  ]), ['gpt-oss-120b:private:root-cccccccc', 'flux-schnell:private:root-00000000']);
  assert.deepEqual(privateFilesNames([]), []);
});

test('orrery provider status names them on a node in an enclave, or says none of its models states a files root', () => {
  assert.equal(privateFilesStatusSentence(['gpt-oss-120b:private:root-cdc1090e']),
    'gpt-oss-120b:private:root-cdc1090e reaches this node sealed, as a router that verifies its enclave names it in orrery enclaves');
  assert.equal(privateFilesStatusSentence(['a:private:root-11111111', 'b:private:root-22222222', 'c:private:root-33333333']),
    'a:private:root-11111111, b:private:root-22222222 and c:private:root-33333333 reach this node sealed, as a router that verifies its enclave names them in orrery enclaves');
  assert.equal(privateFilesStatusSentence([]),
    'none: no model in this node\u2019s price list states a files root, so a :private request held to weight files (<model>:private:root-\u2026) never reaches it; orrery provider weights <folder> gives one');
  assert.equal(privateFilesStatusSentence(undefined), null);
  assert.equal(privateFilesStatusSentence(null), null);
});

test('the node says them in its status only in an enclave, from the same function the router lists them with, and the CLI prints the line', () => {
  const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
  const enclaves = readFileSync(new URL('../src/router/enclaves.ts', import.meta.url), 'utf8');
  const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
  assert.match(node, /\.\.\.\(this\.enclave \? \{ privateFiles: privateFilesNames\(this\.cfg\.models\) \} : \{\}\),/);
  assert.match(enclaves, /privateFiles: e\.tee!\.verified \? privateFilesNames\(e\.manifest\?\.models \?\? \[\]\) : \[\],/);
  assert.match(cli, /privateFilesStatusSentence\(s\.privateFiles\) \? \[`  private files         \$\{privateFilesStatusSentence\(s\.privateFiles\)\}`\] : \[\]/);
  assert.equal('  private files         '.length, '  private by model      '.length);
});
