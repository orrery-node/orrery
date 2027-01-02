// What somebody told ChatGPT or Claude, out of the file either of them hands over when asked. It is read here, in the visitor's own
// browser, piece by piece, so that years of it fit, and nothing of it is sent anywhere. What goes to a computer that answers is
// one talk, when somebody picks it, the way any other file goes (lib/attach).
import { findPrivate } from './findprivate.ts';
import { offHere, type Line, type Past } from './past.ts';


const WHOLE = 120_000_000;

/** Every object that stands in a list of them, as text, without ever holding the whole list. */
export async function* objectsIn(from: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const r = from.getReader(), say = new TextDecoder();
  let deep = 0, quoted = false, slash = false, held: Uint8Array[] = [], size = 0;
  try {
    for (let p = await r.read(); !p.done; p = await r.read()) {
      const b = p.value;
      let start = deep ? 0 : -1;
      // What marks an object is never a part of a longer letter in UTF-8, so the bytes can be gone through as they are.
      for (let i = 0; i < b.length; i++) {
        const c = b[i];
        if (quoted) {
          if (slash) slash = false;
          else if (c === 92) slash = true;
          else if (c === 34) quoted = false;
        } else if (c === 34) quoted = deep > 0;
        else if (c === 123) { if (!deep++) start = i; }
        else if (c === 125 && deep && !--deep) {
          held.push(b.subarray(start, i + 1));
          size += i + 1 - start;
          if (size < WHOLE) yield held.map((h) => say.decode(h, { stream: true })).join('') + say.decode();
          held = []; size = 0; start = -1;
        }
      }
      if (start >= 0) { size += b.length - start; if (size < WHOLE) held.push(b.slice(start)); else held = []; }
    }
  } finally { r.cancel().catch(() => undefined); }
}

const LOCAL = 0x04034b50, CENTRAL = 0x02014b50, END = 0x06054b50, END64 = 0x07064b50;
/** What is in a zip, by the list at its end. Nothing is unpacked before it is asked for. */
export async function inZip(file: Blob): Promise<{ name: string; open: () => Promise<ReadableStream<Uint8Array>> }[]> {
  const view = async (from: number, to: number) => new DataView(await file.slice(Math.max(0, from), to).arrayBuffer());
  const long = (v: DataView, at: number) => v.getUint32(at, true) + v.getUint32(at + 4, true) * 2 ** 32;
  const tail = await view(file.size - 65_600, file.size);
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== END) e--;
  if (e < 0) throw new Error('is cut off: the list at its end is missing. Download it again');
  let size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true);
  if (at === 0xffffffff && e >= 20 && tail.getUint32(e - 20, true) === END64) {
    const far = long(tail, e - 12), v = await view(far, far + 56);
    size = long(v, 40); at = long(v, 48);
  }
  const list = await view(at, at + size), out: { name: string; open: () => Promise<ReadableStream<Uint8Array>> }[] = [];
  for (let i = 0; i + 46 <= list.byteLength && list.getUint32(i, true) === CENTRAL;) {
    const how = list.getUint16(i + 10, true), named = list.getUint16(i + 28, true), more = list.getUint16(i + 30, true), note = list.getUint16(i + 32, true);
    let packed = list.getUint32(i + 20, true), head = list.getUint32(i + 42, true);
    const whole = list.getUint32(i + 24, true), name = new TextDecoder().decode(new Uint8Array(list.buffer, list.byteOffset + i + 46, named));
    for (let x = i + 46 + named, stop = x + more; x + 4 <= stop; x += 4 + list.getUint16(x + 2, true)) {
      if (list.getUint16(x, true) !== 1) continue;
      let k = x + 4;
      if (whole === 0xffffffff) k += 8;
      if (packed === 0xffffffff) { packed = long(list, k); k += 8; }
      if (head === 0xffffffff) head = long(list, k);
    }
    out.push({ name, open: async () => {
      const h = await view(head, head + 30);
      if (h.byteLength < 30 || h.getUint32(0, true) !== LOCAL) throw new Error('is damaged. Download it again');
      const from = head + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = file.slice(from, from + packed).stream() as ReadableStream<Uint8Array>;
      return how === 8 ? b.pipeThrough(new DecompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>) : b;
    } });
    i += 46 + named + more + note;
  }
  return out;
}

type Bag = Record<string, unknown>;
const bag = (x: unknown): Bag | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Bag) : null);
const when = (x: unknown): number => (typeof x === 'number' && x > 0 ? x * 1000 : typeof x === 'string' ? Date.parse(x) || 0 : 0);

/** The words of a message, whatever else came with it: a photo isn't one, and what was said out loud is. */
function wordsOf(content: Bag | null): string {
  if (!content || !['text', 'multimodal_text'].includes(String(content.content_type)) || !Array.isArray(content.parts)) return '';
  return content.parts.map((p) => (typeof p === 'string' ? p : typeof bag(p)?.text === 'string' ? String(bag(p)!.text) : '')).filter(Boolean).join('\n').trim();
}

/** One talk, or null for what isn't one or has nothing in it that somebody typed. */
export function talkFrom(x: unknown): Past | null {
  const o = bag(x), map = bag(o?.mapping);
  if (!o) return null;
  const lines: Line[] = [];
  if (map) {
    // An answer asked for twice leaves two branches. The one the talk went on with is the one that leads up from its last message.
    const made = (id: string) => when(bag(bag(map[id])?.message)?.create_time);
    let id = typeof o.current_node === 'string' && map[o.current_node] ? o.current_node : Object.keys(map).reduce((a, b) => (made(b) >= made(a) ? b : a), '');
    for (const been = new Set<string>(); id && map[id] && !been.has(id); id = String(bag(map[id])!.parent ?? '')) {
      been.add(id);
      const m = bag(bag(map[id])?.message), who = bag(m?.author)?.role;
      if (!m || (who !== 'user' && who !== 'assistant') || bag(m.metadata)?.is_visually_hidden_from_conversation) continue;
      if (who === 'assistant' && m.recipient && m.recipient !== 'all') continue;
      const text = wordsOf(bag(m.content));
      if (text) lines.push({ mine: who === 'user', at: when(m.create_time), text });
    }
    lines.reverse();
  } else if (Array.isArray(o.chat_messages)) {
    for (const raw of o.chat_messages) {
      const m = bag(raw), blocks = Array.isArray(m?.content) ? m!.content.map(bag).filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => String(b!.text)) : [];
      const text = (blocks.join('\n') || (typeof m?.text === 'string' ? m.text : '')).trim();
      if (m && text && (m.sender === 'human' || m.sender === 'assistant')) lines.push({ mine: m.sender === 'human', at: when(m.created_at), text });
    }
  } else return null;
  if (!lines.some((l) => l.mine)) return null;
  const at = when(o.create_time ?? o.created_at) || lines.find((l) => l.at)?.at || 0;
  let last = at;
  for (const l of lines) last = l.at ||= last;
  const named = [o.title, o.name].find((t) => typeof t === 'string' && t.trim());
  return { title: String(named ?? lines.find((l) => l.mine)!.text).replace(/\s+/g, ' ').trim().slice(0, 90), from: map ? 'ChatGPT' : 'Claude', at, lines };
}

const NONE = 'has no talks in it. Add the zip that ChatGPT or Claude sent you, or the conversations.json inside it';
/** All the talks in what was added, the newest first. Throws the end of a sentence that starts with the file's name. */
export async function readExport(file: Blob, soFar: (talks: number) => void = () => undefined): Promise<Past[]> {
  const start = new Uint8Array(await file.slice(0, 4).arrayBuffer()), out = new Map<string, Past>();
  const through = async (s: ReadableStream<Uint8Array>) => {
    for await (const text of objectsIn(s)) {
      let t: Past | null = null;
      try { t = talkFrom(JSON.parse(text)); } catch { /* one that can't be read doesn't cost the others */ }
      if (!t) continue;
      // The same talk can stand in two files of one export.
      out.set(`${t.at} ${t.lines.length} ${t.title}`, t);
      if (out.size % 25 === 0) { soFar(out.size); await new Promise((go) => setTimeout(go)); }
    }
  };
  if (start[0] === 0x50 && start[1] === 0x4b) {
    const all = (await inZip(file)).filter((f) => /\.json$/i.test(f.name)), named = all.filter((f) => /conversation[^/]*\.json$/i.test(f.name));
    for (const f of named.length ? named : all) await through(await f.open());
  } else await through(file.stream() as ReadableStream<Uint8Array>);
  if (!out.size) throw new Error(NONE);
  return [...out.values()].sort((a, b) => b.at - a.at);
}

/** What is counted in the words somebody typed: only what is hard to mistake for something else. */
export const KINDS = ['email', 'phone', 'address', 'number', 'card', 'key', 'date'] as const;
export type Kind = (typeof KINDS)[number];

/** What a talk is about, by words that seldom mean anything else. They stand on the page, for whoever wonders why one is there. */
export const SUBJECTS: readonly { name: string; words: readonly string[] }[] = [
  { name: 'Your health', words: ['doctor', 'symptom', 'symptoms', 'diagnosis', 'diagnosed', 'medication', 'prescription', 'therapist', 'therapy', 'anxiety', 'depressed', 'depression', 'pregnant', 'blood test', 'insomnia', 'migraine', 'hospital'] },
  { name: 'Your money', words: ['salary', 'rent', 'mortgage', 'debt', 'overdraft', 'loan', 'savings', 'credit card', 'bankrupt', 'pension', 'can\u2019t afford'] },
  { name: 'Your job', words: ['my boss', 'my manager', 'my job', 'resign', 'resignation', 'notice period', 'laid off', 'fired', 'job interview', 'pay rise', 'a raise', 'coworker', 'colleague', 'colleagues'] },
  { name: 'People close to you', words: ['my wife', 'my husband', 'my girlfriend', 'my boyfriend', 'my partner', 'my ex', 'my mum', 'my mom', 'my dad', 'my mother', 'my father', 'my sister', 'my brother', 'my son', 'my daughter', 'my friend', 'divorce', 'break up'] },
  { name: 'The law', words: ['lawyer', 'solicitor', 'attorney', 'court', 'lawsuit', 'police', 'landlord', 'visa', 'eviction', 'custody'] },
];
const FINDS = SUBJECTS.map((s) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${s.words.map((w) => w.replace(/\u2019/g, '[\u2019\']')).join('|')})(?![\\p{L}\\p{N}])`, 'iu'));

export type Told = {
  talks: number; said: number; words: number; days: number; from: number; to: number;
  /** How many messages in each month from the first to the last, empty ones too. */ months: { at: number; said: number }[];
  hours: number[]; /** Between midnight and five in the morning. */ night: number;
  longest: Past; kinds: { kind: Kind; things: number; in: Set<Past> }[]; about: { name: string; in: Set<Past> }[];
};

const TOWN = /^(?:[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}|\D+ [A-Z]{2} \d{5}(?:-\d{4})?)$/, WORD = /[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu, MOST = 60_000;
export const wordsCounted = (t: string): number => t.match(WORD)?.length ?? 0;

/** What all of it comes to. `off`: how far the clock on the wall is from UTC, which decides what counts as a night. */
export async function countPast(all: Past[], off: (at: number) => number = offHere): Promise<Told> {
  const days = new Set<number>(), month = new Map<string, number>(), hours = Array<number>(24).fill(0), kinds = new Map<Kind, { things: Set<string>; in: Set<Past> }>(KINDS.map((k) => [k, { things: new Set(), in: new Set() }])), about = SUBJECTS.map((s) => ({ name: s.name, in: new Set<Past>() }));
  let said = 0, words = 0, from = Infinity, to = 0, longest = all[0], most = 0, since = performance.now();
  for (const t of all) {
    let own = 0;
    for (const l of t.lines) {
      if (!l.mine) continue;
      const n = wordsCounted(l.text), text = l.text.slice(0, MOST);
      said++; words += n; own++;
      if (l.at) {
        const d = new Date(l.at + off(l.at)), m = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
        from = Math.min(from, l.at); to = Math.max(to, l.at);
        days.add(Math.floor(d.getTime() / 86_400_000)); hours[d.getUTCHours()]++; month.set(m, (month.get(m) ?? 0) + 1);
      }
      const here = findPrivate(text);
      for (const f of here) {
        const k = kinds.get(f.kind as Kind);
        if (!k) continue;
        k.in.add(t);
        // The town and the postcode after a street are the rest of one address.
        if (f.kind === 'address' && TOWN.test(f.words[0]) && here.some((o) => o.kind === 'address' && !TOWN.test(o.words[0]))) continue;
        k.things.add(f.words[0].toLowerCase().replace(/[\s().-]/g, ''));
      }
      FINDS.forEach((re, i) => { if (!about[i].in.has(t) && re.test(text)) about[i].in.add(t); });
      // The page goes on being a page while years of it are counted.
      if (performance.now() - since > 40) { await new Promise((go) => setTimeout(go)); since = performance.now(); }
    }
    if (own > most) { most = own; longest = t; }
  }
  const months: Told['months'] = [];
  if (to) {
    const a = new Date(from + off(from)), b = new Date(to + off(to));
    for (let y = a.getUTCFullYear(), m = a.getUTCMonth(); y * 12 + m <= b.getUTCFullYear() * 12 + b.getUTCMonth(); m === 11 ? (y++, m = 0) : m++) months.push({ at: Date.UTC(y, m, 1), said: month.get(`${y}-${m}`) ?? 0 });
  }
  return {
    talks: all.length, said, words, days: days.size, from: to ? from : 0, to, months, hours, night: hours.slice(0, 5).reduce((a, b) => a + b, 0), longest,
    kinds: KINDS.map((kind) => ({ kind, things: kinds.get(kind)!.things.size, in: kinds.get(kind)!.in })).filter((k) => k.things),
    about: about.filter((a) => a.in.size),
  };
}

/** A printed page holds about this many. */
export const PAGE = 250;
