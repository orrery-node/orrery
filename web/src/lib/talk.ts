// A talk as a file. The page keeps nothing once it is closed and this site has no copy, so whoever wants to go on another
// day takes the talk along: words anybody can read, and what a browser needs to go on from them. What is taken out of the
// file by hand is out of the talk too: there is no second copy of anything in it.
import { readSigned, type Signature } from './signed.ts';
import type { Hidden } from './veil.ts';
import { compared, type Compared } from './versions.ts';

/** The paper a talk is about: its words, what kind it is, and what of it stayed on the computer it was read on. */
export type Paper = { name: string; text: string; /** Who read it off a photo. */ photo?: string; page?: true; chat?: true; twice?: true; of?: number; between?: number; mail?: string[]; pair?: { was: Paper; now: Paper; found: Compared }; hidden?: Hidden[] };
/** `signed`: by the computer that gave the answer. Null when there was a signature and somebody changed it. */
export type Turn = { q: string; a: string; file?: Paper | null; signed?: Signature | null };
/** The computer that answered. */
export type Heard = { name: string; address: string; model: string; /** Not one of ours. */ outside: boolean };
export type Talk = { /** "29 December 2026". */ on: string; heard: Heard; turns: Turn[]; /** What other computers said to the first question. */ also: (Heard & { text: string; signed?: Signature | null })[]; /** Whoever had it kept names on their own computer, with no paper to say which. */ names?: true };

/** Saved by the page, or kept by `orrery ask --talk` in a terminal or by a program (`conversation.save` in ask.py). */
const HEAD = /^A talk with private AI, (?:saved from orrerynode\.com|kept by (?:orrery ask|ask\.py)) on /, NOT_OURS = ', which orrerynode.com does not run';
const SAYS = 'orrerynode.com has no copy of this talk. To go on with it, open this file on orrerynode.com/try.';
const PROVES = 'The signature under an answer is from the computer that gave it. orrerynode.com/signed says who that is, and whether a word was changed since.';
const NAMES = 'Names: stay on my computer';
const YOU = '=== You ===', ANSWER = '=== Answer ===';
const file = (name: string) => `=== The file ${name.replace(/\s+/g, ' ')}, for the browser to read ===`;
const FILE = /^=== The file .*, for the browser to read ===$/, OTHER = /^=== Answer from (.+?)(, which orrerynode\.com does not run)?, with (\S+) at ([1-9A-HJ-NP-Za-km-z]{32,44}) ===$/;
const SIGNED = /^=== Signed by (.+?)(, which orrerynode\.com does not run)?, with (\S+) at ([1-9A-HJ-NP-Za-km-z]{32,44}) ===$/;
const heardIn = (m: RegExpExecArray): Heard => ({ name: m[1]!, outside: !!m[2], model: m[3]!, address: m[4]! });
/** A line of the talk that looks like one of the headings gets a space in front, and loses it again. */
const plain = (t: string) => t.trim().replace(/^( *)=== /gm, ' $1=== '), read = (t: string) => t.trim().replace(/^ ( *)=== /gm, '$1=== ');

/** The day in words, as it is where the visitor is. */
export const dayOf = (now: Date): string => now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
/** What it is called: the day and the time, and nothing of what was said. */
export const talkName = (now: Date): string => `talk-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}.txt`;

export function talkText({ on, heard, turns, also, names }: Talk, from = 'saved from orrerynode.com'): string {
  const ran = (h: Heard) => `${h.name.replace(/\s+/g, ' ')}${h.outside ? NOT_OURS : ''}`, part = (heading: string, words: string) => `${heading}\n${words}\n`;
  const signed = (s: Signature | null | undefined) => (s ? [part(`=== Signed by ${ran(s.by)}, with ${s.by.model} at ${s.by.address} ===`, JSON.stringify(readSigned(s)))] : []);
  return [
    `A talk with private AI, ${from} on ${on}`, '', SAYS, ...(turns.some((t) => t.signed) || also.some((a) => a.signed) ? [PROVES] : []), '', `Computer: ${ran(heard)}`, `Address: ${heard.address}`, `Model: ${heard.model}`, ...(names ? [NAMES] : []), '',
    ...turns.flatMap((t, i) => [
      part(YOU, plain(t.q)),
      ...(t.file ? [part(file(t.file.name), JSON.stringify(t.file))] : []),
      ...(i ? [] : also.flatMap((a) => [part(`=== Answer from ${ran(a)}, with ${a.model} at ${a.address} ===`, plain(a.text)), ...signed(a.signed)])),
      part(ANSWER, plain(t.a)),
      ...signed(t.signed),
    ]),
  ].join('\n');
}

/** Whether a file is one of these, by how it begins. */
export const isTalk = (text: string): boolean => HEAD.test(text.replace(/^\ufeff/, ''));

const BROKEN = 'That talk can\u2019t be opened: something in the file was changed that the page needs.';
const isText = (x: unknown, most: number): x is string => typeof x === 'string' && x.length <= most;
const hiddenIn = (x: unknown): x is Hidden => {
  const h = x as Hidden | null;
  return !!h && isText(h.kind, 20) && isText(h.as, 200) && !!h.as && isText(h.show, 2_000) && Array.isArray(h.words) && h.words.length > 0 && h.words.every((w) => isText(w, 2_000) && !!w) && (h.go === undefined || h.go === true);
};
/** A file as `keepBack` left it. What was found in it is looked up again by the page, so only the words and marks are taken. */
function fileIn(x: unknown, inside = false): Paper | null {
  const f = x as Paper | null;
  if (!f || !isText(f.name, 500) || !f.name || !isText(f.text, 3_000_000) || !f.text) return null;
  const marks = Object.fromEntries((['page', 'chat', 'twice'] as const).filter((k) => f[k] === true).map((k) => [k, true])), counts = Object.fromEntries((['of', 'between'] as const).filter((k) => Number.isSafeInteger(f[k])).map((k) => [k, f[k]]));
  if (f.hidden !== undefined && !(Array.isArray(f.hidden) && f.hidden.length <= 20_000 && f.hidden.every(hiddenIn))) return null;
  if (f.mail !== undefined && !(Array.isArray(f.mail) && f.mail.every((l) => isText(l, 5_000)))) return null;
  if (f.photo !== undefined && !(isText(f.photo, 500) && f.photo)) return null;
  const out: Paper = { name: f.name, text: f.text, ...(f.photo ? { photo: f.photo } : {}), ...marks, ...counts, ...(f.mail ? { mail: f.mail } : {}), ...(f.hidden ? { hidden: f.hidden } : {}) };
  return inside || !f.pair ? out : pairIn(out, f.pair);
}
function pairIn(out: Paper, p: NonNullable<Paper['pair']>): Paper | null {
  const was = fileIn(p.was, true), now = fileIn(p.now, true), found = was && now && compared(was.text, now.text);
  return found ? { ...out, pair: { was, now, found } } : null;
}

/** The talk in such a file. Null for any other file; throws what the visitor should read when it is one and can't be used. */
export function talkOf(text: string): Talk | null {
  if (!isTalk(text)) return null;
  const lines = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n'), first = lines.findIndex((l) => l.trimEnd() === YOU);
  const said = (name: string) => lines.slice(0, Math.max(0, first)).find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2).trim() ?? '';
  const ran = said('Computer'), outside = ran.endsWith(NOT_OURS), heard: Heard = { name: outside ? ran.slice(0, -NOT_OURS.length) : ran, address: said('Address'), model: said('Model'), outside };
  if (first < 0 || !heard.name || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(heard.address) || !/^\S{1,200}$/.test(heard.model)) throw new Error(BROKEN);
  const parts: { heading: string; words: string[] }[] = [];
  for (const l of lines.slice(first)) if (l.startsWith('=== ')) parts.push({ heading: l.trimEnd(), words: [] }); else parts.at(-1)!.words.push(l);
  const turns: Turn[] = [], also: Talk['also'] = [];
  let open: { q: string; file?: Paper } | null = null;
  for (const { heading, words } of parts) {
    const body = words.join('\n'), other = OTHER.exec(heading), sig = SIGNED.exec(heading), under = open ? also.at(-1) : turns.at(-1);
    if (heading === YOU && !open) open = { q: read(body) };
    else if (heading === ANSWER && open) { turns.push({ ...open, a: read(body) }); open = null; }
    else if (other && open && !turns.length) also.push({ ...heardIn(other), text: read(body) });
    else if (sig && under && under.signed === undefined && !(open && turns.length)) {
      let s: ReturnType<typeof readSigned> = null;
      try { s = readSigned(JSON.parse(body)); } catch { /* it was changed by hand */ }
      under.signed = s && { ...s, by: heardIn(sig) };
    }
    else if (FILE.test(heading) && open && !open.file) {
      let f: Paper | null = null;
      try { f = fileIn(JSON.parse(body)); } catch { /* it was changed by hand */ }
      if (!f) throw new Error(BROKEN);
      open.file = f;
    } else throw new Error(BROKEN);
  }
  // A question whose answer was taken out is nothing to go on from.
  if (open || !turns.length || turns.some((t) => !t.q || !t.a)) throw new Error(BROKEN);
  const names = lines.slice(0, first).some((l) => l.trimEnd() === NAMES);
  return { on: lines[0]!.replace(HEAD, '').trim().slice(0, 40), heard, turns, also, ...(names ? { names: true as const } : {}) };
}
