// orrery sealed --verify: every signed hardware report the sealed answers in a window were sealed under, checked again on
// this machine from the file the router kept, as orrery enclave verify --kept checks one, with how many of the answers
// each one covers. An answer whose line in the log names no report was sealed before the router kept them, and is
// counted on its own line rather than as one that failed.
import type { LoggedTrip } from '../spend.ts';
import type { Check } from '../tee/snp.ts';
import { isReportSha, type KeptReport, type KeptVerdict } from './reports.ts';

export type SealedAuditRow = { sha256: string; answers: number; lastAt: number; node: string; kind: string; image: string; kept: boolean; ok: boolean; dev: boolean; reason: string; checks: Check[] };
export type SealedAudit = { answers: number; reports: SealedAuditRow[]; noReport: number };

export const NOT_KEPT = 'no file for it in the router’s reports folder: removed by orrery forget, or the router ran with --keep none and kept it in memory only';
export const UNREADABLE = 'its file in the router’s reports folder is not a report the router kept';

/** The sealed answers grouped by the report each names, most answers first, each report checked once: `read` gives the
 * kept file by its sha256 (null when there is none, 'unreadable' when it is not one), `verify` runs every check on it. */
export function auditSealed(rows: Pick<LoggedTrip, 'at' | 'providerName' | 'enclave'>[], read: (sha: string) => KeptReport | 'unreadable' | null, verify: (k: KeptReport, sha: string) => KeptVerdict): SealedAudit {
  const by = new Map<string, Pick<LoggedTrip, 'at' | 'providerName' | 'enclave'>[]>();
  let noReport = 0;
  for (const t of rows) {
    const sha = t.enclave?.report;
    if (!isReportSha(sha)) {
      noReport++;
      continue;
    }
    const group = by.get(sha);
    if (group) group.push(t);
    else by.set(sha, [t]);
  }
  const reports = [...by].map(([sha, ts]): SealedAuditRow => {
    const last = ts.reduce((a, b) => (b.at > a.at ? b : a));
    const seen = { sha256: sha, answers: ts.length, lastAt: last.at, node: last.providerName, kind: last.enclave?.kind ?? 'enclave', image: last.enclave?.image ?? '' };
    const k = read(sha);
    if (k === null) return { ...seen, kept: false, ok: false, dev: false, reason: NOT_KEPT, checks: [] };
    if (k === 'unreadable') return { ...seen, kept: true, ok: false, dev: false, reason: UNREADABLE, checks: [] };
    const v = verify(k, sha);
    return { ...seen, node: k.node || seen.node, kind: k.kind, image: k.image, kept: true, ok: v.ok, dev: v.dev, reason: v.reason, checks: v.checks };
  });
  reports.sort((a, b) => b.answers - a.answers || b.lastAt - a.lastAt || a.sha256.localeCompare(b.sha256));
  return { answers: rows.length, reports, noReport };
}

const answersN = (n: number) => `${n.toLocaleString('en-US')} answer${n === 1 ? '' : 's'}`;
const shortImage = (image: string) => (image.length >= 16 ? `${image.slice(0, 8)}…${image.slice(-4)}` : image || 'no image');
const HARDWARE = new Set(['AMD SEV-SNP', 'Intel TDX']);

/** What orrery sealed --verify prints: a header, a line for each report with what it covers and how it checks out now,
 * a line for answers that name none, and a closing line on how many answers rest on a report that still checks out. */
export function sealedAuditLines(a: SealedAudit, since: string, task?: string): string[] {
  if (!a.answers) return [`No sealed answers${task ? ` for ${task}` : ''} in the last ${since}, so there is no report to check.`];
  const n = a.reports.length;
  const lines = [n
    ? `sealed answers${task ? ` of ${task}` : ''}, last ${since} · the ${n === 1 ? 'hardware report' : `${n} hardware reports`} they were sealed under, each checked again on this machine from the file the router kept`
    : `sealed answers${task ? ` of ${task}` : ''}, last ${since} · none of them names a hardware report`];
  for (const r of a.reports) {
    lines.push(`${r.ok ? '✓' : '✗'} report ${r.sha256.slice(0, 12)}…  ${r.node.slice(0, 20).padEnd(21)}${r.kind.slice(0, 22).padEnd(23)}image ${shortImage(r.image).padEnd(14)}${answersN(r.answers).padStart(12)}  ${r.reason}`);
  }
  if (a.noReport) lines.push(`${answersN(a.noReport)} ${a.noReport === 1 ? 'names' : 'name'} no report: sealed before this router kept the reports it sealed under, so there is no file to check ${a.noReport === 1 ? 'it' : 'them'} against`);
  const bad = a.reports.filter((r) => !r.ok);
  const badAnswers = bad.reduce((s, r) => s + r.answers, 0);
  const goodAnswers = a.reports.reduce((s, r) => s + (r.ok ? r.answers : 0), 0);
  if (bad.length) {
    const why = [...new Set(bad.map((r) => r.reason))];
    const lead = badAnswers === a.answers ? (a.answers === 1 ? 'The one answer was' : `All ${answersN(a.answers)} were`) : `${badAnswers.toLocaleString('en-US')} of the ${answersN(a.answers)} ${badAnswers === 1 ? 'was' : 'were'}`;
    const more = why.length - 3;
    lines.push(`${lead} sealed under a report that does not check out on this machine: ${why.slice(0, 3).join('; ')}${more > 0 ? `; and ${more} more ${more === 1 ? 'reason' : 'reasons'}` : ''}`);
  } else if (n) {
    lines.push(a.noReport
      ? `${goodAnswers.toLocaleString('en-US')} of the ${answersN(a.answers)} ${goodAnswers === 1 ? 'was' : 'were'} sealed under a report that still checks out on this machine; the other ${a.noReport.toLocaleString('en-US')} name none`
      : a.answers === 1 ? 'The one answer was sealed under a report that still checks out on this machine' : `Every one of the ${answersN(a.answers)} was sealed under a report that still checks out on this machine`);
  }
  if (a.reports.some((r) => r.kept && !r.dev && HARDWARE.has(r.kind))) lines.push('Checked on this computer against the chip makers’ public roots; no router, node or attestation service was asked.');
  return lines;
}
