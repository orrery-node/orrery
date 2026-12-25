// The Encrypted HTTP Body Protocol (github.com/tinfoilsh/encrypted-http-body-protocol, SPEC.md), with Node's crypto and
// nothing else. A request body is sealed with HPKE (RFC 9180: X25519, HKDF-SHA256, AES-256-GCM) to a key an enclave
// holds, and the answer comes back sealed under a key derived from that same request. Whatever carries the two bodies,
// a node included, sees lengths and timing and cannot open either.
//
// Of the protocol's two key exchanges this speaks X25519, the one an enclave's report names in full; a key config for
// the post-quantum one is read past, as the specification says a client without it does.
import { createCipheriv, createDecipheriv, createHmac, createPublicKey, diffieHellman } from 'node:crypto';
import { newEnclaveKey, type EnclaveKey } from '../seal.ts';

export const ENC_HEADER = 'ehbp-encapsulated-key';
export const NONCE_HEADER = 'ehbp-response-nonce';
/** No chunk of ciphertext is longer than this: a longer length is refused before anything is kept for it. */
export const MOST_CHUNK = 64 * 1024 * 1024;
const TAG = 16;
const SEND_CHUNK = 32 * 1024;

const X25519_KEM = 0x0020, HYBRID_KEM = 0x647a, HKDF_SHA256 = 0x0001, AES_256_GCM = 0x0002;
/** The public key length of each key exchange the protocol knows, so a config for one this cannot use is read past. */
const KEY_BYTES = new Map([[X25519_KEM, 32], [HYBRID_KEM, 1216]]);

const two = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const four = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const NONE = Buffer.alloc(0);

const extract = (salt: Buffer, ikm: Buffer) => createHmac('sha256', salt.length ? salt : Buffer.alloc(32)).update(ikm).digest();
function expand(prk: Buffer, info: Buffer, length: number): Buffer {
  let out = NONE, last = NONE;
  for (let i = 1; out.length < length; i++) {
    last = createHmac('sha256', prk).update(last).update(info).update(Buffer.from([i])).digest();
    out = Buffer.concat([out, last]);
  }
  return out.subarray(0, length);
}

// RFC 9180, section 4: every extract and expand is labelled with the protocol's name and the suite it is for.
const KEM_ID = Buffer.concat([Buffer.from('KEM'), two(X25519_KEM)]);
const SUITE_ID = Buffer.concat([Buffer.from('HPKE'), two(X25519_KEM), two(HKDF_SHA256), two(AES_256_GCM)]);
const VERSION = Buffer.from('HPKE-v1');
const labelledExtract = (suite: Buffer, salt: Buffer, label: string, ikm: Buffer) => extract(salt, Buffer.concat([VERSION, suite, Buffer.from(label), ikm]));
const labelledExpand = (suite: Buffer, prk: Buffer, label: string, info: Buffer, length: number) => expand(prk, Buffer.concat([two(length), VERSION, suite, Buffer.from(label), info]), length);

type Context = { key: Buffer; nonce: Buffer; exporter: Buffer };

/** RFC 9180's key schedule in base mode, for this protocol's one suite, from the shared secret of the two keys. */
export function schedule(dh: Buffer, enc: Buffer, recipient: Buffer, info = Buffer.from('ehbp request')): Context {
  const prk = labelledExtract(KEM_ID, NONE, 'eae_prk', dh);
  const shared = labelledExpand(KEM_ID, prk, 'shared_secret', Buffer.concat([enc, recipient]), 32);
  const context = Buffer.concat([Buffer.from([0]), labelledExtract(SUITE_ID, NONE, 'psk_id_hash', NONE), labelledExtract(SUITE_ID, NONE, 'info_hash', info)]);
  const secret = labelledExtract(SUITE_ID, shared, 'secret', NONE);
  return { key: labelledExpand(SUITE_ID, secret, 'key', context, 32), nonce: labelledExpand(SUITE_ID, secret, 'base_nonce', context, 12), exporter: labelledExpand(SUITE_ID, secret, 'exp', context, 32) };
}
/** What both ends can derive from one sealed request besides its keys (RFC 9180, section 5.3). */
export const exported = (c: Context, context = Buffer.from('ehbp response'), length = 32) => labelledExpand(SUITE_ID, c.exporter, 'sec', context, length);

/** The nonce of one chunk: the base nonce with the chunk's number, from 0, folded into its last bytes. */
export function chunkNonce(base: Buffer, seq: number | bigint): Buffer {
  if (typeof seq === 'number' && !Number.isSafeInteger(seq)) throw new Error('too many chunks under one key');
  const n = Buffer.from(base);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(seq));
  for (let i = 0; i < 8; i++) n[4 + i] ^= counter[i];
  return n;
}

function sealChunk(key: Buffer, base: Buffer, seq: number, plaintext: Buffer): Buffer {
  const c = createCipheriv('aes-256-gcm', key, chunkNonce(base, seq));
  const box = Buffer.concat([c.update(plaintext), c.final(), c.getAuthTag()]);
  return Buffer.concat([four(box.length), box]);
}

function openChunk(key: Buffer, base: Buffer, seq: number, box: Buffer): Buffer {
  if (box.length < TAG) throw new Error('a sealed chunk is shorter than its own tag');
  const d = createDecipheriv('aes-256-gcm', key, chunkNonce(base, seq));
  d.setAuthTag(box.subarray(box.length - TAG));
  try {
    return Buffer.concat([d.update(box.subarray(0, box.length - TAG)), d.final()]);
  } catch {
    throw new Error('a sealed chunk did not open: it was changed on the way, or sealed for another request');
  }
}

/** Reads chunks as their bytes come in, in pieces of any size, and gives each one's plaintext once it has opened. */
class Chunks {
  private held: Buffer = NONE;
  private seq = 0;
  /** How many chunks have opened: a body that ends with none proves nothing about who sent it. */
  get opened(): number { return this.seq; }
  constructor(private key: Buffer, private base: Buffer) {}

  push(bytes: Buffer): Buffer[] {
    this.held = this.held.length ? Buffer.concat([this.held, bytes]) : bytes;
    const out: Buffer[] = [];
    let at = 0;
    while (this.held.length - at >= 4) {
      const length = this.held.readUInt32BE(at);
      if (length > MOST_CHUNK) throw new Error(`a chunk says it is ${length} bytes long, past the ${MOST_CHUNK} the protocol allows`);
      if (length === 0) { at += 4; continue; }
      if (this.held.length - at - 4 < length) break;
      out.push(openChunk(this.key, this.base, this.seq, this.held.subarray(at + 4, at + 4 + length)));
      this.seq += 1;
      at += 4 + length;
    }
    this.held = this.held.subarray(at);
    return out;
  }

  end(): void {
    if (this.held.length) throw new Error('the sealed body ends in the middle of a chunk');
  }
}

const publicFromRaw = (raw: Buffer) => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), raw]), format: 'der', type: 'spki' });

export type SealedAsk = { enc: string; body: Buffer; secret: Buffer };

/** Seals a request body to an enclave's X25519 key. `enc` goes in the Ehbp-Encapsulated-Key header; `secret` stays here
 * and is what opens the answer. */
export function sealBody(enclavePublic: Buffer, plaintext: Buffer, o: { ephemeral?: EnclaveKey; chunk?: number } = {}): SealedAsk {
  if (enclavePublic.length !== 32) throw new Error('an X25519 key is 32 bytes');
  if (!plaintext.length) throw new Error('an empty body is not sealed');
  const eph = o.ephemeral ?? newEnclaveKey();
  const c = schedule(diffieHellman({ privateKey: eph.privateKey, publicKey: publicFromRaw(enclavePublic) }), eph.publicKey, enclavePublic);
  const step = o.chunk ?? SEND_CHUNK, out: Buffer[] = [];
  for (let at = 0, seq = 0; at < plaintext.length; at += step, seq += 1) out.push(sealChunk(c.key, c.nonce, seq, plaintext.subarray(at, at + step)));
  return { enc: eph.publicKey.toString('hex'), body: Buffer.concat(out), secret: exported(c) };
}

/** The enclave's side of `sealBody`: opens the body and gives the secret its answer is sealed under. The rehearsal's
 * stand-in enclave and the tests use it; no node does, because no node holds the key. */
export function openBody(enclave: EnclaveKey, enc: string, body: Buffer): { plaintext: Buffer; secret: Buffer } {
  const from = hex(enc, 32, 'the encapsulated key');
  const c = schedule(diffieHellman({ privateKey: enclave.privateKey, publicKey: publicFromRaw(from) }), from, enclave.publicKey);
  const chunks = new Chunks(c.key, c.nonce);
  const plaintext = Buffer.concat(chunks.push(body));
  chunks.end();
  if (!plaintext.length) throw new Error('the sealed body holds nothing');
  return { plaintext, secret: exported(c) };
}

function hex(value: unknown, bytes: number, what: string): Buffer {
  if (typeof value !== 'string' || value.length !== bytes * 2 || !/^[0-9a-fA-F]+$/.test(value)) throw new Error(`${what} is not ${bytes} bytes in hex`);
  return Buffer.from(value, 'hex');
}

/** The key and base nonce an answer is sealed under: from the request's own secret and the nonce in its header, so an
 * answer to one request cannot be passed off as the answer to another. */
export function answerKeys(secret: Buffer, enc: string, responseNonce: string): { key: Buffer; nonce: Buffer } {
  if (secret.length !== 32) throw new Error('the request secret is not 32 bytes');
  const prk = extract(Buffer.concat([hex(enc, 32, 'the encapsulated key'), hex(responseNonce, 32, 'the response nonce')]), secret);
  return { key: expand(prk, Buffer.from('key'), 32), nonce: expand(prk, Buffer.from('nonce'), 12) };
}

/** Opens an answer as it streams in. `end()` refuses one that stopped in the middle of a chunk, or in which nothing
 * opened at all: a header and an empty body are something anybody on the way could send. */
export class SealedAnswer {
  private chunks: Chunks;
  constructor(ask: Pick<SealedAsk, 'enc' | 'secret'>, responseNonce: string) {
    const k = answerKeys(ask.secret, ask.enc, responseNonce);
    this.chunks = new Chunks(k.key, k.nonce);
  }

  push(bytes: Buffer): Buffer[] {
    return this.chunks.push(bytes);
  }

  end(): void {
    this.chunks.end();
    if (!this.chunks.opened) throw new Error('nothing in the answer opened, so nothing shows the enclave sent it');
  }
}

/** The enclave's side of an answer: seals each piece as one chunk, for the rehearsal's stand-in and the tests. */
export function answerSealer(secret: Buffer, enc: string, responseNonce: string): (piece: Buffer) => Buffer {
  const k = answerKeys(secret, enc, responseNonce);
  let seq = 0;
  return (piece) => sealChunk(k.key, k.nonce, seq++, piece);
}

/** The X25519 key in what an enclave serves at /.well-known/hpke-keys: one or more key configs (RFC 9458, section 3) one
 * after the other. Throws when a config is cut short, offers another cipher, or none of them is X25519. */
export function readKeyConfig(raw: Buffer): Buffer {
  let at = 0, found: Buffer | null = null, read = 0;
  while (at < raw.length) {
    if (raw.length - at < 3) throw new Error('the key config is cut short');
    const kem = raw.readUInt16BE(at + 1), size = KEY_BYTES.get(kem);
    // A key exchange this does not know: its key length is unknown, so nothing after it can be read.
    if (size === undefined) break;
    const suites = at + 3 + size;
    if (raw.length < suites + 2) throw new Error('the key config is cut short');
    const length = raw.readUInt16BE(suites);
    if (length === 0 || length % 4 !== 0) throw new Error('the key config lists no cipher suite');
    if (raw.length < suites + 2 + length) throw new Error('the key config is cut short');
    if (length !== 4 || raw.readUInt16BE(suites + 2) !== HKDF_SHA256 || raw.readUInt16BE(suites + 4) !== AES_256_GCM) throw new Error('the key config asks for another cipher than HKDF-SHA256 and AES-256-GCM');
    if (kem === X25519_KEM && !found) found = Buffer.from(raw.subarray(at + 3, at + 3 + 32));
    read += 1;
    at = suites + 2 + length;
  }
  if (!found) throw new Error(read ? 'the enclave offers no X25519 key' : 'the enclave offers no key this can seal to');
  return found;
}

/** A key config for one X25519 key, as an enclave serves it. */
export const keyConfig = (publicKey: Buffer) => Buffer.concat([Buffer.from([0]), two(X25519_KEM), publicKey, two(4), two(HKDF_SHA256), two(AES_256_GCM)]);
