// A file longer than one question holds: the parts of it closest to the question go along, picked out of the whole file on
// the computer of whoever asks, and picked again for every question after it. Plain word counting (BM25), so there is no
// model to load and nothing to send anywhere for it.
// The site's page and the orrery command pick alike: web/src/lib/closest.ts and node/src/closest.ts are one text.

export const LEFT_OUT = '[\u2026]';
export const size = (s: string): number => new TextEncoder().encode(JSON.stringify(s)).length - 2;

const COMMON = new Set('a an and any are as at be but by can could did do does for from get has have he her here his how i if in into is it its may me my not of on or our out over she should so some that the their them then there these they this to under up us was we what when where which who whom whose why will with would you your file text document about much many all own say says tell got find found show please explain anything something everything'.split(' '));
/** Every part of one contract has these. In a folder they tell one paper from another. */
export const PAPER = new Set(['contract', 'lease', 'agreement']);
/** Words a paper uses for what a person asks about. Any one of them in a question looks for the others too, and for the ones
 * after the > as well, which stand in too many questions to look for the rest themselves. */
const KIN = [
  'cost money pay payment fee fees charge charges price amount deposit penalty interest expense $',
  'worry risk careful watch fee penalty charge liable liability waive forfeit terminate default breach automatically nonrefundable',
  'leave early quit break exit move moving cancel cancellation end ends terminate termination notice expire expiration resign',
  'raise increase higher adjust adjustment escalation',
  'renew renews renewal renewed extend extension automatically expiration > continue continues unless goes cancel end ends notice',
  'fix repair repairs broken break broke maintenance maintain damage damages wear',
  'pet pets dog cat animal animals',
  'sublet sublease assign assignment roommate guest guests occupant occupants',
  'enter entry visit access inspect inspection',
  'late overdue delay grace arrears',
  'refund return deposit deduct deduction',
  'fired dismissal dismiss termination cause severance notice',
  'vacation holiday leave absence sick',
  'secret confidential confidentiality disclose disclosure',
  'compete competition noncompete solicit restrict restriction',
  'sue court dispute arbitration law jurisdiction',
  'doctor doctors medical medicine clinic hospital patient diagnosis blood lab laboratory > test tests result results range',
  'invoice invoices bill bills owe owed owing unpaid > due total balance payable',
  'insurance insured insurer coverage claim claims deductible premium > policy covered',
  'tax taxes taxable withholding > income return deductible',
  'landlord tenant rent rented apartment flat > lease premises',
  'employer salary wage wages hired hiring > employment employee position offer',
  'flight flights hotel trip travel booking itinerary > reservation departure arrival',
  'warranty guarantee guaranteed defect defective > repair replace',
  'buy bought purchase purchased receipt > order paid price total',
];

/** What somebody says in two words and a contract in one. */
const SAID: [RegExp, string][] = [[/\b(?:get|gets|getting|got|way|opt|back|move|moving|moved) out\b|\b(?:say|says|saying|said) no\b/gi, 'cancel']];
const plainly = (question: string): string => SAID.reduce((q, [said, is]) => q.replace(said, (m) => `${m} ${is}`), question);

const stem = (w: string): string => (w.length > 4 ? w.replace(/(?:ations?|ments?|ings?|ies|ed|es|s|ly|e|y)$/, '') : w).slice(0, 7);
const GROUPS = KIN.map((g) => { const [asked, also] = g.split(' > ').map((x) => x.split(' ')); return { asked: new Set(asked.map(stem)), all: [...asked, ...(also ?? [])] }; });
/** The words of a text as they are compared. Writing without spaces, and Korean with its endings, goes by pairs of letters. */
export function terms(text: string, folder = false): string[] {
  const out: string[] = [];
  for (const w of text.toLowerCase().match(/[\p{L}\p{N}]+|[$\u20ac\u00a3\u20a9]/gu) ?? []) {
    if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/.test(w)) for (let i = 0; i < Math.max(1, w.length - 1); i++) out.push(w.slice(i, i + 2));
    else if (!COMMON.has(w) && (folder || !PAPER.has(w))) out.push(stem(w));
  }
  return out;
}

/** Cut where a paragraph or a clause begins, each long enough to say something on its own. */
export function pieces(text: string): string[] {
  const out: string[] = [];
  let now = '';
  const put = () => { if (now.trim()) out.push(now.trim()); now = ''; };
  for (const line of text.split('\n')) {
    const begins = !line.trim() || /^\s*(?:\d+(?:\.\d+)*[.)]?\s|\([a-z0-9]{1,4}\)\s|[A-Z][.)]\s|\u00a7|(?:article|section|clause|schedule|exhibit)\b|\uc81c\s*\d+\s*\uc870)/i.test(line);
    if ((begins && now.length > 240) || now.length > 900) put();
    // A paragraph on a single line can still be long: it is cut after a sentence.
    for (const s of line.length > 900 ? line.match(/[\s\S]{1,700}(?:[.;!?\u3002](?=\s|$)|$)|[\s\S]{1,700}/g)! : [line]) {
      if (now.length + s.length > 1_200) put();
      now += `${s}\n`;
    }
  }
  put();
  return out;
}

/** What a question looks for, and how much each word counts: its own in full, and the words a contract has for the same by half. */
function wanted(question: string): Map<string, number> {
  question = plainly(question);
  const asked = [...question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []].map(stem), want = new Map<string, number>();
  for (const g of GROUPS) if (asked.some((w) => g.asked.has(w))) for (const w of g.all) for (const t of terms(w)) want.set(t, 0.5);
  for (const t of terms(question)) want.set(t, 1);
  return want;
}

/** The same one by one: each word of the question with the ones that can stand for it, of which only the best counts. In a folder
 * a bank statement has every word there is for money, and would be the closest to any question that has one of them. */
export function meant(question: string): Map<string, number>[] {
  const out = new Map<string, Map<string, number>>();
  for (const w of plainly(question).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) for (const own of terms(w, true)) {
    const mine = out.get(own) ?? new Map<string, number>();
    for (const g of GROUPS) if (g.asked.has(stem(w))) for (const x of g.all) for (const t of terms(x, true)) if (t !== own) mine.set(t, 0.5);
    out.set(own, mine.set(own, 1));
  }
  return [...out.values()];
}

/** As much of the text as fits in so many bytes, the parts closest to the question first, in the order they stand in. */
export function closest(text: string, question: string, bytes: number): string {
  const all = pieces(text), counts = all.map((p) => { const c = new Map<string, number>(); let n = 0; for (const t of terms(p)) { c.set(t, (c.get(t) ?? 0) + 1); n++; } return { c, n }; });
  const mean = counts.reduce((n, x) => n + x.n, 0) / (all.length || 1) || 1, want = wanted(question);
  const score = all.map(() => 0);
  for (const [t, weight] of want) {
    const having = counts.filter((x) => x.c.has(t)).length, rare = Math.log(1 + (all.length - having + 0.5) / (having + 0.5));
    counts.forEach(({ c, n }, i) => { const f = c.get(t) ?? 0; score[i] += (weight * rare * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * n) / mean)); });
  }
  // What a clause means can hang on the one before it, so the parts beside a good one count for a little.
  const near = score.map((s, i) => s + 0.25 * Math.max(score[i - 1] ?? 0, score[i + 1] ?? 0));
  // The beginning says who and what it is about. With nothing left to go by, the rest is taken evenly from all over.
  const spread = (i: number) => { let r = 0; for (let b = 1, x = i; b < all.length; b *= 2, x >>= 1) r = r * 2 + (x & 1); return r; };
  const order = all.map((_, i) => i).sort((a, b) => Number(b === 0) - Number(a === 0) || near[b] - near[a] || spread(a) - spread(b) || a - b);
  const taken = new Set<number>(), gap = size(`\n${LEFT_OUT}\n`);
  let left = bytes - gap;
  for (const i of order) { const n = size(all[i]) + gap; if (n <= left) { taken.add(i); left -= n; } }
  let out = '', before = -1;
  for (const i of [...taken].sort((a, b) => a - b)) { out += `${i === before + 1 ? (out ? '\n' : '') : `${out ? '\n' : ''}${LEFT_OUT}\n`}${all[i]}`; before = i; }
  return before === all.length - 1 ? out : `${out}\n${LEFT_OUT}`;
}

/** "1,633 words", or characters for writing that puts no spaces between words. With `part`, "2,012 of 8,204 words". */
export function lengthOf(text: string, part = text): string {
  const count = (s: string, chars: boolean) => (chars ? [...s].length : s.split(/\s+/).filter(Boolean).length), chars = count(text, true) > count(text, false) * 20;
  const n = count(text, chars), some = count(part, chars), said = (x: number) => x.toLocaleString('en-US');
  return `${some < n ? `${said(some)} of ` : ''}${said(n)} ${chars ? 'character' : 'word'}${n === 1 ? '' : 's'}`;
}
