// Every talk that is kept in one browser, on its way to another one (lib/moved locks the box they travel in), and put beside the
// ones that are there. Both devices keep what they had, and each has a passkey of its own: no key goes along.
import { listed, lockTalk, wordsIn, type Head } from './locked.ts';
import { SIZES } from './moved.ts';
import { isTalk, talkOf, type Talk } from './talk.ts';
import { newId, same, type Bytes, type Lock, type Place } from './talkplace.ts';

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
    const size = await pressed(bytes);
    if (used + size > room) continue;
    used += size;
    long += bytes.length;
    some.push(one);
  }
  const whole = () => `${HEAD}\n[${some.join(',\n')}]`;
  // Together they are hardly ever larger than one by one.
  while (some.length > 1 && (await pressed(utf8.encode(whole()))) > room) some.pop();
  return { text: whole(), n: some.length };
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

const alike = (a: unknown, b: unknown): boolean => !a || JSON.stringify(a) === JSON.stringify(b);
/** Whether everything in one talk is in the other one, which may have gone on from there: every question and answer, the paper it
 * was about and the signatures. */
const within = (a: Talk, b: Talk): boolean => a.turns.length <= b.turns.length && a.also.every((x) => b.also.some((y) => y.text === x.text && alike(x.signed, y.signed)))
  && a.turns.every((t, i) => { const u = b.turns[i]!; return t.q === u.q && t.a === u.a && alike(t.file, u.file) && alike(t.signed, u.signed); });

/** Puts them with the ones that are here. A talk that is in another one, on either side, comes to that one, whatever the two are
 * called. Where it went on differently on each of them, both are kept. `off`: keeping them was turned off in the meantime. */
export async function putTogether(came: readonly Carried[], { lock, key, place, may }: { lock: Lock; key: Uint8Array; place: Place; may: () => boolean }): Promise<{ put: number; known: number; off: boolean }> {
  const boxes = new Map((await place.all()).map((b) => [b.id, b])), mine = new Map((await listed(key, [...boxes.values()])).talks.map((t) => [t.id, t])), read = new Map<string, Talk | null>(), put = new Set<string>();
  const wordsOf = async (id: string): Promise<Talk | null> => {
    if (!read.has(id)) read.set(id, talkIn(await wordsIn(key, boxes.get(id)!).catch(() => '')));
    return read.get(id)!;
  };
  let known = 0;
  for (const { text, id: from, ...head } of came) {
    const is = talkIn(text);
    if (!is) continue;
    const in_: string[] = [];
    let here = false;
    for (const m of [...mine.values()].filter((x) => x.q === head.q)) {
      const was = await wordsOf(m.id);
      if (!was) continue;
      if (within(is, was)) { here = true; break; }
      if (within(was, is)) in_.push(m.id);
    }
    if (here) { known++; continue; }
    let id = in_.includes(from) ? from : in_[0] ?? (boxes.has(from) ? newId() : from), seen: Bytes | null = in_.length ? boxes.get(id)!.head : null;
    for (;;) {
      const box = await lockTalk(lock, id, head, text);
      if (!box) break;
      const did = await place.put(box, seen, may);
      if (did === 'no') return { put: put.size, known, off: true };
      // Another tab went on with it a moment ago, or took it out: what is there stays as it is, and this one goes beside it.
      if (did !== 'put') { id = newId(); seen = null; continue; }
      boxes.set(id, box);
      mine.set(id, { id, ...head });
      read.set(id, is);
      put.add(id);
      // What it went on from is in it now.
      for (const old of in_) if (old !== id && same(boxes.get(old)?.head, (await place.all()).find((b) => b.id === old)?.head)) { await place.drop(old); mine.delete(old); boxes.delete(old); put.delete(old); }
      break;
    }
  }
  return { put: put.size, known, off: false };
}
