// The lines of a contract people tend to read too late, found on the computer of whoever has it, before anything is
// asked. It goes by the words such clauses are written with, so it needs no AI and sends nothing. It judges nothing
// either: it says where to look, and it can miss a clause that is put in some other way. English contracts only.

export type Clause = { /** What kind of line it is. */ k: string; /** The number the contract gives it, such as 4.3. */ at: string; say: string };

const IF = String.raw`\b(?:if|unless|should|in the event|upon|in case|where)\b`;
/** What to look for, in the order it is shown. A line is shown once, under the first kind it is. */
export const KINDS: { k: string; v: string; re: RegExp; /** The line has to be about this too. */ and?: RegExp }[] = [
  { k: 'It goes on by itself', v: 'It renews unless you say no in time, and the day to say so is often weeks before the end.', re: /\bautomatic(?:ally)?\s+(?:be\s+)?(?:renew|extend)\w*|\bauto-?renew\w*|\b(?:renews?|renewed|extends?|extended)\s+(?:automatically|for\s+(?:another|successive|an?\s+(?:further|additional|successive|equal))|each\s|every\s)|\bsuccessive\s+(?:\S+\s+){0,2}(?:terms?|periods?)\b/i },
  { k: 'Money to give back', v: 'A signing payment, a course or a discount you keep only if you stay long enough.', re: /\b(?:repa(?:y|ys|id|yment)|reimburses?|pays? back|refunds?|claw(?:s|ed)?[- ]?back|recoup\w*)\b/i, and: new RegExp(IF, 'i') },
  { k: 'Money you lose', v: 'A deposit, a fee or days of leave that are gone under some condition.', re: /\b(?:forfeit\w*|non-?refundable|not\s+(?:be\s+)?refund(?:ed|able)|no\s+refunds?|laps(?:e|es)\b)/i },
  { k: 'A fee or a penalty', v: 'What being late, leaving early or using too much costs.', re: /\bpenalt(?:y|ies)\b|\bliquidated\s+damages\b|\b(?:late|early|termination|cancellation|cleaning|administration|overage)\s+(?:payment\s+)?(?:fees?|charges?)\b|\bsurcharges?\b|\binterest\s+(?:at|of)\b[^.]{0,40}(?:%|percent)/i },
  { k: 'What they decide alone', v: 'A price, a plan or a bonus the other side can change, or end, without asking you.', re: /\b(?:sole|absolute)\s+discretion\b|\breserves?\s+the\s+right\b|\bmay\s+(?:at\s+any\s+time\s+)?(?:change|modify|amend|revise|increase|adjust|replace|suspend|withdraw)\b|\bdecided\s+by\s+[^.]{0,40}\balone\b|\bwithout\s+(?:prior\s+|further\s+)?notice\b/i },
  { k: 'What it takes to leave', v: 'How long before, and in what form, you have to say that you are going.', re: /\b(?:days?|weeks?|months?)(?:['\u2019]s?)?\s+(?:(?:prior|written|advance)\s+)*notice\b|\bnotice\s+of\s+(?:termination|cancellation|non-?renewal)\b|\bminimum\s+term\b|\b(?:cancel\w*|terminat\w*)\b[^.]{0,60}\b(?:in\s+writing|before)\b/i },
  { k: 'What you may not do later', v: 'Clients, colleagues or a whole line of work that are closed to you afterwards.', re: /\bnon-?(?:compet|solicit)\w*|\b(?:shall|will|may|must)\s+not\b[^.]{0,60}\b(?:compete|solicit|approach|entice|work\s+for|persuade)\b/i },
  { k: 'Who owns what you make', v: 'Work, ideas or pictures that become theirs, sometimes for good.', re: /\bworks?\s+made\s+for\s+hire\b|\bassigns?\b[^.]{0,90}\b(?:rights?|title|inventions?|intellectual\s+property)\b|\bbelongs?\s+to\s+the\s+(?:company|employer|client|customer)\b|\b(?:perpetual|irrevocable)\b/i },
  { k: 'Who pays when it goes wrong', v: 'Damage, repairs or somebody else\u2019s claim, and whether there is a limit.', re: /\bindemnif\w+|\bhold\s+harmless\b|\bjointly\s+and\s+severally\b|\bpersonal(?:ly)?\s+(?:liable|guarant\w+)|\bnot\s+(?:be\s+)?(?:liable|responsible)\b|\bliab(?:le|ility)\b[^.]{0,90}\b(?:exceed|limited|unlimited|any|all)\b|\bat\s+(?:the\s+)?(?:tenant|customer|client|employee|contractor|your|its|their)(?:['\u2019]s?)?\s+(?:own\s+|sole\s+)?(?:cost|expense)\b/i },
  { k: 'Where a fight would go', v: 'A court far away, or no court at all but an arbitrator.', re: /\barbitrat\w+|\bwaives?\b[^.]{0,60}\b(?:jury|class|rights?|claims?)\b|\bexclusive\s+jurisdiction\b|\b(?:before|in)\s+the\s+courts\b|\bcourts\s+of\b/i },
];

/** Shown of one kind, and in all. */
const EACH = 2, MOST = 10;
/** A sentence longer than this is shown from around the words that were looked for. */
const LONG = 260;

const PAPER = /\b(?:agreement|contract|lease|terms\s+(?:of|and)|offer\s+letter)\b/i;
/** Whether its first lines call it something to be signed, as a heading does. A story can have a tenant in it too. */
export const signed = (text: string): boolean => text.slice(0, 6_000).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 30).some((l) => l.length <= 90 && !/[.,;]$/.test(l) && PAPER.test(l));

/** Lines that stand on every page say nothing about a clause, and neither does a page's own number. */
export function withoutPages(text: string): string {
  const lines = text.split('\n'), often = new Map<string, number>(), bare = (l: string) => l.trim().replace(/\d+/g, '#');
  for (const l of lines) if (l.trim()) often.set(bare(l), (often.get(bare(l)) ?? 0) + 1);
  return lines.filter((l) => {
    const t = l.trim();
    return !t || !(/^(?:page\s*)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?$/i.test(t) || (often.get(bare(l))! > 2 && t.length > 5 && t.length < 90 && /^[\p{Lu}(\u00a9]/u.test(t) && !/[.,;:]$/.test(t)));
  }).join('\n');
}

/** The clauses, each with the number it stands under, their lines put back together. */
export function* pieces(text: string, between = ' '): Generator<{ at: string; text: string }> {
  let at = '', now = '', lines = 0;
  for (const raw of [...text.split('\n'), '']) {
    const line = raw.trim();
    // "4.3 If the", "7. Repairs" and "Section 2. Fees", and not a line that happens to start with "30 days".
    const m = /^(?:(?:section|clause|article)\s+(\d{1,2}(?:\.\d{1,2}){0,3})[.):]?|(\d{1,2}(?:\.\d{1,2}){1,3})[.):]?|(\d{1,2})[.):])\s+(?=\S)/i.exec(line), n = m && /["\u201c(A-Z]/.test(line[m[0].length]!) ? m : null;
    const heading = lines === 1 && now.length < 60 && !/[.,;:]$/.test(now) && /^["\u201c(]?[A-Z]/.test(line);
    if ((n || !line || heading) && now) { yield { at, text: now }; now = ''; lines = 0; }
    if (n) at = (n[1] ?? n[2] ?? n[3])!;
    if (line) { now += `${now ? between : ''}${n ? line.slice(n[0].length) : line}`; lines += 1; }
  }
}
/** Not cut after "No." or "Inc.", nor inside "4.3". */
export const sentences = (s: string): string[] => s.split(/(?<=[.;!?])(?<!\b(?:No|Inc|Ltd|Co|Mr|Ms|Mrs|Dr|St|Sec|Art|e\.g|i\.e)\.)\s+(?=["\u201c(]?[A-Z(])/);

function around(s: string, re: RegExp): string {
  if (s.length <= LONG) return s;
  const hit = re.exec(s)!, from = Math.max(0, Math.min(hit.index - 100, s.length - LONG)), a = from ? s.indexOf(' ', from) + 1 : 0, b = s.length > a + LONG ? s.lastIndexOf(' ', a + LONG) : s.length;
  return `${a ? '\u2026 ' : ''}${s.slice(a, b)}${b < s.length ? ' \u2026' : ''}`;
}

/** The lines worth reading twice, or none when the text is not a contract. */
export function clausesIn(text: string): Clause[] {
  if (!signed(text)) return [];
  const found: Clause[][] = KINDS.map(() => []);
  for (const c of pieces(text)) for (const s of sentences(c.text)) {
    // A heading says what the clause is about, and not what it does.
    if (s.split(/\s+/).length < 4 && !/^no\s/i.test(s)) continue;
    const i = KINDS.findIndex((k) => k.re.test(s) && (!k.and || k.and.test(s)));
    if (i >= 0 && found[i]!.length < EACH) found[i]!.push({ k: KINDS[i]!.k, at: c.at, say: around(s, KINDS[i]!.re) });
  }
  if (found.filter((f) => f.length).length < 2) return [];
  // With more than fit, every kind keeps its first before any has a second.
  const all = found.flat(), firsts = found.map((f) => f[0]).filter((c) => c !== undefined);
  const kept = all.length <= MOST ? new Set(all) : new Set([...firsts, ...found.flatMap((f) => f.slice(1))].slice(0, MOST));
  return all.filter((c) => kept.has(c));
}

/** Stands between what was changed in a contract (versions.ts) and the contract, in what the computer that answers reads. */
export const NOW = '\n\nThe contract as it is now:\n';
/** The same lines for the computer that answers, when only parts of a long contract go along. */
export const asText = (found: readonly Clause[]): string => (found.length ? `Lines picked out of all of it:\n${found.map((c) => `${c.at ? `${c.at} ` : ''}${c.say}`).join('\n')}\n\nThe parts closest to the question:\n` : '');
