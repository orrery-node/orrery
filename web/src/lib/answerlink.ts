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
const MOST_OUT = 200_000;
const IN = /^#answer=([A-Za-z0-9_-]{40,})$/;

type Bytes = Uint8Array<ArrayBuffer>;
const through = (b: Bytes, by: CompressionStream | DecompressionStream) => new Blob([b]).stream().pipeThrough(by as ReadableWritablePair<Bytes, Bytes>);
/** What a file tells whoever opens it by hand is no use in a link. */
const lean = (text: string): string => {
  const at = text.indexOf('\n=== You ===');
  return `${text.slice(0, at).split('\n').filter((l, i) => !i || /^(?:Computer|Address|Model|Names): /.test(l)).join('\n')}${text.slice(at)}`;
};

/** Whether a talk can go into a link: every answer in it is signed, and nothing in it is somebody's own that was asked along,
 * a file or a note about them. */
export const canLink = (turns: readonly { q: string; signed?: unknown; file?: unknown }[]): boolean => turns.length > 0 && turns.every((t) => !!t.signed && !t.file && !askedOf(t.q).about.length);

/** Null for a talk that is too long for one. What other computers said to the first question stays out. */
export async function answerLink(talk: Talk, site: string): Promise<string | null> {
  const b = new Uint8Array(await new Response(through(new TextEncoder().encode(lean(talkText({ ...talk, also: [] }))), new CompressionStream('deflate-raw'))).arrayBuffer());
  const link = `${site}/answer${ANSWER}${btoa(Array.from(b, (x) => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  return link.length > LONGEST ? null : link;
}

/** The talk in a link's end. Null when it was cut short on the way, or is something else. Nobody's link from this page has a
 * file in it or what other computers said, and the page that opens one would not show them: so neither is opened. */
export async function answerIn(hash: string): Promise<Talk | null> {
  const all = IN.exec(hash)?.[1];
  if (!all) return null;
  try {
    const read = through(Uint8Array.from(atob(all.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw')).getReader(), words = new TextDecoder();
    let out = '', n = 0;
    for (let r = await read.read(); !r.done; r = await read.read()) {
      if ((n += r.value.length) > MOST_OUT) { void read.cancel(); return null; }
      out += words.decode(r.value, { stream: true });
    }
    const talk = talkOf(out + words.decode());
    return talk && !talk.also.length && !talk.turns.some((t) => t.file) ? talk : null;
  } catch { return null; }
}

/** What an opened link is worth. The words of a `whole` one are shown, and those of a `part` with what is missing said over
 * them. Those of any other stay off the page: a link can be made by anybody, with anything in it. */
export type Stands = 'whole' | 'part' | 'question' | 'changed' | 'unsigned' | 'unread' | 'unlisted';
export function standsAs(vouched: readonly Pick<Vouch, 'state' | 'asked'>[]): Stands {
  const any = (s: Vouch['state']) => vouched.some((v) => v.state === s);
  if (!vouched.length || any('none')) return 'unsigned';
  if (any('changed')) return 'changed';
  if (any('unread')) return 'unread';
  if (any('other') || any('gone')) return 'unlisted';
  return vouched.every((v) => v.asked === 'all') ? 'whole' : vouched.some((v) => v.asked === 'no') ? 'question' : 'part';
}
/** The talk of a link that somebody wants to go on from. Null when its words are not to be shown, and when names in it stayed
 * with whoever had it: a follow-up would take them along. */
export async function goesOn(hash: string, vouch: (talk: Talk) => Promise<Vouch[]>): Promise<Talk | null> {
  const talk = await answerIn(hash);
  if (!talk || talk.names) return null;
  return ['whole', 'part'].includes(standsAs(await vouch(talk))) ? talk : null;
}
