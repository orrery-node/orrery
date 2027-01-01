// `orrery ask --link`, and `link` in the ask tool of `orrery mcp`: an answer as a link that somebody else opens and checks
// (answerlink.ts). It is made and written on this computer, and nothing is asked of the page it opens on.
import { answerLink, canLink, hasUnseen, LONGEST, MOST_TURNS } from './answerlink.ts';
import { stoodIn } from './findprivate.ts';
import { ed25519Verify } from './keys.ts';
import { asksFolder } from './mcp-folder.ts';
import { asksPage } from './mcp-web.ts';
import { askedOf } from './notes.ts';
import { readSigned, type Said } from './signed.ts';
import { signatureOf, vouched, withStandIns } from './signedtalk.ts';
import { dayOf, type Heard, type Talk } from './talk.ts';
import { PACKAGE_HOMEPAGE } from './version.ts';

/** Where such a link opens: on the website this package names as its homepage. */
const OPENS = (PACKAGE_HOMEPAGE ?? '').replace(/\/$/, '');

/** The link, or why there is none. Whoever opens it is shown nothing that isn't signed as it stands, so none is made of that. */
export async function toSend(talk: Talk): Promise<string> {
  if (talk.turns.some((t) => t.file)) throw new Error('this talk is about a file, and a link has only the questions and the answers in it. Send the file the talk is kept in');
  if (talk.turns.some((t) => askedOf(t.q).about.length)) throw new Error('what you keep about yourself went along with a question in it, and would be in the link. Ask it once more with --link, and your notes stay here');
  if (talk.turns.length > MOST_TURNS) throw new Error(`it has ${talk.turns.length} answers, and a link takes ${MOST_TURNS}. Keep the talk in a file with --talk and send that`);
  // Names that stayed on this computer are not in it either: it has the stand-ins that were signed.
  const kept = await withStandIns(talk, ed25519Verify, stoodIn(talk));
  if (kept.turns.some((t) => !t.signed)) throw new Error('an answer in it has no signature that fits its words, so nobody could check it');
  if (hasUnseen(kept.turns)) throw new Error('there are characters in it that don\u2019t show, and the page shows nothing that has any');
  if (!canLink(kept.turns) || (await vouched(kept, async () => undefined, ed25519Verify, () => [])).some((v) => v.asked === 'no')) throw new Error('a question in it is not the one that was signed, and the page shows nothing then');
  const link = await answerLink(kept, OPENS);
  if (!link) throw new Error(`it comes to more than ${LONGEST.toLocaleString('en-US')} characters. Keep the talk in a file with --talk and send that`);
  return link;
}

/** What the ask tool says about it to an agent. */
export const LINK_INPUT = { link: { type: 'boolean', description: 'optional: also get a link with this question and its answer in it, signed by the computer that answered, for somebody else to open and check, e.g. in a pull request or a message. Not with files, a folder or a page' } };

/** Why an agent gets no link for a question, known before it is sent. */
export function noLinkFor(a: Record<string, unknown>, keepsNames: boolean): string | null {
  if (a.link !== true) return null;
  if (keepsNames) return 'this server runs with --keep-names, and whoever opens a link would read the names. Ask without link; nothing was sent';
  // A client may fill in every input it knows: an empty one counts for none.
  const beside = asksPage(a) ? 'page' : asksFolder(a) ? 'folder' : a.files !== undefined && a.files !== null && a.files !== '' && !(Array.isArray(a.files) && !a.files.length) ? 'files' : null;
  return beside ? `a link has only the question and the answer in it, and whoever opens it would miss the ${beside === 'files' ? 'file' : beside} they are about. Ask without link, or put what matters into the prompt; nothing was sent` : null;
}

/** A question the way a link has it. Loose ends around it would be signed and then missing, and it would look like somebody
 * else's question. */
export const asLinked = (prompt: string): string => prompt.replace(/\r\n?/g, '\n').trim();

/** The line an agent gets under the answer: the link, or why there is none. `models` are the names the answer may have been
 * signed under: what came back with it, and what was asked for without the route behind it. */
export async function linkLine(headers: { get(name: string): string | null }, models: (string | undefined)[], q: string, a: string, signed: unknown, messages: readonly Said[]): Promise<string> {
  const address = headers.get('x-orrery-provider') ?? '', node = readSigned(signed)?.key ?? '';
  let name = headers.get('x-orrery-provider-name') ?? '';
  try { name = decodeURIComponent(name); } catch { /* as it came */ }
  try {
    for (const model of new Set(models.flatMap((m) => (m ? [m, m.split(':')[0]!] : [])))) {
      const heard: Heard = { name: name || `${address.slice(0, 6)}\u2026`, address, model, outside: false }, held = await signatureOf(signed, { ...heard, node }, a, messages, ed25519Verify);
      if (held) return `\n\u2014 a link to this answer for somebody else. The question, the answer and the signature are in it, and the page shows nothing when a word of it was changed, so pass it on as it is: ${await toSend({ on: dayOf(new Date()), heard, turns: [{ q, a: a.trim(), signed: held }], also: [] })}`;
    }
    return '\n\u2014 no link: the computer that answered did not sign this answer, so nobody could check it';
  } catch (e) { return `\n\u2014 no link: ${(e as Error).message}`; }
}
