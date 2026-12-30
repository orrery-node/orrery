// Talks that stay in this browser, locked. A passkey makes a key and only the open half of it is kept here, so the page can
// put a talk away without asking anybody, and nothing on this computer can read one until the passkey is used again.
// The site has no part in it: no talk, no box and no key goes there.
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { same, type Box, type Bytes, type Lock } from './talkplace.ts';

/** What stands in the list. */
export type Head = { /** When the last answer in it came. */ at: number; /** The first question. */ q: string; /** How many answers. */ n: number; /** The paper it is about. */ file?: string };
export type Talk = Head & { id: string };

const utf8 = new TextEncoder();
const join = (...parts: Uint8Array[]): Bytes => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

/** What a passkey is asked for. It gives the same 32 bytes for this every time, and other ones for anything else. */
export const ASKS: Bytes = sha256(utf8.encode('orrery/talks/1')) as Bytes;
/** The key that opens the talks, out of what the passkey gave. */
export const keyFrom = (given: Uint8Array): Bytes => {
  if (given.length < 32) throw new Error('A passkey gives at least 32 bytes.');
  return hkdf(sha256, given, utf8.encode('orrery/talks/1'), utf8.encode('key'), 32) as Bytes;
};
export const openHalf = (key: Uint8Array): Bytes => x25519.getPublicKey(key) as Bytes;
export const opens = (key: Uint8Array, lock: Lock): boolean => same(openHalf(key), lock.pub);

/** The line in the list has one size, and the words one of these, so a box doesn't say how long a talk was. */
export const HEAD_BYTES = 1_024, SIZES = [4_096, 16_384, 65_536, 262_144, 1_048_576, 4_194_304] as const;
/** As much as one may open into. A talk about the longest file the page takes is under it. */
const MOST_OUT = 16_000_000;

const between = async (shared: Uint8Array, epk: Uint8Array, pub: Uint8Array, what: string, use: 'encrypt' | 'decrypt') => crypto.subtle.importKey('raw', hkdf(sha256, shared, utf8.encode('orrery/talks/1'), join(utf8.encode(what), epk, pub), 32) as Bytes, 'AES-GCM', false, [use]);

/** Fills it up to a size and locks it with the open half: 32 bytes of a key made for this one box, 12 of nonce, and the box.
 * What it is bound to, the talk it belongs to and which of the two it is, can't be changed for another. */
async function shut(pub: Uint8Array, what: string, words: Uint8Array, size: number): Promise<Bytes> {
  const filled = new Uint8Array(size), once = x25519.utils.randomPrivateKey(), epk = x25519.getPublicKey(once), iv = crypto.getRandomValues(new Uint8Array(12));
  new DataView(filled.buffer).setUint32(0, words.length);
  filled.set(words, 4);
  return join(epk, iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await between(x25519.getSharedSecret(once, pub), epk, pub, what, 'encrypt'), filled)));
}
async function unshut(key: Uint8Array, what: string, box: Bytes): Promise<Bytes> {
  const epk = box.slice(0, 32), filled = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.slice(32, 44) }, await between(x25519.getSharedSecret(key, epk), epk, openHalf(key), what, 'decrypt'), box.slice(44)));
  return filled.slice(4, 4 + new DataView(filled.buffer).getUint32(0));
}

const through = (b: Bytes, by: CompressionStream | DecompressionStream) => new Blob([b]).stream().pipeThrough(by as ReadableWritablePair<Bytes, Bytes>);

/** As much of a question as fits in the line, however many bytes its letters take. */
const lineOf = (h: Head): Bytes => {
  const q = [...h.q.replace(/\s+/g, ' ').trim()], file = h.file && [...h.file].slice(0, 60).join('');
  for (let n = Math.min(q.length, 200); ; n--) {
    const b = utf8.encode(JSON.stringify({ at: h.at, q: n < q.length ? `${q.slice(0, n).join('').trimEnd()}\u2026` : q.join(''), n: h.n, ...(file ? { file } : {}) })) as Bytes;
    if (b.length + 4 <= HEAD_BYTES) return b;
  }
};

/** A talk, locked. Null when it is longer than the largest box. */
export async function lockTalk(lock: Lock, id: string, head: Head, text: string): Promise<Box | null> {
  const packed = new Uint8Array(await new Response(through(utf8.encode(text) as Bytes, new CompressionStream('gzip'))).arrayBuffer()), size = SIZES.find((n) => packed.length + 4 <= n);
  return size ? { id, head: await shut(lock.pub, `head ${id}`, lineOf(head), HEAD_BYTES), body: await shut(lock.pub, `body ${id}`, packed, size) } : null;
}

/** What the list says, the newest first. One that doesn't open is left out of it, and counted. */
export async function listed(key: Uint8Array, boxes: Box[]): Promise<{ talks: Talk[]; shut: number }> {
  const all = await Promise.all(boxes.map(async (b): Promise<Talk | null> => {
    try {
      const h = JSON.parse(new TextDecoder().decode(await unshut(key, `head ${b.id}`, b.head))) as Head;
      return typeof h.q === 'string' && Number.isFinite(h.at) && Number.isSafeInteger(h.n) ? { id: b.id, at: h.at, q: h.q, n: h.n, ...(typeof h.file === 'string' ? { file: h.file } : {}) } : null;
    } catch { return null; }
  }));
  const talks = all.filter((t) => t !== null).sort((a, b) => b.at - a.at);
  return { talks, shut: all.length - talks.length };
}

/** The words of one. Throws on a box that was changed. */
export async function wordsIn(key: Uint8Array, box: Box): Promise<string> {
  const read = through(await unshut(key, `body ${box.id}`, box.body), new DecompressionStream('gzip')).getReader(), words = new TextDecoder();
  let out = '', n = 0;
  for (let r = await read.read(); !r.done; r = await read.read()) {
    if ((n += r.value.length) > MOST_OUT) { void read.cancel(); throw new Error('too much'); }
    out += words.decode(r.value, { stream: true });
  }
  return out + words.decode();
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** What a word is looked for in: the lines as somebody reads them, and all of them at once without marks and capitals. */
export type Readable = { lines: string[]; all: string };
/** What was asked, what was answered and what is in the paper. The headings of the file, what it says of itself and the signatures
 * are the same or mean nothing in every talk, and are left out. */
export function readable(text: string, ...first: string[]): Readable {
  const from = text.split('\n'), lines = [...first];
  let under = '';
  for (const l of from.slice(Math.max(0, from.indexOf('=== You ===')))) {
    if (l.startsWith('=== ')) under = l;
    else if (under.startsWith('=== The file ')) {
      try { const p = JSON.parse(l) as { text?: string; pair?: { was: { text: string }; now: { text: string } } }; lines.push(...[p.text, p.pair?.was.text, p.pair?.now.text].flatMap((t) => (typeof t === 'string' ? t.split('\n') : []))); } catch { /* the empty line under it */ }
    } else if (under && !under.startsWith('=== Signed by ')) lines.push(l);
  }
  const said = lines.filter((l) => l.trim());
  return { lines: said, all: plain(said.join('\n')) };
}
/** Whether every word somebody looks for is in it, and a few words around the first of them that is. */
export function found({ lines, all }: Readable, look: string): string | null {
  const want = plain(look).split(/\s+/).filter(Boolean);
  if (!want.length || !want.every((w) => all.includes(w))) return null;
  const best = lines.map((l) => { const p = plain(l); return { l, n: want.filter((w) => p.includes(w)).length }; }).reduce((a, b) => (b.n > a.n ? b : a)), at = Math.max(0, Math.min(...want.map((w) => plain(best.l).indexOf(w)).filter((i) => i >= 0)));
  const from = at < 60 ? 0 : best.l.lastIndexOf(' ', at - 40) + 1, some = best.l.slice(from, from + 160).trim();
  return `${from ? '\u2026' : ''}${some}${from + 160 < best.l.length ? '\u2026' : ''}`;
}
