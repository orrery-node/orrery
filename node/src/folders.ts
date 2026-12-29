// `orrery ask --folder`: one question about every paper in a folder. The papers are read (shelf.ts) and searched (folder.ts)
// on this computer, for every question again, and nothing about them is kept when the command ends. What goes to the node is
// the parts that are close to the question, each file under a number. Here is what stands between that and the terminal.
import type { Picks } from './ask.ts';
import { lengthOf } from './closest.ts';
import { Folder, heldTo, sourcing, type Found, type Went } from './folder.ts';
import type { Keeper } from './kept.ts';
import type { Papers } from './shelf.ts';

/** The bytes of a folder that go with one question: about as many pages as a careful reader would put on the table. */
export const SITE_PARTS = 12_000, ROUTER_PARTS = 24_000;
/** Past this much text the answer is held against the parts that went, and not against the whole of their files. */
const MOST_HELD = 400_000;
const many = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
const firstOf = (all: readonly string[], most: number) => `${all.slice(0, most).join(', ')}${all.length > most ? ` and ${all.length - most} more` : ''}`;

/** One conversation about a folder. */
export function about(papers: Papers, kept: Keeper | null) {
  const folder = new Folder(papers.docs), numbers = new Map<number, number>(), known = new Map<number, Went>();
  let last: Found | null = null, sent = '';
  kept?.among(papers.docs.map((d) => d.text));
  const went = () => [...known.values()];
  return {
    /** The parts for a question, for whoever knows how much room there is. */
    picks: (question: string, before?: string): Picks => (bytes) => {
      // A stand-in can be longer than the name it stands for.
      last = folder.find(question, kept ? Math.floor(bytes * 0.9) : bytes, { before, numbers });
      for (const w of last.went) known.set(w.n, w);
      return (sent = kept ? kept.out(last.text) : last.text);
    },
    /** Every file that has gone along in this conversation, under its number. */
    went,
    last: () => last!,
    /** What the last answer was made from. */
    sent: () => sent,
    /** An answer beside the files it is from, to look up there what it says. */
    held: (answer: string) => {
      const held = heldTo(answer, went(), last!.went, (w) => { const text = papers.docs[w.doc].text; return text.length > MOST_HELD ? w.parts.join('\n\n') : text; }), all = held.files.join('\n\n');
      return { ...held, whole: all.length > MOST_HELD ? last!.text : all };
    },
    /** An answer as it comes, its numbers as the names of the files. */
    named: () => sourcing(went),
  };
}

/** "212 files, 1,204,331 words. Read and searched on this computer" */
export const readIn = (p: Papers): string => `${many(p.docs.length, 'file')}, ${lengthOf(p.docs.map((d) => d.text).join('\n'))}. Read and searched on this computer`;
/** What of the folder is not in the search, and why. */
export function notIn(p: Papers): string | null {
  const said = [
    ...(p.without.length ? [firstOf(p.without, 3)] : []),
    ...(p.same ? [`${many(p.same, 'file')} with the same words as another`] : []),
    ...(p.other ? [`${many(p.other, 'file')} of other kinds, not opened`] : []),
  ];
  return said.length ? said.join('. ') : null;
}
/** What goes along, before it goes. */
export function sendsIn({ went, text, heads }: Found): string {
  const whole = went.every((w) => w.whole), files = went.length === 1 ? 'one of them' : `${went.length} of them`;
  return `${heads ? `the beginning of ${files}` : whole ? files : `parts of ${files}`}, ${lengthOf(text)}: ${firstOf(went.map((w) => w.name), 5)}. The names stay here, and so does the rest`;
}
export const moreIn = ({ more, heads }: Found): string | null => (!more ? null : heads ? `${many(more, 'more file')} did not fit` : `${many(more, 'more file')} ${more === 1 ? 'has' : 'have'} something close to the question and did not fit. --each asks about every file on its own`);
/** The same for an agent, under its answer: what was read here, what of it went, and what did not get that far. */
export function sentOf(p: Papers, f: Found): string[] {
  const of = p.docs.length, n = f.went.length, whole = f.went.every((w) => w.whole), which = n === of ? (of === 1 ? 'it' : 'all of them') : n === 1 ? 'one of them' : `${n} of them`, not = notIn(p);
  return [
    `this computer read and searched ${many(of, 'file')}, ${lengthOf(p.docs.map((d) => d.text).join('\n'))}, and sent ${f.heads ? `the beginning of ${which}` : whole ? which : `parts of ${which}`}, ${lengthOf(f.text)}: ${firstOf(f.went.map((w) => w.name), 8)}. The model that answered read ${n === 1 ? 'a number in place of its name' : 'numbers in place of their names'}${n === of && whole ? '' : ', and nothing of the rest'}`,
    ...(f.heads ? ['no part of a file is close to what was asked, so beginnings went. To look for something, ask with the words a paper would have for it'] : []),
    ...(f.more ? [`${many(f.more, 'more file')} ${f.heads ? 'did not fit' : `${f.more === 1 ? 'has' : 'have'} something close to the question and did not fit`}. A narrower question reaches ${f.more === 1 ? 'it' : 'them'}, or a folder inside this one`] : []),
    ...(not ? [`not read: ${not}`] : []),
  ];
}
