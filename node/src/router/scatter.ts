// One paper, and nobody who has all of it. The pieces of a job go to the computers of different owners: each piece to the
// owner who was sent the least of that job so far, and to none of them more than half of the pieces. This keeps the count,
// in memory and for an hour. It knows how many bytes went to whom, never what was in them.
import { randomBytes } from 'node:crypto';
import { placeOf } from '../place.ts';

/** On a request: the name of the job its piece belongs to, after a slash how many pieces the job has, and after another
 * which one this is. A piece that is asked about twice then goes back to where it was read already. */
export const SCATTER_HEADER = 'x-orrery-scatter';
export type Job = { name: string; pieces: number; which?: number };
/** The name of a job. It is random: whoever can guess it could ask how the job went. */
export const jobName = (): string => randomBytes(12).toString('base64url');
export const scatterHeader = (name: string, pieces: number, which: number): Record<string, string> => ({ [SCATTER_HEADER]: `${name}/${pieces}/${which}` });
export function readScatter(header: unknown): Job | null | 'unreadable' {
  if (header === undefined) return null;
  const m = /^([A-Za-z0-9_-]{8,64})\/([1-9]\d{0,5})(?:\/([1-9]\d{0,5}))?$/.exec(String(header));
  if (!m || Number(m[3] ?? 1) > Number(m[2])) return 'unreadable';
  return { name: m[1]!, pieces: Number(m[2]), ...(m[3] ? { which: Number(m[3]) } : {}) };
}

const KEPT_MS = 3_600_000, MOST_JOBS = 500;
/** No owner is asked who takes more than this many times what the cheapest one takes for the same model. */
export const TIMES = 3n;

/** The most pieces of a job one owner is sent: half of them. Of three that is two, because one of two owners has to. */
export const mostOf = (pieces: number): number => Math.max(1, Math.ceil(pieces / 2));

type Owner = { names: Set<string>; /** Each piece by its number, with the bytes of it. */ had: Map<number, number>; bytes: number };
export type Went = { owners: { names: string[]; pieces: number; share: number }[]; pieces: number };

/** Who can be asked at all: one node is as good as another here, and a price far above the others for the same model is
 * not. What one model costs beside another is for whoever named both of them. */
export function within<T extends { expected: bigint; offer: { id: string } }>(c: readonly T[]): T[] {
  const least = new Map<string, bigint>();
  for (const x of c) if (x.expected < (least.get(x.offer.id) ?? x.expected + 1n)) least.set(x.offer.id, x.expected);
  return c.filter((x) => x.expected <= least.get(x.offer.id)! * TIMES);
}

/** An owner is the wallet a node is listed under. Nodes that stand at one address on the internet are one owner too,
 * whatever their wallets are, and so are two that are reached through the same node and dialed in from one address. */
export function ownersOf(nodes: readonly { address: string; wallet: string; endpoint: string; /** place.ts */ from?: string }[]): Map<string, string> {
  // One without a mark could stand beside any other that is reached the same way, so then they all count as one.
  const bare = new Set(nodes.filter((n) => !n.from).map((n) => placeOf(n.endpoint))), place = (n: (typeof nodes)[number]): string => (bare.has(placeOf(n.endpoint)) ? placeOf(n.endpoint) : placeOf(n.endpoint, n.from));
  const head = new Map<string, string>(), top = (k: string): string => { let x = k; while (head.has(x) && head.get(x) !== x) x = head.get(x)!; return x; };
  for (const n of nodes) {
    const a = top(n.wallet), b = top(`at ${place(n)}`);
    if (a !== b) head.set(b, a);
  }
  return new Map(nodes.map((n) => [n.address, top(n.wallet)]));
}

export class Scattered {
  private jobs = new Map<string, { at: number; to: Map<string, Owner>; /** For pieces that came without a number. */ more: number }>();
  constructor(private now: () => number = Date.now) {}

  /** The same nodes, those first whose owner would have the least of this job with this piece in hand. Who has read it
   * already has no more of the job by reading it again. Among equals the order stays. */
  order<T>(job: Job, bytes: number, c: readonly T[], owner: (x: T) => string): T[] {
    const to = this.jobs.get(job.name)?.to;
    const after = (x: T): number => { const o = to?.get(owner(x)); return (o?.bytes ?? 0) + Math.max(0, bytes - (o?.had.get(job.which ?? 0) ?? 0)); };
    return c.map((x, i) => ({ x, i, n: after(x) })).sort((a, b) => a.n - b.n || a.i - b.i).map((e) => e.x);
  }

  /** Whether an owner may be sent this piece: one they have already, or one that leaves them with half of the job at most. */
  takes(job: Job, owner: string): boolean {
    const o = this.jobs.get(job.name)?.to.get(owner);
    return !o || o.had.has(job.which ?? 0) || o.had.size < mostOf(job.pieces);
  }

  /** A piece goes to a node now. It counts from here on, whether or not an answer comes: it may have been read. */
  sent(job: Job, o: { owner: string; name: string }, bytes: number): void {
    const now = this.now();
    for (const [k, j] of this.jobs) if (now - j.at > KEPT_MS) this.jobs.delete(k);
    const j = this.jobs.get(job.name) ?? { at: now, to: new Map<string, Owner>(), more: 0 };
    this.jobs.delete(job.name);
    if (this.jobs.size >= MOST_JOBS) this.jobs.delete(this.jobs.keys().next().value!);
    this.jobs.set(job.name, j);
    j.at = now;
    const e = j.to.get(o.owner) ?? { names: new Set<string>(), had: new Map<number, number>(), bytes: 0 };
    j.to.set(o.owner, e);
    e.names.add(o.name);
    const which = job.which ?? --j.more, before = e.had.get(which) ?? 0;
    e.had.set(which, Math.max(before, bytes));
    e.bytes += Math.max(0, bytes - before);
  }

  /** How a job went, the owner who was sent the most first. */
  went(job: string): Went | null {
    const j = this.jobs.get(job);
    if (!j) return null;
    // Of the job, not of everything that was sent: a piece two owners were sent is one piece.
    const all = [...j.to.values()], sizes = new Map<number, number>();
    for (const o of all) for (const [k, n] of o.had) sizes.set(k, Math.max(n, sizes.get(k) ?? 0));
    const bytes = [...sizes.values()].reduce((n, x) => n + x, 0);
    return { owners: all.sort((a, b) => b.bytes - a.bytes).map((o) => ({ names: [...o.names], pieces: o.had.size, share: Math.round((o.bytes / Math.max(1, bytes)) * 1000) / 1000 })), pieces: new Set(all.flatMap((o) => [...o.had.keys()])).size };
  }
}

const or = (l: readonly string[]): string => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} or ${l.at(-1)}`);
/** Why nothing is sent when one owner would get all of it, and what other owners serve. */
export function oneOwnerLine(models: readonly string[], names: readonly string[], dearer: number, elsewhere: readonly string[]): string {
  const one = [...new Set(names)], who = one.length === 1 ? `only ${one[0]} serves ${or(models)}` : `the ${one.length} nodes that serve ${or(models)} belong to one owner`;
  const next = elsewhere.length ? `Other owners serve ${or(elsewhere.slice(0, 4))}: name one of them beside it, as in ${models[0]},${elsewhere[0]}` : 'Nobody else serves a model for this right now';
  return `${who}${dearer ? ` at less than ${TIMES} times the lowest price` : ''}, who would get every piece of it, so nothing was sent. ${next}, or leave the scattering out`;
}

/** Beside the name of a node that was passed over for having enough of a job. */
export const HAD_HALF = 'was sent half of this job already';

/** For a person, once all pieces are out. */
export function scatteredLine(w: Went): string {
  const most = w.owners[0], n = w.owners.length;
  if (!most) return 'no piece was sent';
  const pc = Math.round(most.share * 100);
  return n === 1 ? `all of it went to ${most.names.join(' and ')}` : `to the computers of ${n} owners. The most any one of them was sent is ${pc}% of it: ${most.pieces} of ${w.pieces} pieces, to ${most.names.join(' and ')}`;
}
