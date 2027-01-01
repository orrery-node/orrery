// An answer as a link (orrerynode.com/answer). The question, the answer and the signature of the computer that gave it are in
// the link itself, pressed together after the # that a browser doesn't send: this site never gets them. Whoever opens it sees
// whether the words are the ones that were signed.
// The site's page and the orrery command read one alike: web/src/lib/answerlink.ts and node/src/answerlink.ts are one text.
import { askedOf } from './notes.ts';
import type { Vouch } from './signedtalk.ts';
import { talkOf, talkText, type Talk } from './talk.ts';

export const ANSWER = '#answer=';
/** The longest one made. Chat apps and mail take a link of this length whole. */
export const LONGEST = 8_000;
/** As much as one may open into: a short link can be made that opens into a great many words. */
const MOST_OUT = 100_000;
/** As many answers as one may have. Each is held against everything that may have gone before it. */
export const MOST_TURNS = 20;
/** "all 3", for a talk of more than one answer. */
export const allOf = (n: number): string => (n === 2 ? 'both' : `all ${n}`);
/** Characters that don't show, or that turn the text around them. Whoever reads the page would not see what the next computer
 * reads. The ones that Arabic, Hebrew, Hindi and emoji are written with may stay. */
const UNSEEN = /(?!\s)\p{Cc}|(?![\u061c\u200c-\u200f\ufe0e\ufe0f])\p{Default_Ignorable_Code_Point}/u;
export const hasUnseen = (turns: readonly { q: string; a: string }[]): boolean => turns.some((t) => UNSEEN.test(t.q) || UNSEEN.test(t.a));
const IN = /^#answer=([A-Za-z0-9_-]{40,})$/;

type Bytes = Uint8Array<ArrayBuffer>;
const through = (b: Bytes, by: CompressionStream | DecompressionStream) => new Blob([b]).stream().pipeThrough(by as ReadableWritablePair<Bytes, Bytes>);
/** What a file tells whoever opens it by hand is no use in a link. */
const lean = (text: string): string => {
  const at = text.indexOf('\n=== You ===');
  return `${text.slice(0, at).split('\n').filter((l, i) => !i || /^(?:Computer|Address|Model): /.test(l)).join('\n')}${text.slice(at)}`;
};

/** Whether a talk can go into a link: every answer in it is signed, all of it shows, and nothing in it is somebody's own that
 * was asked along, a file or a note about them. */
export const canLink = (turns: readonly { q: string; a: string; signed?: unknown; file?: unknown }[]): boolean => turns.length > 0 && turns.every((t) => !!t.signed && !t.file && !askedOf(t.q).about.length) && !hasUnseen(turns);

/** Null for a talk that is too long for one, and for one whose names stayed with whoever asked: they would be in it. What
 * other computers said to the first question stays out. */
export async function answerLink(talk: Talk, site: string): Promise<string | null> {
  if (talk.names || talk.turns.length > MOST_TURNS) return null;
  const b = new Uint8Array(await new Response(through(new TextEncoder().encode(lean(talkText({ ...talk, also: [] }))), new CompressionStream('deflate-raw'))).arrayBuffer());
  const link = `${site}/answer${ANSWER}${btoa(Array.from(b, (x) => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  return link.length > LONGEST ? null : link;
}

/** The talk in a link's end. Null when it was cut short on the way, or is something else. Nobody's link from this page has a
 * file in it or what other computers said, and the page that opens one would not show them: so neither is opened. Nor is one
 * that says names were put back into it: with that line, any name could stand under somebody's signature. */
export async function answerIn(hash: string): Promise<Talk | null> {
  const all = hash.length > LONGEST ? null : IN.exec(hash)?.[1];
  if (!all) return null;
  try {
    const read = through(Uint8Array.from(atob(all.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw')).getReader(), words = new TextDecoder();
    let out = '', n = 0;
    for (let r = await read.read(); !r.done; r = await read.read()) {
      if ((n += r.value.length) > MOST_OUT) { void read.cancel(); return null; }
      out += words.decode(r.value, { stream: true });
    }
    const talk = talkOf(out + words.decode());
    return talk && !talk.names && !talk.also.length && talk.turns.length <= MOST_TURNS && !talk.turns.some((t) => t.file) ? talk : null;
  } catch { return null; }
}

/** What an opened link is worth. The words of a `whole` one are shown, those of a `part` with what is missing said over them,
 * and so are those of an `apart` one, where an answer was given without all that stands above it. Those of any other stay off
 * the page: a link can be made by anybody, with anything in it. */
export type Stands = 'whole' | 'part' | 'apart' | 'question' | 'changed' | 'unsigned' | 'unread' | 'unlisted' | 'unseen';
export const SHOWN: ReadonlySet<Stands> = new Set<Stands>(['whole', 'part', 'apart']);
export function standsAs(vouched: readonly Pick<Vouch, 'state' | 'asked' | 'less'>[], turns: readonly { q: string; a: string }[]): Stands {
  const any = (s: Vouch['state']) => vouched.some((v) => v.state === s);
  if (!vouched.length || any('none')) return 'unsigned';
  if (any('changed')) return 'changed';
  if (any('unread')) return 'unread';
  if (any('other') || any('gone')) return 'unlisted';
  if (vouched.some((v) => v.asked === 'no')) return 'question';
  if (hasUnseen(turns)) return 'unseen';
  return vouched.some((v) => v.asked !== 'all') ? 'part' : vouched.some((v) => v.less) ? 'apart' : 'whole';
}
/** The talk of a link that somebody wants to go on from, and what it is worth. Null when its words are not to be shown. Which
 * computer goes on with it is whoever signed the last answer, under the name in its listing: what else the link says of that,
 * anybody could have written. */
export async function goesOn(hash: string, vouch: (talk: Talk) => Promise<Vouch[]>): Promise<{ talk: Talk; as: Stands } | null> {
  const talk = await answerIn(hash);
  if (!talk) return null;
  const vouched = await vouch(talk), as = standsAs(vouched, talk.turns);
  if (!SHOWN.has(as)) return null;
  const turns = talk.turns.map((t, i) => ({ ...t, signed: { ...t.signed!, by: { ...t.signed!.by, name: vouched[i]!.who } } }));
  return { talk: { ...talk, heard: turns.at(-1)!.signed.by, turns }, as };
}
