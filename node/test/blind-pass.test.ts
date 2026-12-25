import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { blind, dayKey, deriveKey, good, sign, signedByKey, unblind } from '../../web/src/lib/blindpass.ts';

// The pass a holder uses to ask without saying which holder is asking, held to the numbers printed in RFC 9497.
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const un = (h: string) => Uint8Array.from(Buffer.from(h, 'hex'));
/** The RFC writes scalars as 32 bytes, lowest first. */
const scalar = (h: string) => BigInt(`0x${Buffer.from(h, 'hex').reverse().toString('hex')}`);

// RFC 9497, A.1.2: ristretto255-SHA512, VOPRF mode.
const KEY = deriveKey(un('a3'.repeat(32)), un('74657374206b6579'));
const R = '222a5e897cf59db8145db8d16e597e8facb80ae7d4e26d9881aa6f61d645fc0e', B = '64d37aed22a27f5191de1c1d69fadb899d8862b58eb4220029e036ec4c1f6706';
const OUT1 = 'b58cfbe118e0cb94d79b5fd6a6dafb98764dff49c14e1770b566e42402da1a7da4d8527693914139caee5bd03903af43a491351d23b430948dd50cde10d32b3c';
const OUT2 = '8a9a2f3c7f085b65933594309041fc1898d42d0858e59f90814ae90571a6df60356f4610bf816f27afdd84f47719e480906d27ecd994985890e5f539e7ea74b6';
const VECTORS = [
  {
    of: 'one', input: ['00'], blind: [B], r: R, output: [OUT1],
    given: ['863f330cc1a1259ed5a5998a23acfd37fb4351a793a5b3c090b642ddc439b945'], signed: ['aa8fa048764d5623868679402ff6108d2521884fa138cd7f9c7669a9a014267e'],
    proof: 'ddef93772692e535d1a53903db24367355cc2cc78de93b3be5a8ffcc6985dd066d4346421d17bf5117a2a1ff0fcb2a759f58a539dfbe857a40bce4cf49ec600d',
  },
  {
    of: 'another', input: ['5a'.repeat(17)], blind: [B], r: R, output: [OUT2],
    given: ['cc0b2a350101881d8a4cba4c80241d74fb7dcbfde4a61fde2f91443c2bf9ef0c'], signed: ['60a59a57208d48aca71e9e850d22674b611f752bed48b36f7a91b372bd7ad468'],
    proof: '401a0da6264f8cf45bb2f5264bc31e109155600babb3cd4e5af7d181a2c9dc0a67154fabf031fd936051dec80b0b6ae29c9503493dde7393b722eafdf5a50b02',
  },
  {
    of: 'two at once', input: ['00', '5a'.repeat(17)], blind: [B, R], r: '419c4f4f5052c53c45f3da494d2b67b220d02118e0857cdbcf037f9ea84bbe0c', output: [OUT1, OUT2],
    given: ['863f330cc1a1259ed5a5998a23acfd37fb4351a793a5b3c090b642ddc439b945', '90a0145ea9da29254c3a56be4fe185465ebb3bf2a1801f7124bbbadac751e654'],
    signed: ['aa8fa048764d5623868679402ff6108d2521884fa138cd7f9c7669a9a014267e', 'cc5ac221950a49ceaa73c8db41b82c20372a4c8d63e5dded2db920b7eee36a2a'],
    proof: 'cc203910175d786927eeb44ea847328047892ddf8590e723c37205cb74600b0a5ab5337c8eb4ceae0494c2cf89529dcf94572ed267473d567aeed6ab873dee08',
  },
];

describe('a blind pass', () => {
  it('has the key the RFC has', () => {
    assert.equal(KEY.secret, scalar('e6f73f344b79b379f1a0dd37e07ff62e38d9f71345ce62ae3a9bc60b04ccd909'));
    assert.equal(hex(KEY.publicKey), 'c803e2cc6b05fc15064549b5920659ca4a77b2cca6f04f6b357009335476ad4e');
  });

  for (const v of VECTORS) {
    it(`blinds, signs, proves and finishes as the RFC does: ${v.of}`, () => {
      const mine = v.input.map((x, i) => blind(un(x), scalar(v.blind[i])));
      assert.deepEqual(mine.map((b) => hex(b.element)), v.given);
      const s = sign(KEY, mine.map((b) => b.element), scalar(v.r));
      assert.deepEqual(s.elements.map(hex), v.signed);
      assert.equal(hex(s.proof), v.proof);
      assert.deepEqual(unblind(KEY.publicKey, mine, s).map((p) => hex(p.output)), v.output);
    });
  }

  it('is good for the key that signed it and for no other', () => {
    const key = dayKey(un('07'.repeat(32)), '2026-12-25'), next = dayKey(un('07'.repeat(32)), '2026-12-26');
    const mine = Array.from({ length: 5 }, () => blind()), passes = unblind(key.publicKey, mine, sign(key, mine.map((b) => b.element)));
    assert.ok(passes.every((p) => good(key, p)));
    assert.ok(!good(next, passes[0]), 'yesterday\u2019s pass ends with its day');
    assert.ok(!good(key, { ...passes[0], input: passes[1].input }));
    assert.ok(!good(key, { ...passes[0], output: passes[0].output.map((x, i) => (i ? x : x ^ 1)) }));
    assert.ok(!good(key, { input: new Uint8Array(31), output: passes[0].output }));
    assert.equal(new Set(passes.map((p) => hex(p.input))).size, 5);
    assert.equal(hex(dayKey(un('07'.repeat(32)), '2026-12-25').publicKey), hex(key.publicKey), 'a server that starts again has the same key for the day');
  });

  it('carries nothing the site saw when it signed', () => {
    const key = dayKey(un('07'.repeat(32)), '2026-12-25'), mine = Array.from({ length: 4 }, () => blind());
    const s = sign(key, mine.map((b) => b.element)), saw = [...mine.map((b) => hex(b.element)), ...s.elements.map(hex), hex(s.proof)].join(' ');
    for (const p of unblind(key.publicKey, mine, s)) for (const part of [hex(p.input), hex(p.output)]) assert.ok(!saw.includes(part) && !saw.includes(part.slice(0, 24)));
    assert.notEqual(hex(blind(un('00'.repeat(32))).element), hex(blind(un('00'.repeat(32))).element), 'the same number is blinded differently each time');
  });

  it('is thrown away when one visitor was signed for with a key of their own', () => {
    const named = dayKey(un('07'.repeat(32)), '2026-12-25'), marked = dayKey(un('08'.repeat(32)), '2026-12-25'), mine = [blind(), blind()], given = mine.map((b) => b.element);
    assert.throws(() => unblind(named.publicKey, mine, sign(marked, given)), /not signed with the key this page names/);
    const s = sign(named, given), other = sign(marked, given);
    assert.ok(signedByKey(named.publicKey, given, s));
    assert.ok(!signedByKey(named.publicKey, given, { ...s, elements: [s.elements[0], other.elements[1]] }), 'one of the list is enough');
    assert.ok(!signedByKey(named.publicKey, given, { ...s, elements: [...s.elements].reverse() }));
    assert.ok(!signedByKey(named.publicKey, given, { ...s, proof: s.proof.subarray(0, 63) }));
    assert.ok(!signedByKey(named.publicKey, [], { elements: [], proof: s.proof }));
    assert.ok(!signedByKey(named.publicKey, given, { ...s, proof: new Uint8Array(64).fill(255) }));
  });

  it('is not signed for something that is no point', () => {
    const key = dayKey(un('07'.repeat(32)), '2026-12-25');
    assert.throws(() => sign(key, [new Uint8Array(32)]), 'the point that would give nothing back but itself');
    assert.throws(() => sign(key, [new Uint8Array(32).fill(255)]));
    assert.throws(() => sign(key, [new Uint8Array(31)]));
  });
});
