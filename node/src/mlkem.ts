// ML-KEM-768 (FIPS 203): agrees on a key in a way that breaking elliptic curves does not undo. A seal made with it beside
// X25519 (seal.ts) stays shut for somebody who keeps today's boxes until a computer can break X25519, and stays as good as
// X25519 alone if anything were wrong here. The same file runs in the browser (web/src/lib/mlkem.ts), where the hashes come
// from another library, so it is handed them. Checked against NIST's own test values in test/mlkem.test.ts.
//   No branch and no division depends on a secret: reductions multiply by a constant and take the floor.

export type Hashes = {
  sha3_256(b: Uint8Array): Uint8Array;
  sha3_512(b: Uint8Array): Uint8Array;
  shake128(b: Uint8Array, bytes: number): Uint8Array;
  shake256(b: Uint8Array, bytes: number): Uint8Array;
};

const N = 256, Q = 3329, K = 3, DU = 10, DV = 4;
/** The lengths of a public key, a private key, what is sent to it, and the key both sides end up with. */
export const EK_BYTES = 384 * K + 32, DK_BYTES = 768 * K + 96, CT_BYTES = 32 * (DU * K + DV), KEY_BYTES = 32;

const M = 82_570_715, SHIFT = 2 ** -38;
/** a mod Q for 0 <= a <= 2 * 3328 * 3328, and the whole part of a / Q. */
const over = (a: number) => Math.floor(a * M * SHIFT);
export const mod = (a: number) => a - Q * over(a);
const compress = (x: number, d: number) => over((x << d) + 1664) & ((1 << d) - 1);
const decompress = (y: number, d: number) => (Q * y + (1 << (d - 1))) >> d;

type Poly = Int32Array;
const bitrev7 = (x: number) => { let r = 0; for (let i = 0; i < 7; i++) r |= ((x >> i) & 1) << (6 - i); return r; };
const power = (e: number) => { let r = 1; for (let i = 0; i < e; i++) r = (r * 17) % Q; return r; };
const ZETA = Int32Array.from({ length: 128 }, (_, i) => power(bitrev7(i))), GAMMA = Int32Array.from({ length: 128 }, (_, i) => power(2 * bitrev7(i) + 1));

function ntt(f: Poly): Poly {
  let i = 1;
  for (let len = 128; len >= 2; len >>= 1) for (let start = 0; start < N; start += 2 * len) {
    const z = ZETA[i++];
    for (let j = start; j < start + len; j++) {
      const t = mod(z * f[j + len]);
      f[j + len] = mod(f[j] - t + Q);
      f[j] = mod(f[j] + t);
    }
  }
  return f;
}

function unntt(f: Poly): Poly {
  let i = 127;
  for (let len = 2; len <= 128; len <<= 1) for (let start = 0; start < N; start += 2 * len) {
    const z = ZETA[i--];
    for (let j = start; j < start + len; j++) {
      const t = f[j];
      f[j] = mod(t + f[j + len]);
      f[j + len] = mod(z * mod(f[j + len] - t + Q));
    }
  }
  for (let j = 0; j < N; j++) f[j] = mod(f[j] * 3303);
  return f;
}

/** Adds a * b to `to`, all three in the transformed domain. */
function addProduct(to: Poly, a: Poly, b: Poly): void {
  for (let i = 0; i < 128; i++) {
    const x = 2 * i, y = x + 1;
    to[x] = mod(to[x] + mod(a[x] * b[x] + mod(a[y] * b[y]) * GAMMA[i]));
    to[y] = mod(to[y] + mod(a[x] * b[y] + a[y] * b[x]));
  }
}
const add = (a: Poly, b: Poly): Poly => { for (let i = 0; i < N; i++) a[i] = mod(a[i] + b[i]); return a; };

function encode(f: Poly, d: number, out: Uint8Array, at: number): void {
  let bits = 0, held = 0;
  for (let i = 0; i < N; i++) {
    held |= f[i] << bits;
    for (bits += d; bits >= 8; bits -= 8, held >>= 8) out[at++] = held & 0xff;
  }
}
function decode(b: Uint8Array, d: number, at: number): Poly {
  const f = new Int32Array(N), mask = (1 << d) - 1;
  let bits = 0, held = 0;
  for (let i = 0; i < N; i++) {
    for (; bits < d; bits += 8) held |= b[at++] << bits;
    f[i] = held & mask;
    held >>= d;
    bits -= d;
  }
  return f;
}

const join = (...parts: Uint8Array[]): Uint8Array => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const range = [...Array(K).keys()];

/** One entry of the public matrix, from the seed in the public key. Nothing in it is secret. */
function sample(h: Hashes, rho: Uint8Array, j: number, i: number): Poly {
  const seed = join(rho, Uint8Array.of(j, i)), f = new Int32Array(N);
  for (let blocks = 4; ; blocks *= 2) {
    const b = h.shake128(seed, 168 * blocks);
    let n = 0;
    for (let at = 0; at + 3 <= b.length && n < N; at += 3) {
      const one = b[at] | ((b[at + 1] & 15) << 8), two = (b[at + 1] >> 4) | (b[at + 2] << 4);
      if (one < Q) f[n++] = one;
      if (two < Q && n < N) f[n++] = two;
    }
    if (n === N) return f;
  }
}

/** Small noise: each coefficient is two random bits less two others. */
function noise(h: Hashes, seed: Uint8Array, nonce: number): Poly {
  const b = h.shake256(join(seed, Uint8Array.of(nonce)), 128), f = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const x = b[i >> 1] >> (4 * (i & 1));
    f[i] = mod((x & 1) + ((x >> 1) & 1) - ((x >> 2) & 1) - ((x >> 3) & 1) + Q);
  }
  return f;
}

/** A key pair from 64 random bytes: d, then z. */
export function keygen(h: Hashes, seed: Uint8Array): { ek: Uint8Array; dk: Uint8Array } {
  if (seed.length !== 64) throw new Error('an ML-KEM key is made from 64 bytes');
  const g = h.sha3_512(join(seed.subarray(0, 32), Uint8Array.of(K))), rho = g.subarray(0, 32), sigma = g.subarray(32);
  const s = range.map((i) => ntt(noise(h, sigma, i))), ek = new Uint8Array(EK_BYTES), kept = new Uint8Array(384 * K);
  for (const i of range) {
    const t = ntt(noise(h, sigma, K + i));
    for (const j of range) addProduct(t, sample(h, rho, j, i), s[j]);
    encode(t, 12, ek, 384 * i);
    encode(s[i], 12, kept, 384 * i);
  }
  ek.set(rho, 384 * K);
  return { ek, dk: join(kept, ek, h.sha3_256(ek), seed.subarray(32)) };
}

function encrypt(h: Hashes, ek: Uint8Array, m: Uint8Array, r: Uint8Array): Uint8Array {
  const rho = ek.subarray(384 * K), y = range.map((i) => ntt(noise(h, r, i))), out = new Uint8Array(CT_BYTES), v = new Int32Array(N);
  for (const i of range) {
    const u = new Int32Array(N);
    for (const j of range) addProduct(u, sample(h, rho, i, j), y[j]);
    add(unntt(u), noise(h, r, K + i));
    encode(u.map((x) => compress(x, DU)), DU, out, 32 * DU * i);
    addProduct(v, decode(ek, 12, 384 * i), y[i]);
  }
  add(add(unntt(v), noise(h, r, 2 * K)), decode(m, 1, 0).map((bit) => decompress(bit, 1)));
  encode(v.map((x) => compress(x, DV)), DV, out, 32 * DU * K);
  return out;
}

/** Whether these bytes can be a public key: the right length, and every number in it below Q. */
export const isKey = (ek: Uint8Array): boolean => ek.length === EK_BYTES && range.every((i) => decode(ek, 12, 384 * i).every((x) => x < Q));

/** Makes a key for the holder of `ek`, from 32 random bytes: what to send, and the key. */
export function encapsulate(h: Hashes, ek: Uint8Array, m: Uint8Array): { ct: Uint8Array; key: Uint8Array } {
  if (!isKey(ek) || m.length !== 32) throw new Error('that is not an ML-KEM-768 key');
  const g = h.sha3_512(join(m, h.sha3_256(ek)));
  return { ct: encrypt(h, ek, m, g.subarray(32)), key: g.slice(0, 32) };
}

/** The key that came with `ct`. Bytes nobody made for this key give a key that fits nothing, and take as long. */
export function decapsulate(h: Hashes, dk: Uint8Array, ct: Uint8Array): Uint8Array {
  if (dk.length !== DK_BYTES || ct.length !== CT_BYTES) throw new Error('that is not an ML-KEM-768 box');
  const ek = dk.subarray(384 * K, 384 * K + EK_BYTES), known = dk.subarray(384 * K + EK_BYTES, 384 * K + EK_BYTES + 32), z = dk.subarray(DK_BYTES - 32);
  const w = new Int32Array(N), v = decode(ct, DV, 32 * DU * K).map((y) => decompress(y, DV)), m = new Uint8Array(32);
  for (const i of range) addProduct(w, decode(dk, 12, 384 * i), ntt(decode(ct, DU, 32 * DU * i).map((y) => decompress(y, DU))));
  unntt(w);
  encode(v.map((x, i) => compress(mod(x - w[i] + Q), 1)), 1, m, 0);
  const g = h.sha3_512(join(m, known)), other = h.shake256(join(z, ct), 32), again = encrypt(h, ek, m, g.subarray(32)), key = new Uint8Array(32);
  let differs = 0;
  for (let i = 0; i < CT_BYTES; i++) differs |= ct[i] ^ again[i];
  const keep = (differs - 1) >> 31;
  for (let i = 0; i < 32; i++) key[i] = (g[i] & keep) | (other[i] & ~keep);
  return key;
}
