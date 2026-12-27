// `orrery ask --keep-names`: the names and numbers in a question, in the file that came with it and in what was said
// before stay on this computer. The node reads stand-ins, and the terminal shows the answer with the real ones back.
import { alsoFound } from './findprivate.ts';
import { listOf, unveil, unveiling, veil, type Hidden } from './veil.ts';

/** Told to the model once something was swapped, with one that is really there. */
export const standing = (as: string): string => `(Names and numbers were taken out of this before it reached you, and stand-ins such as ${as} put in their place. Write the stand-ins exactly as they are.)`;

/** One conversation. What stands for whom is the same in every question of it, and is in this program's memory only. */
export function keeper() {
  let hidden: Hidden[] = [], seen = '';
  return {
    /** The words as they leave this computer. Whatever is new in them is found first. */
    out(text: string): string {
      seen += `\n${text}`;
      hidden = alsoFound(text, seen, hidden);
      return veil(text, hidden);
    },
    /** Something that has been through `out`, or an answer with the names already back in it, on its way out again. */
    again: (text: string): string => veil(text, hidden),
    note: (): string | undefined => (hidden.length ? standing((hidden.find((h) => h.kind === 'name') ?? hidden[0]).as) : undefined),
    /** An answer as it comes, with the names put back. */
    back: () => unveiling(hidden),
    whole: (text: string): string => unveil(text, hidden),
    /** "2 names and an email address", and nothing when there were none. */
    said: (): string => listOf(hidden),
    list: (): readonly Hidden[] => hidden,
  };
}
export type Keeper = ReturnType<typeof keeper>;
