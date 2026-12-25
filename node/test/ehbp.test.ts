// Sealing a request body to an enclave the way the published protocol says: against its own conformance cases, against a
// test vector of RFC 9180, and round trip in pieces of every size.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPublicKey, diffieHellman, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { answerKeys, answerSealer, chunkNonce, exported, keyConfig, openBody, readKeyConfig, schedule, sealBody, SealedAnswer } from '../src/tee/ehbp.ts';
import { enclaveKeyFromSecret, newEnclaveKey } from '../src/seal.ts';

const file = (name: string) => readFileSync(new URL(`./fixtures/enclaved/${name}`, import.meta.url));
type Case = { id: string; operation: string; inputs: Record<string, string>; expect: { outcome: string; body_hex?: string; bytes_emitted_before_error?: number } };
const cases = JSON.parse(file('ehbp-conformance.json').toString()) as Case[];
const hex = (s: string) => Buffer.from(s, 'hex');
/** Cases for the post-quantum key exchange, which this does not speak: it reads past such a key and never picks it. */
const hybrid = (c: Case) => /mlkem/.test(c.id);

test('answer keys, chunk nonces and answers match every published case', () => {
  let ran = 0;
  for (const c of cases.filter((x) => x.operation !== 'parse_config' && !hybrid(x))) {
    const i = c.inputs;
    let out: Buffer = Buffer.alloc(0);
    const run = () => {
      if (c.operation === 'derive_keys') { const k = answerKeys(hex(i.exportedSecret), i.requestEnc, i.responseNonce); out = Buffer.concat([k.key, k.nonce]); return; }
      if (c.operation === 'compute_nonce') { out = chunkNonce(hex(i.nonceBase), BigInt(`0x${i.seqHex}`)); return; }
      const a = new SealedAnswer({ enc: i.requestEnc, secret: hex(i.exportedSecret) }, i.responseNonce);
      const body = hex(i.encryptedResponse);
      const step = c.operation === 'decrypt_response_streaming' ? 3 : Math.max(1, body.length);
      for (let at = 0; at < body.length; at += step) for (const p of a.push(body.subarray(at, at + step))) out = Buffer.concat([out, p]);
      a.end();
    };
    if (c.expect.outcome === 'ok') { run(); assert.equal(out.toString('hex'), c.expect.body_hex, c.id); }
    else {
      assert.throws(run, Error, c.id);
      // What opened before the failure is a true beginning of the answer; nothing of the failing chunk comes out.
      if (c.expect.bytes_emitted_before_error !== undefined) assert.equal(out.length, c.expect.bytes_emitted_before_error, c.id);
    }
    ran += 1;
  }
  assert.ok(ran >= 25, `${ran} cases ran`);
});

test('key configs: the X25519 key of every published case, and a refusal of each broken one', () => {
  let ran = 0;
  for (const c of cases.filter((x) => x.operation === 'parse_config' && !hybrid(x))) {
    if (c.expect.outcome === 'ok') assert.equal(readKeyConfig(hex(c.inputs.config)).toString('hex'), c.expect.body_hex, c.id);
    else assert.throws(() => readKeyConfig(hex(c.inputs.config)), Error, c.id);
    ran += 1;
  }
  assert.ok(ran >= 15, `${ran} cases ran`);
});

test('a config with a post-quantum key beside the X25519 one gives the X25519 one, in either order', () => {
  const real = file('hpke-keys.bin');
  const key = readKeyConfig(real);
  assert.equal(key.toString('hex'), '6329b8ac3d4d6f03215e03847f3e388d267c40b785525b55ad4ae6550b4c3e41');
  const first = keyConfig(key), second = real.subarray(first.length);
  assert.deepEqual(real.subarray(0, first.length), first);
  assert.deepEqual(readKeyConfig(Buffer.concat([second, first])), key);
  assert.throws(() => readKeyConfig(second), /no X25519 key/);
});

test('the key schedule is the one RFC 9180 publishes for this suite', () => {
  const v = JSON.parse(file('hpke-x25519-sha256-aes256gcm.json').toString()) as Record<string, string> & { exports: { exporter_context: string; L: number; exported_value: string }[] };
  const eph = enclaveKeyFromSecret(hex(v.skEm));
  assert.equal(eph.publicKey.toString('hex'), v.enc);
  const to = createPublicKey({ key: Buffer.concat([hex('302a300506032b656e032100'), hex(v.pkRm)]), format: 'der', type: 'spki' });
  const c = schedule(diffieHellman({ privateKey: eph.privateKey, publicKey: to }), hex(v.enc), hex(v.pkRm), hex(v.info));
  assert.equal(c.key.toString('hex'), v.key);
  assert.equal(c.nonce.toString('hex'), v.base_nonce);
  assert.equal(c.exporter.toString('hex'), v.exporter_secret);
  for (const e of v.exports) assert.equal(exported(c, hex(e.exporter_context), e.L).toString('hex'), e.exported_value);
});

test('a body and its answer go there and back, however the pieces fall', () => {
  const enclave = newEnclaveKey();
  for (const size of [1, 31, 32 * 1024, 32 * 1024 + 1, 200_000]) {
    const ask = randomBytes(size);
    const s = sealBody(enclave.publicKey, ask);
    assert.ok(!s.body.includes(ask.subarray(0, Math.min(16, size))) || size < 8);
    const opened = openBody(enclave, s.enc, s.body);
    assert.deepEqual(opened.plaintext, ask);
    assert.deepEqual(opened.secret, s.secret);
    const nonce = randomBytes(32).toString('hex'), seal = answerSealer(opened.secret, s.enc, nonce);
    const pieces = ['data: {"a":1}\n\n', 'data: ', '[DONE]\n\n'].map((t) => Buffer.from(t));
    const wire = Buffer.concat([...pieces.map(seal), Buffer.alloc(4)]);
    for (const step of [1, 5, 19, wire.length]) {
      const a = new SealedAnswer(s, nonce);
      const got: Buffer[] = [];
      for (let at = 0; at < wire.length; at += step) got.push(...a.push(wire.subarray(at, at + step)));
      a.end();
      assert.equal(Buffer.concat(got).toString(), 'data: {"a":1}\n\ndata: [DONE]\n\n');
    }
  }
});

test('another key, another request and an answer nobody sealed are all refused', () => {
  const enclave = newEnclaveKey(), other = newEnclaveKey();
  const s = sealBody(enclave.publicKey, Buffer.from('{"q":1}')), t = sealBody(enclave.publicKey, Buffer.from('{"q":1}'));
  assert.notEqual(s.enc, t.enc);
  assert.throws(() => openBody(other, s.enc, s.body), /did not open/);
  assert.throws(() => openBody(enclave, t.enc, s.body), /did not open/);
  const nonce = randomBytes(32).toString('hex');
  const wire = answerSealer(openBody(enclave, s.enc, s.body).secret, s.enc, nonce)(Buffer.from('yes'));
  assert.throws(() => new SealedAnswer(t, nonce).push(wire), /did not open/);
  const none = new SealedAnswer(s, nonce);
  assert.throws(() => none.end(), /nothing in the answer opened/);
  const cut = new SealedAnswer(s, nonce);
  cut.push(wire.subarray(0, wire.length - 1));
  assert.throws(() => cut.end(), /middle of a chunk/);
  assert.throws(() => new SealedAnswer(s, 'zz'.repeat(32)), /not 32 bytes in hex/);
  assert.throws(() => sealBody(enclave.publicKey, Buffer.alloc(0)), /empty body/);
  assert.throws(() => sealBody(Buffer.alloc(31), Buffer.from('x')), /32 bytes/);
});

test('a key that every secret would agree on is refused, not sealed to', () => {
  assert.throws(() => sealBody(Buffer.alloc(32), Buffer.from('x')));
});
