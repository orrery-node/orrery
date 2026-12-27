// Several files, one table: each file is a question of its own, sealed and answered on its own, and becomes a row. What one
// invoice says can change its own row and no other. When the rows are in, whatever a model wrote with a digit in it is looked
// up in the file it is about, here in the browser (lib/table, the same as in the terminal).
import { askSealed, Said } from './asksealed.ts';
import type { Attached } from './attach.ts';
import type { Paid } from './live.ts';
import { asksFor, cellsIn, csvLine, lookedUp, orderIn, safeCell, saidOf, throughAll, type TwoWays, type Whose } from './table.ts';

/** As many files as this site pays for in one go. */
export const MOST_ROWS = 5;
export type Row = {
  file: Attached; is: 'waits' | 'asking' | 'reading' | 'done' | 'missed';
  /** The computer that has it now, or that answered. */ by: string;
  cells: string[]; wrong: string[]; twoWays: TwoWays[];
  /** Everything that was paid about it: an answer without the columns in it costs the same. */ paid: Paid[]; why: string;
};
export const rowFor = (file: Attached): Row => ({ file: { ...file, row: true }, is: 'waits', by: '', cells: [], wrong: [], twoWays: [], paid: [], why: '' });

/** Names two files apart that are called the same, so that each has a row of its own. */
export function named(name: string, taken: readonly string[]): string {
  const dot = name.lastIndexOf('.'), [stem, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let n = 2, as = name; ; as = `${stem} ${n++}${end}`) if (!taken.includes(as)) return as;
}

type Fetch = Parameters<typeof askSealed>[3];
/** Asks about the files one after another, so there is room for other people's in between, and once more about those that
 * got no answer. `on` hears what changes in a row. Says why it stopped, when it did. */
export function fillRows(rows: readonly Row[], columns: readonly string[], on: (name: string, to: (r: Row) => Row) => void, get: Fetch, o: { again?: (files: number, waitMs: number) => void; pauseMs?: number } = {}): Promise<string | null> {
  const files = new Map(rows.map((r) => [r.file.name, r.file])), beside = new Map<string, string[]>(), asks = asksFor('', columns);
  return throughAll([...files.keys()], 1, async (name) => {
    const file = files.get(name)!;
    let words = '', paid = null as Paid | null;
    on(name, (r) => ({ ...r, is: 'asking', by: '', why: '' }));
    await askSealed(asks, null, (e) => {
      if (e.t === 'asking') { words = ''; on(name, (r) => ({ ...r, is: 'asking', by: e.name })); }
      else if (e.t === 'reading') on(name, (r) => ({ ...r, is: 'reading' }));
      else if (e.t === 'node') words = '';
      else if (e.t === 'text') words += e.d;
      else if (e.t === 'paid') paid = e;
    }, get, undefined, file, beside.get(name) ?? []);
    const by = paid!.provider, cells = cellsIn(words, columns);
    on(name, (r) => ({ ...r, by: by.name, paid: [...r.paid, paid!] }));
    if (!cells) {
      // Another computer gets it the next time.
      beside.set(name, [...(beside.get(name) ?? []), by.address]);
      throw new Error(`${by.name} answered, but not with the columns.`);
    }
    on(name, (r) => ({ ...r, is: 'done', cells, ...lookedUp(cells, columns, file.text) }));
  }, {
    missed: (name, why) => on(name, (r) => ({ ...r, is: 'missed', why })),
    about: (e): Whose => (e instanceof Said && e.status < 500 ? 'every file' : 'who knows'),
    ...o,
  });
}

/** What to look at again in each row. Which way round a file writes its dates can show in another one of them. */
export function checksOf(rows: readonly Row[]): string[][] {
  const orders = new Set(rows.flatMap((r) => orderIn(r.file.text) ?? [])), order = orders.size === 1 ? [...orders][0]! : null;
  return rows.map((r) => [...r.wrong, ...r.twoWays.flatMap((t) => saidOf(t, order) ?? [])]);
}
/** The part of a row's check that is about this column, without the column in it. */
export function noteOn(column: string, check: readonly string[]): string | null {
  for (const c of check) for (const [start, as] of [[`${column} is not `, 'not '], [`${column}: `, '']] as const) if (c.startsWith(start)) return as + c.slice(start.length);
  return null;
}

const whole = (rows: readonly Row[], columns: readonly string[]): string[][] => {
  const checks = checksOf(rows);
  return [['file', ...columns, 'check'], ...rows.flatMap((r, i) => (r.is === 'done' ? [[r.file.name, ...r.cells, checks[i]!.join('; ')]] : []))];
};
/** For a spreadsheet program, which takes the letters for what they are only with the mark in front. */
export const csvOf = (rows: readonly Row[], columns: readonly string[]): string => `\ufeff${whole(rows, columns).map((r) => `${csvLine(r)}\r\n`).join('')}`;
/** For pasting into a sheet that is open already. */
export const tabsOf = (rows: readonly Row[], columns: readonly string[]): string => whole(rows, columns).map((r) => r.map((c) => safeCell(c).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');

/** Who was paid what for the rows. */
export function paidFor(rows: readonly Row[]): { usd: string; computers: number; most: number; asked: number } | null {
  const paid = rows.flatMap((r) => r.paid), by = new Map<string, number>();
  for (const p of paid) by.set(p.provider.address, (by.get(p.provider.address) ?? 0) + 1);
  return paid.length ? { usd: (paid.reduce((n, p) => n + Math.round(Number(p.cost ?? 0) * 1e6), 0) / 1e6).toFixed(6), computers: by.size, most: Math.max(...by.values()), asked: paid.length } : null;
}
