// Every talk that is kept in one browser, on its way to another one (lib/moved locks the box they travel in), and put beside the
// ones that are there. Both devices keep what they had, and each has a passkey of its own: no key goes along.
import { listed, lockTalk, wordsIn, type Head } from './locked.ts';
import { SIZES } from './moved.ts';
import { isTalk, talkOf, type Talk } from './talk.ts';
import { newId, type Bytes, type Lock, type Place } from './talkplace.ts';

export type Carried = Head & { id: string; text: string };
const HEAD = 'Orrery talks 1', ID = /^[0-9a-f]{24}$/;
/** What a link has room for, pressed together, and how much may come out of it again (lib/moved). */
const ROOM = SIZES.at(-1)! - 1_024, MOST = 15_000_000;

const utf8 = new TextEncoder();
const pressed = async (b: Uint8Array<ArrayBuffer>): Promise<number> => (await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('gzip') as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer()).byteLength;

/** As many of them as one link has room for, the newest first. One that is too long for what is left stays behind by itself. */
export async function pack(talks: readonly Carried[], room = ROOM): Promise<{ text: string; n: number }> {
  const some: string[] = [];
  let used = 0, long = 0;
  for (const { id, at, q, n, file, text } of [...talks].sort((a, b) => b.at - a.at)) {
    const one = JSON.stringify({ id, at, q, n, ...(file ? { file } : {}), text }), bytes = utf8.encode(one);
    if (long + bytes.length > MOST) continue;
    // Together they are never larger than one by one.
    const size = await pressed(bytes);
    if (used + size > room) continue;
    used += size;
    long += bytes.length;
    some.push(one);
  }
  return { text: `${HEAD}\n[${some.join(',\n')}]`, n: some.length };
}

const talkIn = (text: string): Talk | null => { try { return isTalk(text) ? talkOf(text) : null; } catch { return null; } };

/** The talks in what came with a link. Null when it is something else, and without what is no talk. */
export function carriedIn(text: string): Carried[] | null {
  if (!text.startsWith(`${HEAD}\n`)) return null;
  let all: unknown;
  try { all = JSON.parse(text.slice(HEAD.length + 1)); } catch { return []; }
  return (Array.isArray(all) ? all as Partial<Carried>[] : []).flatMap((t) => (
    typeof t?.id === 'string' && ID.test(t.id) && Number.isSafeInteger(t.at) && t.at! > 0 && t.at! < 8.64e15 && Number.isSafeInteger(t.n) && t.n! > 0 && typeof t.q === 'string' && typeof t.text === 'string' && talkIn(t.text)
      ? [{ id: t.id, at: t.at!, q: t.q, n: t.n!, ...(typeof t.file === 'string' ? { file: t.file } : {}), text: t.text }] : []));
}

/** Whether everything in one talk is in the other one, which may have gone on from there. */
const within = (a: Talk, b: Talk): boolean => a.turns.length <= b.turns.length && a.turns.every((t, i) => t.q === b.turns[i]!.q && t.a === b.turns[i]!.a) && a.also.every((x) => b.also.some((y) => y.text === x.text));

/** Puts them with the ones that are here. A talk both have stays once, as the one that went on. Where it went on differently on
 * each of them, both are kept. `key` is null where nothing was kept before. */
export async function putTogether(came: readonly Carried[], { lock, key, place, may }: { lock: Lock; key: Uint8Array | null; place: Place; may: () => boolean }): Promise<{ put: number; known: number }> {
  const boxes = new Map((await place.all()).map((b) => [b.id, b])), mine = key ? (await listed(key, [...boxes.values()])).talks : [];
  let put = 0, known = 0;
  for (const { text, id: from, ...head } of came) {
    // The same answer is the last one in both, whatever the talk is called here.
    if (mine.some((m) => m.at === head.at && m.n === head.n)) { known++; continue; }
    const there = boxes.get(from), is = talkIn(text);
    let id = from, seen: Bytes | null = null;
    if (there) {
      const was = key && talkIn(await wordsIn(key, there).catch(() => ''));
      if (was && is && within(is, was) && !(within(was, is) && head.at > mine.find((m) => m.id === from)!.at)) { known++; continue; }
      if (was && is && within(was, is)) seen = there.head; else id = newId();
    }
    for (;;) {
      const box = await lockTalk(lock, id, head, text);
      if (!box) break;
      const did = await place.put(box, seen, may);
      if (did === 'no') return { put, known };
      // Another tab did something with it a moment ago.
      if (did === 'other') { id = newId(); seen = null; continue; }
      if (did === 'gone') { known++; break; }
      boxes.set(id, box);
      mine.push({ id, ...head });
      put++;
      break;
    }
  }
  return { put, known };
}
