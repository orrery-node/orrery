// `orrery router --record agent.jsonl`: every answer that comes through a router, in a file of your own, with what was asked
// for it and the signature of the computer that gave it. Whoever runs an agent can say later which model told it to do what,
// and show it to somebody else: `orrery verify agent.jsonl` checks every line. Nothing of it leaves this computer.
// Two kinds of lines. A message is written once and has an id, since an agent sends the whole conversation again with every
// step. An answer names the messages that went with it.
import { createHash, randomBytes } from 'node:crypto';
import { accessSync, closeSync, constants, createReadStream, existsSync, fstatSync, openSync, readSync } from 'node:fs';
import { appendFile, stat } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { Chunk } from './router/anthropic.ts';
import { inLines, isRecordText, type Broken, type By, type Found, type Kept } from './recorded.ts';
import { hashesOf, holds, readSigned, type Call, type Said, type Verify } from './signed.ts';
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
  let after: Promise<void> = Promise.resolve(), was: { ino: number; size: number } | null = null, answers = 0, lost = 0, n = 0, broken = size > 0 && end.toString() !== '\n';
  const add = async ({ messages, tools, calls = [], signed, node, cut, ...a }: Answered): Promise<void> => {
    const lines: string[] = [], fresh: string[] = [], at = new Date().toISOString();
    // Somebody moved the file away, or emptied it: the next one has to be whole by itself.
    const is = was && (await stat(path).catch(() => null));
    if (was && (is?.ino !== was.ino || is.size < was.size)) { ids.clear(); broken = !!is?.size; }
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
      was = await stat(path).catch(() => ({ ino: -1, size: 0 }));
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

const startOf = (path: string): string => {
  const file = openSync(path, 'r'), start = Buffer.alloc(200);
  try { return start.toString('utf8', 0, readSync(file, start, 0, 200, 0)).trim(); } finally { closeSync(file); }
};
/** Whether this file is a record. */
export const isRecord = (path: string): boolean => isRecordText(startOf(path));
/** Every answer in a record on this computer (recorded.ts). */
export const checked = (path: string, listed: (address: string) => Promise<Listed>, verify: Verify, only: number | null = null): AsyncGenerator<Found | Broken> =>
  inLines(createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity }), listed, verify, only);
