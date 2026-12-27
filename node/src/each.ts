// `orrery ask --each <folder>`: the same question asked about every file in a folder, each file sealed and asked on its
// own, and the answers in one table. What one file says can only change its own row. Whatever a model writes into a cell
// with a number in it is looked up in the file here, on this computer, and the row says so when it is not there.
import { appendFileSync, existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Ink } from './provider/window.ts';

/** The most files in one go, and the most columns in a table. */
export const MOST_FILES = 500, MOST_COLUMNS = 12;
const LONGEST_CELL = 1_000;

/** The files in a folder, in the order people number them: 2 before 10. The table itself may lie among them. */
export function filesIn(folder: string, but?: string): string[] {
  let names: string[];
  try {
    if (!statSync(folder).isDirectory()) throw new Error('a file');
    names = readdirSync(folder, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.') && !(but && resolve(folder, e.name) === resolve(but))).map((e) => e.name);
  } catch (e) {
    throw new Error((e as Error).message === 'a file' ? `--each takes a folder, and ${folder} is a file. Put the files you mean in a folder and name that` : `--each takes a folder, and there is none at ${folder}`);
  }
  if (!names.length) throw new Error(`there are no files in ${folder}`);
  if (names.length > MOST_FILES) throw new Error(`${folder} has ${names.length.toLocaleString('en-US')} files in it, and up to ${MOST_FILES} are asked about in one go. Put the ones you mean in a folder of their own`);
  return names.sort(new Intl.Collator('en', { numeric: true }).compare);
}
export const pathIn = (folder: string, name: string): string => join(folder, name);

/** "vendor, date, total" as the columns of a table. */
export function columnsIn(typed: string | undefined): string[] {
  const columns = (typed ?? '').split(',').map((c) => c.trim().replace(/\s+/g, ' ')).filter(Boolean), same = columns.find((c, i) => columns.findIndex((d) => plainKey(d) === plainKey(c)) !== i);
  if (!columns.length || typed!.startsWith('--')) throw new Error('--columns names what to look for in every file, with commas between: --columns "vendor, date, total"');
  if (columns.length > MOST_COLUMNS) throw new Error(`a table has up to ${MOST_COLUMNS} columns, and --columns names ${columns.length}`);
  if (same) throw new Error(`--columns names ${same} twice`);
  const taken = columns.find((c) => ['file', 'check'].includes(plainKey(c)) || !plainKey(c) || c.length > 80);
  if (taken !== undefined) throw new Error(['file', 'check'].includes(plainKey(taken)) ? `the table has a column called ${taken} already. Name yours something else` : `${taken.slice(0, 80)} cannot be a column`);
  return columns;
}
const plainKey = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** What every file is asked. With columns, the answer is to come as one JSON object. */
export function asksFor(question: string, columns: readonly string[] | null): string {
  if (!columns) return question;
  return `${question ? `${question}\n\n` : ''}Read the file and reply with one JSON object and nothing else. Its keys are exactly these: ${columns.map((c) => JSON.stringify(c)).join(', ')}. Give each the value the file has for it, as short as it can be: an amount as the file writes it, a date as YYYY-MM-DD, and null for what the file does not say. Do not work anything out and do not guess. A date in numbers such as 12/10/2026 is meant the way it is written where the file comes from: the month comes first in the United States, and the day almost everywhere else.`;
}

const NOTHING = /^(?:null|none|n\/?a|unknown|not (?:stated|given|specified|mentioned|found|available)|-+|\u2014)$/i;
const cellOf = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : Array.isArray(v) ? v.map(cellOf).filter(Boolean).join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  const one = s.replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ').trim().slice(0, LONGEST_CELL);
  return NOTHING.test(one) ? '' : one;
};
/** Every {...} in an answer that is whole, whatever stands around it. */
function* objectsIn(answer: string): Generator<Record<string, unknown>> {
  for (let from = answer.indexOf('{'); from >= 0; from = answer.indexOf('{', from + 1)) {
    let deep = 0, quoted = false;
    for (let i = from; i < answer.length; i++) {
      const c = answer[i];
      if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; } else if (c === '"') quoted = true;
      else if (c === '{') deep++;
      else if (c === '}' && --deep === 0) {
        try {
          const o = JSON.parse(answer.slice(from, i + 1)) as Record<string, unknown>;
          yield o;
          from = i;
        } catch { /* it only looked like one */ }
        break;
      }
    }
  }
}
/** The cells of a row out of an answer, or null when the answer has none of the columns in it. The last object counts: a
 * model that thinks out loud writes drafts before it. */
export function cellsIn(answer: string, columns: readonly string[]): string[] | null {
  let found: string[] | null = null;
  for (const o of objectsIn(answer)) {
    const by = new Map(Object.entries(o).map(([k, v]) => [plainKey(k), v]));
    if (columns.some((c) => by.has(plainKey(c)))) found = columns.map((c) => cellOf(by.get(plainKey(c))));
  }
  return found;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** A number the way it was meant, whichever of 1,204.50 and 1.204,50 somebody writes. */
function numberOf(s: string): number {
  const t = s.replace(/['\u2019\u00a0\u202f ]/g, ''), cut = Math.max(t.lastIndexOf('.'), t.lastIndexOf(',')), tail = t.length - cut - 1;
  const both = t.includes('.') && t.includes(','), many = (t.match(/[.,]/g) ?? []).length > 1;
  return cut < 0 || (tail === 3 && cut <= 3 && !both) || (many && !both) ? Number(t.replace(/[.,]/g, '')) : Number(`${t.slice(0, cut).replace(/[.,]/g, '')}.${t.slice(cut + 1)}`);
}
const numbersIn = (text: string): number[] => [...text.matchAll(/\d+(?:[.,'\u2019\u00a0\u202f]\d+)*/g), ...text.matchAll(/(?<![\d.,])\d{1,3}(?: \d{3})+(?:[.,]\d{1,2})?(?![\d])/g)].map((m) => numberOf(m[0]));
function dayStands(y: string, m: string, d: string, text: string): boolean {
  const mon = `${MONTHS[Number(m) - 1]}[a-z]*\\.?`, D = `0?${Number(d)}`, M = `0?${Number(m)}`, Y = `(?:${y}|\u2019?'?${y.slice(2)})`, th = '(?:st|nd|rd|th)?';
  return MONTHS[Number(m) - 1] !== undefined && [
    `(?<!\\d)${y}[-/. ]${M}[-/. ]${D}(?!\\d)`, `(?<!\\d)${y}${m}${d}(?!\\d)`, `(?<!\\d)${M}[-/.]${D}[-/.]${Y}(?!\\d)`, `(?<!\\d)${D}[-/.]\\s?${M}[-/.]\\s?${Y}(?!\\d)`,
    `${mon}[ -]?${D}${th},?[ -]+${Y}(?!\\d)`, `(?<!\\d)${D}${th}\\.?[ -]?(?:of )?${mon},?[ -]?${Y}(?!\\d)`,
  ].some((p) => new RegExp(p, 'i').test(text));
}
/** Whether what a cell says with digits in it is in the file, however the file writes it. */
export function stands(value: string, text: string): boolean {
  if (!/\d/.test(value)) return true;
  const flat = text.replace(/\s+/g, ' '), day = /^(\d{4})-(\d\d)-(\d\d)$/.exec(value);
  if (day) return dayStands(day[1], day[2], day[3], flat);
  const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (/\p{L}/u.test(value) && letters(flat).includes(letters(value))) return true;
  const there = new Set(numbersIn(flat)), said = numbersIn(value);
  return said.length > 0 && said.every((n) => there.has(n));
}
/** The columns of a row whose number, date or code is not in the file. */
export const notThere = (cells: readonly string[], columns: readonly string[], text: string): string[] => columns.filter((_, i) => !stands(cells[i] ?? '', text));

/** Which comes first in a date written as numbers. */
export type Order = 'month' | 'day';
type Numbered = { written: string; month: string | null; day: string | null; dots: boolean };
/** Every date a text writes as numbers, 12/10/2026, as the day it is with the month first and with the day first. */
const numbered = (text: string): Numbered[] => [...text.matchAll(/(?<![\d/.-])(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?![\d/-]|\.\d)/g)].map(([written, a, dot, b, year]) => {
  const on = (m: string, d: string) => (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31 ? `${year.length === 2 ? `20${year}` : year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : null);
  return { written, month: on(a, b), day: on(b, a), dots: dot === '.' };
});
/** Which comes first in the dates of a text, by those that can be read one way only, such as 12/25/2026. */
export function orderIn(text: string): Order | null {
  const sure = numbered(text).filter((n) => !n.dots && !n.month !== !n.day).map((n): Order => (n.month ? 'month' : 'day'));
  return sure.length && sure.every((o) => o === sure[0]) ? sure[0] : null;
}
/** A date in a table that a file writes in numbers only, and that would be another day the other way round. */
export type TwoWays = { column: string; written: string; read: Order; other: string };
/** What to look at again in a row, and the dates in it that nothing in the file settles. */
export function lookedUp(cells: readonly string[], columns: readonly string[], text: string): { wrong: string[]; twoWays: TwoWays[] } {
  const flat = text.replace(/\s+/g, ' '), all = numbered(flat), here = orderIn(flat), missing = new Set(notThere(cells, columns, text)), wrong: string[] = [], twoWays: TwoWays[] = [];
  for (const [i, column] of columns.entries()) {
    const value = cells[i] ?? '', day = /^(\d{4})-(\d\d)-(\d\d)$/.exec(value);
    if (missing.has(column)) wrong.push(`${column} is not in the file`);
    const as = day ? all.filter((n) => n.month === value || n.day === value) : [];
    // Written in words somewhere, or in numbers that are this day and no other one, or both ways round.
    if (!as.length || dayStands(day![1], day![2], day![3], numbered(flat).reduce((t, n) => t.replaceAll(n.written, ' '), flat)) || as.some((n) => !n.month || !n.day || n.month === n.day) || (as.some((n) => n.month === value) && as.some((n) => n.day === value))) continue;
    const { written, month, day: first, dots } = as[0], read: Order = month === value ? 'month' : 'day', other = (read === 'month' ? first : month)!, order = dots ? 'day' : here;
    if (!order) twoWays.push({ column, written, read, other });
    else if (order !== read) wrong.push(`${column}: ${written} reads as ${other}`);
  }
  return { wrong, twoWays };
}
/** What a table says about such a date, once the other files have shown which way round they write theirs, or have not. */
export const saidOf = (t: TwoWays, order: Order | null): string | null => (order === t.read ? null : order ? `${t.column}: ${t.written} reads as ${t.other}` : `${t.column}: ${t.written} can be read two ways`);

/** A cell for a spreadsheet. One that would run there as a formula is kept as the words it is. */
const FORMULA = /^[=+\-@\t\r]/, AMOUNT = /^[+-]?\s?\p{Sc}?\s?[\d.,]+\s?(?:%|\p{Sc}|[A-Z]{3})?$/u;
const forSheet = (s: string): string => {
  const safe = FORMULA.test(s) && !AMOUNT.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const csvLine = (cells: readonly string[]): string => cells.map(forSheet).join(',');
export function csvRows(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === ',') { rows.at(-1)!.push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  // Without a line end the last row may have been cut off while it was written.
  rows.pop();
  return rows.map((r) => r.map((s) => (s.startsWith('\'') && FORMULA.test(s.slice(1)) ? s.slice(1) : s)));
}

/** The table. A file it has a row for is not asked about again, so whatever stopped can go on where it was. */
export class Sheet {
  private readonly rows = new Map<string, string[]>();
  constructor(readonly path: string | null, readonly head: readonly string[]) {
    if (!path) return;
    if (existsSync(path)) {
      const [first, ...rest] = csvRows(readFileSync(path, 'utf8').replace(/^\ufeff/, ''));
      if (first?.join('\n') !== head.join('\n')) throw new Error(`${path} is there already and has other columns. Name another file with --out`);
      for (const r of rest) if (r.length === head.length) this.rows.set(r[0], r);
    }
    this.save();
  }
  has(file: string): boolean { return this.rows.has(file); }
  get size(): number { return this.rows.size; }
  add(cells: string[]) {
    this.rows.set(cells[0], cells);
    if (this.path) appendFileSync(this.path, `${csvLine(cells)}\n`);
  }
  /** Changes what the last column says about a file. */
  mark(file: string, check: string) {
    const r = this.rows.get(file);
    if (r) this.rows.set(file, [...r.slice(0, -1), check]);
  }
  /** The whole table, in the order of the folder. */
  text(order: readonly string[] = [...this.rows.keys()]): string {
    const at = new Map(order.map((f, i) => [f, i])), place = (r: string[]) => at.get(r[0]) ?? order.length;
    return [this.head, ...[...this.rows.values()].sort((a, b) => place(a) - place(b))].map((r) => `${csvLine(r)}\n`).join('');
  }
  save(order?: readonly string[]) {
    if (!this.path) return;
    writeFileSync(`${this.path}.part`, this.text(order));
    renameSync(`${this.path}.part`, this.path);
  }
}

const LONGEST_NAME = 28;
/** One file on a terminal: how far it is, its name, and what was found, cut to the window. */
export function eachLine(at: string, file: string, cells: readonly string[], columns: number, ink: Ink, longest = LONGEST_NAME): string {
  const name = file.length > LONGEST_NAME ? `${file.slice(0, LONGEST_NAME - 10)}\u2026${file.slice(-9)}` : file, to = Math.min(LONGEST_NAME, longest), room = Math.max(10, columns - to - 17), all = cells.map((c) => c || '\u2013').join('  \u00b7  ');
  return `  ${ink.grey(at.padEnd(11))}${name.padEnd(to)}  ${all.length > room ? `${all.slice(0, room - 1)}\u2026` : all}`;
}

/** What a failure says about the rest: nothing, as when a file is too long; that no file will fare better; that asking
 * about this one again would come to the same; or none of that. */
export type Whose = 'this file' | 'every file' | 'not again' | 'who knows';
/** Asks about every file, a few at once. Whatever goes wrong with one file is its own matter, unless the same goes wrong
 * three times in a row, or `about` says that no other file will fare better: then nothing new is started. */
export async function inTurn(files: readonly string[], atOnce: number, one: (file: string) => Promise<void>, missed: (file: string, why: string, whose: Whose) => void, about: (e: Error) => Whose = () => 'who knows'): Promise<string | null> {
  let next = 0, stopped: string | null = null, last = '', times = 0;
  const lane = async () => {
    while (!stopped && next < files.length) {
      const file = files[next++];
      try {
        await one(file);
        times = 0;
      } catch (e) {
        const why = (e as Error).message, whose = about(e as Error);
        if (whose !== 'this file') { times = why === last ? times + 1 : 1; last = why; }
        if (whose === 'every file' || times >= 3) stopped ??= why;
        missed(file, why, whose);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, files.length) }, lane));
  return stopped;
}

/** How long a node that was asleep is given before the files it did not answer about are asked about again. */
const PAUSE_MS = 20_000;
/** Goes through the files, and once more through those that got no answer and might get one now. Says why it stopped, when
 * it did. */
export async function throughAll(files: readonly string[], atOnce: number, one: (file: string) => Promise<void>, o: { missed: (file: string, why: string) => void; about: (e: Error) => Whose; again?: (files: number, waits: number) => void; pauseMs?: number }): Promise<string | null> {
  const done = new Set<string>();
  let stopped: string | null = null, over = false;
  for (let go = 0; go < 2 && !over; go++) {
    const left = files.filter((f) => !done.has(f)), waits = stopped ? o.pauseMs ?? PAUSE_MS : 0;
    if (!left.length) break;
    if (go) {
      o.again?.(left.length, waits);
      if (waits) await new Promise((r) => setTimeout(r, waits));
    }
    stopped = await inTurn(left, atOnce, async (f) => { await one(f); done.add(f); }, (f, why, whose) => {
      if (whose === 'every file') over = true;
      if (whose === 'this file' || whose === 'not again') done.add(f);
      o.missed(f, why);
    }, o.about);
  }
  return stopped;
}
