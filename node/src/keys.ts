import { createPrivateKey, createPublicKey, randomBytes, sign, verify } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { homedir } from 'node:os';
import { Keypair } from '@solana/web3.js';
import { CLI, HOME_DIR } from './brand.ts';

const PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex');
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

export function home(...parts: string[]): string {
  return join(process.env.ORRERY_HOME ?? join(homedir(), HOME_DIR), ...parts);
}

type Home = { HOME?: string; home?: string; there?: (p: string) => boolean; sep?: string };
/** The path with `~` read as the home folder, or null for one that does not start with it. */
export const underHome = (p: string, o: Home = {}): string | null => {
  const m = (o.sep ?? sep) === '\\' ? /^~(?=$|[\\/])/ : /^~(?=$|\/)/;
  return m.test(p) ? p.replace(m, () => o.home ?? homedir()) : null;
};

/** A path as people write it, with `~` for their home folder. Shells usually set HOME and Windows does not, nor do some
 * programs that start others: there the computer is asked. Releases up to 1.16.0 took `~` for a folder of that name
 * wherever the command was typed, so one of those that is there, with nothing in the home folder yet, stays in use: a
 * node's money records and a wallet can be in it. */
export function expand(p: string, o: Home = { HOME: process.env.HOME }): string {
  if (o.HOME) return underHome(p, { ...o, home: o.HOME }) ?? p;
  const at = underHome(p, o), there = o.there ?? existsSync;
  return at === null || (!there(at) && there(p)) ? p : at;
}

/** Writes a file only its owner can read, whole: to a new owner-only file beside it that then takes its place, so a file
 * that others could read before cannot after, and a crash mid-write leaves the last copy rather than half of it. */
export function writePrivate(path: string, body: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}-${randomBytes(4).toString('hex')}.tmp`;
  try {
    writeFileSync(tmp, body, { mode: 0o600, flag: 'wx' });
    renameSync(tmp, path);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

/** Said once when a key file other accounts on this computer could read is narrowed to its owner. */
export const narrowedLine = (path: string, mode: number): string =>
  `${path} could be read by other accounts on this computer (mode ${mode.toString(8).padStart(3, '0')}); it is now readable by its owner only`;

/** Narrows a key file that other accounts on this computer can read or write to its owner only: the line to say when it
 * did, or null. Not on Windows, where these bits do not say who can read a file. */
export function keepPrivate(path: string): string | null {
  if (process.platform === 'win32') return null;
  try {
    const mode = statSync(path).mode & 0o777;
    if (!(mode & 0o077)) return null;
    chmodSync(path, 0o600);
    return narrowedLine(path, mode);
  } catch {
    return null;
  }
}

/** A Solana keypair file: a JSON list of the 64 numbers of a secret key, as solana-keygen and `orrery wallet new`
 * write it. A missing file, or one that is not such a list, is said with what to do instead of ENOENT or a parser or
 * key error on its own. */
export function loadKeypair(path: string): Keypair {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new Error(`there is no keypair file at ${path}. Make a wallet with: ${CLI} wallet new, or pass --wallet with a Solana keypair file you already have`);
    if ((e as NodeJS.ErrnoException).code === 'EISDIR') throw new Error(`${path} is a folder; --wallet takes the keypair file itself`);
    throw e;
  }
  let list: unknown;
  try {
    list = JSON.parse(text);
  } catch {
    list = null;
  }
  if (!Array.isArray(list) || list.length !== 64 || !list.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    throw new Error(`${path} is not a Solana keypair file: one is a JSON list of 64 numbers, as solana-keygen and ${CLI} wallet new write it`);
  }
  return Keypair.fromSecretKey(Uint8Array.from(list as number[]));
}

export function loadOrCreateKeypair(path: string, say: (line: string) => void = (l) => process.stderr.write(`${l}\n`)): Keypair {
  if (existsSync(path)) {
    const narrowed = keepPrivate(path);
    if (narrowed) say(narrowed);
    return loadKeypair(path);
  }
  const kp = Keypair.generate();
  writePrivate(path, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

export type Sign = (message: Uint8Array) => Uint8Array;

export function signerOf(kp: Keypair): Sign {
  const key = createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, Buffer.from(kp.secretKey.subarray(0, 32))]), format: 'der', type: 'pkcs8' });
  return (message) => new Uint8Array(sign(null, message, key));
}

export function ed25519Verify(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  if (publicKey.length !== 32 || signature.length !== 64) return false;
  const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(publicKey)]), format: 'der', type: 'spki' });
  return verify(null, message, key, signature);
}
