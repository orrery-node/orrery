// `orrery provider earnings --by sealed`: what this node billed for requests that came sealed to its enclave key, beside
// the rest, from its own log of answers. A node logs `sealed` on each answer it served from a request sealed to the key
// its hardware report names; an answer it logged before it began doing so says neither, and is counted on its own row
// rather than as not sealed. The time it began is kept in its folder the first time it starts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TICKER } from '../brand.ts';
import { usd } from '../pricing.ts';
import { heldSaved } from '../spend.ts';
import type { LoggedTrip, SpendRow } from '../spend.ts';

export const SEALING_SINCE_FILE = 'sealing-since';
export const SEALED_ROW = 'sealed to the enclave';
export const PLAIN_ROW = 'not sealed';
export const UNRECORDED_ROW = 'logged before';

/** Keeps the time this node began logging whether each answer came sealed, once: a later start leaves it as it was. */
export function markSealingSince(dir: string, now = Date.now()): void {
  try {
    const p = join(dir, SEALING_SINCE_FILE);
    if (existsSync(p)) return;
    mkdirSync(dir, { recursive: true });
    writeFileSync(p, `${now}\n`);
  } catch {
    // The mark only lets earnings tell old answers from plain ones; a node serves without it.
  }
}

/** When this node began logging sealing, or null when it has not started since it learned to. */
export function sealingSince(dir: string): number | null {
  try {
    const n = Number(readFileSync(join(dir, SEALING_SINCE_FILE), 'utf8').trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

const unitsOf = (cost: string) => {
  const [w, f = ''] = cost.split('.');
  return BigInt(w) * 1_000_000n + BigInt((f + '000000').slice(0, 6));
};

const row = (key: string): SpendRow => ({ key, answers: 0, inputTokens: 0, outputTokens: 0, units: 0n, cacheKept: 0 });

/** The answers in the window in three rows, in this order and only those with answers: sealed to the enclave, not
 * sealed, and logged before the node recorded it. */
export function sealedRows(trips: LoggedTrip[], sinceMs: number, recordedFrom: number | null, now = Date.now()): { rows: SpendRow[]; total: SpendRow } {
  const by = new Map([SEALED_ROW, PLAIN_ROW, UNRECORDED_ROW].map((k) => [k, row(k)]));
  const total = row('total');
  for (const t of trips) {
    if (now - t.at > sinceMs) continue;
    const key = t.sealed ? SEALED_ROW : recordedFrom !== null && t.at >= recordedFrom ? PLAIN_ROW : UNRECORDED_ROW;
    for (const x of [by.get(key)!, total]) {
      x.answers += 1;
      x.inputTokens += t.inputTokens;
      x.outputTokens += t.outputTokens;
      x.units += unitsOf(t.cost);
      if (t.cacheKept) x.cacheKept += 1;
    }
  }
  return { rows: [...by.values()].filter((r) => r.answers > 0), total };
}

const answers = (n: number) => `${n.toLocaleString('en-US')} answer${n === 1 ? '' : 's'}`;

export type SealedHeld = { answers: number; units: bigint; offs: number[] };

/** Of the answers in the window that came sealed to this node's enclave key, those that went at its $OREY holder price,
 * and what that came to under its list prices, from the same log. */
export function sealedHeld(trips: LoggedTrip[], sinceMs: number, now = Date.now()): SealedHeld {
  return heldSaved(trips.filter((t) => t.sealed), sinceMs, now);
}

/** The line under the sealed one when some sealed answers went at the holder price; nothing when none did. */
export function sealedHeldLine(held: SealedHeld, sealedAnswers: number): string | null {
  if (!held.answers || !sealedAnswers) return null;
  const pct = (bp: number) => `${bp / 100}%`;
  const at = held.offs.length > 1 ? ` at ${pct(held.offs[0])} to ${pct(held.offs[held.offs.length - 1])} off` : held.offs.length ? ` at ${pct(held.offs[0])} off` : '';
  const which = held.answers >= sealedAnswers
    ? sealedAnswers === 1 ? 'that sealed answer' : `all ${sealedAnswers.toLocaleString('en-US')} sealed answers`
    : `${held.answers.toLocaleString('en-US')} of those ${sealedAnswers.toLocaleString('en-US')} sealed answers`;
  const to = held.answers === 1 ? `a $${TICKER} holder` : `$${TICKER} holders`;
  return `${which} went to ${to}${at}, $${usd(held.units)} under your list prices: a sealed prompt gets the same holder price as a plain one`;
}

/** The line under the node console's table of the last hours on a node in an enclave: what came sealed to its enclave
 * key and what share of the billing that was, as provider earnings --by sealed says it first. Null with nothing served. */
export function sealedEarnedLine(o: { name: string; since: string; trips: LoggedTrip[]; sinceMs: number; recordedFrom: number | null; now?: number }): string | null {
  const { rows, total } = sealedRows(o.trips, o.sinceMs, o.recordedFrom, o.now);
  return total.answers ? sealedEarnedLines({ name: o.name, since: o.since, inEnclave: true, rows, total, recordedFrom: o.recordedFrom })[0] : null;
}

/** What the rows mean for this node, in a sentence or two under them. */
export function sealedEarnedLines(o: { name: string; since: string; inEnclave: boolean; rows: SpendRow[]; total: SpendRow; recordedFrom: number | null; held?: SealedHeld }): string[] {
  const lines: string[] = [];
  const sealed = o.rows.find((r) => r.key === SEALED_ROW);
  const unrecorded = o.rows.find((r) => r.key === UNRECORDED_ROW);
  if (!o.inEnclave) {
    lines.push(`"${o.name}" does not run in an enclave (no tee in its provider.json), so no request comes sealed to one: routers send a :private request only to a node whose enclave they verified`);
  } else if (sealed) {
    const share = o.total.units > 0n ? Number((sealed.units * 1000n) / o.total.units) / 10 : Math.round((sealed.answers * 1000) / o.total.answers) / 10;
    lines.push(`${sealed.answers.toLocaleString('en-US')} of the ${answers(o.total.answers)} in the last ${o.since} came sealed to this node's enclave key: $${usd(sealed.units)} of $${usd(o.total.units)} billed (${share}%), prompts only the enclave could read`);
    const heldLine = o.held ? sealedHeldLine(o.held, sealed.answers) : null;
    if (heldLine) lines.push(heldLine);
  } else {
    lines.push(`none of the ${answers(o.total.answers)} in the last ${o.since} came sealed to this node's enclave key; a router seals a request only to an enclave whose hardware report it verified`);
  }
  if (unrecorded) {
    lines.push(o.recordedFrom === null
      ? `the node has not started since it began logging sealing: once it does, each answer says whether it came sealed (${answers(unrecorded.answers)} so far say neither)`
      : `${answers(unrecorded.answers)} ${unrecorded.answers === 1 ? 'was' : 'were'} logged before the node began logging sealing, ${new Date(o.recordedFrom).toISOString().slice(0, 16).replace('T', ' ')} UTC, and ${unrecorded.answers === 1 ? 'says' : 'say'} neither`);
  }
  return lines;
}
