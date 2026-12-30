// The frame's half of public/private.js: a question box that stands on somebody else's website. A browser keeps the two
// apart, so that page can't read what is asked here. It hands over its title, its words and up to three questions, and is told
// one of two heights. Nothing it hands over leaves this computer before somebody asks.
import { NO_NAME } from './thispage.ts';

export type Host = { page: string; words: string; asks: string[]; tone: 'light' | 'dark'; /** The website the box is on. */ at: string };
export const MOST_ASKS = 3, ASK_CHARS = 90;
/** How tall the box is once somebody has asked, whatever the answer is. */
export const OPEN_TALL = 420;

const line = (t: unknown, most: number): string => (typeof t === 'string' ? t.replace(/[\s\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim().slice(0, most).trim() : '');
const hostOf = (origin: string): string => { try { return new URL(origin).host; } catch { return ''; } };

/** What a page handed over, or null when it is something else. */
export function hostFrom(data: unknown, origin: string): Host | null {
  const d = data as Partial<Record<keyof Host, unknown>> | null;
  if (typeof d !== 'object' || d === null || typeof d.words !== 'string') return null;
  const asks = (Array.isArray(d.asks) ? d.asks : []).map((q) => line(q, ASK_CHARS)).filter(Boolean);
  return { page: line(d.page, 80) || NO_NAME, words: d.words, asks: [...new Set(asks)].slice(0, MOST_ASKS), tone: d.tone === 'light' ? 'light' : 'dark', at: hostOf(origin) };
}

type Said = { source: unknown; origin: string; data: unknown };
type Frame = {
  parent: { postMessage(message: unknown, origin: string): void };
  addEventListener(t: 'message', f: (e: Said) => void): void;
  removeEventListener(t: 'message', f: (e: Said) => void): void;
};
/** Listens to the page this box is on, and to nobody else. Returns what stops it, or null when it is on no page. */
export function fromHost(on: (h: Host) => void, frame: Frame = window as unknown as Frame): (() => void) | null {
  if ((frame.parent as unknown) === frame) return null;
  const take = (e: Said) => { const h = e.source === frame.parent ? hostFrom(e.data, e.origin) : null; if (h) on(h); };
  frame.addEventListener('message', take);
  frame.parent.postMessage({ box: 'ready' }, '*');
  return () => frame.removeEventListener('message', take);
}
/** Tells that page how tall the box is: as tall as it is until somebody asks, and one height from then on, whatever is
 * asked, answered or cleared away after that. So it can't count questions, nor tell a long answer from a short one. */
export function heights(frame?: Pick<Frame, 'parent'>): { before(tall: number): void; asked(): void } {
  let open = false;
  const tell = (tall: number) => (frame ?? (window as unknown as Frame)).parent.postMessage({ tall: Math.ceil(tall) }, '*');
  return { before: (tall) => { if (!open) tell(tall); }, asked: () => { if (!open) { open = true; tell(OPEN_TALL); } } };
}

/** What the box does next with the words of the page it is on. They stand beside the question until somebody asks; a page that
 * has none any more takes the ones before it away; and what is being said (that five questions were asked, say) stays. */
export function wordsNext(s: { /** The page's words, or null before the page spoke. */ words: string | null; /** They are the ones that were taken last. */ same: boolean; file: boolean; run: boolean; error: boolean }): 'take' | 'drop' | null {
  if (s.run || s.words === null) return null;
  if (!s.words.trim()) return s.file ? 'drop' : null;
  return s.same && (s.file || s.error) ? null : 'take';
}
/** What a press does: a question about a page never goes without the page. */
export function pressed(s: { off: boolean; run: boolean; busy: boolean; words: boolean; file: boolean }): 'nothing' | 'hold' | 'read and hold' | 'ask' {
  if (s.off || (s.run && s.busy)) return 'nothing';
  if (s.run || (!s.busy && (!s.words || s.file))) return 'ask';
  return s.busy ? 'hold' : 'read and hold';
}

/** The header a question from such a box has, so that all of them together can't use up what the site pays in a day. */
export const BOX_HEADER = 'x-orrery-box';
/** The one line an owner puts on their page. */
export const ONE_TAG = '<script async src="https://orrerynode.com/private.js"></script>';

/** A question that is turned away, said to somebody on another website: they came to read a page, and a router of their own is
 * no answer to them. */
export const inTheBox = (no: string): string => (no.includes('router') ? `${no.split('. ')[0]}. Try again ${/ten minutes/.test(no) ? 'in a few minutes' : 'tomorrow'}.` : no);
