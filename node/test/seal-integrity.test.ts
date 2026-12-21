import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decrypt, encrypt, enclaveKeyFromSecret, newEnclaveKey, openRequest, sealRequest } from '../src/seal.ts';

const prompt = Buffer.from('{"model":"gpt-oss-120b","messages":[{"role":"user","content":"my medical history"}]}');
const wireOf = (body: string) => JSON.parse(body) as { sealed?: 1; wire?: 1; epk: string; box: string };
const flip = (b64: string, at: number) => { const b = Buffer.from(b64, 'base64'); b[at] ^= 0x01; return b.toString('base64'); };

test('an enclave key rebuilt from its 32-byte secret is the same key, so a sealed prompt opens after a restart', () => {
  const k = newEnclaveKey();
  assert.equal(k.secret.length, 32);
  assert.equal(k.publicKey.length, 32);
  const again = enclaveKeyFromSecret(k.secret);
  assert.deepEqual(again.publicKey, k.publicKey);
  assert.deepEqual(openRequest(again, wireOf(sealRequest(k.publicKey, prompt).body)).plaintext, prompt);
});

test('one bit changed anywhere in a sealed prompt, in its nonce, its ciphertext or its tag, and it does not open', () => {
  const k = newEnclaveKey();
  const w = wireOf(sealRequest(k.publicKey, prompt).body);
  const len = Buffer.from(w.box, 'base64').length;
  for (const at of [0, 11, 12, 12 + Math.floor(prompt.length / 2), len - 17, len - 16, len - 1]) assert.throws(() => openRequest(k, { epk: w.epk, box: flip(w.box, at) }), Error, `bit at byte ${at}`);
  assert.deepEqual(openRequest(k, w).plaintext, prompt);
});

test('a sealed prompt opened with another request\u2019s one-time key, or with its key changed, does not open', () => {
  const k = newEnclaveKey();
  const a = wireOf(sealRequest(k.publicKey, prompt).body);
  const b = wireOf(sealRequest(k.publicKey, prompt).body);
  assert.throws(() => openRequest(k, { epk: b.epk, box: a.box }));
  assert.throws(() => openRequest(k, { epk: flip(a.epk, 3), box: a.box }));
});

test('the same prompt sealed twice to the same enclave looks unrelated on the way: a new one-time key and a new box each time', () => {
  const k = newEnclaveKey();
  const one = sealRequest(k.publicKey, prompt);
  const two = sealRequest(k.publicKey, prompt);
  assert.notEqual(wireOf(one.body).epk, wireOf(two.body).epk);
  assert.notEqual(wireOf(one.body).box, wireOf(two.body).box);
  assert.notDeepEqual(one.key, two.key);
  assert.deepEqual(openRequest(k, wireOf(two.body)).plaintext, prompt);
});

test('an answer sealed for one request opens only with that request\u2019s key, never another\u2019s', () => {
  const k = newEnclaveKey();
  const mine = sealRequest(k.publicKey, prompt);
  const theirs = sealRequest(k.publicKey, prompt);
  const answer = encrypt(openRequest(k, wireOf(mine.body)).key, Buffer.from('the answer'));
  assert.equal(decrypt(mine.key, answer).toString(), 'the answer');
  assert.throws(() => decrypt(theirs.key, answer));
});

test('a box too short to hold its nonce and tag is refused as such, before any decryption is tried', () => {
  const key = Buffer.alloc(32, 7);
  assert.throws(() => decrypt(key, Buffer.alloc(27)), /sealed box too short/);
  assert.equal(decrypt(key, encrypt(key, Buffer.alloc(0))).length, 0);
  assert.equal(encrypt(key, Buffer.from('abc')).length, 12 + 3 + 16);
});
