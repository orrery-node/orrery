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
const DATE = String.raw`\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})|\d{1,2}[ -](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?[ -](?:\d{4}|\d{2})|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}`;
const A_DATE = new RegExp(`^(${DATE})(?:[T ,]+\\d{1,2}:\\d{2}.*)?$`, 'i');
/** A date as numbers, the day and the month in the order they are written. */
function dateIn(s: string): { a: number; b: number; y: number } | number | null {
  const t = A_DATE.exec(s.trim())?.[1];
  if (!t) return null;
  const word = MONTHS.findIndex((m) => t.toLowerCase().includes(m)), n = t.match(/\d+/g)!.map(Number);
  if (word >= 0) return day(n[1]!, word + 1, n[0]!);
  return t.search(/\D/) === 4 ? day(n[0]!, n[1]!, n[2]!) : { a: n[0]!, b: n[1]!, y: n[2]! };
}

const AMOUNT = String.raw`[-+(]?\s?(?:[A-Z]{3}\s?)?[$\u20ac\u00a3]?\s?[-+]?(?:\d{1,3}(?:[,.' \u00a0]\d{3})+|\d+)(?:[.,]\d{2})?\)?\s?(?:[$\u20ac\u00a3]|[A-Z]{3})?\s?(?:-|CR|DR)?`;
const AN_AMOUNT = new RegExp(`^${AMOUNT}$`);
/** Cents, with the sign it is written with. */
function centsIn(s: string): number | null {
  const t = s.trim();
  if (!/\d/.test(t) || !AN_AMOUNT.test(t)) return null;
  const n = t.replace(/[^\d.,]/g, ''), cut = Math.max(n.lastIndexOf('.'), n.lastIndexOf(',')), parts = cut >= 0 && n.length - cut === 3 ? [n.slice(0, cut), n.slice(cut + 1)] : [n, '00'];
  const v = Number(parts[0]!.replace(/\D/g, '') || 0) * 100 + Number(parts[1]);
  return !Number.isSafeInteger(v) ? null : /^\(|-|DR$/.test(t) ? -v : v;
}

/** The cells of a table, whichever sign stands between them, or null when the text is none. */
function table(text: string): string[][] | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  for (const by of [',', ';', '\t', '|']) {
    const has = lines.filter((l) => l.split(by).length > 2).length;
    if (has < 6 || has < lines.length * 0.6) continue;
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
  date: [/^(?:transaction |trans\.? |posting |posted |post |booking |value |started |completed )?date\b/i, /^(?:buchungstag|valuta|datum|fecha|data\b)/i, /\bdate\b/i],
  who: [/^merchant(?: name)?$/i, /^description\b/i, /\b(?:payee|counter ?party|beneficiary|empf\u00e4nger|recipient)\b/i, /^name\b/i, /\b(?:description|merchant|details?|narrative|memo|particulars|concepto|verwendungszweck|reference)\b/i],
  out: [/^(?:debits?|withdrawals?|money out|paid out|out|charges?)\b/i, /\b(?:debit|withdrawal|money out|paid out)\b/i],
  in: [/^(?:credits?|deposits?|money in|paid in|in|payments?)\b/i, /\b(?:credit|deposit|money in|paid in)\b/i],
  amount: [/^amount\b/i, /^(?:betrag|importe|montant|importo|umsatz)/i, /\bamount\b/i, /^value$/i],
};
type Found = { on: ReturnType<typeof dateIn>; cents: number; way: 'signed' | 'out' | 'in'; who: string };

function fromTable(rows: string[][]): Found[] {
  const at = (cells: string[], res: RegExp[], not = -1) => { for (const re of res) { const i = cells.findIndex((c, k) => k !== not && re.test(c)); if (i >= 0) return i; } return -1; };
  const top = rows.slice(0, 30).findIndex((r) => at(r, HEAD.date) >= 0 && (at(r, HEAD.amount) >= 0 || at(r, HEAD.out) >= 0) && r.every((c) => centsIn(c) === null));
  const body = rows.slice(top + 1), wide = Math.max(...body.map((r) => r.length));
  let on = -1, who = -1, out = -1, into = -1, amount = -1;
  if (top >= 0) {
    const h = rows[top]!;
    on = at(h, HEAD.date); amount = at(h, HEAD.amount); who = at(h, HEAD.who, on);
    if (amount < 0) { out = at(h, HEAD.out); into = at(h, HEAD.in, out); }
  } else {
    // No line says what the columns are: the first with dates in it, the first with amounts, and of the rest the one that says most.
    const most = (i: number, ok: (c: string) => boolean) => body.filter((r) => ok(r[i] ?? '')).length > body.length * 0.8;
    const cols = Array.from({ length: wide }, (_, i) => i);
    on = cols.find((i) => most(i, (c) => dateIn(c) !== null)) ?? -1;
    amount = cols.find((i) => i !== on && most(i, (c) => /[.,]\d{2}\)?$/.test(c) && centsIn(c) !== null)) ?? -1;
  }
  if (on < 0 || (amount < 0 && out < 0)) return [];
  if (who < 0) {
    const says = (i: number) => new Set(body.map((r) => (r[i] ?? '').replace(/[^\p{L} ]/gu, ''))).size + body.reduce((n, r) => n + (r[i] ?? '').replace(/[^\p{L}]/gu, '').length, 0);
    who = Array.from({ length: wide }, (_, i) => i).filter((i) => ![on, amount, out, into].includes(i)).sort((a, b) => says(b) - says(a))[0] ?? -1;
  }
  return body.flatMap((r): Found[] => {
    const name = r[who]?.trim() ?? '', date = dateIn(r[on] ?? '');
    if (!name || date === null) return [];
    if (amount >= 0) { const c = centsIn(r[amount] ?? ''); return c ? [{ on: date, cents: c, way: 'signed', who: name }] : []; }
    const o = centsIn(r[out] ?? ''), n = into >= 0 ? centsIn(r[into] ?? '') : null;
    return o ? [{ on: date, cents: Math.abs(o), way: 'out', who: name }] : n ? [{ on: date, cents: Math.abs(n), way: 'in', who: name }] : [];
  });
}

const A_LINE = new RegExp(`^\\s*(${DATE})\\s+(?:(?:${DATE})\\s+)?(.*?\\p{L}.*?)\\s+(${AMOUNT.replace(String.raw`(?:[.,]\d{2})?`, String.raw`[.,]\d{2}`)})(?:\\s+${AMOUNT.replace(String.raw`(?:[.,]\d{2})?`, String.raw`[.,]\d{2}`)})?\\s*$`, 'iu');
/** The lines of a printed statement: a day, who, and an amount, with or without what was left behind it. */
const fromLines = (text: string): Found[] => text.split('\n').flatMap((l) => {
  const m = A_LINE.exec(l), on = m && dateIn(m[1]!), cents = m && centsIn(m[3]!);
  return m && on !== null && cents ? [{ on, cents, way: 'signed' as const, who: m[2]!.trim() }] : [];
});

/** The lines of a statement, or none when the text is not one. */
export function rowsIn(text: string): Row[] {
  const cells = table(text), found = cells ? fromTable(cells) : fromLines(text);
  if (found.length < 6) return [];
  // 03/04 is the third of April to some banks and the fourth of March to others: the one that is a day at all, and then the one
  // that keeps the lines in order.
  const read = (dayFirst: boolean) => found.map((f) => (typeof f.on === 'object' && f.on ? day(f.on.y, dayFirst ? f.on.b : f.on.a, dayFirst ? f.on.a : f.on.b) : (f.on as number | null)));
  const score = (ds: (number | null)[]) => {
    const good = ds.filter((d): d is number => d !== null), steps = good.slice(1).map((d, i) => d - good[i]!), back = Math.min(steps.filter((s) => s < 0).length, steps.filter((s) => s > 0).length);
    return (ds.length - good.length) * 1_000 + back;
  };
  const [month, first] = [read(false), read(true)], a = score(month), b = score(first), days = b < a || (a === b && /[\u20ac\u00a3]|\b(?:EUR|GBP)\b/.test(text)) ? first : month;
  // Some cards write what you spent without a sign and what you paid back with one. Most lines of a statement are money going out.
  const signed = found.filter((f) => f.way === 'signed'), less = signed.filter((f) => f.cents < 0).length, plus = less >= signed.length - less ? -1 : 1;
  return found.flatMap((f, i) => (days[i] === null ? [] : [{ on: days[i]!, out: f.way === 'signed' ? f.cents * plus : f.way === 'out' ? f.cents : -f.cents, who: f.who.replace(/\s+/g, ' ') }])).sort((x, y) => x.on - y.on);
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
    rows: rows.length, from, to, sign: /\$/.test(text) ? '$' : /\u20ac|\bEUR\b/.test(text) ? '\u20ac' : /\u00a3|\bGBP\b/.test(text) ? '\u00a3' : '$',
    comes: bare(all.filter((c) => c.on && !c.owed)), fixed: bare(all.filter((c) => c.on && c.owed)), ended: bare(all.filter((c) => !c.on)), fees: [...fees.values()].sort((a, b) => b.cents - a.cents),
    spent, out: sum(rows.filter((r) => r.out > 0).map((r) => r.out)), into: sum(rows.filter((r) => r.out < 0).map((r) => -r.out)),
  };
  return s.comes.length || s.fixed.length || s.fees.length ? s : null;
}

export const money = (cents: number, sign: string): string => `${sign}${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
/** The same for the computer that answers. It adds nothing up, so what comes to how much is said here. */
export function statementText(s: Statement): string {
  const line = (c: Comes) => `- ${c.who}: ${inWords(c, s.sign)}, ${money(c.year, s.sign)} a year, last on ${dayOf(c.last)}`;
  return [
    `${STATEMENT}${dayOf(s.from)} to ${dayOf(s.to)}, ${s.rows} lines. ${money(s.out, s.sign)} went out${s.into ? ` and ${money(s.into, s.sign)} came in` : ''}. A program added this up, so take its sums as they are:`,
    s.comes.length ? `Charges that come back, ${money(inAYear(s), s.sign)} a year together:\n${s.comes.map(line).join('\n')}` : '',
    s.fixed.length ? `Rent, loans and transfers that come back:\n${s.fixed.map(line).join('\n')}` : '',
    s.ended.length ? `Came back for a while and then stopped:\n${s.ended.map((c) => `- ${c.who}: ${inWords(c, s.sign)}, last on ${dayOf(c.last)}`).join('\n')}` : '',
    s.fees.length ? `Fees and interest: ${s.fees.map((f) => `${f.who} ${money(f.cents, s.sign)}${f.times > 1 ? ` (${f.times} times)` : ''}`).join(', ')}` : '',
    s.spent.length ? `Where the money went, fees left out:\n${s.spent.slice(0, MOST_NAMES).map((f) => `- ${f.who}: ${money(f.cents, s.sign)}${f.times > 1 ? `, ${f.times} times` : ''}`).join('\n')}${s.spent.length > MOST_NAMES ? `\n- ${s.spent.length - MOST_NAMES} others: ${money(s.spent.slice(MOST_NAMES).reduce((n, f) => n + f.cents, 0), s.sign)}` : ''}` : '',
  ].filter(Boolean).join('\n');
}
