// What a record of `orrery router --record` is worth (record.ts writes one): every answer in it held against the signature of
// the computer that gave it, with all that went along, and whose key that is against the listing on Solana.
// The site's page and the orrery command check alike: web/src/lib/recorded.ts and node/src/recorded.ts are one text.
import { hashesOf, holds, readSigned, type Call, type Said, type Signed, type Verify } from './signed.ts';
import type { Listed } from './signedtalk.ts';

export type By = { name: string; address: string };
/** An answer as its line has it. `offered`: the tools the model could have picked. `cut`: it broke off there. */
export type Kept = { at: string; by: By; model: string; sent: string[]; offered?: string[]; answer: string; calls?: Call[]; cut?: true; paid: string | null; paidBy?: string; for?: string; signed: Signed | null };

/** A line nobody can read: it broke off, or somebody was at it. */
export type Broken = { line: number; state: 'broken' };
/** `held`: that computer said this, to this. `changed`: the line, or a message it names, is not what was signed. `part`: a
 * message it names is not in the file. The others as in a saved talk (signedtalk.ts). */
export type Found = { line: number; kept: Kept; /** The last message it was sent, and before a tool's answer the last one a person wrote. */ asked: unknown; wish?: unknown; state: 'held' | 'changed' | 'part' | 'other' | 'gone' | 'unread' | 'none'; /** What the computer is called in its listing, where that was looked up. No signature is under the name in the file. */ who?: string };

/** Whether a file is a record rather than a saved talk: that one starts with a sentence. */
export const isRecordText = (text: string): boolean => /^\s*\{"(?:id":"[0-9a-f]{6}-\d+|at":"\d{4}-)/.test(text.slice(0, 200));

/** A line that broke off, or that somebody was at, is nothing. */
const read = (text: string): unknown => { try { return JSON.parse(text); } catch { return null; } };
const asKept = (j: unknown): Kept | null => {
  const k = j as Kept, are = (...all: unknown[]) => all.every((x) => typeof x === 'string');
  if (!k || typeof k !== 'object' || !are(k.at, k.answer, k.model, k.by?.address, k.by?.name) || !Array.isArray(k.sent) || !are(...k.sent)) return null;
  return k.calls === undefined || (Array.isArray(k.calls) && k.calls.every((c) => are(c?.name, c?.arguments))) ? k : null;
};

/** Every answer in the lines of a record, checked as they come. Solana is asked once for each computer. */
export async function* inLines(lines: AsyncIterable<string> | Iterable<string>, listed: (address: string) => Promise<Listed>, verify: Verify, /** Only the answer in this line. */ only: number | null = null): AsyncGenerator<Found | Broken> {
  const said = new Map<string, unknown>(), asks = new Map<string, Promise<Listed>>();
  const look = (address: string) => { const has = asks.get(address) ?? listed(address).catch(() => undefined); asks.set(address, has); return has; };
  let line = 0;
  for await (const text of lines) {
    line++;
    if (!text.trim()) continue;
    const j = read(text) as { id?: unknown; message?: unknown } | null;
    if (typeof j?.id === 'string' && 'message' in j) { said.set(j.id, j.message); continue; }
    if (only !== null && line !== only) { if (line > only) return; continue; }
    const kept = asKept(j);
    if (!kept) { yield { line, state: 'broken' }; continue; }
    const messages = kept.sent.map((id) => said.get(id)), calls = kept.calls ?? [], s = kept.signed === null ? null : readSigned(kept.signed), asked = messages.at(-1) as Said | undefined, wish = asked && asked.role !== 'user' ? messages.findLast((m) => (m as Said | undefined)?.role === 'user') : undefined, found = { line, kept, asked, ...(wish ? { wish } : {}) };
    if (kept.signed === null) { yield { ...found, state: 'none' }; continue; }
    if (!s || !(await holds(s, kept.model, kept.answer, verify, calls))) { yield { ...found, state: 'changed' }; continue; }
    if (kept.sent.some((id) => !said.has(id))) { yield { ...found, state: 'part' }; continue; }
    if ((await hashesOf(messages as Said[])).asked !== s.asked) { yield { ...found, state: 'changed' }; continue; }
    const there = await look(kept.by.address);
    yield { ...found, state: there === undefined ? 'unread' : !there ? 'gone' : there.key === s.key ? 'held' : 'other', ...(there?.name ? { who: there.name } : {}) };
  }
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const inLine = (of: number[]): string => `line${of.length === 1 ? '' : 's'} ${of.length > 8 ? `${of.slice(0, 8).join(', ')} and ${of.length - 8} more` : of.length > 1 ? `${of.slice(0, -1).join(', ')} and ${of.at(-1)}` : of[0]}`;
const day = (d: Date): string => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), hour = (d: Date): string => d.toISOString().slice(11, 16);
const minute = (iso: string): string => { const d = new Date(iso); return Number.isNaN(+d) ? 'at a time nobody can read' : `${day(d)}, ${hour(d)} UTC`; };
const between = (from: string, to: string): string => {
  const [a, b] = [new Date(from), new Date(to)];
  if (minute(from) === minute(to)) return minute(from);
  return Number.isNaN(+a) || Number.isNaN(+b) || day(a) !== day(b) ? `${minute(from)} to ${minute(to)}` : `${day(a)}, ${hour(a)} to ${hour(b)} UTC`;
};
/** When: as it was signed, and only else as the file says. */
export const timeOf = (f: Found): string => (f.kept.signed && f.state !== 'changed' ? new Date(f.kept.signed.at * 1000).toISOString() : f.kept.at);
const SAYS: Record<Exclude<Found['state'], 'held'>, (n: number) => string> = {
  changed: (n) => `${n === 1 ? 'was' : 'were'} changed after ${n === 1 ? 'it was' : 'they were'} signed`,
  part: (n) => `${n === 1 ? 'is' : 'are'} what was signed, but something that went with ${n === 1 ? 'it' : 'them'} is not in this file`,
  other: (n) => `${n === 1 ? 'is' : 'are'} signed with a key that is not in that listing on Solana today`,
  gone: (n) => `${n === 1 ? 'is' : 'are'} signed by a computer that has no listing on Solana, so nobody can say whose key it is`,
  unread: (n) => `${n === 1 ? 'fits its signature' : 'fit their signatures'}, but whose keys they are could not be looked up just now`,
  none: (n) => `${n === 1 ? 'is' : 'are'} not signed: that computer runs a version before 1.23.0, its owner turned signing off, the answer broke off, or the signature did not fit or was taken out`,
};

/** What `orrery verify` says of a whole record. */
export function summary(name: string, every: readonly (Found | Broken)[]): string[] {
  const all = every.filter((f): f is Found => f.state !== 'broken'), torn = every.filter((f) => f.state === 'broken').map((f) => f.line);
  const unread = torn.length ? [`${plural(torn.length, 'line')} broke off or ${torn.length === 1 ? 'was' : 'were'} changed, and can't be read (${inLine(torn)}).`] : [];
  if (!all.length) return [`${name} has no answer in it yet.`, ...unread];
  const held = all.filter((f) => f.state === 'held'), out = [`${name}: ${plural(all.length, 'answer')}, ${between(timeOf(all[0]!), timeOf(all.at(-1)!))}`, ''];
  if (held.length) out.push(`${held.length === all.length ? (all.length === 1 ? 'It is' : 'Every one is') : `${held.length.toLocaleString('en-US')} ${held.length === 1 ? 'is' : 'are'}`} exactly what the computer signed, along with everything that was sent to it.`);
  for (const state of ['changed', 'part', 'other', 'gone', 'unread', 'none'] as const) {
    const of = all.filter((f) => f.state === state);
    if (of.length) out.push(`${of.length.toLocaleString('en-US')} ${SAYS[state](of.length)} (${inLine(of.map((f) => f.line))}).`);
  }
  out.push(...unread);
  const by = new Map<string, { name: string; address: string; n: number }>();
  for (const { kept } of all) { const b = by.get(kept.by.address) ?? { ...kept.by, n: 0 }; b.n++; by.set(kept.by.address, b); }
  out.push('', ...[...by.values()].sort((a, b) => b.n - a.n).map((b) => `  ${plural(b.n, 'answer').padEnd(12)}  ${b.name}, ${b.address}`));
  return out;
}

const wordsIn = (m: unknown): string => {
  const c = (m as Said | undefined)?.content;
  return typeof c === 'string' ? c : Array.isArray(c) ? c.map((p: { text?: unknown; type?: unknown }) => (typeof p?.text === 'string' ? p.text : `[${String(p?.type ?? 'something that is no text')}]`)).join('\n') : m === undefined ? '[not in this file]' : JSON.stringify(m);
};
const MOST_SHOWN = 4_000;
const short = (s: string): string => (s.length > MOST_SHOWN ? `${s.slice(0, MOST_SHOWN)}\n[and ${(s.length - MOST_SHOWN).toLocaleString('en-US')} more letters, which the file has]` : s);
/** One answer, with the last thing it was sent. */
export function step(f: Found): string[] {
  const { kept } = f, role = String((f.asked as Said | undefined)?.role ?? 'user');
  return [
    `Line ${f.line}, ${minute(timeOf(f))}: ${kept.model} at ${kept.by.name} (${kept.by.address})`, f.state === 'held' ? 'This is exactly what it signed, along with everything that was sent to it.' : `This ${SAYS[f.state](1)}.`, '',
    ...(f.wish ? ['What a person asked for last:', short(wordsIn(f.wish)), ''] : []),
    `The last of ${plural(kept.sent.length, 'message')} it was sent${role === 'user' ? '' : ` (${role})`}:`, short(wordsIn(f.asked)), '',
    ...(kept.answer.trim() ? [`It ${f.state === 'changed' ? 'is said here to have ' : ''}answered:`, kept.answer.trim(), ''] : []),
    ...(kept.calls?.length ? [`It ${f.state === 'changed' ? 'is said here to have ' : ''}had ${kept.calls.length === 1 ? 'this tool' : 'these tools'} run:`, ...kept.calls.map((c) => `${c.name} ${c.arguments}`), ''] : []),
  ];
}
