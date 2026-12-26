import { readFileSync } from 'node:fs';
import { enclaveKeyFromSecret, mlkemKey, type EnclaveKey, type MlkemKey } from '../seal.ts';

export type SealKeyFile = 'enclave' | 'wire';

/** Why a node will not start on a key file that does not hold a whole key, and the way on. */
export function keyFileLine(path: string, which: SealKeyFile, chars: number): string {
  const head = `${path} does not hold a whole key (64 hex characters; it has ${chars})`;
  const what =
    which === 'enclave'
      ? 'it is the key prompts sealed to this node’s enclave are opened with, and the one your claim on chain names. Put back the copy you keep of it, or move this file aside and run orrery provider attest again: a new key needs a new claim'
      : 'it is the key requests sealed to this node outside an enclave are opened with, signed by the node key. Put back the copy you keep of it, or move this file aside and start the node again: it makes a new one, and routers read it signed on their next look';
  return `${head}: ${what}. The node makes no new key over it.`;
}

/** A node's ML-KEM key, made again from the 64 bytes in its file. It stands beside the wire key, and the same holds for a
 * file that was cut short. */
export function readMlkemKey(path: string): MlkemKey {
  const hex = readFileSync(path, 'utf8').trim();
  if (!/^[0-9a-fA-F]{128}$/.test(hex)) throw new Error(keyFileLine(path, 'wire', hex.length).replace('(64 hex characters;', '(128 hex characters;'));
  return mlkemKey(Buffer.from(hex, 'hex'));
}

/** A node's enclave or wire key, read from its file; a file that does not hold one whole stops the node with keyFileLine. */
export function readSealKey(path: string, which: SealKeyFile): EnclaveKey {
  const hex = readFileSync(path, 'utf8').trim();
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error(keyFileLine(path, which, hex.length));
  return enclaveKeyFromSecret(Buffer.from(hex, 'hex'));
}
