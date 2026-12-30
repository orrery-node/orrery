// Every talk that is kept, as one text to ask about: what was asked and what was answered, the newest first. It is put together in
// the browser, once somebody has opened the list with their passkey, and of it the parts closest to the question go along.
import { ALL } from './attach.ts';
import { askedOf } from './notes.ts';
import { dayOf, talkOf } from './talk.ts';
import { standIns, staying, type Found, type Hidden } from './veil.ts';

/** A question is asked about so much at the most (lib/attach). */
const MOST = 900_000, PART = 800;
const short = (q: string) => (q.length > 90 ? `${q.slice(0, q.lastIndexOf(' ', 88) + 1 || 88).trimEnd()}\u2026` : q);
const inLine = (s: string) => s.replace(/\s+/g, ' ').trim();
/** A long answer in parts, cut between two paragraphs or after a sentence. */
function parts(answer: string): string[] {
  const out: string[] = [];
  for (const line of answer.split('\n').map(inLine).filter(Boolean)) {
    for (const s of line.length > PART ? line.match(/[\s\S]{1,700}(?:[.;!?\u3002](?=\s|$)|$)|[\s\S]{1,700}/g)! : [line]) {
      if (out.length && out.at(-1)!.length + s.length < PART) out[out.length - 1] += ` ${s.trim()}`; else out.push(s.trim());
    }
  }
  return out;
}

/** What stayed on this computer when each of them was had, by hand too: an answer has the real name in it again, and without the
 * paper beside it nobody would know it for one. Each talk had a Person A of its own, so all of them get new stand-ins. */
function stayed(all: readonly Hidden[], text: string): Hidden[] {
  const found = new Map<string, Found>();
  for (const { kind, show, words } of all) {
    const key = `${kind} ${show.toLowerCase()}`, was = found.get(key);
    found.set(key, { kind, show, words: [...new Set([...(was?.words ?? []), ...words])].sort((a, b) => b.length - a.length) });
  }
  return standIns([...found.values()].filter((f) => f.words.some((w) => text.includes(w))), text);
}

/** `n`: how many of them are in it. The papers are left out, because each has names in it that stayed on this computer, and so
 * are the notes that went along. Every part says which day it is from and what it answers, since it can go without the others. */
export function together(kept: readonly { at: number; text: string }[]): { text: string; n: number; hidden: Hidden[] } {
  let text = ALL, n = 0;
  const hidden: Hidden[] = [];
  for (const { at, text: words } of kept) {
    let talk: ReturnType<typeof talkOf> = null;
    try { talk = talkOf(words); } catch { /* it was changed */ }
    if (!talk) continue;
    const day = dayOf(new Date(at)), { turns, also } = talk, said = turns.flatMap((t, i) => {
      const q = inLine(askedOf(t.q).q);
      return [t.a, ...(i ? [] : also.map((a) => a.text))].flatMap((a, j) => parts(a).map((p, k) => (j || k ? `${day}, more on \u201c${short(q)}\u201d: ${p}` : `${day}. I asked: ${q}\nThe answer: ${p}`)));
    }).join('\n\n');
    if (text.length + said.length + 2 > MOST) continue;
    text += `\n\n${said}`;
    n++;
    // Something somebody chose to send in one of them is looked at anew.
    hidden.push(...turns.flatMap((t) => staying(t.file?.hidden)));
  }
  return { text, n, hidden: stayed(hidden, text) };
}
