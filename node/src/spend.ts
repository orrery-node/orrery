// What this router paid, read from its own log of answers (one JSON line each, appended as they are signed for).
// `orrery spend` sums it by model or by provider for any window, so an agent's bill comes from your own disk.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import type { Path, Seal } from './privacy.ts';
import { dirname } from 'node:path';
import { CLI, TICKER } from './brand.ts';
import { usd } from './pricing.ts';

/** `enclave` is kept for a sealed answer: the hardware the router verified before it encrypted the prompt, the image
 * that machine booted, and the verdict the router reached. `task` is the job an agent named for the request. */
export type Enclave = { kind: string; image: string; verdict: string; /** The sha256 of the signed hardware report the answer was sealed under, kept by the router. */ report?: string };
/** The weights an answer came from, as its node states them for that model on its price list (x-orrery-weights): the
 * source, and what it was derived from for a quantization or a fine-tune; 'none' when the node states nothing. */
export type AnsweredWeights = { source: string; derivedFrom?: string } | 'none';

export type LoggedTrip = { holderAsked?: boolean; holdersOnly?: boolean; ahead?: number; relayLane?: boolean; keptSlot?: boolean; placeResumed?: boolean; tiebreak?: boolean; /** Took a $OREY holder's prompt past the context other wallets get on the model: that context. */ roomierThan?: number; /** Ran a $OREY holder's answer past the tokens out other wallets get on the model: that number. */ longerThan?: number; /** Let in past the requests a minute the node takes from other wallets, for holding $OREY: that number. */ pastCap?: number; /** Answered while the node was open to $OREY holders first. */ firstWindow?: boolean; /** On a router: the answer came from a node in its holders-first window, open to every wallet from this time (ISO). */ firstUntil?: string; /** The answer came from a node in its holder hours, open to every wallet again from this time (ISO). */ hoursUntil?: string; at: number; model: string; provider: string; providerName: string; inputTokens: number; outputTokens: number; cost: string; /** The beat a sealed answer went out on (pace.ts), in ms; absent when it was not paced. */ paced?: number; cacheKept?: boolean; fellThrough?: number; resumed?: boolean; sealed?: boolean; enclave?: Enclave; task?: string; inside?: boolean; ttftMs?: number; billed?: string; listed?: string; off?: number; saved?: string; /** Paid in full at a node that lists a $OREY holder price: its top discount, and what that would have taken off. */ couldOff?: number; couldSave?: string; agent?: string; kind?: string; /** Answered by a node at its address on the router's own network. */ lan?: boolean; /** How the request traveled (privacy.ts). */ seal?: Seal; /** The way it went. */ path?: Path; /** Sealed to the node's own key. */ wire?: boolean; /** Client IDs dropped from it, by field name. */ withheld?: string[]; /** Which weights gave it, as the answering node states them for the model on its price list. */ weights?: AnsweredWeights; /** The root of the weight files the answering node states for the model, as orrery provider weights <folder> prints it; 'none' when it states none. */ filesRoot?: string };

/** The log rolls over at this size: the current file becomes <path>.1 (replacing the previous one) and a new one starts. */
export const ROLL_BYTES = 10 * 1024 * 1024;

export function appendTrip(path: string, t: LoggedTrip, rollBytes = ROLL_BYTES) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    if (existsSync(path) && statSync(path).size >= rollBytes) renameSync(path, `${path}.1`);
    appendFileSync(path, `${JSON.stringify({ at: t.at, model: t.model, provider: t.provider, providerName: t.providerName, inputTokens: t.inputTokens, outputTokens: t.outputTokens, cost: t.cost, ...(t.cacheKept ? { cacheKept: true } : {}), ...(t.fellThrough ? { fellThrough: t.fellThrough } : {}), ...(t.resumed ? { resumed: true } : {}), ...(t.sealed ? { sealed: true } : {}), ...(t.sealed && t.enclave ? { enclave: t.enclave } : {}), ...(t.task ? { task: t.task } : {}), ...(t.inside ? { inside: true } : {}), ...(typeof t.ttftMs === 'number' ? { ttftMs: t.ttftMs } : {}), ...(typeof t.billed === 'string' ? { billed: t.billed } : {}), ...(typeof t.listed === 'string' ? { listed: t.listed } : {}), ...(t.off ? { off: t.off } : {}), ...(typeof t.saved === 'string' ? { saved: t.saved } : {}), ...(t.couldOff && typeof t.couldSave === 'string' ? { couldOff: t.couldOff, couldSave: t.couldSave } : {}), ...(t.agent ? { agent: t.agent } : {}), ...(t.kind ? { kind: t.kind } : {}), ...(typeof t.paced === 'number' ? { paced: t.paced } : {}), ...(t.lan ? { lan: true } : {}), ...(t.seal ? { seal: t.seal } : {}), ...(t.path ? { path: t.path } : {}), ...(t.weights === 'none' ? { weights: 'none' } : t.weights && typeof t.weights.source === 'string' ? { weights: { source: t.weights.source, ...(typeof t.weights.derivedFrom === 'string' ? { derivedFrom: t.weights.derivedFrom } : {}) } } : {}), ...(t.filesRoot === 'none' || (typeof t.filesRoot === 'string' && /^[0-9a-f]{64}$/.test(t.filesRoot)) ? { filesRoot: t.filesRoot } : {}), ...(t.wire ? { wire: true } : {}), ...(t.withheld?.length ? { withheld: t.withheld } : {}), ...(t.holdersOnly ? { holdersOnly: true } : {}), ...(t.holdersOnly && typeof t.firstUntil === 'string' ? { firstUntil: t.firstUntil } : {}), ...(t.holdersOnly && typeof t.hoursUntil === 'string' ? { hoursUntil: t.hoursUntil } : {}), ...(t.ahead ? { ahead: t.ahead } : {}), ...(t.relayLane ? { relayLane: true } : {}), ...(t.keptSlot ? { keptSlot: true } : {}), ...(t.placeResumed ? { placeResumed: true } : {}), ...(t.tiebreak ? { tiebreak: true } : {}), ...(t.pastCap ? { pastCap: t.pastCap } : {}), ...(t.holderAsked ? { holderAsked: true } : {}), ...(t.firstWindow ? { firstWindow: true } : {}), ...(t.roomierThan ? { roomierThan: t.roomierThan } : {}), ...(t.longerThan ? { longerThan: t.longerThan } : {}) })}\n`);
  } catch {
    // The log is a convenience; an answer is never held back because it could not be written.
  }
}

/** A request no node answered: every node asked failed, and the client was told so. Nothing was signed for it. */
export type Unanswered = { at: number; model: string; asked: number };

export function appendUnanswered(path: string, u: Unanswered, rollBytes = ROLL_BYTES / 10) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    if (existsSync(path) && statSync(path).size >= rollBytes) renameSync(path, `${path}.1`);
    appendFileSync(path, `${JSON.stringify({ at: u.at, model: u.model, asked: u.asked })}\n`);
  } catch {
    // a convenience, like the log of answers
  }
}

export function readUnanswered(path: string): Unanswered[] {
  const text = [`${path}.1`, path].filter((p) => existsSync(p)).map((p) => readFileSync(p, 'utf8')).join('\n');
  return text.split('\n').flatMap((line) => {
    try {
      const u = JSON.parse(line) as Unanswered;
      return typeof u.at === 'number' && typeof u.asked === 'number' ? [u] : [];
    } catch {
      return [];
    }
  });
}

export function unansweredIn(list: Unanswered[], sinceMs: number, now = Date.now()): { requests: number; nodes: number } {
  const recent = list.filter((u) => now - u.at <= sinceMs);
  return { requests: recent.length, nodes: recent.reduce((a, u) => a + u.asked, 0) };
}

/** The line under a spend total for requests no node answered, or nothing. A node is paid by a voucher the router
 * signs after an answer, so a request with no answer cost nothing. */
export function unansweredNote(u: { requests: number; nodes: number }): string {
  if (!u.requests) return '';
  const one = u.requests === 1;
  const who = one && u.nodes <= 1 ? 'the node asked' : `any node asked${u.nodes > u.requests ? ` (${u.nodes} nodes asked in all)` : ''}`;
  return `${u.requests} request${one ? '' : 's'} got no answer from ${who}; nothing was signed or paid for ${one ? 'it' : 'them'}.`;
}

export function readTrips(path: string): LoggedTrip[] {
  const out: LoggedTrip[] = [];
  const text = [`${path}.1`, path].filter((p) => existsSync(p)).map((p) => readFileSync(p, 'utf8')).join('\n');
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as LoggedTrip);
    } catch {
      continue;
    }
  }
  return out;
}

/** "24h", "7d", "90m" as milliseconds; anything else is everything. */
export function windowMs(s: string | undefined): number {
  const m = /^(\d+)\s*([mhd])$/.exec((s ?? '').trim());
  if (!m) return Infinity;
  return Number(m[1]) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 'm' | 'h' | 'd'];
}

const units = (usd: string) => {
  const [w, f = ''] = usd.split('.');
  return BigInt(w) * 1_000_000n + BigInt((f + '000000').slice(0, 6));
};

export type SpendRow = { key: string; answers: number; inputTokens: number; outputTokens: number; units: bigint; cacheKept: number };

export type SpendBy = 'model' | 'provider' | 'task' | 'day' | 'agent' | 'kind' | 'network' | 'weights' | 'root';

/** The row an answer goes in by weights: "original: <source>" or "derived: <source>" as its node states them,
 * "(none stated)" when the node stated nothing for the model, "(not logged)" for an answer logged before routers kept
 * which weights answered. */
export function weightsKey(t: Pick<LoggedTrip, 'weights'>): string {
  const w = t.weights;
  if (w === 'none') return '(none stated)';
  if (!w || typeof w !== 'object' || typeof w.source !== 'string' || !w.source) return '(not logged)';
  return `${w.derivedFrom ? 'derived' : 'original'}: ${w.source}`;
}

/** The row an answer goes in by files root: the model with :root- and the first 8 hex digits of the root of the weight
 * files its node states for the model, the name that asks for those files again; "(no files root stated)" when the
 * node states none, "(not logged)" for an answer logged before routers kept the files root. */
export function rootKey(t: Pick<LoggedTrip, 'model' | 'filesRoot'>): string {
  const r = t.filesRoot;
  if (r === 'none') return '(no files root stated)';
  if (typeof r !== 'string' || !/^[0-9a-f]{64}$/.test(r)) return '(not logged)';
  return `${t.model}:root-${r.slice(0, 8)}`;
}

/** The kind of work a listed model does: what its listing says, else embeddings for a model with no output price
 * (provider init lists embedding models that way), else chat. A model no longer listed counts as chat. */
export const workKind = (m: { kind?: string; price: { output: number } } | undefined): string => m?.kind ?? (m?.price.output === 0 ? 'embeddings' : 'chat');

/** Rows by model folded into rows by the kind of work, by the node's own listing: what chat, embeddings and
 * reranking each billed. Most billed first. */
export function rowsByKind(rows: SpendRow[], models: { id: string; kind?: string; price: { output: number } }[]): SpendRow[] {
  const out = new Map<string, SpendRow>();
  for (const r of rows) {
    const key = workKind(models.find((m) => m.id === r.key));
    const k = out.get(key) ?? { key, answers: 0, inputTokens: 0, outputTokens: 0, units: 0n, cacheKept: 0 };
    k.answers += r.answers;
    k.inputTokens += r.inputTokens;
    k.outputTokens += r.outputTokens;
    k.units += r.units;
    k.cacheKept += r.cacheKept;
    out.set(key, k);
  }
  return [...out.values()].sort((a, b) => (a.units === b.units ? a.key.localeCompare(b.key) : a.units > b.units ? -1 : 1));
}

/** Totals by model, provider, task or agent, most expensive first, plus the grand total. Answers outside any task (or
 * agent) are grouped as "(no task)" ("(no agent)"). By day, one row a UTC day, newest first: the router's own books of
 * what it paid. */
export function summarize(trips: LoggedTrip[], by: SpendBy, sinceMs: number, now = Date.now()) {
  const rows = new Map<string, SpendRow>();
  const total: SpendRow = { key: 'total', answers: 0, inputTokens: 0, outputTokens: 0, units: 0n, cacheKept: 0 };
  for (const t of trips) {
    if (now - t.at > sinceMs) continue;
    const key = by === 'model' ? t.model : by === 'task' ? (t.task ?? '(no task)') : by === 'agent' ? (t.agent ?? '(no agent)') : by === 'kind' ? (t.kind ?? 'chat') : by === 'day' ? new Date(t.at).toISOString().slice(0, 10) : by === 'network' ? (t.lan ? 'this network' : 'elsewhere') : by === 'weights' ? weightsKey(t) : by === 'root' ? rootKey(t) : t.providerName;
    const r = rows.get(key) ?? { key, answers: 0, inputTokens: 0, outputTokens: 0, units: 0n, cacheKept: 0 };
    for (const x of [r, total]) {
      x.answers += 1;
      x.inputTokens += t.inputTokens;
      x.outputTokens += t.outputTokens;
      x.units += units(t.cost);
      if (t.cacheKept) x.cacheKept += 1;
    }
    rows.set(key, r);
  }
  const order = by === 'day' ? (a: SpendRow, b: SpendRow) => (a.key < b.key ? 1 : -1) : (a: SpendRow, b: SpendRow) => (b.units > a.units ? 1 : b.units < a.units ? -1 : b.answers - a.answers);
  return { rows: [...rows.values()].sort(order), total };
}

/** `orrery spend --csv`: the same rows for a spreadsheet or an expense report, amounts in USDC, no total row. A name
 * with a comma or a quote in it (a task's, say) is quoted the CSV way. */
/** Under a table by task: how many of its jobs are kept private, and what that means. Empty when none is. */
/** `orrery tasks`: each job in the router's book, newest first, with what it spent of its budget, what is left, its
 * answers and how many of them went sealed to an enclave the router verified, `private` at the end of a job kept
 * private, and under them the line that counts those. */
type ReportJob = { name: string; budget: bigint; spent: bigint; answers: number; sealed: number; private: boolean; firstAt?: number; privateAt?: number; images?: string[] };

/** The end of a pinned job's row in orrery tasks: the enclave images it is held to, each cut as a sealed answer's receipt
 * cuts it; empty for a job not pinned. */
export function pinnedCell(t: { private: boolean; images?: string[] }): string {
  if (!t.private || !t.images?.length) return '';
  return `pinned to ${t.images.map((h) => (h.length > 16 ? `${h.slice(0, 8)}\u2026${h.slice(-4)}` : h)).join(', ')}`;
}

/** The enclave images a private job is held to, as the router's book keeps them: hex, 32 to 96 characters each.
 * Anything else, or a job that is not private, holds it to none. */
export function pinnedImages(t: { private?: boolean; images?: unknown }): string[] {
  if (t.private !== true || !Array.isArray(t.images)) return [];
  return t.images.filter((h): h is string => typeof h === 'string' && /^[0-9a-f]{32,96}$/.test(h));
}

/** On a job's line in the status tool of orrery mcp: the images a pinned job is held to and what that means, after
 * its private mark. Empty for a job not pinned. */
export function pinnedStatusPart(t: { private?: boolean; images?: unknown }): string {
  const im = pinnedImages(t);
  return im.length ? `; ${pinnedCell({ private: true, images: im })}, so every answer comes from an enclave this router verified that booted ${im.length === 1 ? 'that image' : 'one of those images'}` : '';
}

/** Since when a private job is private, for the end of its row in orrery tasks --private: from the start when it was
 * marked with its first request, or the time it was marked; empty when the book does not say (written before the
 * router kept the time). */
export function privateSinceCell(t: { private: boolean; firstAt?: number; privateAt?: number }): string {
  if (!t.private || t.privateAt === undefined || !Number.isFinite(t.privateAt)) return '';
  if (t.firstAt !== undefined && Number.isFinite(t.firstAt) && t.privateAt <= t.firstAt) return 'private from the start';
  return `private since ${new Date(t.privateAt).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

export function tasksReport(all: ReportJob[], onlyPrivate = false): string[] {
  if (!all.length) return [`No jobs in this router's book yet. A job starts with the first request that names it: x-orrery-task with a budget, or ${CLI} run.`];
  if (onlyPrivate) {
    const mine = all.filter((t) => t.private);
    if (!mine.length) return [noPrivateJobsLine(all.length)];
    const n = mine.length;
    return [
      "private jobs in this router's book, newest first: spent of budget, left, answers, and how many went sealed to an enclave this router verified",
      ...tasksRows(mine, false).map((row, i) => {
        const since = privateSinceCell(mine[i]), pin = pinnedCell(mine[i]);
        const sinceW = pin ? Math.max(0, ...mine.filter((t) => pinnedCell(t)).map((t) => privateSinceCell(t).length)) : 0;
        const tail = pin ? `${sinceW ? `${since.padEnd(sinceW)}  ` : ''}${pin}` : since;
        return tail ? `${row.padEnd(privateRowWidth(mine))}  ${tail}` : row;
      }),
      `${n} of the ${all.length} jobs in this router's book ${n === 1 ? 'is' : 'are'} private, listed above: every answer of ${n === 1 ? 'it' : 'them'} goes sealed to an enclave this router verified, or is refused.`,
    ];
  }
  const book = all;
  const cells = book.map((t) => [t.name, `$${usd(t.spent)} of $${usd(t.budget)}`, t.budget > t.spent ? `$${usd(t.budget - t.spent)} left` : 'spent', `${t.answers} answer${t.answers === 1 ? '' : 's'}`, t.sealed ? `${t.sealed} sealed` : '']);
  const w = [0, 1, 2, 3, 4].map((k) => Math.max(...cells.map((c) => c[k].length)));
  const priv = book.filter((t) => t.private).length;
  return [
    "jobs in this router's book, newest first: spent of budget, left, answers, and how many went sealed to an enclave this router verified",
    ...cells.map((c, i) => (c.map((s, k) => s.padEnd(w[k])).join('  ') + (book[i].private ? '  private' : '') + (pinnedCell(book[i]) ? `  ${pinnedCell(book[i])}` : '')).trimEnd()),
    ...(priv ? [privateJobsLine(priv, book.length)] : []),
  ];
}

function privateRowWidth(book: ReportJob[]): number {
  return Math.max(...tasksRows(book, false).map((r) => r.length));
}

function tasksRows(book: ReportJob[], mark: boolean): string[] {
  const cells = book.map((t) => [t.name, `$${usd(t.spent)} of $${usd(t.budget)}`, t.budget > t.spent ? `$${usd(t.budget - t.spent)} left` : 'spent', `${t.answers} answer${t.answers === 1 ? '' : 's'}`, t.sealed ? `${t.sealed} sealed` : '']);
  const w = [0, 1, 2, 3, 4].map((k) => Math.max(...cells.map((c) => c[k].length)));
  return cells.map((c, i) => (c.map((s, k) => s.padEnd(w[k])).join('  ') + (mark && book[i].private ? '  private' : '')).trimEnd());
}

/** Under a list of the router's jobs that may hold only the newest of them (the console's Jobs table, the status tool
 * of orrery mcp): how many of all its jobs are private, and when the list is cut short, how many it holds and where
 * every one is. Self-contained but for privateJobsLine: the console inlines both. */
export function jobsListPrivateLine(priv: number, jobs: number, shown: number): string {
  const n = Number(priv), m = Number(jobs), s = Number(shown);
  if (!Number.isInteger(n) || n <= 0 || !Number.isInteger(m) || m < n) return '';
  if (!(s < m)) return privateJobsLine(n, m);
  return `${n} of the ${m} jobs in this router's book ${n === 1 ? 'is' : 'are'} private; the newest ${s} are listed above, and orrery tasks lists every one with its mark. Every answer of a private job goes sealed to an enclave this router verified, or is refused.`;
}

/** Under the status tool's jobs: the private jobs made private partway, each with since when, as orrery tasks
 * --private ends their rows, and how many other private jobs were private from their first request. Answers a job got
 * before its mark went out as a plain job's, so an agent auditing its work sees which ones. Empty when none was made
 * private partway. */
export function privatePartwayLine(book: { name: string; private?: boolean; firstAt?: number; privateAt?: number }[]): string {
  const cells = book.filter((t) => t.private === true).map((t) => ({ name: t.name, cell: privateSinceCell({ private: true, firstAt: t.firstAt, privateAt: t.privateAt }) }));
  const partway = cells.filter((c) => c.cell.startsWith('private since '));
  if (!partway.length) return '';
  const fromStart = cells.filter((c) => c.cell === 'private from the start').length;
  const named = partway.slice(0, 10).map((c) => `${c.name} ${c.cell.slice('private '.length)}`).join(', ');
  const one = partway.length === 1;
  return `Made private partway: ${named}${partway.length > 10 ? `, and ${partway.length - 10} more` : ''}; answers ${one ? 'it' : 'they'} got before then went out as ${one ? 'a plain job\'s' : 'plain jobs\''}.`
    + (fromStart ? ` ${fromStart} other private job${fromStart === 1 ? ' was' : 's were'} private from ${fromStart === 1 ? 'its' : 'their'} first request.` : '');
}

/** Under the status tool's list of the newest jobs: the private jobs that fell past it, by name, with what each spent
 * and how many of its answers went sealed, so an agent sees every private job without asking for more. */
export function privateJobsPastList(rest: { name: string; spent: string; sealed?: number; private?: boolean; images?: unknown }[], shown: number): string {
  const p = rest.filter((t) => t.private === true);
  if (!p.length) return '';
  const named = p.slice(0, 10).map((t) => `${t.name} ($${t.spent} spent${t.sealed ? `, ${t.sealed} sealed` : ''}${pinnedImages(t).length ? `, ${pinnedCell({ private: true, images: pinnedImages(t) })}` : ''})`).join(', ');
  return `Private jobs past the newest ${shown}: ${named}${p.length > 10 ? `, and ${p.length - 10} more` : ''}. orrery tasks --private lists every private job.`;
}

/** Under the console's Jobs table with Private only pressed: how many of the router's jobs are private, and when the
 * table holds only the newest of them, where every one is; with none, how to keep one private. Self-contained: the
 * console inlines it. Says what orrery tasks --private and noPrivateJobsLine say. */
export function privateOnlyJobsLine(priv: number, jobs: number, shown: number): string {
  const n = Number(priv), m = Number(jobs), s = Number(shown);
  if (!Number.isInteger(m) || m <= 0 || !Number.isInteger(n) || n < 0 || n > m) return '';
  if (n === 0) return `None of the ${m} job${m === 1 ? '' : 's'} in this router's book ${m === 1 ? 'is' : 'are'} private. Keep a job private with orrery run --private, orrery agent --private, x-orrery-task-private: 1, or an API key ending /private.`;
  if (s < n) return `${n} of the ${m} jobs in this router's book are private; the newest ${s} are listed above, and orrery tasks --private lists every one. Every answer of them goes sealed to an enclave this router verified, or is refused.`;
  return `${n} of the ${m} jobs in this router's book ${n === 1 ? 'is' : 'are'} private, listed above: every answer of ${n === 1 ? 'it' : 'them'} goes sealed to an enclave this router verified, or is refused.`;
}

/** When a router's book holds no private job: how to keep one private. */
export function noPrivateJobsLine(jobs: number): string {
  const how = `Keep a job private with ${CLI} run --private, ${CLI} agent --private, x-orrery-task-private: 1, or an API key ending /private.`;
  if (!(jobs > 0)) return `No jobs in this router's book yet, so none is private. ${how}`;
  return `None of the ${jobs} job${jobs === 1 ? '' : 's'} in this router's book ${jobs === 1 ? 'is' : 'are'} private. ${how}`;
}

/** Under the bill of the jobs kept private: where its answers that were not sealed came from, by the time each job was
 * made private (the router's book keeps it). Empty when every answer went sealed, or when a job with one not sealed
 * has no such time (a book written before the router kept it). */
export function privateSinceLine(trips: Pick<LoggedTrip, 'at' | 'sealed' | 'task'>[], madePrivate: Map<string, number>, sinceMs: number, now = Date.now()): string {
  const open = trips.filter((t) => now - t.at <= sinceMs && !t.sealed && !!t.task && madePrivate.has(t.task));
  if (!open.length || open.length !== trips.filter((t) => now - t.at <= sinceMs && !t.sealed).length) return '';
  const after = open.filter((t) => t.at >= madePrivate.get(t.task!)!);
  const listed = (rows: typeof open, withTime: boolean) => {
    const by = new Map<string, number>();
    for (const t of rows) by.set(t.task!, (by.get(t.task!) ?? 0) + 1);
    const groups = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const at = (k: string) => `${new Date(madePrivate.get(k)!).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
    return `${groups.slice(0, 4).map(([k, c]) => (withTime ? `${k} (${c}, made private at ${at(k)})` : `${k} (${c})`)).join(', ')}${groups.length > 4 ? `, and ${groups.length - 4} more` : ''}`;
  };
  if (after.length) return `${after.length} answer${after.length === 1 ? '' : 's'} of private jobs ${after.length === 1 ? 'was' : 'were'} not sealed after the job was made private: ${listed(after, false)}.`;
  const jobs = new Set(open.map((t) => t.task)).size;
  return `${open.length === 1 ? 'The one answer' : `The ${open.length} answers`} not sealed came before ${jobs === 1 ? 'its job was' : 'their jobs were'} made private: ${listed(open, true)}; every answer of a private job since went sealed.`;
}

/** Under orrery spend --private: the bill above holds the answers of private jobs alone, and how many of them had any. */
export function privateOnlySpendLine(withAnswers: number, priv: number, since: string): string {
  if (!(priv > 0)) return '';
  return `Only the answers of jobs kept private: ${withAnswers} of the ${priv} private job${priv === 1 ? '' : 's'} in this router's book had answers in the last ${since}.`;
}

export function privateJobsLine(n: number, jobs: number): string {
  if (!n) return '';
  if (n === jobs) return n === 1
    ? 'The one job here is private: every answer of it goes sealed to an enclave this router verified, or is refused.'
    : `All ${n} jobs here are private: every answer of them goes sealed to an enclave this router verified, or is refused.`;
  return `${n} of these ${jobs} jobs ${n === 1 ? 'is' : 'are'} private, marked so above: every answer of ${n === 1 ? 'it' : 'them'} goes sealed to an enclave this router verified, or is refused.`;
}

/** The file name the router gives a spend CSV it serves: what its rows are grouped by, and private when it holds the
 * answers of the jobs kept private alone, so that file is not mistaken for the whole bill. */
export function spendCsvName(by: string, onlyPrivate: boolean): string {
  return `orrery-spend-${onlyPrivate ? 'private-' : ''}by-${by}.csv`;
}

export function spendCsv(rows: SpendRow[], by: SpendBy, sealed?: Map<string, number>): string {
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [`${by === 'day' ? 'day_utc' : by},answers,input_tokens,output_tokens,paid_usdc${sealed ? ',sealed_answers' : ''}`, ...rows.map((r) => `${cell(r.key)},${r.answers},${r.inputTokens},${r.outputTokens},${usd(r.units)}${sealed ? `,${sealed.get(r.key) ?? 0}` : ''}`)].join('\n');
}

/** On a row of the private jobs' bill: how many of its answers went sealed to an enclave the router verified. */
export function sealedOfCell(answers: number, sealed: number): string { return `${sealed} of ${answers} sealed`; }

/** For the CSV of the private jobs' bill: how many answers of each row went sealed to an enclave the router verified,
 * keyed as summarize keys the rows, over the same window. */
export function sealedByKey(trips: LoggedTrip[], by: SpendBy, sinceMs: number, now = Date.now()): Map<string, number> {
  return new Map(summarize(trips.filter((t) => t.sealed), by, sinceMs, now).rows.map((r) => [r.key, r.answers]));
}

/** What the router paid this UTC month so far, from its log of answers: the line under its books by day. `saved` is what
 * holding the network token took off those answers (the `saved` the log keeps on each one at a holder price). */
export function spentThisMonth(trips: LoggedTrip[], now = Date.now()): { month: string; answers: number; units: bigint; saved: bigint } {
  const month = new Date(now).toISOString().slice(0, 7);
  let answers = 0, paid = 0n, saved = 0n;
  for (const t of trips) {
    if (t.at > now || new Date(t.at).toISOString().slice(0, 7) !== month) continue;
    answers += 1;
    paid += units(t.cost);
    if (typeof t.saved === 'string') saved += units(t.saved);
  }
  return { month, answers, units: paid, saved };
}

/** "November so far (UTC): 857 answers, $0.439719 paid" */
export function spentMonthLine(m: { month: string; answers: number; units: bigint }): string {
  const name = new Date(`${m.month}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  return `${name} so far (UTC): ${m.answers.toLocaleString('en-US')} answer${m.answers === 1 ? '' : 's'}, $${usd(m.units)} paid`;
}

/** What holding the network token took off the answers in the window. On each answer a node priced at its holder price,
 * the router logs the difference from that node's listed prices for the same tokens (`saved`) and the discount (`off`). */
export function heldSaved(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { answers: number; units: bigint; offs: number[] } {
  let answers = 0, saved = 0n;
  const offs = new Set<number>();
  for (const t of trips) {
    if (now - t.at > sinceMs || typeof t.saved !== 'string') continue;
    answers += 1;
    saved += units(t.saved);
    if (t.off) offs.add(t.off);
  }
  return { answers, units: saved, offs: [...offs].sort((a, b) => a - b) };
}

/** How many answers in the window came from models their nodes keep for $OREY holders. */
export function heldOnly(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((t) => now - t.at <= sinceMs && t.holdersOnly === true && !t.firstUntil).length;
}

/** How many answers in the window came from a node while it was open to $OREY holders first: the router keeps until
 * when on each (`firstUntil`), from the list it already holds. Counted apart from the models nodes keep for holders. */
export function firstOpenAnswers(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((t) => now - t.at <= sinceMs && t.holdersOnly === true && !!t.firstUntil).length;
}

/** The line under a spend total for those: "2 of these answers came from nodes while they were open to $OREY holders first." */
export function firstOpenLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers came from a node while it was open to $${TICKER} holders first.` : `${n.toLocaleString('en-US')} of these answers came from nodes while they were open to $${TICKER} holders first.`;
}

/** The line under a spend total for those: "3 of these answers came from models their nodes keep for $OREY holders." */
/** How many answers in the window came through a peer relay that was full for the day and carried them because this
 * wallet holds $OREY (the relay's x-orrery-relay-lane). */
export function rodeRelayLane(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((x) => now - x.at <= sinceMs && x.relayLane).length;
}

/** The line under a spend total for those:
 *   "2 of these answers came through peer relays full for the day, which carried them for holding $OREY." */
export function rodeRelayLaneLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers came through a peer relay full for the day, which carried it for holding $${TICKER}.` : `${n.toLocaleString('en-US')} of these answers came through peer relays full for the day, which carried them for holding $${TICKER}.`;
}

/** How many answers in the window a busy node gave from a slot it keeps for $OREY holders while every other slot was
 * answering (the node's x-orrery-kept-slot, kept on the request). */
/** The answers in the window a node let this wallet in for past the requests a minute it takes from other wallets, for
 * holding $OREY (the router's x-orrery-past-wallet-cap). */
export function pastCapAnswers(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((x) => now - x.at <= sinceMs && (x.pastCap ?? 0) > 0).length;
}

/** The line under a spend total for those:
 *   "3 of these answers came from nodes that let you in past the requests a minute they take from other wallets, for
 *   holding $OREY." */
export function pastCapLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers came from a node that let you in past the requests a minute it takes from other wallets, for holding $${TICKER}.` : `${n.toLocaleString('en-US')} of these answers came from nodes that let you in past the requests a minute they take from other wallets, for holding $${TICKER}.`;
}

export function keptSlotAnswers(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((x) => now - x.at <= sinceMs && x.keptSlot).length;
}

/** The line under a spend total for those:
 *   "2 of these answers came from slots busy nodes keep for $OREY holders, with every other slot taken." */
export function keptSlotLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers came from a slot a busy node keeps for $${TICKER} holders, with every other slot taken.` : `${n.toLocaleString('en-US')} of these answers came from slots busy nodes keep for $${TICKER} holders, with every other slot taken.`;
}

/** The busy nodes that answered this wallet from slots they keep for $OREY holders in the window, by node: the most
 * answers first. */
export function keptSlotAt(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { name: string; answers: number }[] {
  const by = new Map<string, { name: string; answers: number }>();
  for (const x of trips) {
    if (now - x.at > sinceMs || !x.keptSlot) continue;
    const name = x.providerName || `${x.provider.slice(0, 6)}\u2026`;
    const row = by.get(name) ?? { name, answers: 0 };
    row.answers += 1;
    by.set(name, row);
  }
  return [...by.values()].sort((a, b) => b.answers - a.answers || a.name.localeCompare(b.name));
}

/** The line under the count of those answers naming the nodes, three at most:
 *   "Where: Beacon Lanes (2 answers), Halo Compute (1 answer)." */
export function keptSlotAtLine(at: { name: string; answers: number }[]): string {
  if (!at.length) return '';
  const one = (r: { name: string; answers: number }) => `${r.name} (${r.answers.toLocaleString('en-US')} answer${r.answers === 1 ? '' : 's'})`;
  const more = at.length - 3;
  return `Where: ${at.slice(0, 3).map(one).join(', ')}${more > 0 ? ` and ${more} more node${more === 1 ? '' : 's'}` : ''}.`;
}

/** How many answers in the window went back to a place a busy node kept for this wallet between the steps of a long
 * job (the node's x-orrery-place-resumed, kept on the request). */
export function placeResumedAnswers(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((x) => now - x.at <= sinceMs && x.placeResumed).length;
}

/** The busy nodes that kept this wallet's place between the steps of a job for the answers that went back into it in
 * the window, by node: the most answers first. */
export function placeResumedAt(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { name: string; answers: number }[] {
  const by = new Map<string, { name: string; answers: number }>();
  for (const x of trips) {
    if (now - x.at > sinceMs || !x.placeResumed) continue;
    const name = x.providerName || `${x.provider.slice(0, 6)}\u2026`;
    const row = by.get(name) ?? { name, answers: 0 };
    row.answers += 1;
    by.set(name, row);
  }
  return [...by.values()].sort((a, b) => b.answers - a.answers || a.name.localeCompare(b.name));
}

/** The line under the count of those answers naming the nodes, three at most, worded as for slots kept for holders:
 *   "Where: Long Haul (2 answers)." */
export function placeResumedAtLine(at: { name: string; answers: number }[]): string {
  return keptSlotAtLine(at);
}

/** The line under a spend total for those:
 *   "2 of these answers went back to places busy nodes kept for you between the steps of a job, for holding $OREY." */
export function placeResumedLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers went back to a place a busy node kept for you between the steps of a job, for holding $${TICKER}.` : `${n.toLocaleString('en-US')} of these answers went back to places busy nodes kept for you between the steps of a job, for holding $${TICKER}.`;
}

export function heldOnlyLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers came from a model its node keeps for $${TICKER} holders.` : `${n.toLocaleString('en-US')} of these answers came from models their nodes keep for $${TICKER} holders.`;
}

/** The answers in the window that a busy node let in ahead of requests without a holder price, and how many places in
 * line they went ahead of in all (each node's x-orrery-ahead, kept on the request). */
export function wentAhead(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { answers: number; places: number } {
  const t = trips.filter((x) => now - x.at <= sinceMs && (x.ahead ?? 0) > 0);
  return { answers: t.length, places: t.reduce((n, x) => n + (x.ahead ?? 0), 0) };
}

/** The busy nodes that let this wallet's answers ahead of the line in the window, by node: the most places first. */
export function wentAheadAt(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { name: string; answers: number; places: number }[] {
  const by = new Map<string, { name: string; answers: number; places: number }>();
  for (const x of trips) {
    if (now - x.at > sinceMs || !((x.ahead ?? 0) > 0)) continue;
    const name = x.providerName || `${x.provider.slice(0, 6)}\u2026`;
    const row = by.get(name) ?? { name, answers: 0, places: 0 };
    row.answers += 1;
    row.places += x.ahead!;
    by.set(name, row);
  }
  return [...by.values()].sort((a, b) => b.places - a.places || b.answers - a.answers || a.name.localeCompare(b.name));
}

/** The line under that one naming those nodes, three at most:
 *   "Where: Beacon Lanes (2 answers, ahead of 3 requests), Halo Compute (1 answer, ahead of 1 request)." */
export function wentAheadAtLine(at: { name: string; answers: number; places: number }[]): string {
  if (!at.length) return '';
  const one = (r: { name: string; answers: number; places: number }) => `${r.name} (${r.answers.toLocaleString('en-US')} answer${r.answers === 1 ? '' : 's'}, ahead of ${r.places.toLocaleString('en-US')} request${r.places === 1 ? '' : 's'})`;
  const more = at.length - 3;
  return `Where: ${at.slice(0, 3).map(one).join(', ')}${more > 0 ? ` and ${more} more node${more === 1 ? '' : 's'}` : ''}.`;
}

/** The line under a spend total for those:
 *   "2 of these answers went ahead of 5 requests in line at busy nodes, for holding $OREY." */
export function wentAheadLine(a: { answers: number; places: number }): string {
  if (!a.answers) return '';
  const reqs = `${a.places.toLocaleString('en-US')} request${a.places === 1 ? '' : 's'}`;
  return a.answers === 1 ? `One of these answers went ahead of ${reqs} in line at a busy node, for holding $${TICKER}.` : `${a.answers.toLocaleString('en-US')} of these answers went ahead of ${reqs} in line at busy nodes, for holding $${TICKER}.`;
}

/** The node's line under its earnings for the answers it gave holders ahead of the line:
 *   "3 of these answers went to $OREY holders ahead of 4 requests in line." */
export function wentAheadNodeLine(a: { answers: number; places: number }): string {
  if (!a.answers) return '';
  const reqs = `${a.places.toLocaleString('en-US')} request${a.places === 1 ? '' : 's'}`;
  return a.answers === 1 ? `One of these answers went to a $${TICKER} holder ahead of ${reqs} in line.` : `${a.answers.toLocaleString('en-US')} of these answers went to $${TICKER} holders ahead of ${reqs} in line.`;
}

/** The node's line under its earnings for the answers it gave holders from the slots it keeps for them while every other
 * slot was answering: "3 of these answers went to $OREY holders from the slots this node keeps for them, the rest full." */
export function keptSlotNodeLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers went to a $${TICKER} holder from a slot this node keeps for holders, the rest full.` : `${n.toLocaleString('en-US')} of these answers went to $${TICKER} holders from the slots this node keeps for them, the rest full.`;
}

/** The node's line under its earnings for the answers it gave holders back in places it kept for them between the steps
 * of a job: "2 of these answers went to $OREY holders back in places this node kept for them between the steps of a job." */
export function placeResumedNodeLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers went to a $${TICKER} holder back in a place this node kept for them between the steps of a job.` : `${n.toLocaleString('en-US')} of these answers went to $${TICKER} holders back in places this node kept for them between the steps of a job.`;
}

/** Everything holding $OREY did for this router in the window, one line each, from its own log: what the holder price
 * took off, the answers asked with :holder, from models kept for holders, ahead of the line (and where), from slots kept
 * for holders, back in a place kept between the steps of a job, and on a relay's holder lane. Empty when none. */
export function holderLines(trips: LoggedTrip[], sinceMs: number, now = Date.now()): string[] {
  const ahead = wentAhead(trips, sinceMs, now);
  return [
    heldSavedLine(heldSaved(trips, sinceMs, now)),
    holderAskedLine(holderAskedSpend(trips, sinceMs, now)),
    heldOnlyLine(heldOnly(trips, sinceMs, now)),
    firstOpenLine(firstOpenAnswers(trips, sinceMs, now)),
    ahead.answers ? `${wentAheadLine(ahead)}\n${wentAheadAtLine(wentAheadAt(trips, sinceMs, now))}` : '',
    keptSlotLine(keptSlotAnswers(trips, sinceMs, now)),
    pastCapLine(pastCapAnswers(trips, sinceMs, now)),
    roomierLine(roomierAnswers(trips, sinceMs, now)),
    longerLine(longerAnswers(trips, sinceMs, now)),
    placeResumedLine(placeResumedAnswers(trips, sinceMs, now)),
    rodeRelayLaneLine(rodeRelayLane(trips, sinceMs, now)),
  ].filter((l) => l);
}

/** The line above them: "What holding $OREY did for this router in the last 7d, across its 58 answers:", or for one job
 * when the view was asked for by its task name. */
export function holderHeader(since: string, answers: number, task?: string): string {
  return `What holding $${TICKER} did for ${task ? `job ${task}` : 'this router'} in the last ${since}, across its ${answers.toLocaleString('en-US')} answer${answers === 1 ? '' : 's'}:`;
}

/** The answers in the window paid in full at a node that lists a $OREY holder price, and what its top holder price
 * would have taken off them: the router logs both on each such answer from that node's own listed prices. */
export function couldSave(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { answers: number; units: bigint; off: number } {
  let answers = 0, total = 0n, off = 0;
  for (const t of trips) {
    if (now - t.at > sinceMs || typeof t.couldSave !== 'string' || typeof t.saved === 'string' || !t.couldOff) continue;
    answers += 1;
    total += units(t.couldSave);
    off = Math.max(off, t.couldOff);
  }
  return { answers, units: total, off };
}

/** The line orrery spend --holder and the spend tool end on for those. Empty when there were none. */
export function couldLogNote(off: number, save: string): string {
  if (!Number.isInteger(off) || off <= 0 || off >= 10_000 || !/^\d+(\.\d+)?$/.test(save) || !(Number(save) > 0)) return '';
  return `  holder price here −${off / 100}%: up to $${save} off`;
}

export function couldSaveLine(c: { answers: number; units: bigint; off: number }): string {
  if (!c.answers || !c.off) return '';
  const pct = `${c.off / 100}%`;
  if (c.answers === 1) return `One of these answers was paid in full at a node that charges $${TICKER} holders up to ${pct} less: up to $${usd(c.units)} off at its holder price.`;
  return `${c.answers.toLocaleString('en-US')} of these answers were paid in full at nodes that charge $${TICKER} holders up to ${pct} less: up to $${usd(c.units)} off at their holder prices.`;
}

/** What orrery spend --holder and the spend tool say when holding $OREY did nothing for the window's answers. */
export function holderNoneLine(since: string, answers: number, task?: string): string {
  return `In the last ${since}, none of ${task ? `job ${task}` : 'this router'}'s ${answers.toLocaleString('en-US')} answer${answers === 1 ? '' : 's'} came cheaper, sooner or from a place kept for holding $${TICKER}. ${CLI} quote <model> shows where your wallet gets its holder price.`;
}

/** What holding $OREY did on a node in the window, one line each, from its own log of answers: the answers at its holder
 * price, from models and slots it keeps for holders, ahead of the line, from routers asking only at a holder price, and
 * the ones its operator's $OREY won it in a tie. The lines orrery provider earnings prints under its rows. Empty when none. */
export function holderNodeLines(trips: LoggedTrip[], sinceMs: number, now = Date.now()): string[] {
  const answers = trips.filter((x) => now - x.at <= sinceMs).length;
  const ahead = wentAhead(trips, sinceMs, now);
  const asked = holderAskedSpend(trips, sinceMs, now);
  return [
    heldGivenLine(heldSaved(trips, sinceMs, now), answers),
    heldOnlyNodeLine(heldOnly(trips, sinceMs, now)),
    firstWindowNodeLine(firstWindowAnswers(trips, sinceMs, now)),
    ahead.answers ? wentAheadNodeLine(ahead) : '',
    keptSlotNodeLine(keptSlotAnswers(trips, sinceMs, now)),
    placeResumedNodeLine(placeResumedAnswers(trips, sinceMs, now)),
    asked.answers ? holderAskedNodeLine(asked.answers) : '',
    tiebreakNodeLine(tiebreakAnswers(trips, sinceMs, now)),
    roomierNodeLine(roomierAnswers(trips, sinceMs, now)),
    longerNodeLine(longerAnswers(trips, sinceMs, now)),
  ].filter((l) => l);
}

/** The line above them: "What holding $OREY did on Beacon Lanes in the last 7d, across its 9 answers:" */
export function holderNodeHeader(name: string, since: string, answers: number): string {
  return `What holding $${TICKER} did on ${name} in the last ${since}, across its ${answers.toLocaleString('en-US')} answer${answers === 1 ? '' : 's'}:`;
}

/** What orrery provider earnings --holder says when no answer in the window had anything to do with holding $OREY. */
export function holderNodeNoneLine(name: string, since: string, answers: number): string {
  return `In the last ${since}, none of the ${answers.toLocaleString('en-US')} answer${answers === 1 ? '' : 's'} ${name} served went to a $${TICKER} holder, and none came to it for holding $${TICKER}.`;
}

/** How many answers in the window came to this node first because it tied at the top of a router's route and its
 * operator holds $OREY (the router's x-orrery-operator-tiebreak, or tiebreak beside the payment inside the seal). */
export function tiebreakAnswers(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((x) => now - x.at <= sinceMs && x.tiebreak).length;
}

/** The node's line under its earnings for those:
 *   "2 of these answers came here first because this node tied at the top of a route and you hold $OREY." */
export function tiebreakNodeLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers came here first because this node tied at the top of a route and you hold $${TICKER}.` : `${n.toLocaleString('en-US')} of these answers came here first because this node tied at the top of a route and you hold $${TICKER}.`;
}

/** The answers in the window where a node took a $OREY holder's prompt past the context other wallets get. */
export function roomierAnswers(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((x) => now - x.at <= sinceMs && x.roomierThan).length;
}

/** The node's line under its earnings for those:
 *   "2 of these answers took prompts longer than other wallets can send, because the wallets hold $OREY." */
export function roomierNodeLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers took a prompt longer than other wallets can send, because the wallet holds $${TICKER}.` : `${n.toLocaleString('en-US')} of these answers took prompts longer than other wallets can send, because the wallets hold $${TICKER}.`;
}

/** The router's line under a spend total for the prompts it sent past a node's usual context:
 *   "2 of these answers came from nodes that took prompts longer than other wallets can send, for holding $OREY." */
export function roomierLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers came from a node that took a prompt longer than other wallets can send, for holding $${TICKER}.` : `${n.toLocaleString('en-US')} of these answers came from nodes that took prompts longer than other wallets can send, for holding $${TICKER}.`;
}

/** The router's line for the answers that ran past a node's usual tokens out:
 *   "2 of these answers ran past the tokens out their nodes give other wallets, for holding $OREY." */
export function longerLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers ran past the tokens out its node gives other wallets, for holding $${TICKER}.` : `${n.toLocaleString('en-US')} of these answers ran past the tokens out their nodes give other wallets, for holding $${TICKER}.`;
}

/** The answers in the window a node ran past the tokens out other wallets get, for a $OREY holder. */
export function longerAnswers(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((x) => now - x.at <= sinceMs && x.longerThan).length;
}

/** The node's line under its earnings for those:
 *   "2 of these answers ran past the tokens out other wallets get, because the wallets hold $OREY." */
export function longerNodeLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers ran past the tokens out other wallets get, because the wallet holds $${TICKER}.` : `${n.toLocaleString('en-US')} of these answers ran past the tokens out other wallets get, because the wallets hold $${TICKER}.`;
}

/** The answers in the window a node gave $OREY holders while it was open to them first (its holdersFirstUntil). */
export function firstWindowAnswers(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((x) => now - x.at <= sinceMs && x.firstWindow).length;
}

/** The node's line under its earnings for those:
 *   "3 of these answers went to $OREY holders while this node was open to them first." */
export function firstWindowNodeLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers went to a $${TICKER} holder while this node was open to holders first.` : `${n.toLocaleString('en-US')} of these answers went to $${TICKER} holders while this node was open to them first.`;
}

/** The node's line under its earnings for those: "2 of these answers came from models this node keeps for $OREY holders." */
export function heldOnlyNodeLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers came from a model this node keeps for $${TICKER} holders.` : `${n.toLocaleString('en-US')} of these answers came from models this node keeps for $${TICKER} holders.`;
}

/** The line under a spend total, or nothing when no answer in the window had a holder price:
 *   Holding $OREY took $0.000412 off 12 of these answers: the nodes that served them charge holders 35% less. */
/** The answers in the window that were asked for with `:holder` on the model name (or x-orrery-holder-only), so only
 * nodes giving this wallet its $OREY holder price could take them, and what that price took off them. */
export function holderAskedSpend(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { answers: number; units: bigint } {
  let answers = 0, saved = 0n;
  for (const t of trips) {
    if (now - t.at > sinceMs || !t.holderAsked) continue;
    answers += 1;
    if (typeof t.saved === 'string') saved += units(t.saved);
  }
  return { answers, units: saved };
}

/** The line under a spend total for those:
 *   "3 of these answers were asked for with :holder, so only nodes at your $OREY holder price could take them: $0.000630 off." */
export function holderAskedLine(a: { answers: number; units: bigint }): string {
  if (!a.answers) return '';
  const off = a.units > 0n ? `: $${usd(a.units)} off` : '';
  return a.answers === 1 ? `One of these answers was asked for with :holder, so only nodes at your $${TICKER} holder price could take it${off}.` : `${a.answers.toLocaleString('en-US')} of these answers were asked for with :holder, so only nodes at your $${TICKER} holder price could take them${off}.`;
}

/** The node's line under its earnings for the answers that went to routers asking only nodes that give them their
 * $OREY holder price (`:holder`, sent on as x-orrery-holder-only): without this node's holder price it was not asked. */
export function holderAskedNodeLine(n: number): string {
  if (!n) return '';
  return n === 1 ? `One of these answers went to a router that asked only nodes giving it its $${TICKER} holder price: without this node's holder price, it would not have been asked.` : `${n.toLocaleString('en-US')} of these answers went to routers that asked only nodes giving them their $${TICKER} holder price: without this node's holder price, it would not have been asked.`;
}

export function heldSavedLine(h: { answers: number; units: bigint; offs: number[] }): string {
  if (!h.answers) return '';
  const pct = (bp: number) => `${bp / 100}%`;
  const less = h.offs.length > 1 ? `${pct(h.offs[0])} to ${pct(h.offs[h.offs.length - 1])}` : h.offs.length ? pct(h.offs[0]) : '';
  const which = h.answers === 1 ? 'one of these answers' : `${h.answers.toLocaleString('en-US')} of these answers`;
  const who = h.answers === 1 ? 'the node that served it charges' : 'the nodes that served them charge';
  return `Holding $${TICKER} took $${usd(h.units)} off ${which}${less ? `: ${who} holders ${less} less` : ''}.`;
}

/** The same from the node's side, under its earnings: of `answers` served in the window, how many went at its holder
 * price and what that came to below its list prices. Nothing when none did.
 *   holder prices: 12 of 59 answers went to $OREY holders at 35% off, $0.000412 under your list prices */
export function heldGivenLine(h: { answers: number; units: bigint; offs: number[] }, answers: number): string {
  if (!h.answers) return '';
  const pct = (bp: number) => `${bp / 100}%`;
  const at = h.offs.length > 1 ? ` at ${pct(h.offs[0])} to ${pct(h.offs[h.offs.length - 1])} off` : h.offs.length ? ` at ${pct(h.offs[0])} off` : '';
  return `holder prices: ${h.answers.toLocaleString('en-US')} of ${answers.toLocaleString('en-US')} answer${answers === 1 ? '' : 's'} went to $${TICKER} holders${at}, $${usd(h.units)} under your list prices`;
}

/** Of the answers in the window: how many came from the next node after another did not answer, how many nodes were
 * passed over in all, and how many were finished by another node after the first stopped mid-answer (counted apart:
 * that first node did start). The router logs both on each answer (`fellThrough`, `resumed`). */
export function skipped(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { answers: number; nodes: number; resumed: number } {
  const recent = trips.filter((t) => now - t.at <= sinceMs);
  const after = recent.filter((t) => (t.fellThrough ?? 0) > 0 && !t.resumed);
  return { answers: after.length, nodes: after.reduce((a, t) => a + (t.fellThrough ?? 0), 0), resumed: recent.filter((t) => t.resumed).length };
}

/** The line under a spend total for those answers, or nothing when there were none. A node is paid by a voucher the
 * router signs after an answer; one that does not answer gets no voucher. */
/** Under rows of spending by files root (the spend tool, orrery spend --by root, the router console): each :root- row is a model name the ask tool takes, which sends only to
 * nodes that state those weight files. Empty when no row names a files root. */
export function rootSpendHint(rows: { key: string }[] | undefined): string {
  const named = (rows ?? []).map((r) => r.key).filter((k) => /:root-[0-9a-f]{8}$/.test(k));
  if (!named.length) return '';
  return `ask with a row\u2019s name to send to the same weight files again (${named.slice(0, 2).join(', ')}): only nodes that state that files root answer`;
}

export function skipNote(s: { answers: number; nodes: number; resumed?: number }): string {
  const resumed = s.resumed ?? 0;
  const noAnswer = s.answers ? `${s.answers} of these answers came from the next node after another did not answer${s.nodes > s.answers ? ` (${s.nodes} skipped in all)` : ''}` : '';
  const finished = `${resumed === 1 ? 'was' : 'were'} finished by another node after the first stopped mid-answer`;
  if (noAnswer && resumed) return `${noAnswer}; ${resumed} ${finished}. A node that does not answer or does not finish is signed nothing.`;
  if (noAnswer) return `${noAnswer}. A node that does not answer is signed nothing.`;
  if (resumed) return `${resumed} of these answers ${finished}. A node that does not finish an answer is signed nothing for it.`;
  return '';
}

/** Every sealed answer in the window, newest first: which machine handled it and what the router had verified. */
/** Of the answers in the window, how many were paid inside the seal (the channel and voucher in the sealed body) rather
 * than in headers a node's host can read. A node logs `inside` on each answer it served that way. */
export type Speed = { provider: string; name: string; answers: number; medianTtftMs: number };

/** How fast each node started answering, by this router's own clock: the median time to the first token over the
 * answers in the window that have one on record. Nobody reports it; it is read from the router's log. Nodes with
 * the most answers come first. */
export function speeds(trips: LoggedTrip[], sinceMs: number, now = Date.now()): Speed[] {
  const by = new Map<string, { name: string; ms: number[] }>();
  for (const t of trips) {
    if (now - t.at > sinceMs || typeof t.ttftMs !== 'number' || !(t.ttftMs >= 0)) continue;
    const e = by.get(t.provider) ?? { name: t.providerName, ms: [] };
    e.name = t.providerName;
    e.ms.push(t.ttftMs);
    by.set(t.provider, e);
  }
  const median = (ms: number[]) => { const a = [...ms].sort((x, y) => x - y), h = a.length >> 1; return a.length % 2 ? a[h] : Math.round((a[h - 1] + a[h]) / 2); };
  return [...by.entries()].map(([provider, e]) => ({ provider, name: e.name, answers: e.ms.length, medianTtftMs: median(e.ms) })).sort((a, b) => b.answers - a.answers);
}

/** "started answering in 0.9 s (median of 42 answers in the last 24 h)". */
export function speedText(s: { answers: number; medianTtftMs: number }, window = '24 h'): string {
  const took = s.medianTtftMs < 1000 ? `${Math.round(s.medianTtftMs)} ms` : `${(s.medianTtftMs / 1000).toFixed(1)} s`;
  return `started answering in ${took} (${s.answers === 1 ? '1 answer' : `median of ${s.answers.toLocaleString('en-US')} answers`} in the last ${window})`;
}

export type Bills = { provider: string; name: string; checked: number; over: number };

/** What each node billed this router, against what the prices it listed on chain come to for the same tokens, over the
 * answers in the window that have both on record. `over` counts the bills above the listed prices; the router paid no
 * more than those prices either way. Nodes with the most answers come first. */
export function bills(trips: LoggedTrip[], sinceMs: number, now = Date.now()): Bills[] {
  const by = new Map<string, Bills>();
  for (const t of trips) {
    if (now - t.at > sinceMs || typeof t.billed !== 'string' || typeof t.listed !== 'string') continue;
    const b = by.get(t.provider) ?? { provider: t.provider, name: t.providerName, checked: 0, over: 0 };
    b.name = t.providerName;
    b.checked += 1;
    if (units(t.billed) > units(t.listed)) b.over += 1;
    by.set(t.provider, b);
  }
  return [...by.values()].sort((a, b) => b.checked - a.checked);
}

export function billsText(b: { checked: number; over: number }, window = '24 h'): string {
  const n = (k: number) => k.toLocaleString('en-US');
  if (b.over === 0) return b.checked === 1 ? `its bill was within its listed prices (1 answer in the last ${window})` : `every bill was within its listed prices (${n(b.checked)} answers in the last ${window})`;
  return `billed above its listed prices in ${n(b.over)} of ${n(b.checked)} answers in the last ${window}; this router paid no more than those prices`;
}

/** Which weights gave the answers in the window, as their nodes state them: how many came from the original weights,
 * how many from a derived build, how many from nodes that state none, out of all the answers (some logged before
 * routers kept this). */
export function weightsSpend(trips: LoggedTrip[], sinceMs: number, now = Date.now()) {
  const keys = trips.filter((t) => now - t.at <= sinceMs).map(weightsKey);
  return { answers: keys.length, original: keys.filter((k) => k.startsWith('original: ')).length, derived: keys.filter((k) => k.startsWith('derived: ')).length, none: keys.filter((k) => k === '(none stated)').length };
}

/** The line under a spend total, or nothing when no answer in the window came from a node that states its weights:
 *   Which weights gave these 41 answers, as each node states them on its price list: 30 the original weights, 6 a
 *   derived build, 5 from nodes that state none (orrery spend --by weights names them). */
export function weightsSpendLine(w: ReturnType<typeof weightsSpend>): string {
  if (!w.original && !w.derived) return '';
  const known = w.original + w.derived + w.none;
  const one = known === 1;
  const which = known === w.answers ? (one ? 'this answer' : `these ${known} answers`) : `${known} of these ${w.answers} answers (the rest were logged before routers kept this)`;
  const parts = [w.original ? `${one ? '' : `${w.original} `}the original weights` : '', w.derived ? `${one ? '' : `${w.derived} `}a derived build` : '', w.none ? `${w.none} from nodes that state none` : ''].filter(Boolean).join(', ');
  return `Which weights gave ${which}, as each node states them on its price list: ${parts} (${CLI} spend --by weights names them).`;
}

/** The answers in the window that went to an enclave this router verified (:private, or a router run --private-only),
 * and what they cost: the part of the bill whose prompts not even the node's operator could read. */
export function privateSpend(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { answers: number; units: bigint } {
  const recent = trips.filter((t) => t.sealed && now - t.at <= sinceMs);
  return { answers: recent.length, units: recent.reduce((a, t) => a + units(t.cost), 0n) };
}

/** The line under a spend total, or nothing when no answer in the window went to an enclave:
 *   3 of these 41 answers went to an enclave this router verified, $0.000096 of the total (orrery sealed lists them).
 * When every answer went there it says so, and one answer alone is named as one:
 *   All 4 answers went to an enclave this router verified, $0.000033 in all (orrery sealed lists them).
 *   The one answer went to an enclave this router verified, $0.000004 (orrery sealed lists it).
 * For one job's answers (a task), it names the command that lists that job's alone: (orrery sealed --task audit-7 lists them). */
export function privateSpendLine(p: { answers: number; units: bigint }, total: { answers: number }, task?: string): string {
  if (!p.answers) return '';
  const list = `orrery sealed${task && /^[A-Za-z0-9._:\-]{1,64}$/.test(task) ? ` --task ${task}` : ''}`, them = p.answers === 1 ? 'it' : 'them';
  if (p.answers === total.answers) {
    return p.answers === 1
      ? `The one answer went to an enclave this router verified, $${usd(p.units)} (${list} lists it).`
      : `All ${p.answers} answers went to an enclave this router verified, $${usd(p.units)} in all (${list} lists them).`;
  }
  return `${p.answers} of these ${total.answers} answer${total.answers === 1 ? '' : 's'} went to an enclave this router verified, $${usd(p.units)} of the total (${list} lists ${them}).`;
}

/** The answers that came from nodes at their address on this router's own network (--lan-listen), and what they cost. */
export function lanSpend(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { answers: number; units: bigint } {
  const recent = trips.filter((t) => t.lan && now - t.at <= sinceMs);
  return { answers: recent.length, units: recent.reduce((a, t) => a + units(t.cost), 0n) };
}

/** How many of the answers from nodes on this router's own network went at a $OREY holder price there. */
export function lanHeld(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((t) => t.lan && (t.off ?? 0) > 0 && now - t.at <= sinceMs).length;
}

/** What the wallet's $OREY holder price took off the answers from nodes on this router's own network in the window: the
 * `saved` the log keeps on each answer a node there priced at its holder price. */
export function lanHeldSaved(trips: LoggedTrip[], sinceMs: number, now = Date.now()): bigint {
  return trips.reduce((a, t) => (t.lan && typeof t.saved === 'string' && now - t.at <= sinceMs ? a + units(t.saved) : a), 0n);
}

/** The line under a spend total, or nothing when no answer in the window came from this network, with how many of those
 * went at the wallet's $OREY holder price and what that took off (`saved`):
 *   2 of these 41 answers came from nodes on this network, $0.000052 of the total; 1 of them at your $OREY holder price, $0.000018 off. */
export function lanSpendLine(p: { answers: number; units: bigint }, total: { answers: number }, held = 0, saved = 0n): string {
  if (!p.answers) return '';
  const atHolder = held > 0 ? `; ${held >= p.answers ? (p.answers === 1 ? 'that one' : `all ${p.answers}`) : `${held} of them`} at your $${TICKER} holder price${saved > 0n ? `, $${usd(saved)} off` : ''}` : '';
  return `${p.answers} of these ${total.answers} answer${total.answers === 1 ? '' : 's'} came from nodes on this network, $${usd(p.units)} of the total${atHolder}.`;
}

/** A node's line under its earnings, or nothing when no answer in the window was asked at its address on its own
 * network, with how many of those went at its $OREY holder price (`held`) and what that price took off them against
 * the list price (`saved`): "2 of these 79 answers came from routers on this network, at this node's address there:
 * $0.000012 billed; 1 of them at the $OREY holder price, $0.000004 off." Self-contained: the node console inlines it. */
export function lanEarnedSentence(answers: number, billed: string, total: number, held?: number, saved?: string): string {
  if (!answers) return '';
  const h = held || 0;
  const off = saved && /^\d+(\.\d+)?$/.test(String(saved)) && Number(saved) > 0 ? ', $' + saved + ' off' : '';
  const atHolder = h > 0 ? '; ' + (h >= answers ? (answers === 1 ? 'that one' : 'all ' + answers) : h + ' of them') + ' at the $OREY holder price' + off : '';
  return answers + ' of these ' + total + ' answer' + (total === 1 ? '' : 's') + ' came from routers on this network, at this node\u2019s address there: $' + billed + ' billed' + atHolder + '.';
}

export function paidInside(trips: LoggedTrip[], sinceMs: number, now = Date.now()): { answers: number; inside: number } {
  const recent = trips.filter((t) => now - t.at <= sinceMs);
  return { answers: recent.length, inside: recent.filter((t) => t.inside).length };
}

/** How many answers in the window went out paced (pace.ts): routers that asked for the hidden beat. */
export function pacedAnswers(trips: LoggedTrip[], sinceMs: number, now = Date.now()): number {
  return trips.filter((t) => now - t.at <= sinceMs && typeof t.paced === 'number').length;
}

export function sealedTrips(trips: LoggedTrip[], sinceMs: number, now = Date.now()): LoggedTrip[] {
  return trips.filter((t) => t.sealed && now - t.at <= sinceMs).sort((a, b) => b.at - a.at);
}

/** orrery sealed --csv and /orrery/sealed?format=csv: one row for each sealed answer, newest first, with the enclave
 * this router verified before it encrypted the prompt and the image measurement whole. */
export function sealedCsv(rows: Pick<LoggedTrip, 'at' | 'task' | 'model' | 'providerName' | 'enclave'>[], pins: Map<string, string[]> = new Map()): string {
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const pinOf = (t: { task?: string }) => (t.task ? pinnedImages({ private: true, images: pins.get(t.task) }) : []);
  // A file with a pinned job in it says, on every row, what the row's job is held to and whether the answer came from it.
  const pinned = rows.some((t) => pinOf(t).length);
  const pinCells = (t: Pick<LoggedTrip, 'task' | 'enclave'>) => { const im = pinOf(t); return im.length ? [im.join(' '), bootedPinned(t.enclave?.image ?? '', im) ? 'yes' : 'no'] : ['', '']; };
  return [`at_utc,task,model,node,enclave,image,verdict${pinned ? ',pinned_to,from_pin' : ''}`, ...rows.map((t) => [new Date(t.at).toISOString(), t.task ?? '', t.model, t.providerName, t.enclave?.kind ?? '', t.enclave?.image ?? '', t.enclave?.verdict ?? '', ...(pinned ? pinCells(t) : [])].map(cell).join(','))].join('\n');
}

/** Whether an enclave image, as a sealed answer's receipt keeps it, is one of the images a job is pinned to: the same
 * first characters, as the router holds a pinned job to an enclave whose measurement starts with the pinned hex. */
export function bootedPinned(image: string, images: string[]): boolean {
  const b = image.toLowerCase();
  return b.length >= 32 && images.some((h) => { const n = Math.min(h.length, b.length); return h.slice(0, n) === b.slice(0, n); });
}

/** The file name the router gives the sealed answers' CSV: the job's name in it when it is one job's. */
export function sealedCsvName(task?: string): string { return `orrery-sealed${task ? `-${task.replace(/[^A-Za-z0-9._-]/g, '-')}` : ''}.csv`; }

/** What orrery sealed prints: a header and a row for each private answer, newest first, or what to do when there is
 * none. With a task, only that job's answers, and the header names the job. */
export function sealedReport(rows: Pick<LoggedTrip, 'at' | 'model' | 'providerName' | 'enclave'>[], since: string, task?: string): string[] {
  if (!rows.length) {
    return [task
      ? `No sealed answers for ${task} in the last ${since}. Ask its models with :private, or run ${CLI} agent --private, to keep a job on nodes whose enclave this router verified.`
      : `No sealed answers in the last ${since}. Add :private to a model name to ask only nodes whose enclave this router verified.`];
  }
  return [
    `sealed answers${task ? ` of ${task}` : ''}, last ${since} · what this router verified before it encrypted each prompt`,
    ...rows.map((t) => `${new Date(t.at).toISOString().slice(0, 16).replace('T', ' ')}  ${t.model.slice(0, 22).padEnd(23)}${t.providerName.slice(0, 20).padEnd(21)}${(t.enclave?.kind ?? 'enclave').padEnd(23)}image ${(t.enclave?.image ?? '').slice(0, 16)}…  ${t.enclave?.verdict ?? ''}`),
  ];
}

/** The line orrery sealed ends with, for the whole router: how many of the sealed answers in the window came from jobs
 * kept private, by job, most first. Empty when none did. */
export function privateJobsSealedLine(rows: Pick<LoggedTrip, 'task'>[], priv: Set<string>): string {
  const by = new Map<string, number>();
  for (const t of rows) if (t.task && priv.has(t.task)) by.set(t.task, (by.get(t.task) ?? 0) + 1);
  if (!by.size) return '';
  const n = [...by.values()].reduce((a, b) => a + b, 0);
  const groups = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown = `${groups.slice(0, 4).map(([k, c]) => `${k} (${c})`).join(', ')}${groups.length > 4 ? `, and ${groups.length - 4} more` : ''}`;
  const lead = n === rows.length ? (n === 1 ? 'The one answer came' : `All ${n} came`) : `${n} of these ${rows.length} came`;
  return `${lead} from ${by.size === 1 ? 'a private job' : `${by.size} private jobs`}, where an answer no verified enclave can give is refused: ${shown}`;
}

/** The line orrery sealed --task ends with: whether every answer of the job went sealed to an enclave this router
 * verified, and for the ones that did not, which model at which node answered them, most first. Empty when the job has
 * no answers in the window. A job kept private says so at the end. */
export function jobSealedLine(trips: Pick<LoggedTrip, 'at' | 'sealed' | 'model' | 'providerName' | 'enclave'>[], task: string, sinceMs: number, now = Date.now(), priv = false, privateAt?: number, images?: unknown): string {
  const line = jobSealedPrivate(trips, task, sinceMs, now, priv, privateAt);
  return line ? `${line}${pinnedSealedPart(trips, pinnedImages({ private: priv, images }), sinceMs, now)}` : line;
}

/** For a job pinned to enclave images: whether its sealed answers in the window came from an enclave that booted one
 * of them, by the first characters of the image a sealed answer's receipt keeps, and for the ones that did not, which
 * images they came from. Empty for a job not pinned. */
export function pinnedSealedPart(trips: Pick<LoggedTrip, 'at' | 'sealed' | 'enclave'>[], images: string[], sinceMs: number, now = Date.now()): string {
  if (!images.length) return '';
  const pin = `${pinnedCell({ private: true, images })}`, that = images.length === 1 ? 'that image' : 'one of those images';
  const sealed = trips.filter((t) => now - t.at <= sinceMs && t.sealed);
  if (!sealed.length) return `; ${pin}, but none of its answers in the window went sealed`;
  const off = sealed.filter((t) => !bootedPinned(t.enclave?.image ?? '', images));
  if (!off.length) return sealed.length === 1 ? `; ${pin}, and its one sealed answer came from an enclave that booted ${that}` : `; ${pin}, and all ${sealed.length} of its sealed answers came from an enclave that booted ${that}`;
  const by = new Map<string, number>();
  for (const t of off) { const img = (t.enclave?.image ?? '').toLowerCase(); const k = /^[0-9a-f]{16,}$/.test(img) ? `${img.slice(0, 8)}\u2026${img.slice(-4)}` : 'an enclave that named no image'; by.set(k, (by.get(k) ?? 0) + 1); }
  const groups = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown = `${groups.slice(0, 4).map(([k, n]) => `${k} (${n})`).join(', ')}${groups.length > 4 ? `, and ${groups.length - 4} more` : ''}`;
  return `; ${pin}, and ${sealed.length - off.length} of its ${sealed.length} sealed answers came from an enclave that booted ${that}; the other${off.length === 1 ? '' : ` ${off.length}`} from ${shown}`;
}

function jobSealedPrivate(trips: Pick<LoggedTrip, 'at' | 'sealed' | 'model' | 'providerName'>[], task: string, sinceMs: number, now: number, priv: boolean, privateAt?: number): string {
  const line = jobSealedSaid(trips, task, sinceMs, now);
  // A private job whose answers not sealed all came before it was made private: say when it was, and that none since was.
  if (line && priv && privateAt !== undefined && Number.isFinite(privateAt)) {
    const inWindow = trips.filter((t) => now - t.at <= sinceMs);
    const before = inWindow.filter((t) => !t.sealed && t.at < privateAt).length, after = inWindow.filter((t) => !t.sealed && t.at >= privateAt).length;
    if (before && !after) {
      const when = `${new Date(privateAt).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
      const which = inWindow.length === 1 ? 'it' : before === 1 ? 'that one' : `those ${before}`;
      return `${line}; ${which} came before the job was made private at ${when}${inWindow.length > before ? ', and every answer since went sealed' : ''}`;
    }
  }
  return line && priv ? `${line}; the job is private, so an answer no verified enclave can give is refused` : line;
}

function jobSealedSaid(trips: Pick<LoggedTrip, 'at' | 'sealed' | 'model' | 'providerName'>[], task: string, sinceMs: number, now: number): string {
  const inWindow = trips.filter((t) => now - t.at <= sinceMs);
  const n = inWindow.length;
  if (!n) return '';
  const sealed = inWindow.filter((t) => t.sealed).length;
  if (sealed === n) return n === 1 ? `the one answer of ${task} went sealed to an enclave this router verified` : `all ${n} answers of ${task} went sealed to an enclave this router verified`;
  const by = new Map<string, number>();
  for (const t of inWindow) if (!t.sealed) by.set(`${t.model} at ${t.providerName}`, (by.get(`${t.model} at ${t.providerName}`) ?? 0) + 1);
  const groups = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown = `${groups.slice(0, 4).map(([k, c]) => `${k} (${c})`).join(', ')}${groups.length > 4 ? `, and ${groups.length - 4} more` : ''}`;
  if (n === 1) return `the one answer of ${task} was not sealed to an enclave: ${shown}`;
  return `${sealed} of the ${n} answers of ${task} went sealed to an enclave this router verified; not sealed: ${shown}`;
}

/** What the sealed tool of orrery mcp says, from the rows the router serves at /orrery/sealed: the lines orrery sealed
 * prints, how many were left out when the router served only the latest, and for a job with none, how an MCP client keeps
 * one private. */
export function sealedToolText(j: { answers: number; rows: { at: number; model: string; node: string; enclave: Enclave | null }[]; line?: string; privateJobs?: { answers: number; jobs: number; line: string } }, since: string, task?: string): string {
  const closing = task && typeof j.line === 'string' && j.line ? `\n${j.line}` : !task && typeof j.privateJobs?.line === 'string' && j.privateJobs.line ? `\n${j.privateJobs.line}` : '';
  if (!j.rows.length) {
    return task
      ? `No sealed answers for ${task} in the last ${since}. Ask its models with :private, or give the agent tool private: true, to keep a job on nodes whose enclave this router verified.${closing}`
      : sealedReport([], since).join('\n');
  }
  const lines = sealedReport(j.rows.map((r) => ({ at: r.at, model: r.model, providerName: r.node, enclave: r.enclave ?? undefined })), since, task);
  if (j.rows.length < j.answers) lines.push(`the latest ${j.rows.length} of ${j.answers}; ${CLI} sealed${task ? ` --task ${task}` : ''} --since ${since} lists them all`);
  return lines.join('\n') + closing;
}

/** How the answers in the window traveled, from the router's log: of those it logged the way of (routers from this
 * version), how many went sealed to an enclave, to the node's own key, or plain; how many carried the payment inside
 * the seal; how many left through your proxy or a peer's relay, went to a node on this network, or straight from here;
 * and how many had client IDs dropped. */
export function traveled(trips: LoggedTrip[], sinceMs: number, now = Date.now()) {
  const inWindow = trips.filter((t) => now - t.at <= sinceMs);
  const known = inWindow.filter((t) => t.seal);
  const count = (f: (t: LoggedTrip) => boolean) => known.filter(f).length;
  return {
    answers: inWindow.length, known: known.length,
    enclave: count((t) => t.seal === 'enclave'), wire: count((t) => t.seal === 'wire'), plain: count((t) => t.seal === 'plain'),
    inside: count((t) => !!t.inside), away: count((t) => t.path === 'proxy' || t.path === 'relay'), lan: count((t) => t.path === 'lan'), direct: count((t) => t.path === 'direct'),
    withheld: count((t) => !!t.withheld?.length),
  };
}

/** The line under a spend total, or nothing when no answer in the window has its way logged:
 *   How these 41 answers traveled: 38 sealed (3 to an enclave, 35 to the node’s own key), 37 with the payment inside the
 *   seal, 3 plain JSON inside TLS · 40 through your proxy or a peer’s relay, 1 straight from this computer · client IDs
 *   dropped from 2 · the log holds token counts and prices, never a prompt or an answer. */
export function traveledLine(t: ReturnType<typeof traveled>): string {
  if (!t.known) return '';
  const s = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const sealed = t.enclave + t.wire;
  const how = [
    sealed ? `${sealed} sealed (${[t.enclave ? `${t.enclave} to an enclave` : '', t.wire ? `${t.wire} to the node’s own key` : ''].filter(Boolean).join(', ')})` : '',
    t.inside ? `${t.inside} with the payment inside the seal` : '',
    t.plain ? `${t.plain} plain JSON inside TLS` : '',
  ].filter(Boolean).join(', ');
  const way = [
    t.away ? `${t.away} through your proxy or a peer’s relay` : '',
    t.lan ? `${t.lan} to nodes on this network` : '',
    t.direct ? `${t.direct} straight from this computer` : '',
  ].filter(Boolean).join(', ');
  const which = t.known === t.answers ? `these ${s(t.known, 'answer', 'answers')}` : `${t.known} of these ${t.answers} answers (the rest were logged before routers kept this)`;
  return `How ${which} traveled: ${how} · ${way} · ${t.withheld ? `client IDs dropped from ${t.withheld}` : 'none carried client IDs'} · the log holds token counts and prices, never a prompt or an answer.`;
}
