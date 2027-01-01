// What walletkey.ts reckons with, in a terminal. web/src/lib/keytools.ts is the same for a browser.
import { createHash, createPrivateKey, createPublicKey } from 'node:crypto';

export const sha256 = (b: Uint8Array): Uint8Array => new Uint8Array(createHash('sha256').update(b).digest());
/** The address a seed makes. */
export const publicOf = (seed: Uint8Array): Uint8Array => new Uint8Array(createPublicKey(createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' })).export({ format: 'der', type: 'spki' }).subarray(-32));
