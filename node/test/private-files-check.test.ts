import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { privateFilesCheckLine } from '../src/provider/check.ts';

const ROOT = 'dfea138b34acb8dcf994595ed7b1853d05ed78cfcb2ebde524aed6a46bacca26';
const OTHER = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const gpt = { id: 'gpt-oss-120b', weights: { source: 'huggingface.co/openai/gpt-oss-120b', root: ROOT } };
const tee = { mode: 'tdx' };

describe('provider check on a node in an enclave: the names that hold a private prompt to its weight files', () => {
  it('names <model>:private:root-<first 8> for each model that states a files root, and passes when every one does', () => {
    assert.deepEqual(privateFilesCheckLine({ tee, models: [gpt] }), {
      ok: true, what: 'private files',
      detail: 'gpt-oss-120b:private:root-dfea138b reaches this node sealed: a client can hold a private prompt to this enclave and to the weight files it states',
    });
    assert.deepEqual(privateFilesCheckLine({ tee, models: [gpt, { id: 'qwen3-32b', weights: { source: 'huggingface.co/Qwen/Qwen3-32B', root: OTHER } }] })?.detail,
      'gpt-oss-120b:private:root-dfea138b and qwen3-32b:private:root-1db62946 reach this node sealed: a client can hold a private prompt to this enclave and to the weight files it states');
  });

  it('names the models that state no files root, a source alone included, and what to run', () => {
    const line = privateFilesCheckLine({ tee, models: [{ id: 'qwen3-32b' }, gpt, { id: 'llama-3.3-70b', weights: { source: 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct' } }] });
    assert.equal(line?.ok, null);
    assert.equal(line?.detail, 'gpt-oss-120b:private:root-dfea138b reaches this node sealed: a client can hold a private prompt to this enclave and to the weight files it states. qwen3-32b and llama-3.3-70b state no files root, so such a request never reaches them here; orrery provider weights <folder> gives a model\u2019s files root; add it to "weights" in provider.json, then provider register');
  });

  it('says a :private request held to weight files never reaches the enclave when no model states a files root, a malformed one included', () => {
    const line = privateFilesCheckLine({ tee, models: [{ id: 'qwen3-32b' }, { id: 'gpt-oss-120b', weights: { source: 'huggingface.co/openai/gpt-oss-120b', root: 'dfea138b' } }] });
    assert.equal(line?.ok, null);
    assert.equal(line?.detail, 'no model here states a files root, so a :private request held to weight files (<model>:private:root-\u2026) never reaches this enclave. orrery provider weights <folder> gives a model\u2019s files root; add it to "weights" in provider.json, then provider register');
  });

  it('has no line outside an enclave', () => {
    assert.equal(privateFilesCheckLine({ tee: null, models: [gpt] }), null);
    assert.equal(privateFilesCheckLine({ models: [gpt] }), null);
  });

  it('runs in provider check right after the sealed only line', () => {
    const src = readFileSync(new URL('../src/provider/check.ts', import.meta.url), 'utf8');
    assert.match(src, /if \(sealedOnly\) out\.push\(sealedOnly\);\n\s*const privateFiles = privateFilesCheckLine\(cfg[^\n]*\);\n\s*if \(privateFiles\) out\.push\(privateFiles\);/);
  });
});
