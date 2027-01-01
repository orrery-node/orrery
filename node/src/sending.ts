// `orrery ask --link`: an answer as a link that somebody else opens and checks (answerlink.ts). It is made on this computer
// and written here, and nothing is asked of the page it opens on.
import { answerLink, canLink, LONGEST } from './answerlink.ts';
import { stoodIn } from './findprivate.ts';
import { ed25519Verify } from './keys.ts';
import { askedOf } from './notes.ts';
import { withFitting } from './signedtalk.ts';
import type { Talk } from './talk.ts';
import { PACKAGE_HOMEPAGE } from './version.ts';

/** Where such a link opens: on the website this package names as its homepage. */
const OPENS = (PACKAGE_HOMEPAGE ?? '').replace(/\/$/, '');

/** The link, or why there is none. Whoever opens it is shown nothing that isn't signed as it stands, so none is made of that. */
export async function toSend(talk: Talk): Promise<string> {
  if (talk.turns.some((t) => t.file)) throw new Error('this talk is about a file, and a link has only the questions and the answers in it. Send the file the talk is kept in');
  if (talk.turns.some((t) => askedOf(t.q).about.length)) throw new Error('what you keep about yourself went along with a question in it, and would be in the link. Ask it once more with --link, and your notes stay here');
  const kept = await withFitting(talk, ed25519Verify, stoodIn(talk));
  if (!canLink(kept.turns)) throw new Error('an answer in it has no signature that fits its words, so nobody could check it');
  const link = await answerLink(kept, OPENS);
  if (!link) throw new Error(`it comes to more than ${LONGEST.toLocaleString('en-US')} characters. Keep the talk in a file with --talk and send that`);
  return link;
}
