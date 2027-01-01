// Answers handed to an app. Somebody has a key that was paid for in advance (lib/keybuy) and uses an app on another website
// that wants AI. The app opens a window of this site (public/app.js, /allow), the person says how many answers it may use,
// and it is handed that many signed numbers out of the key's list. The key stays here.
//   Each number is good for one answer and matches nothing else: the app can't make more of them or find the key, and this
// site can't tell from one which key it came from. Which ones it gets is left to chance: a terminal or another browser that
// has the same key uses them too, and nobody tells one what the other gave.
import { sha256 } from '@noble/hashes/sha2.js';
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
/** Listens to the app that opened this window and to nobody else. What it asks for first is what counts: it can't change the
 * number under the hand of somebody who is about to press. Null when no app opened this window. */
export function fromApp(on: (a: App | null) => void, frame: Frame): (() => void) | null {
  const by = frame.opener;
  if (!by) return null;
  const stop = () => frame.removeEventListener('message', hear);
  const hear = (e: Said) => {
    if (e.source !== by || !('answers' in Object(e.data))) return;
    stop();
    on(appFrom(e.data, e.origin));
  };
  frame.addEventListener('message', hear);
  by.postMessage({ allow: 'ready' }, '*');
  return stop;
}
/** Says something to that website and waits for its answer. Another website that took its place in the tab hears nothing: the
 * browser delivers only to the one that asked. */
function told(app: App, frame: Frame, message: unknown, heard: (data: object) => boolean, mostMs: number): Promise<boolean> {
  return new Promise((done) => {
    const end = (ok: boolean) => { clearTimeout(t); frame.removeEventListener('message', hear); done(ok); };
    const hear = (e: Said) => { if (e.source === frame.opener && e.origin === app.origin && heard(Object(e.data) as object)) end(true); };
    const t = setTimeout(() => end(false), mostMs);
    frame.addEventListener('message', hear);
    frame.opener?.postMessage(message, app.origin);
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
  keepOut(store, line, {});
}

/** Which numbers of a key were handed out from this browser, in short. It outlives the key: somebody who forgets it here and
 * pastes it again gets the whole list signed anew, and these are not to be handed to a second app. */
export const HANDED = 'orrery.handed/1';
const nameOf = (line: string): string => Array.from(sha256(new TextEncoder().encode(`orrery/handed/1 ${line}`)).slice(0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
const short = (p: SentPass): string => p.i.slice(0, 8);
type Handed = Record<string, string[]>;
const handed = (store: Store | null): Handed => { const all = read<Handed>(store, HANDED, {}); return typeof all === 'object' && !Array.isArray(all) ? all : {}; };
/** Keeps a list that was signed just now, without what was handed out before, by this window or another one meanwhile. */
export function keepSigned(store: Store | null, line: string, passes: SentPass[]): boolean {
  const gone = new Set(handed(store)[nameOf(line)]);
  return keepList(store, line, passes.filter((p) => !gone.has(short(p)))) && listOfKey(store, line) !== null;
}
/** The numbers a question went out with and that have not come back, by key, with the time. Nobody knows yet whether their
 * answer comes, so none of them is given away, and another tab asks with others. One that was out when its tab was closed
 * stays here until a question is asked with it. */
export const OUT = 'orrery.out/1';
type Out = Record<string, Record<string, number>>;
const outNow = (store: Store | null): Out => { const all = read<Out>(store, OUT, {}); return typeof all === 'object' && !Array.isArray(all) ? all : {}; };
export const isOut = (store: Store | null, line: string, p: SentPass): number | null => outNow(store)[nameOf(line)]?.[short(p)] ?? null;
function keepOut(store: Store | null, line: string, mine: Record<string, number>): void {
  const { [nameOf(line)]: _, ...others } = outNow(store), next = Object.keys(mine).length ? { ...others, [nameOf(line)]: mine } : others;
  try { if (Object.keys(next).length) store?.setItem(OUT, JSON.stringify(next)); else store?.removeItem(OUT); } catch { /* nothing was kept */ }
}
/** It goes out with a question at `at`, and null when it is back or used up. */
export function goesOut(store: Store | null, line: string, p: SentPass, at: number | null): void {
  const { [short(p)]: _, ...rest } = outNow(store)[nameOf(line)] ?? {};
  keepOut(store, line, at === null ? rest : { ...rest, [short(p)]: at });
}
const toGive = (store: Store | null, line: string): SentPass[] => { const gone = outNow(store)[nameOf(line)] ?? {}; return (listOfKey(store, line) ?? []).filter((p) => !(short(p) in gone)); };
/** How many answers of a key can be given away right now. */
export const givable = (store: Store | null, line: string): number => toGive(store, line).length;

/** So many answers off a key's list, any of them. They are off it before an app sees them, so none is handed out twice, and
 * nothing is taken when there are fewer than that. */
export function takeFrom(store: Store | null, line: string, n: number, chance: () => number = Math.random): SentPass[] {
  const all = toGive(store, line), taken: SentPass[] = [];
  if (n < 1 || all.length < n) return [];
  const was = handed(store), name = nameOf(line);
  while (taken.length < n) taken.push(...all.splice(Math.floor(chance() * all.length), 1));
  return write(store, HANDED, { ...was, [name]: [...(was[name] ?? []), ...taken.map(short)] }) && keepList(store, line, listOfKey(store, line)!.filter((p) => !taken.some((t) => t.i === p.i))) ? taken : [];
}

/** A key this browser can ask with, or a gift out of somebody's key (lib/gift): how many answers are left here, and how many
 * it came with. */
export type AtHand = { line: string; left: number; total: number };
/** The one with the fewest left, so that one is finished before the next is begun. A list is here only once its key was paid for.
 * `can`: only among those it says yes to. */
export function keyAtHand(store: Store | null, only: 'ork' | 'gift' | null = null, can: (line: string, l: SentPass[]) => boolean = () => true): AtHand | null {
  const all = Object.entries(lists(store)).filter(([line, l]) => /^(ork|gift)-\d+-/.test(line) && (!only || line.startsWith(only)) && Array.isArray(l) && l.length > 0 && can(line, l)).map(([line, l]) => ({ line, left: l.length, total: Number(line.split('-')[1]) }));
  return all.sort((a, b) => a.left - b.left)[0] ?? null;
}
/** This number was used, here or somewhere else. It is off the list, and no app is handed it when the list is signed again. */
export function spendOne(store: Store | null, line: string, p: SentPass): void {
  const was = handed(store), name = nameOf(line), mine = was[name] ?? [];
  if (!mine.includes(short(p))) write(store, HANDED, { ...was, [name]: [...mine, short(p)] });
  const l = listOfKey(store, line);
  if (l) keepList(store, line, l.filter((x) => x.i !== p.i));
  goesOut(store, line, p, null);
}

/** Which website was given how many, for the person to look up. Only this browser has it. */
export const GIVEN = 'orrery.given/1';
export type Given = { at: string; answers: number; when: string };
export const givenTo = (store: Store | null): Given[] => { const all = read<Given[]>(store, GIVEN, []); return Array.isArray(all) ? all.filter((g) => typeof g?.at === 'string' && Number.isInteger(g.answers) && typeof g.when === 'string') : []; };
export const noteGiven = (store: Store | null, g: Given): void => { write(store, GIVEN, [g, ...givenTo(store)].slice(0, 50)); };
export const forgetGiven = (store: Store | null): void => { try { store?.removeItem(GIVEN); } catch { /* nothing was kept */ } };

/** What a press on "Give" does. The list is signed first when this browser has none (`signed`). The app has to answer before
 * anything is taken for it. From the moment the numbers go out they count as given, whatever the app says after that: it could
 * keep them and say nothing. True once it has said that it has them. */
export async function give(o: { store: Store | null; line: string; app: App; n: number; frame: Frame; signed(): Promise<SentPass[]>; now?: () => Date; waitMs?: number }): Promise<boolean> {
  const { store, line, app, n, frame } = o, waitMs = o.waitMs ?? 6_000;
  if (!listOfKey(store, line) && !keepSigned(store, line, await o.signed())) throw new Error('This browser keeps nothing for this site, so nothing can be given from here.');
  if (!(await told(app, frame, { allow: 'there?' }, (d) => 'here' in d, waitMs))) throw new Error(`${app.at} isn\u2019t answering any more. Nothing was given. Go back to it and start again there.`);
  const passes = takeFrom(store, line, n);
  if (!passes.length) throw new Error('This key has fewer left now: another window gave some away. Look again.');
  noteGiven(store, { at: app.at, answers: n, when: (o.now?.() ?? new Date()).toISOString() });
  return told(app, frame, { allow: 'given', passes: passes.map(({ i, o: out }) => ({ i, o: out })) }, (d) => 'got' in d, waitMs);
}

/** A press this soon after the window came up was meant for what was there before. */
export const TOO_SOON_MS = 700;
type Focusing = { addEventListener(t: 'focus', f: () => void): void; removeEventListener(t: 'focus', f: () => void): void };
/** Says false now and true after a moment, and the same again whenever the window comes back to the front. */
export function afterAMoment(on: (ready: boolean) => void, frame: Focusing, ms = TOO_SOON_MS): () => void {
  let t: ReturnType<typeof setTimeout>;
  const wait = () => { on(false); clearTimeout(t); t = setTimeout(() => on(true), ms); };
  wait();
  frame.addEventListener('focus', wait);
  return () => { clearTimeout(t); frame.removeEventListener('focus', wait); };
}
