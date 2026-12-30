// Seals a question in the visitor's own browser, to the keys of the node that will answer it. The same seal a router
// puts on every request (node/src/seal.ts): X25519 and ML-KEM-768, HKDF-SHA256, AES-256-GCM. This site passes the box on
// and pays for the answer; it holds no key that opens either. Runs in Node too, where the tests open what it seals with a node's code.
import { ed25519, x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { sha3_256, sha3_512, shake128, shake256 } from '@noble/hashes/sha3.js';
import { encapsulate, isKey, type Hashes } from './mlkem.ts';

/** A node's sealing key, and the signature its node key (the one in its listing on Solana) put on it. All in hex. `mlkem`
 * is its second key, in base64, with a signature of its own: a node older than 1.20.0 has none. */
export type SealKey = { key: string; sig: string; node: string; mlkem?: string; mlkemSig?: string };
/** What leaves the browser, in base64: the one-time public key, what was sent to the second key, and the box. */
export type Box = { epk: string; box: string; kem?: string };

/** Every question typed on a page leaves as the same number of bytes, so its size says nothing about it. */
export const QUESTION_BYTES = 4096;
/** And one with a file in it as this many. */
export const LONG_BYTES = 16_384;
/** And a photo of a paper as this many, whatever is on it. */
export const PHOTO_BYTES = 524_288;
/** The length of `box` for so many bytes: 12 of nonce and 16 of tag around them, in base64. */
export const charsOf = (bytes: number): number => Math.ceil((bytes + 28) / 3) * 4;
export const BOX_CHARS = charsOf(QUESTION_BYTES);

const utf8 = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;
const hex = (s: string): Bytes => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
const b64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const join = (...parts: Uint8Array[]): Bytes => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

/** Whether the node key in the listing signed this sealing key. */
export function signedByNode(k: SealKey): boolean {
  try {
    return k.key.length === 64 && ed25519.verify(hex(k.sig), join(utf8.encode('orrery/wire/1'), hex(k.key)), hex(k.node));
  } catch {
    return false;
  }
}

const HASHES: Hashes = { sha3_256: (b) => sha3_256(b), sha3_512: (b) => sha3_512(b), shake128: (b, dkLen) => shake128(b, { dkLen }), shake256: (b, dkLen) => shake256(b, { dkLen }) };

/** The second key a node gave, when it is one and the node signed it next to the first. */
export function secondKey(k: SealKey): Uint8Array | null {
  try {
    const ek = k.mlkem ? unb64(k.mlkem) : null;
    return ek && isKey(ek) && ed25519.verify(hex(k.mlkemSig ?? ''), join(utf8.encode('orrery/wire-mlkem/1'), hex(k.key), ek), hex(k.node)) ? ek : null;
  } catch {
    return null;
  }
}

/** Seals a request to a node's keys and gives back what opens the answer. Refuses a key the node did not sign. */
export async function sealTo(to: SealKey, request: unknown, bytes: number = QUESTION_BYTES): Promise<Box & { open(frame: string): Promise<string> }> {
  if (!signedByNode(to)) throw new Error('The key this node gave is not signed by the node, so nothing was sent to it.');
  const text = utf8.encode(JSON.stringify(request));
  if (text.length > bytes) throw new Error('That question is too long to send from here.');
  const padded = new Uint8Array(bytes).fill(0x20);
  padded.set(text);
  const recipient = hex(to.key), once = x25519.utils.randomSecretKey(), epk = x25519.getPublicKey(once);
  const shared = x25519.getSharedSecret(once, recipient), ek = secondKey(to), second = ek && encapsulate(HASHES, ek, crypto.getRandomValues(new Uint8Array(32)));
  const raw = join(second
    ? hkdf(sha256, join(shared, second.key), join(epk, recipient, second.ct, ek), utf8.encode('orrery/seal/2'), 32)
    : hkdf(sha256, shared, join(epk, recipient), utf8.encode('orrery/seal/1'), 32));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, padded));
  return {
    epk: b64(epk),
    ...(second ? { kem: b64(second.ct) } : {}),
    box: b64(join(iv, ct)),
    async open(frame) {
      const f = unb64(frame);
      return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: f.subarray(0, 12) }, key, f.subarray(12)));
    },
  };
}
