// What walletkey.ts reckons with, in a browser. node/src/keytools.ts is the same for a terminal.
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';

export { sha256 };
/** The address a seed makes. */
export const publicOf = (seed: Uint8Array): Uint8Array => ed25519.getPublicKey(seed);
