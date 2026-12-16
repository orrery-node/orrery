import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateByModelRows, privateByModelSentence } from '../src/provider/sealed-only.ts';

test('a node in an enclave counts its answers sealed to the enclave key by model, most first, then by name', () => {
  const rows = privateByModelRows(new Map([['qwen3-32b', 3], ['gpt-oss-120b', 1], ['llama-3.3-70b', 8], ['bge-m3', 3], ['flux-schnell', 0]]));
  assert.deepEqual(rows, [{ model: 'llama-3.3-70b', answers: 8 }, { model: 'bge-m3', answers: 3 }, { model: 'qwen3-32b', answers: 3 }, { model: 'gpt-oss-120b', answers: 1 }]);
  assert.deepEqual(privateByModelRows(new Map()), []);
});

test('orrery provider status says what the private inference since start was for', () => {
  assert.equal(privateByModelSentence([{ model: 'llama-3.3-70b', answers: 8 }, { model: 'qwen3-32b', answers: 3 }, { model: 'gpt-oss-120b', answers: 1 }]),
    'llama-3.3-70b 8, qwen3-32b 3 and gpt-oss-120b 1, of the 12 answers since start sealed to the enclave key');
  assert.equal(privateByModelSentence([{ model: 'qwen3-32b', answers: 1 }]), 'qwen3-32b 1, of the 1 answer since start sealed to the enclave key');
  assert.equal(privateByModelSentence([{ model: 'a', answers: 1200 }, { model: 'b', answers: 1 }]), 'a 1,200 and b 1, of the 1,201 answers since start sealed to the enclave key');
});

test('past six models it names the first five and counts the rest; with nothing private yet it says nothing', () => {
  const many = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'].map((model, i) => ({ model, answers: 7 - i }));
  assert.equal(privateByModelSentence(many), 'm1 7, m2 6, m3 5, m4 4, m5 3 and 2 more models 3, of the 28 answers since start sealed to the enclave key');
  assert.equal(privateByModelSentence([]), null);
  assert.equal(privateByModelSentence(undefined), null);
  assert.equal(privateByModelSentence(null), null);
});
