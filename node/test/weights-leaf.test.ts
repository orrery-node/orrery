import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { weightsLeaf } from '../src/weights-root.ts';

const sha = (...b: Buffer[]) => createHash('sha256').update(Buffer.concat(b)).digest();
const fileSha = 'ab'.repeat(32);

test('one weight file is the leaf sha256(0x00, sha256 of its path, its size as 8 bytes big-endian, its sha256)', () => {
  const size = Buffer.from('0000000000000400', 'hex');
  const want = sha(Buffer.from([0]), sha(Buffer.from('model-00001-of-00002.safetensors')), size, Buffer.from(fileSha, 'hex'));
  assert.equal(weightsLeaf({ path: 'model-00001-of-00002.safetensors', size: 1024, sha256: fileSha }).toString('hex'), want.toString('hex'));
});

test('a shard past 4 GB keeps its whole size in the leaf', () => {
  const big = weightsLeaf({ path: 'model.safetensors', size: 5_000_000_000, sha256: fileSha });
  const want = sha(Buffer.from([0]), sha(Buffer.from('model.safetensors')), Buffer.from('000000012a05f200', 'hex'), Buffer.from(fileSha, 'hex'));
  assert.equal(big.toString('hex'), want.toString('hex'));
  assert.notEqual(big.toString('hex'), weightsLeaf({ path: 'model.safetensors', size: 5_000_000_000 % 2 ** 32, sha256: fileSha }).toString('hex'));
});

test('a different path, size or file hash is a different leaf, and a path is hashed as UTF-8', () => {
  const base = { path: 'tokenizer.json', size: 7, sha256: fileSha };
  const leaf = weightsLeaf(base).toString('hex');
  assert.notEqual(weightsLeaf({ ...base, path: 'Tokenizer.json' }).toString('hex'), leaf);
  assert.notEqual(weightsLeaf({ ...base, size: 8 }).toString('hex'), leaf);
  assert.notEqual(weightsLeaf({ ...base, sha256: 'cd'.repeat(32) }).toString('hex'), leaf);
  assert.equal(weightsLeaf(base).toString('hex'), leaf);
  const accented = weightsLeaf({ path: 'poids/modèle.bin', size: 1, sha256: fileSha });
  assert.equal(accented.toString('hex'), sha(Buffer.from([0]), sha(Buffer.from('poids/modèle.bin', 'utf8')), Buffer.from('0000000000000001', 'hex'), Buffer.from(fileSha, 'hex')).toString('hex'));
});
