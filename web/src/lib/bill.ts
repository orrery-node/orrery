// Checks the file `orrery bill --out` writes, in the browser it is opened in (node/src/bill.ts does the same in a
// terminal, and a test holds the two to each other). The file is not sent anywhere: the page asks only for the channel's
// account on Solana, which holds the hash these lines have to make.
import { sha256 } from '@noble/hashes/sha2.js';

export type BillAnswer = { at: number; id: string; model: string; in: number; out: number; cost: string; head: string };
export type BillStart = { at: number; start: string; paid: string; node: string };
export type BillLine = BillAnswer | BillStart;
export type Bill = { made: string; program: string; channels: { channel: string; name?: string; lines: BillLine[] }[] };
/** What the program keeps about a channel, as far as a bill goes. Amounts in millionths of a dollar. */
export type OnSolana = { redeemed: string; deposit: string; usageHash: string; payer: string; node: string };
export type Rest = { answers: number; units: bigint };
export type Verdict =
  | { state: 'same'; answers: number; units: bigint; from: bigint; later: Rest }
  | { state: 'uncashed'; later: Rest }
  | { state: 'elsewhere'; later: Rest }
  | { state: 'different' }
  | { state: 'changed'; line: number };

export const MOST_CHANNELS = 20;
const HEAD = 16;
const HEX64 = /^[0-9a-f]{64}$/, NUMBER = /^\d{1,20}$/, ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const utf8 = new TextEncoder();
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
export const isStart = (l: BillLine): l is BillStart => 'start' in l;

/** The hash after one more answer: sha256(previous ‖ "id|model|in|out|cost"). */
export const nextHash = (prev: Uint8Array, a: BillAnswer): Uint8Array =>
  sha256.create().update(prev).update(utf8.encode(`${a.id}|${a.model}|${a.in}|${a.out}|${BigInt(a.cost)}`)).digest();

function lineOf(v: unknown): BillLine | null {
  const l = v as Record<string, unknown> | null, whole = Number.isSafeInteger;
  if (!l || typeof l !== 'object' || !whole(l.at)) return null;
  if (typeof l.start === 'string') return HEX64.test(l.start) && NUMBER.test(String(l.paid)) && ADDRESS.test(String(l.node)) ? { at: l.at as number, start: l.start, paid: String(l.paid), node: String(l.node) } : null;
  if (typeof l.id !== 'string' || typeof l.model !== 'string' || !whole(l.in) || !whole(l.out) || !NUMBER.test(String(l.cost)) || typeof l.head !== 'string') return null;
  return { at: l.at as number, id: l.id, model: l.model, in: l.in as number, out: l.out as number, cost: String(l.cost), head: l.head };
}

export function parseBill(text: string): Bill {
  const bad = (why: string) => new Error(`This is not a file orrery bill --out wrote: ${why}.`);
  let v: Bill & { orrery?: string };
  try { v = JSON.parse(text); } catch { throw bad('it is not JSON'); }
  if (v?.orrery !== 'bill/1' || typeof v.program !== 'string' || !Array.isArray(v.channels) || !v.channels.length) throw bad('it names no channels');
  if (v.channels.length > MOST_CHANNELS) throw new Error(`This page checks up to ${MOST_CHANNELS} channels at a time and the file has ${v.channels.length}. A terminal checks them all: npx orrery-node bill --check <file>`);
  return {
    made: String(v.made), program: v.program, channels: v.channels.map((c, k) => {
      if (typeof c?.channel !== 'string' || !ADDRESS.test(c.channel) || !Array.isArray(c.lines) || !c.lines.length) throw bad(`channel ${k + 1} has no lines`);
      const lines = c.lines.map((l, i) => { const line = lineOf(l); if (!line) throw bad(`line ${i + 1} of channel ${k + 1} is not an answer`); return line; });
      return { channel: c.channel, ...(typeof c.name === 'string' ? { name: c.name.slice(0, 80) } : {}), lines };
    }),
  };
}

/** Goes through the lines the way the hash was made, and looks for the place the program's own hash names. */
export function check(lines: readonly BillLine[], chain: Pick<OnSolana, 'redeemed' | 'deposit' | 'usageHash'>): Verdict {
  const redeemed = BigInt(chain.redeemed), deposit = BigInt(chain.deposit);
  const cashed = (total: bigint) => (total < deposit ? total : deposit) === redeemed;
  const plus = (r: Rest, l: BillAnswer): Rest => ({ answers: r.answers + 1, units: r.units + BigInt(l.cost) });
  const none: Rest = { answers: 0, units: 0n };
  let head: Uint8Array | null = null, paid = 0n, run = { from: 0n, answers: 0 }, found: { answers: number; units: bigint; from: bigint } | null = null;
  let later = none, above = none, reached = false;
  for (const [i, line] of lines.entries()) {
    if (isStart(line)) {
      const total = BigInt(line.paid);
      if (!(head && hex(head) === line.start && paid === total)) run = { from: total, answers: 0 };
      head = bytes(line.start); paid = total;
    } else {
      if (!head) return { state: 'changed', line: i + 1 };
      head = nextHash(head, line); paid += BigInt(line.cost); run.answers++;
      if (line.head.length !== HEAD || !hex(head).startsWith(line.head)) return { state: 'changed', line: i + 1 };
      later = plus(later, line);
      if (paid > redeemed) above = plus(above, line);
      if (cashed(paid)) reached = true;
    }
    if (redeemed > 0n && run.answers > 0 && cashed(paid) && hex(head) === chain.usageHash) { found = { answers: run.answers, units: paid - run.from, from: run.from }; later = none; }
  }
  if (found) return { state: 'same', ...found, later };
  if (redeemed === 0n) return { state: 'uncashed', later };
  return reached ? { state: 'different' } : { state: 'elsewhere', later: above };
}

/** The hash after every answer, for the picture: made again from the lines, whatever they say it was. */
export function hashes(lines: readonly BillLine[]): string[] {
  let head: Uint8Array = new Uint8Array(32);
  return lines.flatMap((l) => { head = isStart(l) ? bytes(l.start) : nextHash(head, l); return isStart(l) ? [] : [hex(head)]; });
}

/** What each model cost, dearest first. */
export function byModel(lines: readonly BillLine[]): { model: string; answers: number; in: number; out: number; units: bigint }[] {
  const rows = new Map<string, { model: string; answers: number; in: number; out: number; units: bigint }>();
  for (const l of lines) {
    if (isStart(l)) continue;
    const r = rows.get(l.model) ?? { model: l.model, answers: 0, in: 0, out: 0, units: 0n };
    rows.set(l.model, { ...r, answers: r.answers + 1, in: r.in + l.in, out: r.out + l.out, units: r.units + BigInt(l.cost) });
  }
  return [...rows.values()].sort((a, b) => (a.units === b.units ? a.model.localeCompare(b.model) : a.units < b.units ? 1 : -1));
}

/** The same lines with one price a millionth of a dollar higher: the k-th answer from the end. */
export function raised(lines: readonly BillLine[], k: number): { lines: BillLine[]; row: number } {
  const answers = lines.flatMap((l, i) => (isStart(l) ? [] : [i])), row = Math.max(0, answers.length - 1 - k), at = answers[row];
  return { lines: lines.map((l, i) => (i === at && !isStart(l) ? { ...l, cost: (BigInt(l.cost) + 1n).toString() } : l)), row };
}
