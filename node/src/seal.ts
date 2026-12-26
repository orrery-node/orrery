// Private route: the router encrypts the request to the enclave key the provider attested on chain (X25519 +
// HKDF-SHA256 + AES-256-GCM). Only code inside that enclave holds the private half, so the operator's host, the
// network and this project see ciphertext. Replies come back sealed under the same derived key.
import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, type KeyObject } from 'node:crypto';
import { CT_BYTES, decapsulate, encapsulate, isKey, keygen, type Hashes } from './mlkem.ts';

const SPKI_X25519 = Buffer.from('302a300506032b656e032100', 'hex');
const PKCS8_X25519 = Buffer.from('302e020100300506032b656e04220420', 'hex');
const INFO = Buffer.from('orrery/seal/1'), INFO_BOTH = Buffer.from('orrery/seal/2');

/** A second key pair, for ML-KEM-768. `seed` is what a node keeps in its file: both halves are made from it. */
export type MlkemKey = { ek: Buffer; dk: Buffer; seed: Buffer };
export type EnclaveKey = { publicKey: Buffer; privateKey: KeyObject; secret: Buffer; mlkem?: MlkemKey };

const digest = (name: string) => (b: Uint8Array, bytes?: number) => new Uint8Array(createHash(name, bytes ? { outputLength: bytes } : undefined).update(b).digest());
export const HASHES: Hashes = { sha3_256: digest('sha3-256'), sha3_512: digest('sha3-512'), shake128: digest('shake128'), shake256: digest('shake256') };

/** Made from 64 bytes of its own chance, never from the X25519 secret: whoever works that one out must not have this one. */
export function mlkemKey(seed: Buffer = randomBytes(64)): MlkemKey {
  const { ek, dk } = keygen(HASHES, seed);
  return { ek: Buffer.from(ek), dk: Buffer.from(dk), seed };
}

export function newEnclaveKey(): EnclaveKey {
  const { publicKey, privateKey } = generateKeyPairSync('x25519');
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const secret = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  return { publicKey: Buffer.from(pub), privateKey, secret: Buffer.from(secret) };
}

export function enclaveKeyFromSecret(secret: Buffer): EnclaveKey {
  const privateKey = createPrivateKey({ key: Buffer.concat([PKCS8_X25519, secret]), format: 'der', type: 'pkcs8' });
  const pub = createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).subarray(-32);
  return { publicKey: Buffer.from(pub), privateKey, secret };
}

const publicFromRaw = (raw: Buffer) => createPublicKey({ key: Buffer.concat([SPKI_X25519, raw]), format: 'der', type: 'spki' });

function derive(shared: Buffer, epk: Buffer, recipient: Buffer): Buffer {
  return Buffer.from(hkdfSync('sha256', shared, Buffer.concat([epk, recipient]), INFO, 32));
}

/** One key out of two agreements, bound to everything that was said to reach them. Knowing one of the two is not enough. */
function deriveBoth(shared: Buffer, second: Uint8Array, epk: Buffer, recipient: Buffer, ct: Uint8Array, ek: Uint8Array): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.concat([shared, second]), Buffer.concat([epk, recipient, ct, ek]), INFO_BOTH, 32));
}

export function encrypt(key: Buffer, plaintext: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plaintext), c.final()]);
  return Buffer.concat([iv, ct, c.getAuthTag()]);
}

export function decrypt(key: Buffer, box: Buffer): Buffer {
  if (box.length < 28) throw new Error('sealed box too short');
  const d = createDecipheriv('aes-256-gcm', key, box.subarray(0, 12));
  d.setAuthTag(box.subarray(box.length - 16));
  return Buffer.concat([d.update(box.subarray(12, box.length - 16)), d.final()]);
}

/** Router side: seal a request to a key. Returns the wire body and the key that will open the reply. `tag` says whose
 * key it is: `sealed` for an enclave's, `wire` for the node process's own (see wireMessage). `ek`: the node's ML-KEM key
 * as well, when it has one. The box then opens only for somebody who can undo both. */
export function sealRequest(enclavePublic: Buffer, plaintext: Buffer, tag: 'sealed' | 'wire' = 'sealed', ek?: Buffer | null): { body: string; key: Buffer } {
  const eph = newEnclaveKey();
  const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: publicFromRaw(enclavePublic) });
  const to = ek ? encapsulate(HASHES, ek, randomBytes(32)) : null;
  const key = to ? deriveBoth(shared, to.key, eph.publicKey, enclavePublic, to.ct, ek!) : derive(shared, eph.publicKey, enclavePublic);
  return { body: JSON.stringify({ [tag]: 1, epk: eph.publicKey.toString('base64'), ...(to ? { kem: Buffer.from(to.ct).toString('base64') } : {}), box: encrypt(key, plaintext).toString('base64') }), key };
}

/** The same, to a node: with both of its keys when it has shown both. */
export const sealToNode = (node: { wire?: Buffer | null; wireMlkem?: Buffer | null }, plaintext: Buffer): { body: string; key: Buffer } => sealRequest(node.wire!, plaintext, 'wire', node.wireMlkem);

/** A request padded with spaces to its size class: 1 KiB, doubling up to 64 KiB, then every 64 KiB. A sealed body is
 * as long as what was sealed, and it is all that the network, a proxy or a node's balancer see of a request, so this
 * leaves them the class and not the prompt's length. JSON ignores the spaces, so any node opens it as before. */
export function padRequest(plaintext: Buffer): Buffer {
  const n = plaintext.length;
  const size = n <= 1024 ? 1024 : n <= 65_536 ? 2 ** Math.ceil(Math.log2(n)) : Math.ceil(n / 65_536) * 65_536;
  return size === n ? plaintext : Buffer.concat([plaintext, Buffer.alloc(size - n, 0x20)]);
}

/** One frame of an answer padded with spaces to whole 256-byte blocks. A streamed answer goes out about a token per
 * frame, and the length of each sealed frame is what is visible on the way, so unpadded frames spell out the length
 * of every token. A frame of one token fits one block, so short and long tokens look the same. JSON ignores the
 * spaces. What still shows: how many frames, and when. */
export function padFrame(text: string, block = 256): Buffer {
  const b = Buffer.from(text);
  const size = Math.max(block, Math.ceil(b.length / block) * block);
  return size === b.length ? b : Buffer.concat([b, Buffer.alloc(size - b.length, 0x20)]);
}

/** What a sealed request is on the way. `kem`: what was sent to the node's ML-KEM key, when it was sealed to that as well. */
export type SealedBox = { epk: string; box: string; kem?: string };
/** Whether that is what a `kem` looks like, for whoever only carries the box. */
export const isKem = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9+/]{1451}=$/.test(v);

/** Enclave side: open a sealed request. Returns the plaintext and the key to seal the reply with. */
export function openRequest(enclave: EnclaveKey, wire: SealedBox): { plaintext: Buffer; key: Buffer } {
  const epk = Buffer.from(wire.epk, 'base64');
  const shared = diffieHellman({ privateKey: enclave.privateKey, publicKey: publicFromRaw(epk) });
  let key: Buffer;
  if (wire.kem === undefined) key = derive(shared, epk, enclave.publicKey);
  else {
    const ct = Buffer.from(String(wire.kem), 'base64'), mine = enclave.mlkem;
    if (!mine || ct.length !== CT_BYTES) throw new Error('sealed to a key this node does not hold');
    key = deriveBoth(shared, decapsulate(HASHES, mine.dk, ct), epk, enclave.publicKey, ct, mine.ek);
  }
  return { plaintext: decrypt(key, Buffer.from(wire.box, 'base64')), key };
}

/** Wire sealing. Every node holds an X25519 key of its own and signs it with the node key that is on chain, so a
 * router can encrypt each request to the node process itself. The operator can still read the prompt (only an enclave
 * prevents that), but nothing between the two machines can: not the node's hosting platform, its load balancer or a
 * firewall in front of it, which otherwise see the plain request after TLS ends and may block or log it. */
export const wireMessage = (key: Buffer) => Buffer.concat([Buffer.from('orrery/wire/1'), key]);

/** What a node signs with the same node key to say it reads the channel and the voucher from inside the seal, for this
 * wire key. Without it a router keeps payment in headers, so nothing in front of a node can claim this for one. */
export const insideMessage = (key: Buffer) => Buffer.concat([Buffer.from('orrery/wire-inside/1'), key]);

/** What a node signs to say that its wire key has an ML-KEM key beside it. Boxes sealed to both stay shut for somebody who
 * keeps them until a computer can break X25519. */
export const mlkemMessage = (key: Buffer, ek: Buffer) => Buffer.concat([Buffer.from('orrery/wire-mlkem/1'), key, ek]);
/** An ML-KEM key as it is written in /v1/wire, or null for anything that is not one. */
export const mlkemFrom = (text: unknown): Buffer | null => {
  const ek = typeof text === 'string' ? Buffer.from(text, 'base64') : null;
  return ek && isKey(ek) ? ek : null;
};
