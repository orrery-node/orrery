// What an AI should know about whoever asks, written down once and kept in their own browser. This site never gets it. A
// question takes along the few lines that have to do with it, inside its seal, and the page shows which ones went.
import { meant, terms } from './closest.ts';

export type Note = { t: string; /** Goes with every question, whatever it is about. */ every?: true };
export const MOST_NOTES = 40, NOTE_CHARS = 200;
/** As many lines as one question takes along of those that fit it. */
const MOST_FIT = 4;
/** The box for a typed question has room for so much of them beside it, in bytes: three for a Korean letter. */
const MOST_BYTES = 1_800;
const sizeOf = (t: string): number => new TextEncoder().encode(JSON.stringify(t)).length + 3;

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
const KEPT = 'orrery-notes', HEAD = 'Notes for my AI, from my other device';

/** What a line can hold that nobody sees: control characters, the marks that turn the direction of the text around, and
 * letters without a shape, which somebody else's link could spell a sentence with. The joints of an emoji and of Persian stay. */
const UNSEEN = /(?!\s)\p{Cc}|(?![\u200c\u200d\ufe0e\ufe0f])\p{Default_Ignorable_Code_Point}/gu;
/** One line of somebody's own, without what a list puts in front of it. */
const line = (t: unknown): string => (typeof t === 'string' ? t.replace(UNSEEN, '').replace(/\s+/g, ' ').replace(/^ ?(?:[-*\u2022] )*/, '').trim().slice(0, NOTE_CHARS).replace(/[\ud800-\udbff]$/, '').trim() : '');
/** Notes out of anything, each once. */
export function tidy(list: unknown): Note[] {
  const out = new Map<string, Note>();
  for (const x of Array.isArray(list) ? (list as (Partial<Note> | null)[]) : []) { const t = line(x?.t); if (t && out.size < MOST_NOTES) out.set(t, { t, ...(x!.every === true || out.get(t)?.every ? { every: true as const } : {}) }); }
  return [...out.values()];
}

/** The notes in this browser. One that keeps nothing has none. */
export function notesHere(store: Store | null): Note[] {
  try { return tidy(JSON.parse(store?.getItem(KEPT) ?? '[]')); } catch { return []; }
}
/** Whether they could be kept. */
export function keepNotes(store: Store | null, notes: Note[]): boolean {
  try {
    if (!store) return false;
    if (notes.length) store.setItem(KEPT, JSON.stringify(tidy(notes))); else store.removeItem(KEPT);
    return true;
  } catch {
    return false;
  }
}

/** Notes that came from another device, beside the ones that are here: what is new, and how much of it there is room for. One
 * that is here already stays as it is here. */
export function joined(notes: Note[], came: Note[]): { all: Note[]; fresh: Note[]; room: number } {
  const fresh = came.filter((c) => !notes.some((n) => n.t === c.t)), room = Math.max(0, MOST_NOTES - notes.length);
  return { all: [...notes, ...fresh.slice(0, room)], fresh, room };
}

/** The notes that go with a question: the ones for every question, and then the closest to it, by the words both have and the
 * words that stand for the same. Found on this computer. */
export function fitting(notes: Note[], question: string): Note[] {
  // A question about any cost looks for the sign of money too, and that alone says nothing about whoever asks.
  const want = meant(question).map((word) => new Map([...word].filter(([t]) => t !== '$'))), near = notes.filter((n) => !n.every).map((n, i) => {
    const has = new Set(terms(n.t, true));
    return { n, i, score: want.reduce((sum, word) => sum + Math.max(0, ...[...word].map(([t, weight]) => (has.has(t) ? weight : 0))), 0) };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, MOST_FIT).map((x) => x.n);
  let left = MOST_BYTES;
  return [...notes.filter((n) => n.every), ...near].filter((n) => { const size = sizeOf(n.t); return size <= left && ((left -= size), true); });
}

const MARK = '\n\nAbout me:\n- ';
/** Those lines as they stand under a question. */
export const under = (notes: Note[]): string => (notes.length ? `${MARK}${notes.map((n) => n.t).join('\n- ')}` : '');
/** The question as it goes, with those lines under it. They are part of what is asked, so a saved talk has them too. */
export const withNotes = (question: string, notes: Note[]): string => (notes.length ? `${question.trim()}${under(notes)}` : question);
/** And taken apart again, to be shown. */
export function askedOf(question: string): { q: string; about: string[] } {
  const i = question.indexOf(MARK);
  return i < 0 ? { q: question, about: [] } : { q: question.slice(0, i), about: question.slice(i + MARK.length).split('\n- ') };
}

/** The same question once more, after nobody answered it: without a line that was taken out or left out since then. */
export function onceMore(question: string, notes: Note[], out: readonly string[]): string {
  const { q, about } = askedOf(question);
  return withNotes(q, notes.filter((n) => about.includes(n.t) && !out.includes(n.t)));
}

/** The notes on their way to another device (lib/moved), and out of what came. Null when it is something else. */
export const notesText = (notes: Note[]): string => `${HEAD}\n${JSON.stringify(notes)}`;
export function notesIn(text: string): Note[] | null {
  if (!text.startsWith(`${HEAD}\n`)) return null;
  try { return tidy(JSON.parse(text.slice(HEAD.length + 1))); } catch { return []; }
}
