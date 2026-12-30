// Two versions of one contract as one thing to ask about: the newer one, with what was changed in it on top.
import { readBy, type Attached } from './attach.ts';
import { compared, told } from './versions.ts';

const plain = ({ name, text }: Attached): Attached => ({ name, text });
/** The newer of two versions with the changes on top, or null when they are not versions of one contract. With three, the
 * newest is held against the one before it. */
export function versionsOf(was: Attached, now: Attached): Attached | null {
  const from = was.pair?.now ?? was;
  if ([from, now].some((f) => f.chat || f.mail || f.page)) return null;
  const found = compared(from.text, now.text);
  const by = readBy([was, now]);
  return found && { ...by, name: now.name, text: told(found, now.text), twice: true, pair: { was: plain(from), now: plain(now), found } };
}
