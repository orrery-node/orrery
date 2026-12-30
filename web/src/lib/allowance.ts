// Answers handed to an app. Somebody has a key that was paid for in advance (lib/keybuy) and uses an app on another website
// that wants AI. The app opens a window of this site (public/app.js, /allow), the person says how many answers it may use,
// and it is handed that many signed numbers out of the key's list. The key stays here.
//   Each number is good for one answer and matches nothing else: the app can't make more of them or find the key, and this
// site can't tell from one which key it came from. They are taken from the end of the list, because a terminal that has the
// same key uses them from the front.
import type { SentPass } from './holderday.ts';

export const MOST_AT_ONCE = 100;
/** What the window offers besides what the app asked for. */
export const SIZES: readonly number[] = [5, 20, 50, 100];

export type App = { at: string; origin: string; answers: number };
/** The app that opened the window and how many answers it wants, or null when it says neither. Which website it is comes from
 * the browser and not from the app. */
export function appFrom(data: unknown, origin: string): App | null {
  const n = (data as { answers?: unknown } | null)?.answers;
  let u: URL;
  try { u = new URL(origin); } catch { return null; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) return null;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 1) return null;
  return { at: u.host, origin: u.origin, answers: Math.min(MOST_AT_ONCE, Math.floor(n)) };
}
/** The sizes to choose from: what was asked for, some others, and nothing beyond what the key has left. */
export function choices(asked: number, left: number): number[] {
  const fit = [...new Set([asked, ...SIZES])].filter((n) => n <= left).sort((a, b) => a - b);
  return fit.length ? fit : left > 0 ? [left] : [];
}

type Said = { source: unknown; origin: string; data: unknown };
type Opener = { postMessage(message: unknown, origin: string): void };
export type Frame = { opener: Opener | null; addEventListener(t: 'message', f: (e: Said) => void): void; removeEventListener(t: 'message', f: (e: Said) => void): void };
/** Listens to the app that opened this window and to nobody else. Null when none did. */
export function fromApp(on: (a: App | null) => void, frame: Frame): (() => void) | null {
  const by = frame.opener;
  if (!by) return null;
  const hear = (e: Said) => { if (e.source === by && 'answers' in Object(e.data)) on(appFrom(e.data, e.origin)); };
  frame.addEventListener('message', hear);
  by.postMessage({ allow: 'ready' }, '*');
  return () => frame.removeEventListener('message', hear);
}
/** Hands them to that website and waits until it says it has them. Another website that took its place in the tab gets nothing:
 * the browser delivers only to the one that asked. */
export function hand(app: App, passes: SentPass[], frame: Frame, mostMs = 4_000): Promise<boolean> {
  return new Promise((done) => {
    const end = (ok: boolean) => { clearTimeout(t); frame.removeEventListener('message', hear); done(ok); };
    const hear = (e: Said) => { if (e.source === frame.opener && e.origin === app.origin && 'got' in Object(e.data)) end((e.data as { got: unknown }).got === passes.length); };
    const t = setTimeout(() => end(false), mostMs);
    frame.addEventListener('message', hear);
    frame.opener?.postMessage({ allow: 'given', passes: passes.map(({ i, o }) => ({ i, o })) }, app.origin);
  });
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const read = <T>(store: Store | null, name: string, empty: T): T => { try { return (JSON.parse(store?.getItem(name) ?? 'null') as T | null) ?? empty; } catch { return empty; } };
const write = (store: Store | null, name: string, v: unknown): boolean => { try { store!.setItem(name, JSON.stringify(v)); return true; } catch { return false; } };

/** The signed lists of the keys in this browser, by key. */
export const LISTS = 'orrery.lists/1';
type Lists = Record<string, SentPass[]>;
const lists = (store: Store | null): Lists => { const all = read<Lists>(store, LISTS, {}); return typeof all === 'object' && !Array.isArray(all) ? all : {}; };
/** What is left of a key's list, or null when this browser never had it signed. */
export const listOfKey = (store: Store | null, line: string): SentPass[] | null => (Array.isArray(lists(store)[line]) ? lists(store)[line] : null);
export const keepList = (store: Store | null, line: string, passes: SentPass[]): boolean => write(store, LISTS, { ...lists(store), [line]: passes });
export function dropList(store: Store | null, line: string): void {
  const { [line]: _, ...rest } = lists(store);
  try { if (Object.keys(rest).length) store?.setItem(LISTS, JSON.stringify(rest)); else store?.removeItem(LISTS); } catch { /* nothing was kept */ }
}
/** So many answers off the end of a key's list. They are off it before an app sees them, so none is handed out twice. */
export function takeFrom(store: Store | null, line: string, n: number): SentPass[] {
  const all = listOfKey(store, line) ?? [], taken = all.slice(Math.max(0, all.length - n));
  return taken.length && keepList(store, line, all.slice(0, all.length - taken.length)) ? taken : [];
}
/** The app never said it has them. */
export const putBack = (store: Store | null, line: string, passes: SentPass[]): boolean => keepList(store, line, [...(listOfKey(store, line) ?? []), ...passes]);

/** Which website was given how many, for the person to look up. Only this browser has it. */
export const GIVEN = 'orrery.given/1';
export type Given = { at: string; answers: number; when: string };
export const givenTo = (store: Store | null): Given[] => { const all = read<Given[]>(store, GIVEN, []); return Array.isArray(all) ? all.filter((g) => typeof g?.at === 'string' && Number.isInteger(g.answers) && typeof g.when === 'string') : []; };
export const noteGiven = (store: Store | null, g: Given): void => { write(store, GIVEN, [g, ...givenTo(store)].slice(0, 50)); };
export const forgetGiven = (store: Store | null): void => { try { store?.removeItem(GIVEN); } catch { /* nothing was kept */ } };
