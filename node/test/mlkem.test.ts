// ML-KEM-768 against NIST's own published values, and the seal that is made with it beside X25519.
import { createHash, diffieHellman, createPublicKey, hkdfSync, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { CT_BYTES, decapsulate, DK_BYTES, EK_BYTES, encapsulate, isKey, keygen, mod } from '../src/mlkem.ts';
import { readMlkemKey } from '../src/provider/key-file.ts';
import { readWire } from '../src/router/registry.ts';
import { decrypt, encrypt, HASHES, isKem, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, sealRequest, sealToNode, wireMessage, type SealedBox } from '../src/seal.ts';
import { secondKey, sealTo } from '../../web/src/lib/sealbox.ts';

const nist = JSON.parse(readFileSync(new URL('./fixtures/mlkem768.json', import.meta.url), 'utf8')) as {
  keygen: { id: number; seed: string; ek: string; dk: string }[];
  encapsulate: { id: number; dk: string; m: string; ct: string; key: string }[];
  decapsulate: { id: number; what: string; dk: string; ct: string; key: string }[];
  isKey: { id: number; ek: string; ok: boolean }[];
};
const raw = (s: string) => new Uint8Array(Buffer.from(s, 'base64')), sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex'), same = (a: Uint8Array, b: Uint8Array, what: string) => assert.equal(Buffer.from(a).toString('hex'), Buffer.from(b).toString('hex'), what);
/** The public half of a private key: it is kept inside it. */
const ekOf = (dk: Uint8Array) => dk.subarray(1152, 1152 + EK_BYTES);

describe('ML-KEM-768', () => {
  it('makes the keys NIST made from the same seeds', () => {
    assert.equal(nist.keygen.length, 25);
    for (const t of nist.keygen) {
      const k = keygen(HASHES, raw(t.seed));
      assert.deepEqual([k.ek.length, k.dk.length, sha(k.ek), sha(k.dk)], [EK_BYTES, DK_BYTES, t.ek, t.dk], `case ${t.id}`);
    }
  });
  it('sends what NIST sent, and both sides end up with the same key', () => {
    for (const t of nist.encapsulate) {
      const { ct, key } = encapsulate(HASHES, ekOf(raw(t.dk)), raw(t.m));
      assert.equal(ct.length, CT_BYTES);
      assert.equal(sha(ct), t.ct, `case ${t.id}`);
      same(key, raw(t.key), `case ${t.id}`);
      same(decapsulate(HASHES, raw(t.dk), ct), raw(t.key), `case ${t.id} back`);
    }
  });
  it('gives a key that helps nobody for something that was changed on the way, the same one NIST gives', () => {
    assert.ok(new Set(nist.decapsulate.map((t) => t.what)).size > 1, 'both whole and changed ones are here');
    for (const t of nist.decapsulate) same(decapsulate(HASHES, raw(t.dk), raw(t.ct)), raw(t.key), `case ${t.id}: ${t.what}`);
  });
  it('knows a key from what is not one', () => {
    assert.deepEqual([...new Set(nist.isKey.map((t) => t.ok))].sort(), [false, true]);
    for (const t of nist.isKey) assert.equal(isKey(raw(t.ek)), t.ok, `case ${t.id}`);
    assert.equal(isKey(new Uint8Array(EK_BYTES - 1)), false);
  });
  it('takes the remainder by a multiplication that is right for every number it can meet', () => {
    let wrong = -1;
    for (let a = 0; a <= 2 * 3328 * 3328 && wrong < 0; a++) if (mod(a) !== a % 3329) wrong = a;
    assert.equal(wrong, -1);
  });
  it('is the same file in the browser', () => {
    assert.equal(readFileSync(new URL('../../web/src/lib/mlkem.ts', import.meta.url), 'utf8'), readFileSync(new URL('../src/mlkem.ts', import.meta.url), 'utf8'));
  });
});

const both = () => ({ ...newEnclaveKey(), mlkem: mlkemKey() });
const prompt = Buffer.from(JSON.stringify({ model: 'm', messages: [{ role: 'user', content: 'What does my landlord owe me?' }] }));
const boxOf = (body: string) => JSON.parse(body) as SealedBox & { wire?: number };

describe('a request sealed to both keys of a node', () => {
  it('opens for the node, and the answer comes back under the same key', () => {
    const node = both(), s = sealToNode({ wire: node.publicKey, wireMlkem: node.mlkem.ek }, prompt), box = boxOf(s.body);
    assert.deepEqual(Object.keys(box), ['wire', 'epk', 'kem', 'box']);
    assert.ok(isKem(box.kem));
    const opened = openRequest(node, box);
    assert.deepEqual(opened.plaintext, prompt);
    assert.equal(decrypt(s.key, encrypt(opened.key, Buffer.from('Two months.'))).toString(), 'Two months.');
  });
  it('stays shut for somebody who has worked out the X25519 key, and for somebody with only the other one', () => {
    const node = both(), box = boxOf(sealToNode({ wire: node.publicKey, wireMlkem: node.mlkem.ek }, prompt).body);
    const { mlkem: _, ...broken } = node;
    assert.throws(() => openRequest(broken, box), /does not hold/);
    assert.throws(() => openRequest({ ...node, mlkem: mlkemKey() }, box), 'another second key');
    assert.throws(() => openRequest({ ...newEnclaveKey(), mlkem: node.mlkem }, box), 'another first key');
    // Everything that X25519 alone gives away, put through both of the key schedules there are.
    const epk = Buffer.from(box.epk, 'base64'), shared = diffieHellman({ privateKey: node.privateKey, publicKey: createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), epk]), format: 'der', type: 'spki' }) });
    const kem = Buffer.from(box.kem!, 'base64');
    for (const [ikm, salt, info] of [[shared, Buffer.concat([epk, node.publicKey]), 'orrery/seal/1'], [shared, Buffer.concat([epk, node.publicKey, kem, node.mlkem.ek]), 'orrery/seal/2'], [Buffer.concat([shared, Buffer.alloc(32)]), Buffer.concat([epk, node.publicKey, kem, node.mlkem.ek]), 'orrery/seal/2']] as const) {
      assert.throws(() => decrypt(Buffer.from(hkdfSync('sha256', ikm, salt, info, 32)), Buffer.from(box.box, 'base64')));
    }
  });
  it('does not open when any part of it was changed, left out or taken from another one', () => {
    const node = both(), to = { wire: node.publicKey, wireMlkem: node.mlkem.ek }, a = boxOf(sealToNode(to, prompt).body), b = boxOf(sealToNode(to, prompt).body);
    const turned = Buffer.from(a.kem!, 'base64');
    turned[700] ^= 1;
    const { kem: _, ...without } = a;
    for (const bad of [{ ...a, kem: turned.toString('base64') }, without, { ...a, kem: b.kem }, { ...a, epk: b.epk }, { ...a, box: b.box }, { ...a, kem: a.kem!.slice(0, -4) }, { ...a, kem: '' }, { ...a, kem: null as unknown as string }]) assert.throws(() => openRequest(node, bad));
    assert.deepEqual(openRequest(node, a).plaintext, prompt);
  });
  it('a node with one key is sealed to as before, and a node with two still opens what older routers send', () => {
    const old = newEnclaveKey(), node = both();
    assert.deepEqual(Object.keys(boxOf(sealToNode({ wire: old.publicKey, wireMlkem: null }, prompt).body)), ['wire', 'epk', 'box']);
    assert.deepEqual(openRequest(old, boxOf(sealToNode({ wire: old.publicKey }, prompt).body)).plaintext, prompt);
    assert.deepEqual(openRequest(node, boxOf(sealRequest(node.publicKey, prompt, 'wire').body)).plaintext, prompt);
  });
  it('is made the same way to the key of an enclave, with the node\u2019s second key beside it', () => {
    const node = both(), enclave = { ...newEnclaveKey(), mlkem: node.mlkem }, box = JSON.parse(sealRequest(enclave.publicKey, prompt, 'sealed', node.mlkem.ek).body) as SealedBox & { sealed?: number };
    assert.deepEqual(Object.keys(box), ['sealed', 'epk', 'kem', 'box']);
    assert.deepEqual(openRequest(enclave, box).plaintext, prompt);
    assert.throws(() => openRequest(node, box), 'the node\u2019s own first key does not open it');
    assert.throws(() => openRequest({ ...enclave, mlkem: undefined }, box));
  });
  it('never makes the second key out of the first', () => {
    const a = both(), b = both();
    assert.notDeepEqual(a.mlkem.seed, b.mlkem.seed);
    assert.equal(a.mlkem.seed.length, 64);
    assert.equal(a.mlkem.seed.includes(a.secret), false);
    assert.notDeepEqual(mlkemKey(Buffer.concat([a.secret, a.secret])).ek, a.mlkem.ek);
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(node, /existsSync\(mlkemPath\) \? readMlkemKey\(mlkemPath\) : mlkemKey\(\);/);
  });
});

describe('the second key a node shows', () => {
  const nodeKey = Keypair.generate(), wire = both(), sign = (b: Buffer, by = nodeKey) => Buffer.from(signerOf(by)(b)).toString('hex');
  const shown = { key: wire.publicKey.toString('hex'), sig: sign(wireMessage(wire.publicKey)), mlkem: wire.mlkem.ek.toString('base64'), mlkemSig: sign(mlkemMessage(wire.publicKey, wire.mlkem.ek)) };
  it('counts only with the signature of the node on the listing, over both keys', () => {
    assert.deepEqual(readWire(shown, nodeKey.publicKey)?.mlkem, wire.mlkem.ek);
    const other = both();
    for (const [bad, what] of [
      [{ ...shown, mlkemSig: sign(mlkemMessage(wire.publicKey, wire.mlkem.ek), Keypair.generate()) }, 'signed by somebody else'],
      [{ ...shown, mlkem: other.mlkem.ek.toString('base64') }, 'another key under the same signature'],
      [{ ...shown, mlkemSig: sign(mlkemMessage(other.publicKey, wire.mlkem.ek)) }, 'signed next to another first key'],
      [{ ...shown, mlkem: wire.mlkem.ek.subarray(1).toString('base64') }, 'cut short'],
      [{ ...shown, mlkem: 7 }, 'not text'],
      [{ ...shown, mlkemSig: undefined }, 'without a signature'],
      [{ key: shown.key, sig: shown.sig }, 'an older node'],
    ] as const) {
      const w = readWire(bad, nodeKey.publicKey);
      assert.ok(w, `${what}: the first key still counts`);
      assert.equal(w.mlkem, null, what);
    }
  });
  it('is read by the browser in the same way, which then seals what the node opens', async () => {
    const k = { ...shown, node: Buffer.from(nodeKey.publicKey.toBytes()).toString('hex') };
    same(secondKey(k)!, wire.mlkem.ek, 'the key');
    assert.equal(secondKey({ ...k, mlkemSig: shown.sig }), null);
    assert.equal(secondKey({ ...k, mlkem: undefined }), null);
    const box = await sealTo(k, { model: 'm', q: 'From a browser' });
    assert.ok(isKem(box.kem));
    const opened = openRequest(wire, box);
    assert.deepEqual(JSON.parse(opened.plaintext.toString('utf8')), { model: 'm', q: 'From a browser' });
    assert.equal(await box.open(encrypt(opened.key, Buffer.from('To a browser')).toString('base64')), 'To a browser');
    const { mlkem: _, ...broken } = wire;
    assert.throws(() => openRequest(broken, box));
    // A second key nobody signed is passed over, and the first one still seals.
    const one = await sealTo({ ...k, mlkemSig: '' }, { q: 1 });
    assert.equal(one.kem, undefined);
    assert.equal(openRequest(wire, one).plaintext.toString('utf8').trim(), '{"q":1}');
  });
  it('comes back from its file the same after a restart, and a file that was cut short stops the node', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'mlkem-')), 'wire-mlkem.key'), k = mlkemKey(randomBytes(64));
    writeFileSync(path, k.seed.toString('hex'));
    assert.deepEqual(readMlkemKey(path).ek, k.ek);
    writeFileSync(path, k.seed.toString('hex').slice(0, 90));
    assert.throws(() => readMlkemKey(path), /wire-mlkem\.key does not hold a whole key \(128 hex characters; it has 90\)/);
  });
});
