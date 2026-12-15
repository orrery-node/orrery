// orrery router --keep-days <n>: what a router writes about requests is deleted from this computer once it is older than
// n days: the log of answers it paid for, the requests no node answered, and the hardware reports it kept for sealed
// answers that no kept answer points to any more. It runs when the router starts and every hour after.
import { existsSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readTrips } from '../spend.ts';

const DAY_MS = 86_400_000;

/** --keep-days: a whole number of days from 1 to 3650, or undefined when it is not given. */
export function keepDaysFrom(v: string | undefined): number | undefined {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 3650) throw new Error(`--keep-days takes a whole number of days from 1 to 3650: answers, unanswered requests and hardware reports older than that are deleted from this computer (got ${v})`);
  return n;
}

/** Rewrites a log of one JSON line each, and the .1 it rolled over to, without the lines older than the cutoff. A line
 * whose time cannot be read stays. How many lines went. */
export function forgetLines(path: string, cutoff: number): number {
  let gone = 0;
  for (const p of [`${path}.1`, path]) {
    if (!existsSync(p)) continue;
    const lines = readFileSync(p, 'utf8').split('\n').filter((l) => l.trim());
    const kept = lines.filter((l) => {
      try {
        const at = (JSON.parse(l) as { at?: unknown }).at;
        return !(typeof at === 'number' && at < cutoff);
      } catch {
        return true;
      }
    });
    if (kept.length === lines.length) continue;
    gone += lines.length - kept.length;
    writeFileSync(`${p}.tmp`, kept.length ? `${kept.join('\n')}\n` : '');
    renameSync(`${p}.tmp`, p);
  }
  return gone;
}

/** Deletes the kept hardware reports that are older than the cutoff and that no kept answer names. How many went. */
export function forgetReports(dir: string, named: Set<string>, cutoff: number): number {
  if (!existsSync(dir)) return 0;
  let gone = 0;
  for (const f of readdirSync(dir)) {
    const sha = /^([0-9a-f]{64})\.json$/.exec(f)?.[1];
    if (!sha || named.has(sha)) continue;
    const path = join(dir, f);
    if (statSync(path).mtimeMs >= cutoff) continue;
    unlinkSync(path);
    gone += 1;
  }
  return gone;
}

export type Forgot = { answers: number; unanswered: number; reports: number };

/** Deletes from a router's home folder what is older than this many days. */
export function forgetOlder(routerDir: string, days: number, now = Date.now()): Forgot {
  const cutoff = now - days * DAY_MS;
  const trips = join(routerDir, 'trips.jsonl');
  const answers = forgetLines(trips, cutoff);
  const unanswered = forgetLines(join(routerDir, 'unanswered.jsonl'), cutoff);
  const named = new Set(readTrips(trips).map((t) => t.enclave?.report).filter((s): s is string => typeof s === 'string'));
  const reports = forgetReports(join(routerDir, 'reports'), named, cutoff);
  return { answers, unanswered, reports };
}

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/** Said when a router started with --keep-days starts. */
export const keepDaysLine = (days: number) => `keeping ${n(days, 'day')}: answers, unanswered requests and hardware reports older than that are deleted from this computer, now and every hour`;

/** Said when a pass deleted anything. */
export const forgotLine = (f: Forgot, days: number) => `deleted what was older than ${n(days, 'day')}: ${n(f.answers, 'answer')}, ${n(f.unanswered, 'unanswered request')}, ${n(f.reports, 'hardware report')}`;
