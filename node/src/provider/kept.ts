// What a node keeps in its own folder, counted from the files, with every line looked through for the words of a
// request or an answer: the node writes models, token counts, prices, timings and payouts, never those.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CheckLine } from './check.ts';

const LOGS: [file: string, one: string, many: string][] = [
  ['served.jsonl', 'answer served', 'answers served'],
  ['payouts.jsonl', 'payout', 'payouts'],
  ['refused.jsonl', 'refusal', 'refusals'],
  ['days.jsonl', 'day of books', 'days of books'],
];

/** Key names that would carry the words of a request or an answer. The node writes none of them. */
const TEXT_KEY = /^(prompt|prompts|messages|message|content|input|instructions|system|answer|completion|choices|text|output)$/i;

function textKeys(v: unknown, at: string[] = []): string[] {
  if (Array.isArray(v)) return v.flatMap((x) => textKeys(x, at));
  if (!v || typeof v !== 'object') return [];
  return Object.entries(v).flatMap(([k, x]) => [...(TEXT_KEY.test(k) ? [[...at, k].join('.')] : []), ...textKeys(x, [...at, k])]);
}

const count = (x: number, one: string, many: string) => `${x.toLocaleString('en-US')} ${x === 1 ? one : many}`;

/** provider check's line on the node's own folder: how many answers, payouts, refusals and days of books it holds
 * (the rolled-over .1 logs included), and whether any line carries a prompt or an answer. Null when there is no folder. */
export function nodeKept(dir: string): CheckLine | null {
  if (!existsSync(dir)) return null;
  const found: string[] = [];
  let unread = 0;
  const parts = LOGS.map(([file, one, many]) => {
    let n = 0;
    for (const name of [`${file}.1`, file]) {
      const path = join(dir, name);
      if (!existsSync(path)) continue;
      readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
        if (!line.trim()) return;
        let row: unknown;
        try {
          row = JSON.parse(line);
        } catch {
          unread++;
          return;
        }
        n++;
        for (const key of textKeys(row)) found.push(`${name} line ${i + 1} has "${key}"`);
      });
    }
    return count(n, one, many);
  });
  if (found.length) {
    const more = found.length > 3 ? ` and ${found.length - 3} more` : '';
    return { ok: false, what: 'kept here', detail: `${dir}: ${found.slice(0, 3).join('; ')}${more}. The node never writes a prompt or an answer, so something else put this there; look at it before you copy or share the folder` };
  }
  const skipped = unread ? ` · ${count(unread, 'line', 'lines')} not JSON, not counted` : '';
  return { ok: null, what: 'kept here', detail: `${dir}: ${parts.join(', ')}${skipped} · models, token counts, prices, timings and payouts, never a prompt or an answer (every line read)` };
}

/** The same line in `orrery provider status`, under the last answer, with a ✗ when a line carries a prompt or an answer. */
export function keptStatusLine(kept: CheckLine | null): string | null {
  return kept ? `  kept here             ${kept.ok === false ? '\u2717 ' : ''}${kept.detail}` : null;
}

/** What `orrery provider status --json` says of the folder: clean or not, and the answers it holds. */
export function keptJson(kept: CheckLine | null): { clean: boolean; answers: number | null; detail: string } | null {
  if (!kept) return null;
  const m = /: ([\d,]+) answers? served,/.exec(kept.detail);
  return { clean: kept.ok !== false, answers: m ? Number(m[1].replace(/,/g, '')) : null, detail: kept.detail };
}
