// A whole paper into another language: its parts go out one after another, each a sealed question of its own, and what is
// back stands under its number at once, while the rest is still being written. What an answer left out is asked for once more.
import { Alone, askSealed, Said } from './asksealed.ts';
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

/** A computer that takes part in it, with the model it is asked for. */
export type Writer = { address: string; name: string; model: string; outside: boolean };
/** This site pays for so many parts in ten minutes. */
export const AT_ONCE = 5;
/** A paper no computer is to read all of goes in so many parts, as far as it has paragraphs for that. */
export const SHARED_IN = 4;
/** No computer gets more of the parts than half of them, rounded up. */
export const mostEach = (parts: number): number => Math.ceil(parts / 2);
/** The same paper in other parts. One that is short enough is not cut into more of them than this site pays for at once. */
export function cutInto(paper: Paper, least: number): Paper {
  const ways = Array.from({ length: least }, (_, i) => partsOf(paper.paragraphs, least - i));
  return { ...paper, parts: ways.find((p) => p.length <= AT_ONCE) ?? ways.at(-1)! };
}
/** One computer of each owner who can take a part now. Two are needed, or one would have all of it. */
export async function whoShares(get: Fetch): Promise<Writer[]> {
  const r = await get('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: null, each: true }) });
  const v = (await r.json().catch(() => ({}))) as { nodes?: Writer[]; error?: string };
  if (!r.ok || !v.nodes) throw new Error(v.error ?? `Something went wrong (${r.status}).`);
  return v.nodes.map((n) => ({ address: n.address, name: n.name, model: n.model, outside: n.outside }));
}
/** How long after a computer was not there it is called again: longer than the site remembers that it was not (api/try). */
const CALL_AGAIN_MS = 4_000;
/** Which computers each part was sent to, the one that wrote it last. */
export type SentTo = Map<number, string[]>;
/** Everybody to show: who was shown already stays in its place while it is up or was sent a part, and new ones come after. */
export const shownWith = (shown: readonly Writer[], up: readonly Writer[], sent: ReadonlyMap<number, readonly string[]>): Writer[] => {
  const there = (w: Writer, all: readonly Writer[]) => all.find((x) => x.address === w.address);
  return [...shown.flatMap((w) => there(w, up) ?? ([...sent.values()].some((to) => to.includes(w.address)) ? [w] : [])), ...up.filter((w) => !there(w, shown))];
};
/** How much of the paper each of them was sent, in letters, and how many parts that is. Those with most of it first. */
export function sharesOf(paper: Paper, sent: ReadonlyMap<number, readonly string[]>): { address: string; parts: number; share: number }[] {
  const long = (k: number) => paper.parts[k]!.reduce((n, i) => n + paper.paragraphs[i]!.length, 0), all = paper.parts.reduce((n, _, k) => n + long(k), 0), by = new Map<string, { parts: number; letters: number }>();
  for (const [k, to] of sent) for (const a of to) { const o = by.get(a) ?? { parts: 0, letters: 0 }; by.set(a, { parts: o.parts + 1, letters: o.letters + long(k) }); }
  return [...by].map(([address, o]) => ({ address, parts: o.parts, share: o.letters / all })).sort((x, y) => y.share - x.share);
}

export type Heard = { is: 'asking' | 'reading' | 'done' | 'missed'; /** The computer that has it. */ by: string; why: string };
type Fetch = Parameters<typeof askSealed>[3];
/** Goes through the parts with something missing in them. `said` hears all there is by now each time there is more, `on` how
 * a part is getting on and `paid` what it cost. Says why it stopped, when it did. */
export function fillPaper(paper: Paper, into: To, have: ReadonlyMap<number, string>, to: { said: (of: ReadonlyMap<number, string>) => void; on: (part: number, h: Heard) => void; paid: (p: Paid) => void; /** A paragraph that came without its number. */ bare?: (i: number) => void }, get: Fetch, o: { /** The parts go to these and nobody else, and none gets more than half of them. `sent` is written as it goes. */ share?: { between: readonly Writer[]; sent: SentTo }; again?: (parts: number, waitMs: number) => void; pauseMs?: number } = {}): Promise<string | null> {
  const here = staying(paper.hidden), whole = new Map(have), open = paper.parts.flatMap((which, k) => (which.some((i) => !whole.has(i)) ? [String(k)] : []));
  const broke = new Set<string>();
  /** Who may take this part: whoever wrote some of it already, then those with room for one more, the one with the fewest first
   * and one that broke off last. A part counts for everyone it was sent to, whether an answer came or not. */
  const turns = (k: number): Writer[] => {
    const { between, sent } = o.share!, has = (w: Writer) => [...sent.values()].filter((to) => to.includes(w.address)).length, last = (w: Writer) => Number(broke.has(w.address)), mine = (w: Writer) => Number(!broke.has(w.address) && sent.get(k)?.at(-1) === w.address);
    return between.filter((w) => sent.get(k)?.includes(w.address) || has(w) < mostEach(paper.parts.length)).sort((x, y) => mine(y) - mine(x) || last(x) - last(y) || has(x) - has(y));
  };
  return throughAll(open, 1, async (key) => {
    const k = Number(key), tried: string[] = [];
    let left: number[] = [], by = '';
    // Whatever an answer left out is asked for once more right away, by itself.
    for (let go = 0; go < 2 && (left = paper.parts[k]!.filter((i) => !whole.has(i))).length; go++) {
      let words = '', heard = false, ended = false;
      const back = () => new Map([...saidIn(words, left)].map(([i, t]) => [i, asWritten(paper.paragraphs[i]!, t, here)] as const));
      const ask = (model: string | null, one?: Writer) => askSealed(asksInto(into), model, (e) => {
        if (e.t === 'asking') { words = ''; by = e.name; tried.push(e.address); to.on(k, { is: 'asking', by, why: '' }); }
        else if (e.t === 'reading') { if (one) o.share!.sent.set(k, [...(o.share!.sent.get(k) ?? []).filter((a) => a !== one.address), one.address]); to.on(k, { is: 'reading', by, why: '' }); }
        else if (e.t === 'text') {
          heard = true;
          words += e.d;
          to.said(new Map([...whole, ...back()]));
        } else if (e.t === 'paid') {
          // One that used up all it may write ends in the middle of a sentence.
          ended = e.outputTokens < PRESS_OUT;
          to.paid(e);
        }
      }, get, one && { node: one.address, turns: [] }, partOf(paper, left, into), model ? [] : tried);
      const between = async () => {
        /** The ones that were not there when this part came to them, and so were sent nothing of it. */
        const away: Writer[] = [], got = (w: Writer) => (o.share!.sent.get(k) ?? []).includes(w.address);
        const taken = async (by: readonly Writer[]): Promise<boolean> => {
          for (const w of by) {
            try {
              await ask(w.model, w);
              return true;
            } catch (e) {
              // Half an answer is kept, and the rest of the part is asked for when its turn comes again.
              if (!(e instanceof Alone) || heard) throw e instanceof Alone ? new Error(`${w.name} did not finish this part.`) : e;
              broke.add(w.address);
              if (!got(w)) away.push(w);
            }
          }
          return false;
        };
        if (await taken(turns(k))) return;
        // A computer at home that has just written one part can miss the call for the next. It is called once more.
        const missed = away.splice(0);
        if (missed.length) {
          await new Promise((r) => setTimeout(r, o.pauseMs ?? CALL_AGAIN_MS));
          if (await taken(missed)) return;
        }
        throw new Error('No computer that may still take this part answered. Each gets half of the paper at most.');
      };
      to.on(k, { is: 'asking', by: '', why: '' });
      try {
        await (o.share ? between() : ask(WRITES_WELL)).catch((e: Error) => {
          if (e instanceof Said || heard || o.share) throw e;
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
