// `orrery translate`: a whole paper into another language, from a terminal. Its parts go out side by side, each a sealed
// question of its own with the names left here, and every number, date and name is looked up again when it is back
// (translate.ts, which the page at orrerynode.com/translate reads too). This puts the parts together and writes them down.
import { asksInto, asWritten, isNumbered, LANGUAGES, lookedAt, paragraphsIn, partsOf, partText, readersOwn, saidIn, TRANSLATES, UNNUMBERED, type To } from './translate.ts';
import type { Hidden } from './veil.ts';

/** Asked first where a site pays, which picks any model otherwise: small ones leave sentences out. */
export const WRITES_WELL = 'gpt-oss-120b';

const own = (l: To): string => new Intl.DisplayNames([l.code], { type: 'language' }).of(l.code) ?? '';
const same = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[(),\s]+/g, ' ').trim();
/** Other names for two of them, and one this has a single way of writing. */
const ALSO: Record<string, string> = { chinese: 'zh-Hans', mandarin: 'zh-Hans', zh: 'zh-Hans', 'simplified chinese': 'zh-Hans', 'traditional chinese': 'zh-Hant', bokmal: 'nb', norsk: 'nb', no: 'nb', nn: 'nb', nynorsk: 'nb', 'brazilian portuguese': 'pt' };
/** The language somebody named: in English, in that language itself, or by its code. Without one, the computer's own. */
export function languageIn(typed: string | undefined, computers: string): To {
  if (typed === undefined) return readersOwn([computers]);
  const t = same(typed), code = /^(?:[a-z]{2,3})(?=[-_][a-z\d]+$)/.exec(t)?.[0], byCode = code && readersOwn([t.replace('_', '-')]);
  const at = LANGUAGES.find((l) => [l.name, l.code, own(l), ALSO[t] === l.code ? t : ''].some((n) => n && same(n) === t)) ?? (byCode && (byCode.code !== 'en' || code === 'en') ? byCode : null);
  if (!at) throw new Error(`--into takes a language: ${LANGUAGES.map((l) => l.name.replace(/, (.*)/, ' ($1)')).join(', ')}`);
  return at;
}

export type Paper = { name: string; paragraphs: string[]; parts: number[][] };
/** `hidden`: the names that were found in all of it, so none is cut in two. */
export function paperOf(name: string, text: string, hidden: readonly Hidden[] = [], /** In how many parts at least, where nobody is to read all of it. */ least = 1): Paper {
  const paragraphs = paragraphsIn(text, [...hidden]);
  return { name, paragraphs, parts: partsOf(paragraphs, least) };
}

/** What stands for what, for as long as this paper is being read. */
export type Names = { again(text: string): string; whole(text: string): string; note(): string | undefined; list(): readonly Hidden[] };
/** One question: how the model is told to, what is asked, and the paragraphs with the names out of them. */
export type Part = { system: string; asks: string; text: string };
export const partFor = (paper: Paper, which: readonly number[], into: To, names: Names): Part => {
  const text = names.again(partText(paper.paragraphs, which)), note = names.note();
  return { system: `${TRANSLATES(into.name)}${note ? ` ${note}` : ''}`, asks: asksInto(into), text };
};

/** Asks about the paragraphs of one part until all of them are there, and once more for those an answer left out. `ask` says
 * what a model wrote, and whether it was cut off: the paragraph it was at is then only half there. */
export async function fill(paper: Paper, which: readonly number[], into: To, names: Names, whole: Map<number, string>, ask: (p: Part) => Promise<{ answer: string; cut: boolean }>, /** Those that came without their number. */ bare: Set<number> = new Set()): Promise<number[]> {
  let left = which.filter((i) => !whole.has(i));
  for (let go = 0; go < 2 && left.length; go++) {
    const { answer, cut } = await ask(partFor(paper, left, into, names)), said = saidIn(names.whole(answer), left), at = cut ? [...said.keys()].at(-1) : null;
    for (const [i, t] of said) if (i !== at) { whole.set(i, asWritten(paper.paragraphs[i]!, t, names.list())); if (!isNumbered(answer)) bare.add(i); }
    left = left.filter((i) => !whole.has(i));
  }
  return left;
}

/** What to look at again, by paragraph. */
export const toLookAt = (paper: Paper, whole: ReadonlyMap<number, string>, into: To, hidden: readonly Hidden[], bare: ReadonlySet<number> = new Set()): { at: number; says: string[] }[] =>
  paper.paragraphs.flatMap((p, i) => { const says = whole.has(i) ? [...(bare.has(i) ? [UNNUMBERED] : []), ...lookedAt(p, whole.get(i)!, into, hidden)] : ['it was not translated']; return says.length ? [{ at: i, says }] : []; });

/** The translation as text. A paragraph nobody translated stands there the way it was. */
export const textOf = (paper: Paper, whole: ReadonlyMap<number, string>): string => `${paper.paragraphs.map((p, i) => whole.get(i) ?? p).join('\n\n')}\n`;

const safe = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Both beside each other, as one page that opens in any browser and asks nobody for anything. */
export function besideEachOther(paper: Paper, whole: ReadonlyMap<number, string>, into: To, look: readonly { at: number; says: string[] }[]): string {
  const says = new Map(look.map((l) => [l.at, l.says]));
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${safe(paper.name)}, ${safe(into.name)}</title>
<style>
body { margin: 0 auto; max-width: 1080px; padding: 32px 24px 64px; font: 15px/1.6 system-ui, sans-serif; color: #16161a; background: #fff }
h1 { font-size: 20px; font-weight: 500; margin: 0 0 24px }
section { display: grid; grid-template-columns: 1fr 1fr; gap: 0 32px; padding: 14px 0; border-top: 1px solid #e3e3e8; break-inside: avoid }
p { margin: 0; white-space: pre-line; overflow-wrap: anywhere }
section p:first-child { color: #5d5d66 }
.look { grid-column: 2; margin-top: 6px; font-size: 13px; color: #8a5300 }
footer { margin-top: 32px; font-size: 13px; color: #5d5d66 }
@media (max-width: 640px) { section { grid-template-columns: 1fr; gap: 8px } .look { grid-column: 1 } }
</style></head><body>
<h1>${safe(paper.name)}</h1>
${paper.paragraphs.map((p, i) => `<section><p dir="auto">${safe(p)}</p><p dir="auto" lang="${into.code}">${safe(whole.get(i) ?? '')}</p>${says.has(i) ? `<p class="look">Look at this one again: ${safe(says.get(i)!.join('. '))}.</p>` : ''}</section>`).join('\n')}
<footer>Every number, date and name was looked up again in the translation, on your own computer. Whether a sentence says the same is more than it can tell. For a court, take a sworn translator.</footer>
</body></html>
`;
}
