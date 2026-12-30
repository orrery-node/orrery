// A talk on its way from one device to the next. The browser that has it makes a secret, locks the talk with a key made from
// that secret and leaves the box with this site. The secret goes into a link, after the # that a browser does not send, so the
// site holds a box and nothing that opens it. Whoever has the link has the talk: it works once, and for ten minutes.
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { charsOf } from './sealbox.ts';

export const GO = '#go=', MINUTES = 10;
/** A box has one of these sizes, whatever is in it. */
export const SIZES = [16_384, 131_072, 1_048_576] as const;
/** As much as one may open into. A talk about the longest file the page takes is under it. */
const MOST_OUT = 16_000_000;

const SECRET = /^#go=([A-Za-z0-9_-]{22})$/;
export const USED = 'That link was used already, or it is older than ten minutes. Make a new one where the talk is.';
const TOO_LONG = 'This talk is too long to go through a link. Save it, and open the file on your other device.';

type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = new TextEncoder();
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8_192) s += String.fromCharCode(...b.subarray(i, i + 8_192)); return btoa(s); };
const unb64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const url64 = (b: Uint8Array) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const from = (secret: string, what: string, n: number): Bytes => new Uint8Array(hkdf(sha256, unb64(secret.replace(/-/g, '+').replace(/_/g, '/')), utf8.encode('orrery/go/1'), utf8.encode(what), n));
const keyOf = (secret: string) => crypto.subtle.importKey('raw', from(secret, 'key', 32), 'AES-GCM', false, ['encrypt', 'decrypt']);

/** What the site calls the box. It is made from the secret, and says nothing about it. */
export const nameOf = (secret: string): string => url64(from(secret, 'name', 16));
export const linkOf = (secret: string, site = 'https://orrerynode.com'): string => `${site}/try${GO}${secret}`;
export const secretIn = (hash: string): string | null => SECRET.exec(hash)?.[1] ?? null;

const through = (b: Bytes, by: CompressionStream | DecompressionStream) => new Blob([b]).stream().pipeThrough(by as ReadableWritablePair<Bytes, Bytes>);

/** The talk as it leaves: pressed together, filled up to a size many talks have, and locked. */
export async function lock(text: string): Promise<{ secret: string; name: string; box: string }> {
  const packed = new Uint8Array(await new Response(through(utf8.encode(text), new CompressionStream('gzip'))).arrayBuffer()), size = SIZES.find((n) => packed.length + 4 <= n);
  if (!size) throw new Error(TOO_LONG);
  const filled = new Uint8Array(size), secret = url64(crypto.getRandomValues(new Uint8Array(16))), iv = crypto.getRandomValues(new Uint8Array(12));
  new DataView(filled.buffer).setUint32(0, packed.length);
  filled.set(packed, 4);
  const shut = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(secret), filled)), whole = new Uint8Array(12 + shut.length);
  whole.set(iv);
  whole.set(shut, 12);
  return { secret, name: nameOf(secret), box: b64(whole) };
}

/** What was in a box. Throws on one that was locked with another secret, or changed on the way. */
export async function unlock(secret: string, box: string): Promise<string> {
  const b = unb64(box), filled = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, await keyOf(secret), b.subarray(12)));
  const read = through(filled.slice(4, 4 + new DataView(filled.buffer).getUint32(0)), new DecompressionStream('gzip')).getReader(), words = new TextDecoder();
  let out = '', n = 0;
  for (let r = await read.read(); !r.done; r = await read.read()) {
    if ((n += r.value.length) > MOST_OUT) { void read.cancel(); throw new Error('too much'); }
    out += words.decode(r.value, { stream: true });
  }
  return out + words.decode();
}

const at = (method: 'PUT' | 'POST', body: unknown, get: typeof fetch) => get('/api/box', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw new Error('This page can\u2019t reach orrerynode.com right now. Try again in a moment.'); });

/** Leaves a talk here, locked, and gives the link that opens it. */
export async function leave(text: string, get: typeof fetch = fetch): Promise<{ link: string; until: number }> {
  const { secret, name, box } = await lock(text), r = await at('PUT', { name, box }, get);
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The talk could not be left here. Try again in a moment.');
  return { link: linkOf(secret), until: Date.now() + MINUTES * 60_000 };
}

/** Fetches it on the other device and opens it there. After this the site has no box either. */
export async function fetched(secret: string | null, get: typeof fetch = fetch): Promise<string> {
  if (!secret) throw new Error(USED);
  const r = await at('POST', { name: nameOf(secret) }, get), { box } = (await r.json().catch(() => ({}))) as { box?: unknown };
  if (!r.ok || typeof box !== 'string' || !SIZES.some((n) => charsOf(n) === box.length)) throw new Error(USED);
  return unlock(secret, box).catch(() => { throw new Error('That box does not open with this link, so nothing in it is shown. Make a new link where the talk is.'); });
}

type Page = {
  location: Pick<Location, 'hash' | 'pathname' | 'search'>;
  history: Pick<History, 'state' | 'replaceState'>;
  document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
  addEventListener(t: 'hashchange', f: () => void): void;
  removeEventListener(t: 'hashchange', f: () => void): void;
};
/** Hands on the secret in the address, once, when somebody is looking: a browser that gets the page ready behind another one
 * would use the link up. The address loses it first. Null for a link that was cut short. Returns what stops it. */
export function fromLink(on: (secret: string | null) => void, page: Page = window as unknown as Page): () => void {
  const { location: here, document: doc } = page;
  let waits: { secret: string | null } | null = null;
  const give = () => { if (waits && doc.visibilityState === 'visible') { const { secret } = waits; waits = null; on(secret); } };
  const look = () => {
    if (!here.hash.startsWith(GO)) return;
    waits = { secret: secretIn(here.hash) };
    page.history.replaceState(page.history.state, '', here.pathname + here.search);
    give();
  };
  look();
  page.addEventListener('hashchange', look);
  doc.addEventListener('visibilitychange', give);
  return () => { page.removeEventListener('hashchange', look); doc.removeEventListener('visibilitychange', give); };
}
