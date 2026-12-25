// A pass that proves somebody was let in without saying who. The visitor's browser makes a random number and blinds it,
// the site signs the blinded one without seeing what is inside, and the browser takes the blinding off. When the pass is
// used the site can tell that it signed it, and nothing on it matches what it saw when it signed.
//   This is RFC 9497 as written: the verifiable mode (VOPRF) over ristretto255 with SHA-512. node/test/blind-pass.test.ts
//   holds it to the numbers printed in the RFC. The proof is what stops the site from marking people: it shows every
//   visitor that their passes were signed with the one key the page names for the day.
import { ristretto255, ristretto255_hasher } from '@noble/curves/ed25519.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha512 } from '@noble/hashes/sha2.js';

const { Point } = ristretto255, { Fn } = Point;
type P = InstanceType<typeof Point>;

const utf8 = (s: string) => new TextEncoder().encode(s);
export const join = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const u16 = (n: number) => Uint8Array.of(n >> 8, n & 255);
/** Each part with its length in front, so no two lists of parts make the same bytes. */
const framed = (...parts: Uint8Array[]) => join(...parts.flatMap((p) => [u16(p.length), p]));

const CONTEXT = join(utf8('OPRFV1-'), Uint8Array.of(1), utf8('-ristretto255-SHA512'));
const dst = (label: string) => join(utf8(label), CONTEXT);
const toPoint = (input: Uint8Array): P => ristretto255_hasher.hashToCurve(input, { DST: dst('HashToGroup-') }) as P;
const toScalar = (input: Uint8Array, label = 'HashToScalar-'): bigint => ristretto255_hasher.hashToScalar!(input, { DST: dst(label) });

const point = (b: Uint8Array): P => {
  const p = Point.fromHex(b);
  if (p.equals(Point.ZERO)) throw new Error('that is not a point');
  return p;
};
/** A random number below the group's order, never zero. */
const randomScalar = (): bigint => {
  for (;;) {
    const n = Fn.create(BigInt(`0x${Array.from(crypto.getRandomValues(new Uint8Array(64)), (x) => x.toString(16).padStart(2, '0')).join('')}`));
    if (n !== 0n) return n;
  }
};

export type Key = { secret: bigint; publicKey: Uint8Array };

/** DeriveKeyPair: one key for one seed and one purpose. */
export function deriveKey(seed: Uint8Array, info: Uint8Array): Key {
  for (let n = 0; n < 256; n++) {
    const secret = toScalar(join(seed, u16(info.length), info, Uint8Array.of(n)), 'DeriveKeyPair');
    if (secret !== 0n) return { secret, publicKey: Point.BASE.multiply(secret).toBytes() };
  }
  throw new Error('no key came from that seed');
}

/** The key for one day, from a secret that stays on the server. Another day is another key, so a pass ends with its day
 * and nothing has to remember yesterday's. */
export const dayKey = (secret: Uint8Array, day: string): Key => deriveKey(hmac(sha512, secret, utf8('orrery/pass/1')).subarray(0, 32), utf8(day));

export type Blinded = { input: Uint8Array; blind: bigint; element: Uint8Array };

/** The browser's half before anything is sent. `input` is what the pass will be; it does not leave yet. */
export function blind(input: Uint8Array = crypto.getRandomValues(new Uint8Array(32)), by: bigint = randomScalar()): Blinded {
  return { input, blind: by, element: toPoint(input).multiply(by).toBytes() };
}

/** The two points that stand for a whole list of blinded and signed ones. */
function composites(publicKey: Uint8Array, given: readonly Uint8Array[], signed: readonly Uint8Array[], secret?: bigint): { m: P; z: P } {
  const seed = sha512(framed(publicKey, dst('Seed-')));
  let m: P = Point.ZERO, z: P = Point.ZERO;
  given.forEach((g, i) => {
    const d = toScalar(join(framed(seed), u16(i), framed(g, signed[i]), utf8('Composite')));
    m = m.add(point(g).multiply(d));
    if (secret === undefined) z = z.add(point(signed[i]).multiply(d));
  });
  return { m, z: secret === undefined ? z : m.multiply(secret) };
}
const challenge = (publicKey: Uint8Array, ...points: P[]) => toScalar(join(framed(publicKey, ...points.map((p) => p.toBytes())), utf8('Challenge')));
const times = (p: P, n: bigint): P => (n === 0n ? Point.ZERO : p.multiply(n));

export type Signed = { elements: Uint8Array[]; proof: Uint8Array };

/** The site's half: signs blinded numbers, and proves that one key signed them all. */
export function sign(key: Key, given: readonly Uint8Array[], r: bigint = randomScalar()): Signed {
  const elements = given.map((g) => point(g).multiply(key.secret).toBytes());
  const { m, z } = composites(key.publicKey, given, elements, key.secret);
  const c = challenge(key.publicKey, m, z, Point.BASE.multiply(r), m.multiply(r));
  return { elements, proof: join(Fn.toBytes(c), Fn.toBytes(Fn.sub(r, Fn.mul(c, key.secret)))) };
}

/** Whether the key named signed every one of these. */
export function signedByKey(publicKey: Uint8Array, given: readonly Uint8Array[], s: Signed): boolean {
  try {
    if (!given.length || given.length !== s.elements.length || s.proof.length !== 64) return false;
    const c = Fn.fromBytes(s.proof.subarray(0, 32)), e = Fn.fromBytes(s.proof.subarray(32));
    const { m, z } = composites(publicKey, given, s.elements);
    return challenge(publicKey, m, z, times(Point.BASE, e).add(times(point(publicKey), c)), times(m, e).add(times(z, c))) === c;
  } catch {
    return false;
  }
}

const finalize = (input: Uint8Array, unblinded: P): Uint8Array => sha512(join(framed(input, unblinded.toBytes()), utf8('Finalize')));

export type Pass = { input: Uint8Array; output: Uint8Array };

/** Takes the blinding off. Refuses the whole list when it was not signed by the key named for everybody. */
export function unblind(publicKey: Uint8Array, mine: readonly Blinded[], s: Signed): Pass[] {
  if (!signedByKey(publicKey, mine.map((b) => b.element), s)) throw new Error('These passes were not signed with the key this page names for today, so they were thrown away.');
  return mine.map((b, i) => ({ input: b.input, output: finalize(b.input, point(s.elements[i]).multiply(Fn.inv(b.blind))) }));
}

/** Whether this key signed this pass. The site works it out from the pass alone. */
export function good(key: Key, p: Pass): boolean {
  if (p.input.length !== 32 || p.output.length !== 64) return false;
  const want = finalize(p.input, toPoint(p.input).multiply(key.secret));
  return want.reduce((off, x, i) => off | (x ^ p.output[i]), 0) === 0;
}
