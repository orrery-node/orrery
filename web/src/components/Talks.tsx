'use client';

import { useEffect, useRef, useState } from 'react';
import { isAll } from '@/lib/attach';
import type { Carried } from '@/lib/carry';
import { askedOf } from '@/lib/notes';
import type { Readable, Talk } from '@/lib/locked';
import { keeps, LOCK, lockHere, mayLock, newId, placeIn, same, setLock, type Box, type Bytes, type Lock } from '@/lib/talkplace';
import type { Hidden } from '@/lib/veil';
import MoveIt from './MoveIt';
import type { Run } from './useAsk';

const storeHere = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const place = placeIn(() => window.indexedDB);
const by = () => navigator.credentials, host = () => location.hostname;

type List = { key: Bytes; boxes: Box[]; talks: Talk[]; shut: number };
/** The talk on the page: the box it has, what this tab last put in it, and whether it is left out. */
type This = { id: string; seen: Bytes | null; out: boolean };
const NOTHING = 'This browser keeps nothing for this site, so your talks can\u2019t be kept here.', NOT_NOW = 'Your talks can\u2019t be opened right now. Try again in a moment.', NOT_MADE = 'A passkey can\u2019t be used for this right now. Try again in a moment.', NOT_ALL = 'They could not all be put away here. The device they came from still has them.';

/** Puts every answered talk on the page away, locked, once somebody has set a passkey up for it. What is kept is the talk as
 * a file would have it. The key that opens them is in memory while the list is open, and nowhere else. */
export function useTalks(run: Run | null, busy: boolean, open: (text: string, kept: { id: string; head: Bytes }) => Promise<boolean>, /** All of them, to ask about. */ bring: (name: string, words: string, hidden: Hidden[]) => void = () => undefined) {
  const [lock, setLocked] = useState<Lock | null>(null), [may, setMay] = useState(false), [out, setOut] = useState(false), [held, setHeld] = useState(false), [miss, setMiss] = useState<'long' | 'failed' | 'stays' | null>(null);
  const [setting, setSetting] = useState(false), [list, setListed] = useState<List | null>(null), [asking, setAsking] = useState(false), [error, setError] = useState<string | null>(null), [stuck, setStuck] = useState(false);
  /** What came from another device and waits for a yes, and what became of it. */
  const [came, setCame] = useState<Carried[] | null>(null), [added, setAdded] = useState<{ put: number; known: number } | null>(null), [putting, setPutting] = useState(false);
  const it = useRef<This | null>(null), last = useRef(''), opened = useRef(0), line = useRef<Promise<unknown>>(Promise.resolve());
  /** A passkey that was made and has to be used once more before it gives its key. */
  const half = useRef<{ cred: Bytes; name: string } | null>(null);
  const unlocked = useRef<List | null>(null), going = useRef(false), now = useRef<Lock | null>(null), closed = useRef(0);
  /** The key goes when the list does. */
  const setList = (l: List | null) => { if (unlocked.current && unlocked.current.key !== l?.key) unlocked.current.key.fill(0); unlocked.current = l; setListed(l); };

  useEffect(() => {
    const read = () => setLocked((was) => { const l = lockHere(storeHere()); return l && was && same(l.pub, was.pub) ? was : l; });
    const other = (e: StorageEvent) => { if (e.key === LOCK || e.key === null) read(); };
    read();
    let on = true;
    void mayLock().then((yes) => { if (on) setMay(yes); });
    // Another tab can turn it on, and off.
    window.addEventListener('storage', other);
    return () => { on = false; window.removeEventListener('storage', other); closed.current++; unlocked.current?.key.fill(0); };
  }, []);
  // A press has to reach the passkey at once, so what asks it is there before.
  useEffect(() => { if (lock || setting || came) void Promise.all([import('@/lib/passkey'), import('@/lib/locked'), ...(came ? [import('@/lib/carry')] : [])]).catch(() => undefined); }, [lock, setting, came]);

  const never = () => {
    setSetting(false);
    setError(null);
    const made = half.current;
    half.current = null;
    if (made) void import('@/lib/passkey').then((p) => p.forget(host(), made.cred)).catch(() => undefined);
  };
  /** Another talk is on the page: one that has a box already, or one that nothing is kept of yet. */
  const anew = (t: This | null) => { it.current = t; last.current = ''; setHeld(!!t); setMiss(null); };
  useEffect(() => {
    now.current = lock;
    anew(null);
    setList(null);
    setError(null);
    setStuck(false);
    if (lock) setSetting(false); else setAdded(null);
  }, [lock]);
  const none = !run;
  useEffect(() => {
    setAdded(null);
    if (none) { anew(null); opened.current = 0; never(); }
    // The list is for a page with nothing on it. Once a question is on its way, it is locked again.
    else setList(null);
  }, [none]);
  useEffect(() => { going.current = !none || busy; }, [none, busy]);
  const nth = run?.opened ? run.nth ?? 0 : 0;
  useEffect(() => {
    if (!nth || nth === opened.current) return;
    opened.current = nth;
    anew(run!.kept ? { id: run!.kept.id, seen: run!.kept.head, out: false } : null);
  }, [nth]);

  // A talk about all the others has them in it, and would put them all in one box again.
  const whole = !!run && [run.file, ...run.before.map((t) => t.file)].some(isAll);
  useEffect(() => {
    if (!lock || out || whole || busy || !run?.paid || run.opened || !run.text) return;
    const is = JSON.stringify([run.before.length, run.also.length, run.q, run.text, !!run.signed]);
    if (is === last.current) return;
    last.current = is;
    const t = (it.current ??= { id: newId(), seen: null, out: false }), here = () => it.current === t;
    line.current = line.current.then(async () => {
      const [{ dayOf, talkText }, { talkOfRun }, { toSave }, { lockTalk }] = await Promise.all([import('@/lib/talk'), import('@/lib/talkrun'), import('@/lib/signedby'), import('@/lib/locked')]), day = new Date();
      const file = run.file ?? run.before.find((x) => x.file)?.file, text = talkText(await toSave(talkOfRun(run, dayOf(day)))), head = { at: day.getTime(), q: askedOf(run.before[0]?.q ?? run.q).q, n: run.before.length + 1 + run.also.length, ...(file ? { file: file.name } : {}) };
      // Asked at the last moment: it may have been left out by now, or turned off in another tab.
      const still = () => !t.out && same(lockHere(storeHere())?.pub, lock.pub);
      for (;;) {
        const box = await lockTalk(lock, t.id, head, text);
        if (!box) { if (here()) setMiss('long'); return; }
        const did = await place.put(box, t.seen, still);
        // Another tab went on with the same talk. Both ways it went are kept.
        if (did === 'other') { t.id = newId(); t.seen = null; continue; }
        if (did === 'put') t.seen = box.head;
        // It was removed in another tab, and stays removed.
        if (did === 'gone') t.out = true;
        if (here() && did !== 'no') { setHeld(did === 'put'); setMiss(null); if (did === 'gone') setOut(true); }
        return;
      }
    }).catch(() => { if (here()) setMiss('failed'); });
  }, [run, busy, lock, out]);

  /** Not this one. What is kept of it already goes. */
  const leaveOut = () => {
    setOut(true);
    setHeld(false);
    setMiss(null);
    const t = it.current;
    if (!t) return;
    t.out = true;
    // Whoever said no is told when it is still there.
    line.current = line.current.then(() => place.drop(t.id)).catch(() => { if (it.current === t) { setHeld(true); setMiss('stays'); } });
  };
  /** By a new name, so that what was still on its way when it was left out stays out. */
  const keepIt = () => { anew(null); setOut(false); };

  /** Makes a passkey for it. With `more`, what came from another device is put in as well. */
  const start = async (more: Carried[] | null = null) => {
    if (asking) return;
    setAsking(true);
    setError(null);
    const theirs = () => { const l = lockHere(storeHere()); if (l) setLocked(l); return !!l; };
    try {
      // Another tab may have set it up since this was opened.
      if (theirs()) return;
      if (!keeps(storeHere())) throw new Error(NOTHING);
      await place.all().catch(() => { throw new Error(NOTHING); });
      const [pass, { openHalf }] = await Promise.all([import('@/lib/passkey'), import('@/lib/locked')]);
      try {
        let key: Bytes | null = null;
        if (!half.current) {
          const name = pass.passkeyName(new Date()), made = await pass.setUp(by(), host(), name);
          half.current = { cred: made.cred, name };
          if (!made.can) throw new Error(pass.CANT);
          key = made.key;
        }
        const { cred, name } = half.current, k = key ?? (await pass.keyAgain(by(), host(), cred)), l = { cred, name, pub: openHalf(k) };
        // Boxes from a lock that is gone, which nothing opens any more.
        if (!lockHere(storeHere())) await place.clear();
        if (theirs()) void pass.forget(host(), cred);
        else if (!setLock(storeHere(), l)) throw new Error(NOTHING);
        else {
          setLocked(l);
          if (more) await putIn(more, l, k).catch(() => setError(NOT_ALL));
        }
        k.fill(0);
        half.current = null;
        // Asks the browser not to clear them when it runs out of room. It can say no.
        void navigator.storage?.persist?.().catch(() => false);
      } catch (e) {
        const made = half.current;
        if (pass.turnedAway(e)) { if (made) setError('Your passkey is made. Press once more and use it to finish.'); return; }
        half.current = null;
        if (made) void pass.forget(host(), made.cred);
        const said = (e as Error).message, why = [pass.CANT, pass.NOT_IT].includes(said) ? pass.CANT : said === NOTHING ? NOTHING : NOT_MADE;
        setError(made ? `${why} The passkey it made, \u201c${made.name}\u201d, opens nothing, and you can delete it.` : why);
      }
    } catch (e) {
      setError((e as Error).message === NOTHING ? NOTHING : 'The part that asks for your passkey could not be loaded. Try again in a moment.');
    } finally {
      setAsking(false);
    }
  };
  /** Puts what came with the ones that are here. */
  const putIn = async (some: Carried[], l: Lock, key: Bytes): Promise<void> => {
    setPutting(true);
    const did = await import('@/lib/carry').then((c) => c.putTogether(some, { lock: l, key, place, may: () => same(lockHere(storeHere())?.pub, l.pub) })).finally(() => setPutting(false));
    // Turned off in another tab: they still wait here.
    if (did.off) return;
    // Another link may have brought more in the meantime.
    setCame((c) => { const rest = c?.filter((t) => !some.includes(t)) ?? []; return rest.length ? rest : null; });
    setAdded(did);
  };
  /** Opens the list. With `more`, what came from another device is put in first. */
  const show = async (more: Carried[] | null = null) => {
    if (asking || !lock) return;
    setAsking(true);
    setError(null);
    setStuck(false);
    if (!more) setAdded(null);
    let key = null as Bytes | null, why = NOT_NOW, not = null as string | null;
    const since = closed.current;
    try {
      const [pass, { listed, opens }] = await Promise.all([import('@/lib/passkey'), import('@/lib/locked')]);
      try {
        key = unlocked.current?.key.slice() as Bytes | undefined ?? await pass.keyAgain(by(), host(), lock.cred);
        if (!opens(key, lock)) throw new Error(pass.NOT_IT);
        if (more) await putIn(more, lock, key).catch(() => { not = NOT_ALL; });
        const boxes = await place.all(), l = { key, boxes, ...(await listed(key, boxes)) };
        // A question went out while the passkey was asked for, or another tab turned it off.
        // Or somebody closed the list, or the page, while they were put in.
        if (going.current || now.current !== lock || closed.current !== since) key.fill(0);
        else setList(l);
        if (not) setError(not);
      } catch (e) {
        if (pass.turnedAway(e)) why = `Your talks are still locked. \u201c${lock.name}\u201d is the passkey that opens them, and if you deleted it, nothing does.`;
        else if ((e as Error).message === pass.NOT_IT) why = pass.NOT_IT;
        throw e;
      }
    } catch {
      key?.fill(0);
      setStuck(true);
      setError(why);
    } finally {
      setAsking(false);
    }
  };
  /** Talks from another device: they wait here until somebody says yes to them. */
  const receive = (some: Carried[]) => { setAdded(null); setError(null); setCame((c) => [...(c ?? []), ...some.filter((t) => !c?.some((x) => x.id === t.id && x.at === t.at))]); };
  const takeIn = () => void (lock ? show(came) : start(came));
  const leaveThem = () => { never(); setCame(null); setAdded(null); };
  /** All of them as words, for another device. */
  const pack = async (): Promise<{ text: string; n: number }> => {
    const l = unlocked.current, [{ wordsIn }, { pack: fit }] = await Promise.all([import('@/lib/locked'), import('@/lib/carry')]), all: Carried[] = [];
    if (!l) throw new Error(NOT_NOW);
    for (const t of l.talks) await wordsIn(l.key, l.boxes.find((b) => b.id === t.id)!).then((text) => void all.push({ ...t, text }), () => undefined);
    const some = await fit(all);
    if (!some.n) throw new Error(NOT_NOW);
    return some;
  };
  const close = () => { closed.current++; setList(null); setError(null); setAdded(null); };
  /** Opens one on the page, to go on with. The list stays when it didn't work. */
  const take = async (t: Talk): Promise<void> => {
    setError(null);
    const l = unlocked.current, box = l?.boxes.find((b) => b.id === t.id);
    if (!l || !box) return;
    let text: string;
    try {
      text = await (await import('@/lib/locked')).wordsIn(l.key, box);
    } catch {
      return setError('That talk can\u2019t be opened: its box was changed.');
    }
    if (await open(text, { id: box.id, head: box.head })) setOut(false);
  };
  const all = async (): Promise<void> => {
    setError(null);
    const l = unlocked.current;
    if (!l) return;
    try {
      const [{ wordsIn }, { together }] = await Promise.all([import('@/lib/locked'), import('@/lib/alltalks')]), said: { at: number; text: string }[] = [];
      for (const t of l.talks) said.push({ at: t.at, text: await wordsIn(l.key, l.boxes.find((b) => b.id === t.id)!).catch(() => '') });
      if (unlocked.current !== l) return;
      const { text, n, hidden } = together(said);
      if (!n) throw new Error();
      bring(n === l.talks.length ? `Your ${n} talks` : `${n} of your ${l.talks.length} talks`, text, hidden);
      close();
    } catch {
      setError(NOT_NOW);
    }
  };
  const drop = async (t: Talk): Promise<void> => {
    setError(null);
    try {
      await place.drop(t.id);
    } catch {
      return setError('That one could not be removed. Try again in a moment.');
    }
    const l = unlocked.current;
    if (l) setList({ ...l, boxes: l.boxes.filter((b) => b.id !== t.id), talks: l.talks.filter((x) => x.id !== t.id) });
  };
  /** Whether they are gone. The lock goes first, so that nothing is put away behind it. */
  const stop = async (): Promise<boolean> => {
    if (!lock) return true;
    setLock(storeHere(), null);
    try {
      await place.clear();
    } catch {
      setLock(storeHere(), lock);
      setError('They could not be removed. Try again in a moment.');
      return false;
    }
    setLocked(null);
    void import('@/lib/passkey').then((p) => p.forget(host(), lock.cred)).catch(() => undefined);
    return true;
  };
  return {
    on: !!lock, name: lock?.name ?? '', may: may && !lock, out, held, miss, /** All of it is kept, up to the last answer. */ safe: held && !miss, whole, leaveOut, keepIt, setting: setting && !lock, asking, putting, error, stuck, list,
    /** Somebody put the talk on the page away, and with it what they said about keeping it. */
    fresh: () => setOut(false),
    ask: () => { setError(null); setSetting(true); }, never, start: () => start(), show: () => show(), close, take, all, drop, stop,
    came, added, receive, takeIn, leaveThem, pack,
  };
}
export type Keeps = ReturnType<typeof useTalks>;

const says = ({ out, held, miss }: Keeps, at: 'before' | 'opened' | 'after'): string => {
  if (miss === 'stays') return 'The locked copy of this talk could not be removed. Try again in a moment.';
  if (out) return at === 'before' ? 'This one won\u2019t be kept.' : 'This talk isn\u2019t kept.';
  if (miss) return `${miss === 'long' ? `This talk ${held ? 'grew' : 'is'} too long to be kept here.` : `This ${held ? 'answer' : 'talk'} could not be put away here.`}${held ? ' The locked copy stops before this answer.' : ''} Save it as a file instead.`;
  if (held) return 'A locked copy of this talk is kept in this browser. Only your passkey opens it.';
  return at === 'before' ? 'Kept in this browser once it\u2019s answered, locked.' : at === 'opened' ? 'Once your next question is answered, this talk is kept in this browser too, locked.' : '';
};
/** Under a question that is about to be asked, under an answer, and under a talk that was opened: whether this talk stays here. */
export function Stays({ talks, at, whole = talks.whole }: { talks: Keeps; at: 'before' | 'opened' | 'after'; /** It is about all of them. */ whole?: boolean }) {
  if (!talks.on) return null;
  if (whole) return <p className="stays"><span role="status">A talk about all of them {at === 'before' ? 'won\u2019t be kept' : 'isn\u2019t kept'}: it has every one of them in it.</span></p>;
  return (
    <p className="stays" tabIndex={-1}>
      <span role="status">{says(talks, at)}</span>{' '}
      {talks.out && talks.miss !== 'stays' ? <button type="button" className="ask__open" onClick={talks.keepIt}>Keep it</button> : (talks.held || (at !== 'after' && !talks.miss)) && <button type="button" className="ask__open" onClick={talks.leaveOut}>{talks.held ? 'Don\u2019t keep it' : 'Not this one'}</button>}
    </p>
  );
}

/** What it is, before a passkey is made for it. */
export function LockTalks({ talks }: { talks: Keeps }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  return (
    <section className="notes" aria-label="Keep your talks">
      <h3 ref={title} tabIndex={-1}>Keep your talks, and be the only one who can open them</h3>
      <p>Lock them with a passkey: your fingerprint, your face or this device&apos;s PIN. From then on this browser puts your talks away by itself, locked, this one too. A line under the question says so wherever it does. orrerynode.com never gets one it could open.</p>
      <p className="notes__fine">The passkey is the only way in, so if you delete it the talks are gone, and we can&apos;t bring them back. They are in this browser alone until you take them to another device yourself, and Safari clears what it keeps for a site after seven days without a visit, unless you open it from your Home Screen. Save a talk you can&apos;t lose as a file. If somebody else asks here, their talk is put with yours unless they press &ldquo;Not this one&rdquo;.</p>
      {talks.error && <p className="notes__no" role="alert">{talks.error}</p>}
      <div className="notes__do">
        <button type="button" className="pill" disabled={talks.asking} onClick={() => void talks.start()}>{talks.asking ? 'Waiting for your passkey' : 'Lock with a passkey'}</button>
        <button type="button" className="pill pill--gray" onClick={talks.never}>Not now</button>
      </div>
    </section>
  );
}

const saysAdded = ({ put, known }: { put: number; known: number }): string => (
  !put ? 'Nothing new came over: they were all here already.' : `${put === 1 ? 'One talk was' : `${put} talks were`} put away here, locked.${known ? ` ${known === 1 ? 'One was' : `${known} were`} here already.` : ''}`);
/** Talks from another device, before anything is done with them. */
export function Came({ talks, beside }: { talks: Keeps; /** There is a talk on the page. */ beside: boolean }) {
  const title = useRef<HTMLHeadingElement>(null), said = useRef<HTMLParagraphElement>(null), had = useRef(false), n = talks.came?.length ?? 0;
  // The button that was pressed goes with the panel, and the focus with it. It goes on from what stands there now, and stays with
  // whoever is writing something in the meantime.
  useEffect(() => {
    if (n) title.current?.focus({ preventScroll: true });
    else if (had.current && (!document.activeElement || document.activeElement === document.body)) (said.current ?? document.querySelector<HTMLElement>('.talks h3, #try-prompt, #try-more'))?.focus({ preventScroll: true });
    had.current = n > 0;
  }, [n]);
  if (!n) return talks.added && !talks.list ? <section className="notes" aria-label="Talks from another device"><p ref={said} role="status" tabIndex={-1}>{saysAdded(talks.added)}{!beside && <> &ldquo;Your talks&rdquo; under the question opens them.</>}</p></section> : null;
  const can = talks.on || talks.may;
  return (
    <section className="notes" aria-label="Talks from another device">
      <h3 ref={title} tabIndex={-1}>{n === 1 ? 'A talk' : `${n} talks`} came over with that link</h3>
      <p>{talks.on ? `${talks.list ? 'They' : 'Use your passkey, and they'} go to the ones that are here. What both devices have stays once, as the one that went on.` : talks.may ? 'Lock them here with a passkey: your fingerprint, your face or this device\u2019s PIN. From then on this browser puts your talks away by itself, locked, and only that passkey opens them.' : 'This browser can\u2019t make a passkey that locks talks, so they can\u2019t be kept here. The device they came from still has all of them.'}</p>
      <p className="notes__fine">Do it only if you made that link yourself. If somebody else sent it to you, the words in them are theirs.</p>
      {talks.error && !talks.list && !talks.setting && <p className="notes__no" role="alert">{talks.error}</p>}
      <div className="notes__do">
        {can && <button type="button" className="pill" disabled={talks.asking} onClick={talks.takeIn}>{talks.putting ? 'Putting them away' : talks.asking ? 'Waiting for your passkey' : talks.on ? 'Put them with mine' : 'Lock them with a passkey'}</button>}
        <button type="button" className="pill pill--gray" disabled={talks.asking} onClick={talks.leaveThem}>{can ? 'Leave them out' : 'Close'}</button>
      </div>
      {talks.stuck && <div className="notes__do"><Stop first="Remove the ones that are here, and stop" talks={talks} onGone={() => title.current?.focus({ preventScroll: true })} /></div>}
    </section>
  );
}

/** What can't be taken back takes two presses on two buttons. The second press of a double click isn't one of them, and neither
 * is a key that is held down. */
function Twice({ first, sure, not, label, look, onYes, then }: { first: string; sure: string; /** What leaves it as it is. */ not: string; label?: string; look: [string, string]; onYes: () => void; then?: string }) {
  const [at, setAt] = useState<number | null>(null), back = useRef(false);
  if (at === null) return <button key="first" type="button" className={look[0]} aria-label={label} autoFocus={back.current} onClick={() => setAt(performance.now())}>{first}</button>;
  return (
    <>
      <button key="sure" type="button" className={look[1]} autoFocus onClick={() => { if (performance.now() - at > 500) onYes(); else setAt(performance.now()); }}>{sure}</button>
      <button key="not" type="button" className={look[0]} onClick={() => { back.current = true; setAt(null); }}>{not}</button>
      {then && <p>{then}</p>}
    </>
  );
}
/** All of them, and the lock with them. */
const Stop = ({ first, talks, onGone }: { first: string; talks: Keeps; onGone: () => void }) => (
  <Twice first={first} sure="Remove all of them for good" not="Leave them" look={['pill pill--gray', 'pill']} then="The passkey can stay with your other passkeys, under orrerynode.com, until you delete it there." onYes={() => void talks.stop().then((gone) => { if (gone) onGone(); })} />
);

/** The list stayed shut. Whoever lost the passkey has a way out of it from here. */
export function Shut({ talks, onGone }: { talks: Keeps; onGone: () => void }) {
  if (!talks.error) return null;
  return (
    <section className="notes talks" aria-label="Your talks">
      <p className="notes__no" role="alert">{talks.error}</p>
      {talks.stuck && <div className="notes__do"><Stop first="Remove them and stop" talks={talks} onGone={onGone} /></div>}
    </section>
  );
}

const when = (at: number) => { const d = new Date(at); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };

/** The talks, for as long as the list is open. */
export default function Talks({ talks, onClose, onGone }: { talks: Keeps; onClose: () => void; onGone: () => void }) {
  const list = talks.list!, title = useRef<HTMLHeadingElement>(null), [look, setLook] = useState(''), [words, setWords] = useState<Map<string, Readable> | null>(null), [match, setMatch] = useState<((r: Readable, look: string) => string | null) | null>(null);
  const here = () => title.current?.focus({ preventScroll: true }), [went, setWent] = useState(0);
  useEffect(here, []);
  // They are opened to be looked through once somebody looks for something, one after another.
  const looking = !!look.trim(), named = (t: Talk) => `${t.id} ${t.at}`;
  useEffect(() => {
    if (!looking || (words && list.talks.every((t) => words.has(named(t))))) return;
    let on = true;
    void import('@/lib/locked').then(async ({ found, readable, wordsIn }) => {
      const all = new Map(words ?? []);
      for (const t of list.talks) { if (!on) return; if (!all.has(named(t))) all.set(named(t), readable(await wordsIn(list.key, list.boxes.find((b) => b.id === t.id)!).catch(() => ''), t.q, t.file ?? '')); }
      if (on) { setMatch(() => found); setWords(all); }
    }, () => undefined);
    return () => { on = false; };
  }, [looking, list.talks]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = looking && words && match ? list.talks.flatMap((t) => { const r = words.get(named(t)), why = r ? match(r, look) : null; return why ? [{ t, why }] : []; }) : list.talks.map((t) => ({ t, why: null as string | null }));
  return (
    <section className="notes talks" aria-label="Your talks">
      <div className="notes__head"><h3 ref={title} tabIndex={-1}>Your talks</h3><button type="button" className="ask__open" onClick={onClose}>Close and lock</button></div>
      {talks.added && <p role="status">{saysAdded(talks.added)}</p>}
      {list.talks.length === 0 ? <p>None yet. The next answer you get here is the first one.</p> : (
        <>
          <div className="ask__own"><label className="sr" htmlFor="talk-look">Find a word in your talks</label><input id="talk-look" type="search" value={look} maxLength={100} autoComplete="off" placeholder="Find a word in them" onChange={(e) => setLook(e.target.value)} /></div>
          <p className="sr" role="status">{looking && words ? `${shown.length} of ${list.talks.length} talks` : ''}</p>
          <ul>
            {shown.map(({ t, why }) => (
              <li key={t.id}>
                <button type="button" className="talks__it" onClick={() => void talks.take(t)}>
                  <b>{t.q}</b>
                  <span>{when(t.at)}, {t.n === 1 ? '1 answer' : `${t.n} answers`}{t.file && `, about ${t.file}`}</span>
                  {why && !t.q.includes(why) && <small>{why}</small>}
                </button>
                <Twice first="Remove" sure="Remove for good" not="Leave it" label={`Remove: ${t.q}`} look={['ask__open', 'ask__open']} onYes={() => void talks.drop(t).then(here)} />
              </li>
            ))}
          </ul>
          {looking && words && !shown.length && <p>No talk has {look.trim().includes(' ') ? 'all of those words' : 'that word'} in it.</p>}
        </>
      )}
      {list.shut > 0 && <p className="notes__no">{list.shut === 1 ? 'One more box here doesn\u2019t' : `${list.shut} more boxes here don\u2019t`} open with this passkey.</p>}
      {talks.error && <p className="notes__no" role="alert">{talks.error}</p>}
      <p className="notes__fine">&ldquo;{talks.name}&rdquo; is the passkey that opened these, and closing the list locks them again. orrerynode.com never gets one it could open. The computers that answered did read what you asked them.{list.talks.length > 1 && ' Ask about all of them, and the parts closest to your question go along, sealed, and the computer that answers reads those too.'}</p>
      <div className="notes__do">
        {list.talks.length > 1 && <button type="button" className="pill" onClick={() => void talks.all()}>Ask about all of them</button>}
        <Stop first="Stop keeping talks" talks={talks} onGone={onGone} />
      </div>
      {list.talks.length > 0 && <div className="notes__do"><MoveIt make={() => talks.pack().then(({ text, n }) => { setWent(n); return text; })} upTo={list.talks.map((t) => `${t.id} ${t.at}`).join()} label="Take them to another device" what="Your talks" there={<>{went < list.talks.length ? `${went} of your ${list.talks.length} talks go along, the newest first, as many as fit into one link.` : list.talks.length === 1 ? 'It goes along.' : `All ${list.talks.length} go along.`} That device puts them under a passkey of its own, and they stay here too.</>} /></div>}
    </section>
  );
}
