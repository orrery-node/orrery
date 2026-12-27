// What a bank or card statement says about money that goes out by itself: the charges that come back, the ones that cost
// more than they did, and what the bank took as fees. Rules, run on the computer of whoever has the statement, before
// anything is asked. There is no model in it and nothing is sent. It goes by dates and amounts, so it can miss a charge
// that changes a lot, and it knows nothing about a charge it sees only once.

/** One line of a statement. `out` is in cents, and below nothing for money that came in. */
export type Row = { on: number; out: number; who: string };
export type Every = 'week' | 'two weeks' | 'four weeks' | 'month' | 'three months' | 'year';
/** A charge that comes back. */
export type Comes = {
  /** As the bank writes it. */ who: string; every: Every; /** The latest amount, in cents. */ cents: number;
  /** What it cost before, when it went up or down, and the day it changed. */ was?: number; since?: number;
  /** Another amount each time, such as electricity: `cents` is what it comes to on average. */ varies?: true;
  times: number; last: number; /** In a year, at the latest amount. */ year: number;
};
export type Fee = { who: string; cents: number; times: number };
export type Statement = { rows: number; from: number; to: number; sign: string; /** Still going on, the dearest first. */ comes: Comes[]; /** The same for rent, loans and money sent to somebody. */ fixed: Comes[]; ended: Comes[]; fees: Fee[]; /** Everything that went out, by whom it went to, the most first. */ spent: Fee[]; /** All of it, and all that came in. */ out: number; into: number };

const DAY = 86_400_000;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const day = (y: number, m: number, d: number): number | null => {
  const t = Date.UTC(y < 100 ? 2000 + y : y, m - 1, d), at = new Date(t);
  return m >= 1 && m <= 12 && at.getUTCDate() === d && at.getUTCMonth() === m - 1 && at.getUTCFullYear() > 1990 && at.getUTCFullYear() < 2100 ? t / DAY : null;
};
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const DATED = String.raw`\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})|\d{1,2}[ -]${MONTH}\.?,?[ -](?:\d{4}|\d{2})|${MONTH}\.? \d{1,2},? \d{4}`;
// A printed card statement says the day and the month, and the year once at the top of the page.
const DATE = String.raw`${DATED}|\d{1,2}/\d{1,2}|\d{1,2}\.\d{1,2}\.|\d{1,2}[ -]${MONTH}\.?|${MONTH}\.? \d{1,2}`;
const A_DATE = new RegExp(`^(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s+)?(${DATE}|(?:19|20)\\d{6})(?:[T ,]+\\d{1,2}:\\d{2}.*)?$`, 'i');
/** A day whose year, or whose order of day and month, is only known from the lines around it. `set` when `a` is the month. */
type Part = { a: number; b: number; y: number; set: boolean };
/** A date as numbers, the day and the month in the order they are written. */
function dateIn(s: string): Part | number | null {
  const t = A_DATE.exec(s.trim())?.[1];
  if (!t) return null;
  if (/^\d{8}$/.test(t)) return day(+t.slice(0, 4), +t.slice(4, 6), +t.slice(6));
  const word = MONTHS.findIndex((m) => t.toLowerCase().includes(m)), n = t.match(/\d+/g)!.map(Number);
  if (word >= 0) return n.length > 1 ? day(n[1]!, word + 1, n[0]!) : { a: word + 1, b: n[0]!, y: 0, set: true };
  return t.search(/\D/) === 4 ? day(n[0]!, n[1]!, n[2]!) : { a: n[0]!, b: n[1]!, y: n[2] ?? 0, set: false };
}

const CODES = 'USD|EUR|GBP|CAD|AUD|NZD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|RON|TRY|ILS|AED|INR|JPY|KRW|CNY|TWD|HKD|SGD|THB|IDR|PHP|MYR|VND|ZAR|NGN|KES|BRL|MXN|ARS|CLP|COP';
const SYMBOL = String.raw`[$\u00a2-\u00a5\u20a0-\u20cf\ufffd]`, MINUS = String.raw`[-+(\u2212\u2013]`;
const amountWith = (cents: string) => String.raw`${MINUS}?\s?(?:(?:${CODES})\s?)?(?:[A-Z]{0,2}${SYMBOL})?\s?${MINUS}?\s?(?:\d{1,3}(?:[,.' \u00a0\u202f\u2019]\d{3})+|\d+)${cents}\)?\s?(?:${SYMBOL}|(?:${CODES})\b)?\s?(?:-|CR|DR|S\b|H\b)?`;
const AN_AMOUNT = new RegExp(`^${amountWith(String.raw`(?:[.,]\d{1,2}|[.,]\d{4,8})?`)}$`);
/** Cents, with the sign it is written with. A spreadsheet that saved the file again has left 15.50 as 15.5. */
function centsIn(s: string): number | null {
  const t = s.trim().replace(/[\u2212\u2013]/g, '-');
  if (!/\d/.test(t) || !AN_AMOUNT.test(t)) return null;
  const n = t.replace(/[^\d.,]/g, ''), cut = Math.max(n.lastIndexOf('.'), n.lastIndexOf(',')), part = cut < 0 || n.length - cut === 4 ? '' : n.slice(cut + 1);
  const v = Number((part ? n.slice(0, cut) : n).replace(/\D/g, '') || 0) * 100 + Math.round(Number(`0.${part || 0}`) * 100);
  return !Number.isSafeInteger(v) ? null : /^\(|-/.test(t) ? -v : v;
}

/** The cells of a table, whichever sign stands between them, or null when the text is none. */
function table(text: string, least = 6): string[][] | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  // A comma is looked for after the others: where they stand between the cells, it stands before the cents.
  for (const by of [';', '\t', ',', '|']) {
    const has = lines.filter((l) => l.split(by).length > 2).length;
    if (has < least || has < lines.length * 0.6) continue;
    const rows: string[][] = [];
    let row: string[] = [], cell = '', quoted = false;
    const end = () => { row.push(cell.trim()); cell = ''; };
    for (let i = 0; i < text.length; i++) {
      const c = text[i]!;
      if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
      else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
      else if (c === by) end();
      else if (c === '\n') { end(); if (row.some(Boolean)) rows.push(row); row = []; }
      else cell += c;
    }
    end();
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }
  return null;
}

const HEAD = {
  date: [/^(?:transaction |trans\.? |posting |posted |post |booking |value |started |completed )?date\b/i, /^(?:buchung(?:stag|sdatum)?|valuta|datum|fecha|data)\b/i, /\bdate\b/i],
  who: [/^merchant(?: name)?$/i, /^description\b/i, /\b(?:payee|counter ?party|partner name|recipient|beneficiary)\b|empf\u00e4nger|beg(?:\u00fc|ue)nstigter/i, /^(?:name|naam)\b/i, /^libell\u00e9/i, /\b(?:description|merchant|details?|narrative|memo|particulars|concepto|descri\w+)\b/i, /\b(?:verwendungszweck|reference)\b/i],
  out: [/^(?:debits?|withdrawals?|money out|paid out|out|charges?|d\u00e9bit|soll|cargo|uscite)(?![\p{L}])/iu, /\b(?:debit|withdrawal|money out|paid out)\b/i],
  in: [/^(?:credits?|deposits?|money in|paid in|in|payments?|cr\u00e9dit|haben|abono|entrate)(?![\p{L}])/iu, /\b(?:credit|deposit|money in|paid in)\b/i],
  amount: [/^amount\b/i, /^(?:betrag|importe|montant|importo|umsatz|bedrag|gross|[a-z]{3}\$)(?![\p{L}])/iu, /\bamount\b/i, /^value$/i],
};
type Way = 'signed' | 'out' | 'in';
type Found = { on: ReturnType<typeof dateIn>; cents: number; way: Way; who: string; /** What was left on the account behind it. */ left?: number };
/** Which way the money went, where the amount says so in letters behind it. */
const wayOf = (amount: string): Way => (/CR$|\d\s?H$/i.test(amount.trim()) ? 'in' : /DR$|\d\s?S$/i.test(amount.trim()) ? 'out' : 'signed');
/** What some banks write in a column of its own instead of a minus. */
const OUT = /^(?:debits?|dr|d|af|out|withdrawal|soll|s)$/i, IN = /^(?:credits?|cr|c|bij|in|deposit|haben|h)$/i;

function fromTable(rows: string[][]): Found[] {
  const at = (cells: string[], res: RegExp[], not: number[] = []) => { for (const re of res) { const i = cells.findIndex((c, k) => !not.includes(k) && re.test(c)); if (i >= 0) return i; } return -1; };
  if (rows.some((r) => r.length > MOST_COLUMNS)) return [];
  const top = rows.slice(0, 30).findIndex((r) => at(r, HEAD.date) >= 0 && (at(r, HEAD.amount) >= 0 || at(r, HEAD.out) >= 0) && r.every((c) => centsIn(c) === null)), h = rows[top] ?? [];
  const body = rows.slice(top + 1), cols = Array.from({ length: rows.reduce((n, r) => Math.max(n, r.length), 0) }, (_, i) => i);
  const dates = cols.map((i) => body.filter((r) => dateIn(r[i] ?? '') !== null).length);
  let on = at(h, HEAD.date);
  if (on < 0 || dates[on]! < body.length * 0.6) on = dates.findIndex((n) => n > body.length * 0.6);
  if (on < 0) return [];
  const lines = body.filter((r) => dateIn(r[on] ?? '') !== null), cell = (r: string[], i: number) => r[i] ?? '', has = (i: number, ok: (c: string) => boolean) => lines.filter((r) => ok(cell(r, i))).length;
  let amount = at(h, HEAD.amount), out = at(h, HEAD.out), into = at(h, HEAD.in, [out]);
  // "Debit Amount" beside "Credit Amount" is two columns, and "Amount" on its own is one.
  if (amount >= 0 && (into < 0 || (amount !== out && amount !== into))) out = into = -1;
  else amount = -1;
  if (amount < 0 && out < 0) {
    // No line says what the columns are. One column of amounts out and one in fill each other's gaps; if there is no such pair, the
    // first column of amounts is what was paid, and the one behind it what was left.
    const some = (c: string) => !!centsIn(c), sums = cols.filter((i) => i !== on && has(i, some) > 0 && has(i, (c) => !!c && centsIn(c) === null) < lines.length * 0.05 && has(i, (c) => some(c) && /\d[.,]\d{1,3}\)?\D*$/.test(c)) > has(i, some) / 2);
    const pair = sums.flatMap((i) => sums.filter((k) => k > i).map((k) => [i, k] as const)).find(([i, k]) => lines.filter((r) => some(cell(r, i)) !== some(cell(r, k))).length > lines.length * 0.95);
    if (pair) [out, into] = pair;
    else amount = sums.find((i) => has(i, some) > lines.length * 0.8) ?? -1;
    if (amount < 0 && out < 0) return [];
  }
  const taken = [on, amount, out, into], named = cols.filter((i) => !taken.includes(i) && HEAD.who.some((re) => re.test(h[i] ?? '')));
  // The column that says something else on most lines is the one with the names.
  const says = (i: number) => new Set(lines.map((r) => (cell(r, i).match(/\p{L}{3,}/gu) ?? []).join(' '))).size;
  const who = at(h, HEAD.who, taken), names = who >= 0 ? [who, ...named] : cols.filter((i) => !taken.includes(i) && dates[i]! < body.length * 0.6).sort((a, b) => says(b) - says(a)).slice(0, 1);
  const way = amount < 0 || lines.some((r) => (centsIn(cell(r, amount)) ?? 0) < 0) ? -1 : cols.find((i) => !taken.includes(i) && has(i, (c) => OUT.test(c) || IN.test(c)) > lines.length * 0.9 && has(i, (c) => OUT.test(c)) > 0) ?? -1;
  return lines.flatMap((r): Found[] => {
    const name = names.map((i) => cell(r, i).trim()).find(Boolean), date = dateIn(cell(r, on));
    if (!name || date === null) return [];
    if (amount >= 0) { const c = centsIn(cell(r, amount)); return c ? [{ on: date, cents: c, way: way < 0 ? wayOf(cell(r, amount)) : IN.test(cell(r, way)) ? 'in' : 'out', who: name }] : []; }
    const o = centsIn(cell(r, out)), n = into >= 0 ? centsIn(cell(r, into)) : null;
    return o ? [{ on: date, cents: Math.abs(o), way: 'out', who: name }] : n ? [{ on: date, cents: Math.abs(n), way: 'in', who: name }] : [];
  });
}

const PRINTED = amountWith(String.raw`[.,]\d{2}`), A_LINE = new RegExp(`^\\s*(${DATE})\\s+(?:(?:${DATE})\\s+)?(.*?\\p{L}.*?)\\s+(${PRINTED})(?:\\s+(${PRINTED}))?\\s*$`, 'iu');
/** No line of a statement is longer, and no table of one has more columns. */
const LONGEST = 400, MOST_COLUMNS = 60;
/** The lines of a printed statement: a day, who, and an amount, with or without what was left behind it. */
const fromLines = (text: string): Found[] => text.split('\n').flatMap((l) => {
  const m = l.length < LONGEST ? A_LINE.exec(l) : null, on = m && dateIn(m[1]!), cents = m && centsIn(m[3]!), left = m?.[4] ? centsIn(m[4]) : null;
  return m && on !== null && cents ? [{ on, cents, way: wayOf(m[3]!), who: m[2]!.trim(), ...(left === null ? {} : { left: wayOf(m[4]!) === 'out' ? -left : left }) }] : [];
});
const OPENING = new RegExp(`(?:\\b(?:opening|beginning|starting|previous) balance|brought forward)\\b.*?(${PRINTED})\\s*$`, 'im');
/** Two columns of amounts, one out and one in, are one behind the name once they are printed. What was left before and after
 * says which it was: it went down or up. */
function byWhatWasLeft(found: Found[], text: string): Found[] {
  if (found.some((f) => f.cents < 0 || f.way !== 'signed')) return found;
  const opening = OPENING.exec(text)?.[1];
  const told = (list: Found[], start: number | null): Found[] => {
    const out: Found[] = [];
    let had = start, group: Found[] = [];
    for (const f of list) {
      group.push(f);
      if (f.left === undefined) continue;
      // Some banks print what was left once a day, so a few lines may stand between one and the next.
      if (had !== null && group.length < 11) {
        const up = (group.reduce((n, g) => n + g.cents, 0) + f.left - had) / 2, ways: number[] = [];
        for (let w = 0; w < 1 << group.length && ways.length < 2; w++) if (group.reduce((n, g, i) => n + (w >> i & 1 ? g.cents : 0), 0) === up) ways.push(w);
        if (ways.length === 1) group = group.map((g, i) => ({ ...g, way: ways[0]! >> i & 1 ? 'in' : 'out' }));
      }
      out.push(...group);
      [had, group] = [f.left, []];
    }
    return [...out, ...group];
  };
  const down = told(found, opening === undefined ? null : centsIn(opening)), up = told([...found].reverse(), null).reverse(), n = (l: Found[]) => l.filter((f) => f.way !== 'signed').length;
  const best = n(up) > n(down) ? up : down;
  return n(best) > found.length / 2 ? best : found;
}

/** Days as numbers. Where no year is written, the lines are in order, so it changes where December meets January, and the last
 * of them is no later than the latest date the statement gives in full, or today. */
function daysOf(found: Found[], dayFirst: boolean, text: string): (number | null)[] {
  const parts = found.map((f) => (typeof f.on === 'object' && f.on ? { m: f.on.set || !dayFirst ? f.on.a : f.on.b, d: f.on.set || !dayFirst ? f.on.b : f.on.a, y: f.on.y } : f.on));
  let y = 0, before = 0;
  const at = parts.map((p) => {
    if (typeof p !== 'object' || !p || p.y) return 0;
    const now = p.m * 31 + p.d;
    if (before) y += now - before < -186 ? 1 : now - before > 186 ? -1 : 0;
    before = now;
    return y;
  });
  const bare = parts.flatMap((p, i) => (typeof p === 'object' && p && !p.y ? [{ ...p, y: at[i]! }] : []));
  if (!bare.length) return parts.map((p) => (typeof p === 'object' && p ? day(p.y, p.m, p.d) : p));
  const full = (text.match(new RegExp(DATED, 'gi')) ?? []).map(dateIn).map((d) => (typeof d === 'object' && d ? day(d.y, d.a, d.b) ?? day(d.y, d.b, d.a) : d)).filter((d): d is number => d !== null);
  const today = Math.floor(Date.now() / DAY), near = full.filter((d) => d < today + 90), latest = near.length ? near.reduce((n, d) => Math.max(n, d)) : today, end = bare.reduce((n, p) => (p.y * 400 + p.m * 31 + p.d > n.y * 400 + n.m * 31 + n.d ? p : n));
  let year = new Date(latest * DAY).getUTCFullYear() - end.y;
  if ((day(year + end.y, end.m, end.d) ?? 0) > latest) year--;
  return parts.map((p, i) => (typeof p === 'object' && p ? day(p.y || year + at[i]!, p.m, p.d) : p));
}

/** One file: its lines, and how its days and amounts are written, where it says so by itself. */
type Sheet = { text: string; found: Found[]; dayFirst?: boolean; minus?: boolean };
function sheetOf(text: string, least: number): Sheet {
  const cells = table(text, least), inTable = cells ? fromTable(cells) : [], found = inTable.length < least ? byWhatWasLeft(fromLines(text), text) : inTable;
  if (found.length < least) return { text, found: [] };
  // 03/04 is the third of April to some banks and the fourth of March to others: the one that is a day at all, and then the one
  // that keeps the lines in order.
  const score = (ds: (number | null)[]) => {
    const good = ds.filter((d): d is number => d !== null), steps = good.slice(1).map((d, i) => d - good[i]!), back = Math.min(steps.filter((s) => s < 0).length, steps.filter((s) => s > 0).length);
    return (ds.length - good.length) * 1_000 + back;
  };
  const month = score(daysOf(found, false, text)), first = score(daysOf(found, true, text));
  // Some cards write what you spent without a sign and what you paid back with one. Most lines of a statement are money going out.
  const signed = found.filter((f) => f.way === 'signed'), less = signed.filter((f) => f.cents < 0).length;
  return { text, found, ...(month === first ? {} : { dayFirst: first < month }), ...(signed.length < 6 || less * 2 === signed.length ? {} : { minus: less * 2 > signed.length }) };
}
/** Its lines, the way other files of the same person are written where it is too short to say. */
function rowsOf({ text, found, dayFirst, minus }: Sheet, others: Sheet[] = []): Row[] {
  const most = (said: (boolean | undefined)[]) => { const yes = said.filter((v) => v === true).length, no = said.filter((v) => v === false).length; return yes === no ? undefined : yes > no; };
  const days = daysOf(found, dayFirst ?? most(others.map((o) => o.dayFirst)) ?? /[\u20ac\u00a3]|\b(?:EUR|GBP)\b/.test(text), text);
  const signed = found.filter((f) => f.way === 'signed'), spent = minus ?? most(others.map((o) => o.minus)) ?? signed.filter((f) => f.cents < 0).length * 2 >= signed.length;
  return found.flatMap((f, i) => (days[i] === null ? [] : [{ on: days[i]!, out: f.way === 'signed' ? (spent ? -f.cents : f.cents) : f.way === 'out' ? Math.abs(f.cents) : -Math.abs(f.cents), who: f.who.replace(/\s+/g, ' ') }])).sort((x, y) => x.on - y.on);
}
/** The lines of a statement, or none when the text is not one. */
export const rowsIn = (text: string): Row[] => rowsOf(sheetOf(text, 6));

/** Paid from one account to another of the same person. */
const BETWEEN = /\b(?:payments?|pymt|pmt|autopay|e-?pay(?:ment)?|transfers?|xfer|trnsfr|thank you|credit ?c(?:ar)?d)\b/i;
/** Several files as one statement: the months of an account a bank gives one by one, or two accounts. `none` is the first file
 * without a line of a statement in it, and `money` says that they are not all in the same. */
export function together(texts: string[]): { text: string; /** Payments from one of the accounts to another, which are left out. */ between: number } | { none: number } | { money: string[] } {
  const sheets = texts.map((t) => sheetOf(t, 1)), none = sheets.findIndex((f) => !f.found.length);
  if (none >= 0) return { none };
  const money = [...new Set(texts.map(signOn).filter((m): m is string => m !== null))];
  if (money.length > 1) return { money };
  // A line that two files have is one line, where their months overlap or one was added twice.
  const seen = new Map<string, number>(), all: (Row & { at: number })[] = [], own = new Set<Row>();
  sheets.forEach((f, at) => {
    const here = new Map<string, number>();
    for (const r of rowsOf(f, sheets.filter((o) => o !== f))) {
      const key = `${r.on} ${r.out} ${keyOf(r.who)}`, n = (here.get(key) ?? 0) + 1;
      here.set(key, n);
      if (n > (seen.get(key) ?? 0)) { seen.set(key, n); all.push({ ...r, at }); }
    }
  });
  // What a card was paid from the account is no spending: what it was spent on is on the card.
  for (const r of all.filter((o) => o.out > 0 && BETWEEN.test(o.who))) {
    const there = all.find((o) => o.out === -r.out && o.at !== r.at && !own.has(o) && Math.abs(o.on - r.on) < 6);
    if (there) own.add(r).add(there);
  }
  const sum = (cents: number) => (cents > 0 ? `${money[0] ?? ''}${(cents / 100).toFixed(2)}` : '');
  const lines = all.filter((r) => !own.has(r)).sort((a, b) => a.on - b.on).map((r) => `${new Date(r.on * DAY).toISOString().slice(0, 10)},"${r.who.replace(/"/g, '""')}",${sum(r.out)},${sum(-r.out)}`);
  return { text: `Date,Description,Paid out,Paid in\n${lines.join('\n')}`, between: own.size / 2 };
}

const NOISE = new Set('recurring payment payments purchase purchases authorized authorised on card debit credit pos visa mastercard checkcard check ach web online transaction direct dd sepa lastschrift pmt ppd ref from to intl international des indn bill billpay autopay auto pay paid subscription subscriptions sub membership monthly inc llc ltd gmbh corp www http https com net org help helppay usa the of and for paypal inst xfer pending contactless withdrawal'.split(' '));
/** Who a charge is from, without what the bank writes around it: "NETFLIX.COM 866-579-7172 CA" and "Netflix.com 408-5403700" are one. */
function keyOf(who: string): string {
  const words = who.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}&]+/u).filter((w) => w.length > 2 && !/\d/.test(w) && !NOISE.has(w));
  return words.slice(0, 2).join(' ') || who.toLowerCase();
}
/** The same as somebody would look for it on the statement: as it is written, without numbers behind it. */
const shown = (names: string[]): string => {
  const s = [...names].sort((a, b) => a.length - b.length)[0]!, cut = s.replace(/^(?:(?:recurring|pos|ach|debit|credit|card|checkcard|check|visa|mastercard|purchase|payment|transfer|direct|authorized|on|\d{2}\/\d{2})\s+)+/i, '').replace(/\s+(?:#|\*|\[|\+|x{3,}|(?=\S*\d)).*$/i, '').replace(/(?:\s+(?:recurring|bill|payment|pmt|autopay|subscription|conf#?|ref#?|id:?))+$/i, '').trim();
  return cut.length > 2 ? cut : s;
};

const PERIODS: { every: Every; lo: number; hi: number; year: number; least: number }[] = [
  { every: 'month', lo: 26, hi: 35, year: 12, least: 3 }, { every: 'week', lo: 6, hi: 8, year: 52, least: 5 }, { every: 'two weeks', lo: 13, hi: 15, year: 26, least: 4 },
  { every: 'three months', lo: 85, hi: 97, year: 4, least: 3 }, { every: 'year', lo: 351, hi: 379, year: 1, least: 2 },
];
const FEE = /\b(?:fees?|interest charge[ds]?|overdraft|late charge|finance charge|surcharge|service charge|nsf|returned item)\b/i;
const OWED = /\b(?:rent|mortgage|loans?|lending|student ln|zelle|venmo|cash ?app|transfers?|xfer|savings|withdrawal|atm|payroll|landlord|hoa|property mgmt|properties|realty|credit ?card|card ?payment|epay|e-?payment|autopay payment|pymt)\b/i;

/** The charges of one name that come back: the same amount each time, or a step to another amount that then stays. */
function chains(rows: Row[]): { rows: Row[]; p: (typeof PERIODS)[number]; varies: boolean }[] {
  const out: ReturnType<typeof chains> = [], used = new Set<Row>();
  for (const p of PERIODS) {
    const open: Row[][] = [], free = rows.filter((r) => !used.has(r));
    const near = (c: Row[], r: Row) => { const g = r.on - c.at(-1)!.on; return g >= p.lo && g <= p.hi; };
    for (const r of free) {
      const same = open.find((c) => near(c, r) && c.at(-1)!.out === r.out);
      // Another amount follows only where the old one is not charged again in its time.
      const step = same ?? open.find((c) => near(c, r) && r.out < c.at(-1)!.out * 25 && r.out > c.at(-1)!.out / 25 && !free.some((x) => x.out === c.at(-1)!.out && near(c, x)));
      if (step) step.push(r);
      else open.push([r]);
    }
    for (const c of open) {
      if (c.length < p.least) continue;
      const steps = c.slice(1).filter((r, i) => r.out !== c[i]!.out).length;
      if (steps > Math.floor(c.length / 3)) continue;
      // Coffee at the same price every other day also has one a month ago.
      const alike = free.filter((r) => c.some((x) => x.out === r.out) && r.on >= c[0]!.on && r.on <= c.at(-1)!.on).length;
      if (alike > c.length * 1.4) continue;
      out.push({ rows: c, p, varies: false });
      c.forEach((r) => used.add(r));
    }
  }
  const rest = rows.filter((r) => !used.has(r));
  // Electricity: once in every period and never in between, on about the same day, at another amount each time. A restaurant
  // somebody likes is seldom that punctual.
  const dates = rest.map((r) => new Date(r.on * DAY).getUTCDate()), first = dates[0] ?? 0, off = dates.map((d) => ((d - first + 46) % 31) - 15);
  for (const p of PERIODS.filter((x) => x.every === 'month' || x.every === 'three months')) {
    if (rest.length < p.least || out.length || Math.max(...off) - Math.min(...off) > 4) break;
    if (!rest.slice(1).every((r, i) => { const g = r.on - rest[i]!.on; return g >= p.lo - 2 && g <= p.hi + 2; })) continue;
    out.push({ rows: rest, p, varies: true });
    break;
  }
  return out;
}

const SIGNS: Record<string, string> = { USD: '$', EUR: '\u20ac', GBP: '\u00a3', JPY: '\u00a5', CNY: '\u00a5', INR: '\u20b9', KRW: '\u20a9' };
/** The money a statement is in: the sign that stands on most of its amounts, or the three letters beside them. */
function signOn(text: string): string | null {
  const signs = new Map<string, number>();
  for (const [sign] of text.matchAll(/[$\u00a3\u00a5\u20a0-\u20cf]/g)) signs.set(sign, (signs.get(sign) ?? 0) + 1);
  const sign = [...signs].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (sign) return sign;
  const code = new RegExp(String.raw`(?:^|[,;\t|"(\d])\s?(${CODES})\s?(?=[-,;\t|")\d]|$)`, 'm').exec(text)?.[1];
  return code ? SIGNS[code] ?? `${code} ` : null;
}

/** What goes out by itself, or null when the text is no statement or nothing in it comes back. */
export function statementIn(text: string): Statement | null {
  const rows = rowsIn(text);
  if (!rows.length) return null;
  const from = rows[0]!.on, to = rows.at(-1)!.on, by = new Map<string, Row[]>(), fees = new Map<string, Fee>();
  for (const r of rows) {
    if (r.out <= 0) continue;
    if (FEE.test(r.who)) {
      const who = shown([r.who]), f = fees.get(keyOf(who)) ?? { who, cents: 0, times: 0 };
      fees.set(keyOf(who), { ...f, cents: f.cents + r.out, times: f.times + 1 });
    } else by.set(keyOf(r.who), [...(by.get(keyOf(r.who)) ?? []), r]);
  }
  const all = [...by.values()].flatMap((g) => chains(g).map(({ rows: c, p, varies }): Comes & { on: boolean; owed: boolean } => {
    const last = c.at(-1)!, gaps = c.slice(1).map((r, i) => r.on - c[i]!.on), four = p.every === 'month' && gaps.length > 2 && gaps.every((g) => g === 28);
    const cents = varies ? Math.round(c.reduce((n, r) => n + r.out, 0) / c.length) : last.out, change = varies ? -1 : c.findLastIndex((r, i) => i > 0 && r.out !== c[i - 1]!.out);
    return {
      who: shown(c.map((r) => r.who)), every: four ? 'four weeks' : p.every, cents, ...(change > 0 ? { was: c[change - 1]!.out, since: c[change]!.on } : {}), ...(varies ? { varies: true as const } : {}),
      times: c.length, last: last.on, year: cents * (four ? 13 : p.year), on: to - last.on <= p.hi + 5, owed: c.some((r) => OWED.test(r.who)),
    };
  })).sort((a, b) => b.year - a.year);
  const spent = [...by.values()].map((g): Fee => ({ who: shown(g.map((r) => r.who)), cents: g.reduce((n, r) => n + r.out, 0), times: g.length })).sort((a, b) => b.cents - a.cents), sum = (l: number[]) => l.reduce((n, c) => n + c, 0);
  const bare = (l: typeof all): Comes[] => l.map(({ on: _on, owed: _owed, ...c }) => c);
  const s: Statement = {
    rows: rows.length, from, to, sign: signOn(text) ?? '$',
    comes: bare(all.filter((c) => c.on && !c.owed)), fixed: bare(all.filter((c) => c.on && c.owed)), ended: bare(all.filter((c) => !c.on)), fees: [...fees.values()].sort((a, b) => b.cents - a.cents),
    spent, out: sum(rows.filter((r) => r.out > 0).map((r) => r.out)), into: sum(rows.filter((r) => r.out < 0).map((r) => -r.out)),
  };
  return s.comes.length || s.fixed.length || s.fees.length ? s : null;
}

export const money = (cents: number, sign: string): string => {
  // A yen and a won have no cents.
  const digits = /[\u00a5\u20a9]/.test(sign) ? 0 : 2;
  return `${sign}${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};
export const dayOf = (on: number): string => {
  const t = new Date(on * DAY), m = MONTHS[t.getUTCMonth()]!;
  return `${t.getUTCDate()} ${m[0]!.toUpperCase()}${m.slice(1)} ${t.getUTCFullYear()}`;
};
/** What the charges that come back add up to in a year. */
export const inAYear = (s: Statement): number => s.comes.reduce((n, c) => n + c.year, 0);
/** One charge in words: "$17.99 every month, went up from $15.49 on 4 Aug 2026". */
export const inWords = (c: Comes, sign: string): string => `${c.varies ? 'about ' : ''}${money(c.cents, sign)} every ${c.every}${c.was ? `, ${c.was < c.cents ? 'up' : 'down'} from ${money(c.was, sign)} on ${dayOf(c.since!)}` : ''}`;

/** How a statement begins for the computer that answers, and what stands between what was found in it and its lines. */
export const STATEMENT = 'A bank or card statement from ', LINES = '\n\nLines of the statement:\n';
/** As many names as say where most of the money went. */
const MOST_NAMES = 40;
/** A bill of a home, by what such firms are called: something to find cheaper, and not something to stop. */
const BILL = /\b(?:electric\w*|energy|power|utilit\w+|water|sewer\w*|gas (?:co|company|supply|light|service)|natural gas|heating|mobile|wireless|cellular|telecom\w*|(?:tele)?phone|broadband|internet|fib(?:er|re)|insurance|assurance)\b/i;
/** What one of the questions the page offers is about. */
export type About = 'cancel' | 'raised' | 'spent';
/** The same for the computer that answers. It adds nothing up, so what comes to how much is said here. A question that is
 * about one thing takes only what was found on that: a small model loses its way in the rest, a slow computer has less to
 * read, and less of a person's money is told. */
export function statementText(s: Statement, about?: About): string {
  const sum = (l: Comes[]) => l.reduce((n, c) => n + c.year, 0), some = (head: string, l: Comes[], line: (c: Comes) => string) => (l.length ? `${head}\n${l.map((c) => `- ${c.who}: ${line(c)}`).join('\n')}` : '');
  const head = `${STATEMENT}${dayOf(s.from)} to ${dayOf(s.to)}, ${s.rows} lines.`, went = `${money(s.out, s.sign)} went out${s.into ? ` and ${money(s.into, s.sign)} came in${s.into === s.out ? '' : s.into > s.out ? `, which leaves ${money(s.into - s.out, s.sign)}` : `, which is ${money(s.out - s.into, s.sign)} less`}` : ''}.`;
  const yearly = (c: Comes) => `${money(c.year, s.sign)} a year, ${inWords(c, s.sign)}`, dated = (c: Comes) => `${inWords(c, s.sign)}, ${money(c.year, s.sign)} a year, last on ${dayOf(c.last)}`;
  const most = s.spent.slice(0, MOST_NAMES), rest = s.spent.slice(MOST_NAMES), fees = s.fees.reduce((n, f) => n + f.cents, 0), others = rest.reduce((n, f) => n + f.cents, 0);
  if (about === 'cancel') {
    // The names of the bills stay out of it: a small model that reads them offers them for cancelling.
    const free = s.comes.filter((c) => !BILL.test(c.who)), bills = s.comes.length - free.length;
    return [
      `${head} A program went through it for the charges that come back by themselves, and worked the sums out.${bills ? ` ${bills === 1 ? 'One bill' : `${bills} bills`} a home needs, such as power or a phone, ${bills === 1 ? 'is' : 'are'} left out.` : ''}`,
      some(`Could be cancelled, ${money(sum(free), s.sign)} a year together:`, free, yearly) || 'It found nothing that could simply be cancelled.',
      s.comes.length ? '' : some('Rent, loans and transfers:', s.fixed, yearly),
    ].filter(Boolean).join('\n');
  }
  if (about === 'raised') {
    const up = [...s.comes, ...s.fixed].filter((c) => c.was !== undefined && c.was < c.cents);
    return `${head} A program went through it for the charges that come back by themselves. ${some(up.length === 1 ? 'One of them costs more than before:' : `${up.length} of them cost more than before:`, up, (c) => `was ${money(c.was!, s.sign)} every ${c.every}, and is ${money(c.cents, s.sign)} since ${dayOf(c.since!)}`) || 'None of them costs more than before.'}`;
  }
  const part = (cents: number) => (cents * 100 < s.out ? 'under 1%' : `${Math.round((cents * 100) / s.out)}%`);
  if (about === 'spent') {
    return [
      `${head} ${went} A program added up where it went. These lines are all of what went out, the largest first:`,
      ...most.map((f) => `- ${f.who}: ${money(f.cents, s.sign)}, ${part(f.cents)}${f.times > 1 ? `, in ${f.times} payments` : ''}`),
      rest.length ? `- ${rest.length} others: ${money(others, s.sign)}, ${part(others)}` : '',
      fees ? `- Fees and interest of the bank: ${money(fees, s.sign)}, ${part(fees)}` : '',
    ].filter(Boolean).join('\n');
  }
  return [
    `${head} ${went} A program added this up, and every sum below is whole already:`,
    some(`Charges that come back, ${money(inAYear(s), s.sign)} a year together:`, s.comes, dated),
    some('Rent, loans and transfers that come back:', s.fixed, dated),
    some('Came back for a while and then stopped:', s.ended, (c) => `${inWords(c, s.sign)}, last on ${dayOf(c.last)}`),
    s.fees.length ? `Fees and interest: ${s.fees.map((f) => `${f.who} ${money(f.cents, s.sign)}${f.times > 1 ? ` in ${f.times} charges` : ''}`).join(', ')}` : '',
    most.length ? `Where the money went, fees left out:\n${most.map((f) => `- ${f.who}: ${money(f.cents, s.sign)}${f.times > 1 ? ` in ${f.times} payments` : ''}`).join('\n')}${rest.length ? `\n- ${rest.length} others: ${money(others, s.sign)}` : ''}` : '',
  ].filter(Boolean).join('\n');
}
