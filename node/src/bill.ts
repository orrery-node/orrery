// The bill behind a payment channel. Every answer a router pays for extends a hash (usage.ts), and the program on Solana
// holds the hash of what was cashed: 32 bytes that say nothing to anybody else. The router keeps the lines the hash is
// made of, one file a channel, and `orrery bill` puts the two side by side. A bill holds models, token counts and prices,
// never a word that was asked or answered, so it can be handed to whoever has to check it.
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { nextUsageHash, type UsageRecord } from './usage.ts';
import { usd } from './pricing.ts';

/** One answer, as it went into the hash. `head` is the start of the hash after it, so a changed line is found by number. */
export type BillAnswer = { at: number; id: string; model: string; in: number; out: number; cost: string; head: string };
/** Where a run of lines begins: the hash and the total before the next answer (zeros on a new channel), and the node paid. */
export type BillStart = { at: number; start: string; paid: string; node: string };
export type BillLine = BillAnswer | BillStart;

export const ROLL_BILL_BYTES = 10 * 1024 * 1024;
const HEAD = 16;
const isStart = (l: BillLine): l is BillStart => 'start' in l;
const recordOf = (l: BillAnswer): UsageRecord => ({ requestId: l.id, model: l.model, inputTokens: l.in, outputTokens: l.out, cost: BigInt(l.cost) });

const HEX64 = /^[0-9a-f]{64}$/, NUMBER = /^\d{1,20}$/, ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function lineOf(v: unknown): BillLine | null {
  const l = v as Record<string, unknown> | null;
  if (!l || typeof l !== 'object' || !Number.isSafeInteger(l.at)) return null;
  if (typeof l.start === 'string') return HEX64.test(l.start) && NUMBER.test(String(l.paid)) && ADDRESS.test(String(l.node)) ? { at: l.at as number, start: l.start, paid: String(l.paid), node: String(l.node) } : null;
  if (typeof l.id !== 'string' || typeof l.model !== 'string' || !Number.isSafeInteger(l.in) || !Number.isSafeInteger(l.out) || !NUMBER.test(String(l.cost)) || typeof l.head !== 'string') return null;
  return { at: l.at as number, id: l.id, model: l.model, in: l.in as number, out: l.out as number, cost: String(l.cost), head: l.head };
}

/** Lines out of a file's text. One that cannot be read stays in as null, so it is not passed over in silence, except the
 * half a line a computer that went down in the middle of writing leaves: nothing after it goes on from it. */
const linesOf = (text: string): (BillLine | null)[] =>
  text.split('\n').filter((l) => l.trim()).map((l) => { try { return lineOf(JSON.parse(l)); } catch { return null; } })
    .filter((l, i, all) => l || (all[i + 1] !== undefined && !(all[i + 1] && isStart(all[i + 1]!))));

/** The router's side: writes each answer down as it is signed for. */
export class BillBook {
  constructor(private dir: string, private rollBytes = ROLL_BILL_BYTES) {}

  /** The hash the file ends at, read from the file each time: a router taking over from another writes to the same one. */
  private endOf(path: string): string | null {
    const fd = openSync(path, 'r'), size = fstatSync(fd).size, tail = Buffer.alloc(Math.min(size, 16_384));
    try { readSync(fd, tail, 0, tail.length, size - tail.length); } finally { closeSync(fd); }
    const text = tail.toString('utf8'), last = text.endsWith('\n') ? linesOf(text.slice(text.lastIndexOf('\n', text.length - 2) + 1)).at(-1) : null;
    if (size && !text.endsWith('\n')) appendFileSync(path, '\n');
    return !last ? null : isStart(last) ? last.start.slice(0, HEAD) : last.head;
  }

  /** `before` and `paid` are the channel's hash and total before this answer. When they do not go on from the last line
   * (another router signed with the same wallet, or a line was never written) a new run begins and says from where. */
  write(channel: string, node: string, before: Uint8Array, paid: bigint, r: UsageRecord, after: Uint8Array, at = Date.now()): void {
    const path = join(this.dir, `${channel}.jsonl`), was = Buffer.from(before).toString('hex'), head = Buffer.from(after).toString('hex').slice(0, HEAD);
    try {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      if (existsSync(path) && statSync(path).size >= this.rollBytes) renameSync(path, `${path}.1`);
      const end = existsSync(path) ? this.endOf(path) : null;
      const start: BillStart = { at, start: was, paid: paid.toString(), node };
      const line: BillAnswer = { at, id: r.requestId, model: r.model, in: r.inputTokens, out: r.outputTokens, cost: r.cost.toString(), head };
      appendFileSync(path, `${end === was.slice(0, HEAD) ? '' : `${JSON.stringify(start)}\n`}${JSON.stringify(line)}\n`, { mode: 0o600 });
    } catch {
      // Paying for an answer never waits on this file. The next line that can be written starts a new run.
    }
  }
}

/** The channels a folder has a bill for, and the lines of one of them. */
export const billsIn = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => f.slice(0, -6)).sort() : []);
export function readBill(dir: string, channel: string): (BillLine | null)[] {
  return [`${channel}.jsonl.1`, `${channel}.jsonl`].map((f) => join(dir, f)).filter((p) => existsSync(p)).flatMap((p) => linesOf(readFileSync(p, 'utf8')));
}

export type OnSolana = { redeemed: bigint; deposit: bigint; usageHash: Uint8Array };
type Rest = { answers: number; units: bigint };
export type BillCheck =
  /** The lines from `from` up to a place in the bill make exactly the hash the program holds, and add up to what was cashed. */
  | { state: 'same'; answers: number; units: bigint; from: bigint; head: string; later: Rest }
  /** Nothing has been cashed yet, so the program holds no hash. */
  | { state: 'uncashed'; later: Rest }
  /** What was cashed ends where these lines do not reach: before the first of them, or between two runs. */
  | { state: 'elsewhere'; later: Rest }
  /** The lines reach the total that was cashed and do not make its hash. */
  | { state: 'different'; head: string }
  /** This line is not what was written after the answer. */
  | { state: 'changed'; line: number };

/** Goes through a bill the way the hash was made and looks for the place the program's own hash names. */
export function checkBill(lines: readonly (BillLine | null)[], chain: OnSolana): BillCheck {
  const want = Buffer.from(chain.usageHash).toString('hex');
  let head: Uint8Array | null = null, paid = 0n, run = { from: 0n, answers: 0 }, found: Extract<BillCheck, { state: 'same' }> | null = null;
  // `later`: after the place that matched. `above`: past the total that was cashed.
  let later: Rest = { answers: 0, units: 0n }, above: Rest = { answers: 0, units: 0n }, at: string | null = null;
  const plus = (r: Rest, l: BillAnswer): Rest => ({ answers: r.answers + 1, units: r.units + BigInt(l.cost) });
  const cashed = (total: bigint) => (total < chain.deposit ? total : chain.deposit) === chain.redeemed;
  for (const [i, line] of lines.entries()) {
    if (!line) return { state: 'changed', line: i + 1 };
    if (isStart(line)) {
      const start = Buffer.from(line.start, 'hex'), total = BigInt(line.paid), goesOn = !!head && Buffer.from(head).equals(start) && paid === total;
      if (!goesOn) run = { from: total, answers: 0 };
      head = start; paid = total;
    } else {
      if (!head) return { state: 'changed', line: i + 1 };
      head = nextUsageHash(head, recordOf(line)); paid += BigInt(line.cost); run.answers++;
      if (!Buffer.from(head).toString('hex').startsWith(line.head) || line.head.length !== HEAD) return { state: 'changed', line: i + 1 };
      later = plus(later, line);
      if (paid > chain.redeemed) above = plus(above, line);
      if (cashed(paid)) at = Buffer.from(head).toString('hex');
    }
    if (chain.redeemed > 0n && run.answers > 0 && cashed(paid) && Buffer.from(head).toString('hex') === want) {
      found = { state: 'same', answers: run.answers, units: paid - run.from, from: run.from, head: want, later: { answers: 0, units: 0n } };
      later = { answers: 0, units: 0n };
    }
  }
  if (found) return { ...found, later };
  if (chain.redeemed === 0n) return { state: 'uncashed', later };
  return at ? { state: 'different', head: at } : { state: 'elsewhere', later: above };
}

/** A bill as a file somebody else can check. */
export type BillFile = { orrery: 'bill/1'; made: string; program: string; channels: { channel: string; name?: string; lines: BillLine[] }[] };

export function parseBillFile(text: string): BillFile {
  const bad = (why: string) => new Error(`this is not a bill \`orrery bill --out\` wrote: ${why}`);
  let v: BillFile;
  try { v = JSON.parse(text) as BillFile; } catch { throw bad('it is not JSON'); }
  if (v?.orrery !== 'bill/1' || typeof v.program !== 'string' || !Array.isArray(v.channels) || !v.channels.length) throw bad('it names no channels');
  const channels = v.channels.map((c, k) => {
    if (typeof c?.channel !== 'string' || !ADDRESS.test(c.channel) || !Array.isArray(c.lines) || !c.lines.length) throw bad(`channel ${k + 1} has no lines`);
    const lines = c.lines.map((l, i) => lineOf(l) ?? (() => { throw bad(`line ${i + 1} of channel ${k + 1} is not an answer`); })());
    return { channel: c.channel, ...(typeof c.name === 'string' ? { name: c.name.slice(0, 80) } : {}), lines };
  });
  return { orrery: 'bill/1', made: String(v.made), program: v.program, channels };
}

const short = (hex: string) => `${hex.slice(0, 4)} ${hex.slice(4, 8)} … ${hex.slice(-4)}`;
const answers = (n: number) => `${n.toLocaleString('en-US')} answer${n === 1 ? '' : 's'}`;

/** What a check says, in words, and whether it holds. `chain` is null for a channel that is closed. */
export function billLines(o: { name: string; channel: string; chain: OnSolana | null; check: BillCheck | null; total: Rest; whose?: 'your' | 'this' }): { lines: string[]; ok: boolean; proved: boolean } {
  const out = [`${o.name}  channel ${o.channel}`], row = (k: string, v: string) => out.push(`  ${k.padEnd(14)}${v}`);
  const { chain, check } = o, bill = `${o.whose ?? 'your'} bill`;
  if (!chain || !check) {
    row('on Solana', 'closed. The program keeps nothing about a channel after that, so there is no hash left to compare with');
    row(bill, `${answers(o.total.answers)}, $${usd(o.total.units)}`);
    return { lines: out, ok: true, proved: false };
  }
  if (chain.redeemed === 0n) row('on Solana', 'nothing cashed yet');
  else row('on Solana', `${short(Buffer.from(chain.usageHash).toString('hex'))}   $${usd(chain.redeemed)} cashed`);
  const rest = (r: Rest) => { if (r.answers) row('since then', `${answers(r.answers)} signed for and not cashed yet, $${usd(r.units)}`); };
  if (check.state === 'same') {
    row(bill, `${short(check.head)}   ${answers(check.answers)}, $${usd(check.units)}`);
    row('the same', 'no line was added and none left out');
    if (check.from > 0n) row('before that', `$${usd(check.from)} this bill has no lines for. The hash it starts from stands in for them`);
    rest(check.later);
    return { lines: out, ok: true, proved: true };
  }
  if (check.state === 'uncashed') {
    row(bill, `${answers(check.later.answers)} signed for, $${usd(check.later.units)}. Ask again after the node cashes`);
    return { lines: out, ok: true, proved: false };
  }
  if (check.state === 'elsewhere') {
    row(bill, 'has no lines for what was cashed: they begin after it, or another router with the same wallet signed for it');
    rest(check.later);
    return { lines: out, ok: true, proved: false };
  }
  if (check.state === 'changed') row('NOT THE SAME', `line ${check.line} is not what was written after that answer`);
  else {
    row(bill, short(check.head));
    row('NOT THE SAME', 'the total is what was cashed and the hash is another. The node cannot change it: only the key that pays signs one, so a line here was changed, or another router with that key signed');
  }
  return { lines: out, ok: false, proved: false };
}

/** The node a bill was paid to, as its first line says. */
export const nodeOf = (lines: readonly (BillLine | null)[]): string | null => lines.reduce<string | null>((n, l) => n ?? (l && isStart(l) ? l.node : null), null);

/** Everything a bill's lines add up to. */
export const totalOf = (lines: readonly (BillLine | null)[]): Rest =>
  lines.reduce<Rest>((t, l) => (l && !isStart(l) ? { answers: t.answers + 1, units: t.units + BigInt(l.cost) } : t), { answers: 0, units: 0n });
