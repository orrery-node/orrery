// `orrery router --record agent.jsonl`: every answer that comes through a router, in a file of your own, with what was asked
// for it and the signature of the computer that gave it. Whoever runs an agent can say later which model told it to do what,
// and show it to somebody else: `orrery verify agent.jsonl` checks every line. Nothing of it leaves this computer.
// Two kinds of lines. A message is written once and has an id, since an agent sends the whole conversation again with every
// step. An answer names the messages that went with it.
import { createHash, randomBytes } from 'node:crypto';
import { accessSync, closeSync, constants, createReadStream, existsSync, fstatSync, openSync, readSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { Chunk } from './router/anthropic.ts';
import { hashesOf, holds, readSigned, type Call, type Said, type Signed, type Verify } from './signed.ts';
import type { Listed } from './signedtalk.ts';

/** What one computer said to one request, as it came: its words, and the tools it had the asking program run. */
export function gathering() {
  let text = '', several = false;
  const calls = new Map<number, Call>();
  return {
    take(c: Chunk): void {
      for (const x of c.choices ?? []) {
        if (x.index) several = true;
        if (typeof x.delta?.content === 'string') text += x.delta.content;
        for (const t of (Array.isArray(x.delta?.tool_calls) ? x.delta.tool_calls : []) as { index?: number; function?: { name?: unknown; arguments?: unknown } }[]) {
          const k = t.index ?? 0, call = calls.get(k) ?? { name: '', arguments: '' };
          if (typeof t.function?.name === 'string') call.name += t.function.name;
          if (typeof t.function?.arguments === 'string') call.arguments += t.function.arguments;
          calls.set(k, call);
        }
      }
    },
    get text(): string { return text; },
    get calls(): Call[] { return [...calls].sort(([a], [b]) => a - b).map(([, c]) => c); },
    /** Several answers to one request came mixed, and no signature is of that. */
    get several(): boolean { return several; },
    get empty(): boolean { return !text.trim() && !calls.size; },
  };
}

/** Said when a router that keeps a record starts. */
export const recordLine = (path: string): string => `every chat answer goes into ${path} with what was asked for it, in plain text and on this computer only; check it with orrery verify ${path.split('/').at(-1)}`;

export type By = { name: string; address: string };
/** An answer as its line has it. `offered`: the tools the model could have picked. `cut`: it broke off there. */
export type Kept = { at: string; by: By; model: string; sent: string[]; offered?: string[]; answer: string; calls?: Call[]; cut?: true; paid: string | null; paidBy?: string; for?: string; signed: Signed | null };
type Answered = Omit<Kept, 'at' | 'sent' | 'offered' | 'signed' | 'cut'> & { messages: readonly unknown[]; tools?: unknown; cut?: boolean; signed: unknown; /** The key in its listing, in hex. */ node: string };

/** A file that only grows. `trouble` is told when a line could not be written: a record with a hole in it that nobody
 * heard of is worse than none. */
export function recorder(name: string | undefined, verify: Verify, trouble: (line: string) => void) {
  if (!name || name.startsWith('--')) throw new Error('--record takes the name of the file to keep the answers in, like --record agent.jsonl');
  const path = resolve(name);
  try { accessSync(dirname(path), constants.W_OK); } catch { throw new Error(`there is no folder ${dirname(path)} to keep the record in, or nothing may be written there`); }
  // Somebody's own file is not written into.
  if (existsSync(path) && !isRecord(path) && startOf(path)) throw new Error(`${basename(path)} is there already and is not a record, so it was left as it is. Name a new file`);
  // A line that broke off, when the computer went dark in the middle of it, is left as it is and the next one starts below it.
  const file = openSync(path, 'a+', 0o600), { size } = fstatSync(file), end = Buffer.alloc(1);
  if (size) readSync(file, end, 0, 1, size - 1);
  closeSync(file);
  const run = randomBytes(3).toString('hex'), ids = new Map<string, string>();
  let after: Promise<void> = Promise.resolve(), answers = 0, lost = 0, n = 0, broken = size > 0 && end.toString() !== '\n';
  const add = async ({ messages, tools, calls = [], signed, node, cut, ...a }: Answered): Promise<void> => {
    const lines: string[] = [], fresh: string[] = [], at = new Date().toISOString();
    const sent = messages.map((message) => {
      const hash = createHash('sha256').update(JSON.stringify(message)).digest('base64');
      let id = ids.get(hash);
      if (!id) {
        ids.set(hash, (id = `${run}-${++n}`));
        fresh.push(hash);
        lines.push(JSON.stringify({ id, message }));
      }
      return id;
    });
    const s = readSigned(signed), fits = s && s.key === node && s.asked === (await hashesOf(messages as Said[])).asked && (await holds(s, a.model, a.answer, verify, calls));
    if (s && !fits) trouble(`the signature under an answer from ${a.by.name} does not fit it, so its line in the record has none`);
    const offered = (Array.isArray(tools) ? tools : []).flatMap((t: { function?: { name?: unknown }; name?: unknown }) => { const n = t?.function?.name ?? t?.name; return typeof n === 'string' ? [n] : []; });
    const line: Kept = { at, by: a.by, model: a.model, sent, ...(offered.length ? { offered } : {}), answer: a.answer, ...(calls.length ? { calls } : {}), ...(cut ? { cut } : {}), paid: a.paid, ...(a.paidBy ? { paidBy: a.paidBy } : {}), ...(a.for ? { for: a.for } : {}), signed: fits ? s : null };
    try {
      await appendFile(path, `${broken ? '\n' : ''}${[...lines, JSON.stringify(line)].join('\n')}\n`, { mode: 0o600 });
      answers++;
      broken = false;
    } catch (e) {
      // What was not written has to be written with the next answer that needs it.
      for (const hash of fresh) ids.delete(hash);
      lost++;
      broken = true;
      trouble(`this answer is NOT in the record: ${(e as Error).message.split('\n')[0]}`);
    }
  };
  return {
    path,
    add: (a: Answered): Promise<void> => (after = after.then(() => add(a)).catch((e: Error) => { lost++; trouble(`this answer is NOT in the record: ${e.message.split('\n')[0]}`); })),
    /** Until every answer so far is in the file. */
    written: (): Promise<void> => after,
    get answers(): number { return answers; },
    get lost(): number { return lost; },
  };
}
export type Recorder = ReturnType<typeof recorder>;

/** `held`: that computer said this, to this. `changed`: the line, or a message it names, is not what was signed. `part`: a
 * message it names is not in the file. The others as in a saved talk (signedtalk.ts). */
export type Broken = { line: number; state: 'broken' };
export type Found = { line: number; kept: Kept; /** The last message it was sent, and before a tool's answer the last one a person wrote. */ asked: unknown; wish?: unknown; state: 'held' | 'changed' | 'part' | 'other' | 'gone' | 'unread' | 'none' };

const startOf = (path: string): string => {
  const file = openSync(path, 'r'), start = Buffer.alloc(200);
  try { return start.toString('utf8', 0, readSync(file, start, 0, 200, 0)).trim(); } finally { closeSync(file); }
};
/** Whether a file is a record rather than a saved talk: that one starts with a sentence. */
export const isRecord = (path: string): boolean => /^\{"(?:id":"[0-9a-f]{6}-\d+|at":"\d{4}-)/.test(startOf(path));

/** A line that broke off, or that somebody was at, is nothing. */
const read = (text: string): unknown => { try { return JSON.parse(text); } catch { return null; } };
const asKept = (j: unknown): Kept | null => {
  const k = j as Kept;
  return k && typeof k === 'object' && typeof k.answer === 'string' && typeof k.model === 'string' && typeof k.by?.address === 'string' && Array.isArray(k.sent) ? k : null;
};

/** Every answer in a record, checked as it is read. Solana is asked once for each computer. */
export async function* checked(path: string, listed: (address: string) => Promise<Listed>, verify: Verify, /** Only the answer in this line. */ only: number | null = null): AsyncGenerator<Found | Broken> {
  const said = new Map<string, unknown>(), asks = new Map<string, Promise<Listed>>();
  const look = (address: string) => { const has = asks.get(address) ?? listed(address).catch(() => undefined); asks.set(address, has); return has; };
  let line = 0;
  for await (const text of createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity })) {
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
    yield { ...found, state: there === undefined ? 'unread' : !there ? 'gone' : there.key === s.key ? 'held' : 'other' };
  }
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const lines = (of: number[]): string => `line${of.length === 1 ? '' : 's'} ${of.length > 8 ? `${of.slice(0, 8).join(', ')} and ${of.length - 8} more` : of.length > 1 ? `${of.slice(0, -1).join(', ')} and ${of.at(-1)}` : of[0]}`;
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
  none: (n) => `${n === 1 ? 'is' : 'are'} not signed: that computer runs a version before 1.23.0, its owner turned signing off, or the answer broke off`,
};

/** What `orrery verify` says of a whole record. */
export function summary(name: string, every: readonly (Found | Broken)[]): string[] {
  const all = every.filter((f): f is Found => f.state !== 'broken'), torn = every.filter((f) => f.state === 'broken').map((f) => f.line);
  const unread = torn.length ? [`${plural(torn.length, 'line')} broke off or ${torn.length === 1 ? 'was' : 'were'} changed, and can't be read (${lines(torn)}).`] : [];
  if (!all.length) return [`${name} has no answer in it yet.`, ...unread];
  const held = all.filter((f) => f.state === 'held'), out = [`${name}: ${plural(all.length, 'answer')}, ${between(timeOf(all[0]!), timeOf(all.at(-1)!))}`, ''];
  if (held.length) out.push(`${held.length === all.length ? (all.length === 1 ? 'It is' : 'Every one is') : `${held.length.toLocaleString('en-US')} ${held.length === 1 ? 'is' : 'are'}`} exactly what the computer signed, along with everything that was sent to it.`);
  for (const state of ['changed', 'part', 'other', 'gone', 'unread', 'none'] as const) {
    const of = all.filter((f) => f.state === state);
    if (of.length) out.push(`${of.length.toLocaleString('en-US')} ${SAYS[state](of.length)} (${lines(of.map((f) => f.line))}).`);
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
