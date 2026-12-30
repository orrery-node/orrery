// A whole paper into another language: its parts go out one after another, each a sealed question of its own, and what is
// back stands under its number at once, while the rest is still being written. What an answer left out is asked for once more.
import { askSealed, Said } from './asksealed.ts';
import type { Attached } from './attach.ts';
import type { Paid } from './live.ts';
import { PRESS_OUT } from './newcomers.ts';
import { throughAll, type Whose } from './table.ts';
import { asksInto, asRead, asWritten, isNumbered, MOST_PARTS, paragraphsIn, partsOf, partText, saidIn, type To } from './translate.ts';
import { staying, type Hidden } from './veil.ts';

/** Asked first: small models leave sentences out. Any other one is asked when no computer that has it is up. */
export const WRITES_WELL = 'gpt-oss-120b';
/** `more`: how many paragraphs of it are left out here, because it is longer than this page takes. */
export type Paper = { name: string; hidden: Hidden[]; paragraphs: string[]; parts: number[][]; more: number };
/** `finds` looks for names in all of the paper as it is read. The lines of a bill are no exception here: they go out too. */
export function paperFrom(file: { name: string; text: string }, finds: (text: string) => Hidden[]): Paper {
  const hidden = finds(asRead(file.text)), all = paragraphsIn(file.text, hidden), parts = partsOf(all).slice(0, MOST_PARTS), last = parts.at(-1)?.at(-1) ?? -1;
  return { name: file.name, hidden, paragraphs: all.slice(0, last + 1), parts, more: all.length - last - 1 };
}
/** The translation as text. A paragraph nobody translated stands there the way it was. */
export const textOf = (paper: Paper, said: ReadonlyMap<number, string>): string => paper.paragraphs.map((p, i) => said.get(i) ?? p).join('\n\n');
/** One part, ready to go: the names in it stay behind the way they do for the whole. */
export const partOf = (paper: Paper, which: readonly number[], into: To): Attached => ({ name: paper.name, text: partText(paper.paragraphs, which), hidden: paper.hidden, row: true, into: into.name });

export type Heard = { is: 'asking' | 'reading' | 'done' | 'missed'; /** The computer that has it. */ by: string; why: string };
type Fetch = Parameters<typeof askSealed>[3];
/** Goes through the parts with something missing in them. `said` hears all there is by now each time there is more, `on` how
 * a part is getting on and `paid` what it cost. Says why it stopped, when it did. */
export function fillPaper(paper: Paper, into: To, have: ReadonlyMap<number, string>, to: { said: (of: ReadonlyMap<number, string>) => void; on: (part: number, h: Heard) => void; paid: (p: Paid) => void; /** A paragraph that came without its number. */ bare?: (i: number) => void }, get: Fetch, o: { again?: (parts: number, waitMs: number) => void; pauseMs?: number } = {}): Promise<string | null> {
  const here = staying(paper.hidden), whole = new Map(have), open = paper.parts.flatMap((which, k) => (which.some((i) => !whole.has(i)) ? [String(k)] : []));
  return throughAll(open, 1, async (key) => {
    const k = Number(key), tried: string[] = [];
    let left: number[] = [], by = '';
    // Whatever an answer left out is asked for once more right away, by itself.
    for (let go = 0; go < 2 && (left = paper.parts[k]!.filter((i) => !whole.has(i))).length; go++) {
      let words = '', heard = false, ended = false;
      const back = () => new Map([...saidIn(words, left)].map(([i, t]) => [i, asWritten(paper.paragraphs[i]!, t, here)] as const));
      const ask = (model: string | null) => askSealed(asksInto(into), model, (e) => {
        if (e.t === 'asking') { words = ''; by = e.name; tried.push(e.address); to.on(k, { is: 'asking', by, why: '' }); }
        else if (e.t === 'reading') to.on(k, { is: 'reading', by, why: '' });
        else if (e.t === 'text') {
          heard = true;
          words += e.d;
          to.said(new Map([...whole, ...back()]));
        } else if (e.t === 'paid') {
          // One that used up all it may write ends in the middle of a sentence.
          ended = e.outputTokens < PRESS_OUT;
          to.paid(e);
        }
      }, get, undefined, partOf(paper, left, into), model ? [] : tried);
      to.on(k, { is: 'asking', by: '', why: '' });
      try {
        await ask(WRITES_WELL).catch((e: Error) => {
          if (e instanceof Said || heard) throw e;
          return ask(null).catch((other: Error) => { throw other instanceof Said || heard ? other : e; });
        });
      } finally {
        // One that broke off is good up to the paragraph it was at.
        const said = back(), at = ended ? null : [...said.keys()].at(-1);
        for (const [i, t] of said) if (i !== at) { whole.set(i, t); if (!isNumbered(words)) to.bare?.(i); }
        to.said(new Map(whole));
      }
    }
    const missing = paper.parts[k]!.filter((i) => !whole.has(i));
    if (missing.length) throw new Error(`${by} left out ${missing.length === 1 ? `paragraph ${missing[0]! + 1}` : `${missing.length} paragraphs, from ${missing[0]! + 1} on`}.`);
    to.on(k, { is: 'done', by, why: '' });
  }, {
    missed: (key, why) => to.on(Number(key), { is: 'missed', by: '', why }),
    about: (e): Whose => (e instanceof Said && e.status < 500 ? 'every file' : 'who knows'),
    ...o,
  });
}
