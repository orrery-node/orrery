// `orrery ask --each <folder>`: the same question asked about every file in a folder, each file sealed and asked on its
// own, and the answers in one table. What one file says can only change its own row. What makes a row of an answer and looks
// it up in the file is in table.ts. Here are the folder, the table on the disk and what the terminal shows.
import { appendFileSync, existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Ink } from './provider/window.ts';
import { csvLine, FORMULA } from './table.ts';

export * from './table.ts';

/** The most files in one go. */
export const MOST_FILES = 500;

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

/** The headers that make a run one job at the router. A job there begins with its budget, so a run without one is no job, and
 * the router's own daily cap holds. */
export const jobOf = (kind: string, budget?: string, isPrivate = false): Record<string, string> => (budget
  ? { 'x-orrery-task': `${kind}-${crypto.randomUUID().slice(0, 8)}`, 'x-orrery-task-budget': budget, ...(isPrivate ? { 'x-orrery-task-private': '1' } : {}) }
  : isPrivate ? { 'x-orrery-route': 'privacy' } : {});
