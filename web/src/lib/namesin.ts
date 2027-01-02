// The names in a file, found with what findprivate.ts knows, and in a chat those somebody wrote without a capital too. Nobody
// writes "Rowan?" on a phone, they write "rowan?", and that is the same person.
import { sendersIn } from './chat.ts';
import { keepBack as found, type Who } from './findprivate.ts';
import { FIRST } from './names.ts';
import type { Hidden } from './veil.ts';

export { alsoIn } from './findprivate.ts';

/** Names that are everyday words when they are written small. Whoever is called Will is still found as Will. */
const EVERYDAY = new Set('ada ali amber angel april art august aurora autumn basil bill blair bob bobby brook buck carol cash celeste chad chance charity chase christian clay clement cliff coral crystal dale dan dawn dean dee destiny dick dolly don drew earl earnest ebony eden ella eve faith felicity finn florence ford frank franklin gale gene ginger glen grace grant grey guy harmony harper harry hazel heath heather henna holly homer honey hope hunter iris ivory ivy jack jade jasmine jay jean jersey jet jewel jimmy jock jordan josh joy june justice ken king kit lake lance lane lea lee lily lou luna mac major marina mark marine mason max may maya melody mercy merry mick mike miles mina misty myrtle nat nick nina norm norma olive page paige paris parker pat pearl peg penny perry pete phil piper poppy precious price prince rab ray reed rex rich river rob robin rocky rod rolf rose rosemary ruby rue rusty sage sal sally sandy savannah scarlet sean sherry sierra sky sol star stella sterling stone storm sue summer sunny taffy tad terry tiffany tim tom tommy toni tori tracy trinity troy tutti val van viola violet wade ward warren web will willow wren'.split(' '));
const WORD = /(?<![\p{L}\p{N}@._/\\-])\p{Ll}\p{L}{2,}(?![\p{L}\p{N}@_/\\]|[.-]\p{L})/gu, start = (w: string) => w.slice(0, 1).toUpperCase() + w.slice(1);

/** A chat with a capital on the names in it: everybody who speaks in it, and first names that are hardly ever anything else. */
export function withCapitals(text: string): string {
  const who = sendersIn(text);
  if (!who.length) return text;
  const speaks = new Set(who.flatMap((s) => s.who.split(/[\s.,()-]+/)).map((w) => w.toLowerCase()).filter((w) => w.length > 2 && /^\p{L}+$/u.test(w) && !EVERYDAY.has(w)));
  return text.replace(WORD, (w) => (speaks.has(w) || (FIRST.has(w) && !EVERYDAY.has(w)) ? start(w) : w));
}
/** findprivate's own, for a file that is gone through here. */
export const keepBack = <T extends { text: string; page?: true }>(file: T, before: Hidden[] = [], papers: readonly string[] | Who = []): T & { hidden: Hidden[]; chat?: true } => found(file.page ? file : { ...file, text: withCapitals(file.text) }, before, papers);
