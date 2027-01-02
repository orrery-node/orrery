'use client';

import { useEffect, useRef, useState } from 'react';
import { Alone, askSealed, Said, type Lines, type OpensAWallet, type Past } from '@/lib/asksealed';
import { PassBook, type Kept } from '@/lib/holderpass';
import { LISTS, type AtHand } from '@/lib/allowance';
import { KeyBook, THOUGHT } from '@/lib/keyask';
import { attachWords, beside as jobBeside, employersToo, isAll, keysOut, keysToo, PASTE_CHARS, PASTED, type Attached } from '@/lib/attach';
import type { Carried } from '@/lib/carry';
import type { Page } from '@/lib/itself';
import type { Paid, Sealing } from '@/lib/live';
import { notesIn, type Note } from '@/lib/notes';
import { BOX_HEADER } from '@/lib/onpage';
import type { Place } from '@/lib/belongs';
import { openFile, openPages } from '@/lib/openfile';
import type { Listener } from '@/lib/passon';
import type { Signature } from '@/lib/signed';
import type { Vouch } from '@/lib/signedtalk';
import type { Hidden } from '@/lib/veil';
import { showPhoto } from './showPhoto';

type Node = { name: string; address: string; outside: boolean };
/** What a computer said to a question that another one was asked after it. */
export type Answer = { text: string; paid: Paid; signed?: Signature | null };
/** What a question was asked with, to ask it once more. */
type Asking = [q: string, model: string | null, from: Run | null, again: Run | null, over: boolean];
export type Run = { /** It was paid for with a key: what is left of that one. */ key?: AtHand | null; before: Past['turns']; also: Answer[]; q: string; file: Attached | null; asking: Node | null; reading: boolean; /** Sealed to both of its keys. */ both: boolean; node: (Node & { sealed: Sealing; ms: number }) | null; text: string; paid: Paid | null; /** Where this site says more, when the question was about it. */ pages?: Page[]; /** The day it is from, when it came out of a file. */ opened?: string; /** Which opening of a talk on this page it was. */ nth?: number; /** The locked box it came out of, in this browser. */ kept?: { id: string; head: Uint8Array<ArrayBuffer> }; /** Not from a file, but by a link from another device. */ came?: true; /** In a link somebody sent. */ sent?: true; /** By the computer that answered. */ signed?: Signature | null; /** What the signatures in an opened file came to: the other computers' first, then each answer's. */ vouched?: Vouch[] };
export type Status = { online: boolean; /** The computer that would write down a recording now. */ hears?: Listener; /** And the one that draws, while the site pays for a picture today. */ draws?: { left: number }; providers?: number; spentToday?: string; cap?: string; /** What a key costs here, when some are for sale. */ keys?: { answers: number; usd: string }[]; newModels?: string[]; /** How long each model usually takes to begin, in milliseconds. */ waits?: Record<string, number>; next?: { name: string; address: string; model: string } | null };

/** An answer that came some other way than through useAsk, as a run that a follow-up can go on from. */
export const runOf = (q: string, { text, paid }: Answer, both = false): Run => ({ before: [], also: [], q, file: null, asking: null, reading: false, both, node: { ...paid.provider, outside: paid.outside, sealed: paid.sealed, ms: paid.ttftMs ?? 0 }, text, paid });

/** What finds names and numbers is loaded with the first file. Without it a file does not go: nobody could say what is in it. */
const finder = () => import('@/lib/namesin').catch(() => { throw new Error('Your browser could not load the part that finds names in a file. Reload the page and add it again.'); });

/** One question to the network, sealed in this browser to the node that answers it, and shown as it happens: which node
 * took it, the words as they are opened here, what that node was paid. `follow` goes on from there, with the same node.
 * A file added, dropped or pasted goes along with the next question, inside the same seal. */
export function useAsk(start: /** An answer that is there already, to go on from. */ Run | null = null, about: /** The model the page is about. */ string | null = null, lines: /** Read when the first question is asked. */ (() => Promise<Lines>) | null = null, onPage: /** In a box on somebody else's website (lib/onpage). */ boolean = false) {
  const [run, setRun] = useState<Run | null>(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A first question that nobody answered, to ask again without typing it again. */
  const [missed, setMissed] = useState<{ q: string; model: string | null } | null>(null);
  /** A follow-up that went nowhere, because the computer that heard the rest is off. */
  const [alone, setAlone] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [file, setFile] = useState<Attached | null>(null);
  /** A file that is not for a question, and the page it belongs on. */
  const [place, setPlace] = useState<(Place & { file: File }) | null>(null);
  /** One is being read: a long PDF takes a moment. */
  const [opening, setOpening] = useState(false);
  /** A file is being held over the page. */
  const [over, setOver] = useState(false);
  const t0 = useRef(0);
  /** Which conversation is on the page. What still comes for one that was put away changes nothing here any more. */
  const talkNow = useRef(0);
  /** A link from another device that was opened while there was something on the page already. */
  const [linked, setLinked] = useState<string | null>(null);
  const taken = useRef(false);
  useEffect(() => { taken.current = !!run || busy || !!file || opening; }, [run, busy, file, opening]);
  const [pass, setPass] = useState<Kept | null>(null);
  const book = useRef<PassBook | null>(null);
  /** What is left of the key in this browser, which is used when the free questions are over. */
  const [key, setKey] = useState<AtHand | null>(null);
  const keys = useRef<KeyBook | null>(null);
  /** A question the site turned away because the free ones are over, with no key here to go on with. */
  const [dry, setDry] = useState<Asking | null>(null);
  /** The question that had a wallet's recovery phrase or key in it, without that. Nothing of it was sent. */
  const [rest, setRest] = useState<Asking | null>(null);
  const lookKey = () => setKey(keys.current?.held() ?? null);
  const look = () => fetch(about ? `/api/try?about=${encodeURIComponent(about)}` : '/api/try').then((r) => r.json()).then(setStatus);

  useEffect(() => {
    look().catch(() => setStatus({ online: false }));
    let store: Storage | null = null;
    // A box on another website spends nobody's passes.
    try { if (!onPage) store = window.localStorage; } catch { /* a browser that stores nothing */ }
    book.current = new PassBook(store);
    setPass(book.current.held());
    keys.current = new KeyBook(store);
    lookKey();
    // Bought, used or put away in another tab.
    const other = (e: StorageEvent) => { if (e.key === LISTS || e.key === null) lookKey(); };
    window.addEventListener('storage', other);
    return () => window.removeEventListener('storage', other);
  }, []);

  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setElapsed(Date.now() - t0.current), 100);
    return () => clearInterval(id);
  }, [busy]);

  /** The file that is there when another one comes. */
  const held = useRef<Attached | null>(null);
  useEffect(() => { held.current = file; }, [file]);
  const take = async (coming: (note: (said: string) => void) => Promise<Attached> | Attached) => {
    setOpening(true);
    // Whatever nobody answered is not what "Ask again" would ask with a file beside it.
    setMissed(null);
    let said: string | null = null;
    const mine = talkNow.current;
    try {
      const f = await coming((s) => { said = s; });
      if (talkNow.current !== mine) return;
      setFile(isAll(f) && f.hidden ? f : keysToo(employersToo((await finder()).keepBack(f, f.pair ? held.current?.hidden : []))));
      setError(said);
    } catch (e) {
      // Somebody who closed a photo has nothing to be told.
      setError((e as Error).message || null);
    } finally {
      setOpening(false);
    }
  };
  const opened = async (fs: File[]) => { const all: Attached[] = []; for (const f of fs) all.push(await openFile(f, showPhoto)); return all; };
  /** A second version of the contract that is there already is held against it, and another month of a statement goes with the
   * one before. Anything else takes its place. */
  const beside = async (was: Attached | null, now: Attached) => {
    if (!was) return now;
    const { isStatement, monthsOf } = await import('@/lib/months');
    return (isStatement(now) ? monthsOf([now], was) : (await import('@/lib/twice')).versionsOf(was, now)) || now;
  };
  const addFile = (f: File) => void openTalk(f).then(async (was) => {
    if (was) return;
    const its = onPage ? null : await import('@/lib/belongs').then((b) => b.belongs(f)).catch(() => null);
    if (its && its.at !== window.location.pathname) return setMissed(null), setPlace({ ...its, file: f }), setError(its.says);
    void take(async () => beside(held.current, await openFile(f, showPhoto)));
  });
  /** Several at once: photos of one paper, page by page, the months of a statement, or two versions of a contract, of which the
   * one that was saved first is the older. */
  const addFiles = (fs: File[]) => {
    const [a, b, ...more] = [...fs].sort((x, y) => x.lastModified - y.lastModified);
    if (!b) return void (a && addFile(a));
    void take(async (note) => {
      const { isStatement, monthsOf, MOST_FILES } = await import('@/lib/months');
      if (fs.length > MOST_FILES) throw new Error(`That is more than can be opened at once. Add up to ${MOST_FILES} files.`);
      const pages = await openPages([a!, b, ...more], showPhoto, note);
      if (pages) return pages;
      const all = await opened([a!, b, ...more]);
      const both = (!more.length && !all.every(isStatement) && (await import('@/lib/twice')).versionsOf(all[0]!, all[1]!)) || monthsOf(all, held.current);
      if (!both) throw new Error(more.length ? 'Several files go together when they are months of a bank statement, or two versions of one contract. Add the one you want to ask about.' : `${a!.name} and ${b.name} do not read as two versions of one contract. Add the one you want to ask about.`);
      return both;
    });
  };
  /** A talk that was saved goes on where it stopped. Whether the file was one. */
  const openTalk = async (f: File, from: Pick<Run, 'came' | 'kept' | 'sent'> = {}): Promise<boolean | 'open'> => {
    const talks = import('@/lib/talk');
    if (!(await talks).isTalk(await f.slice(0, 200).text().catch(() => ''))) return false;
    setOpening(true);
    try {
      const talk = (await talks).talkOf(await f.text())!, written = { ...talk, turns: talk.turns.map((t) => ({ ...t })) }, at = talk.turns.find((t) => t.file);
      if (talk.names && !at) throw new Error('The names in this talk stayed on your computer, and this page can only do that with a file. Go on with it where it began: npx orrery-node ask --talk <this file> --paid-by orrerynode.com "<your next question>"');
      if (at) {
        // What stayed here the day it was saved stays here, by the same stand-ins.
        const { alsoIn, keepBack } = await finder();
        at.file = talk.turns.reduce((x, t) => alsoIn(t.q, x), at.file!.hidden ? at.file! : keysToo(employersToo(keepBack(at.file!))));
      }
      const { runOfTalk } = await import('@/lib/talkrun'), mine = ++talkNow.current;
      setBusy(false);
      setRun({ ...runOfTalk(talk), ...from, nth: mine });
      // The talk is there at once, and what its signatures are worth comes under it when the listing has been looked up.
      void import('@/lib/signedby').then((s) => s.vouchedFor(written)).then((vouched) => { if (talkNow.current === mine) setRun((x) => x && { ...x, vouched }); }, () => undefined);
      setFile(null);
      setError(null);
      setMissed(null);
      setAlone(null);
      return 'open';
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOpening(false);
    }
    return true;
  };
  /** And one that was left here, locked, by another device. Or notes, or all the talks somebody keeps there, which are handed on to be looked at first. The link
   * works once, so all it takes to open the box is there before it is fetched, and so is a yes when it would put a talk away. */
  const bring = async (secret: string | null, sure = false): Promise<Note[] | { talks: Carried[] } | 'talk' | null> => {
    if (secret && !sure && taken.current) return setLinked(secret), null;
    setLinked(null);
    setOpening(true);
    try {
      const [{ fetched }, { carriedIn }] = await Promise.all([import('@/lib/moved'), import('@/lib/carry'), import('@/lib/talk'), import('@/lib/talkrun'), finder()]);
      const text = await fetched(secret);
      const notes = notesIn(text);
      if (notes) return notes;
      const talks = carriedIn(text);
      if (talks?.length) return { talks };
      const did = await openTalk(new File([text], 'talk.txt'), { came: true });
      if (!did) throw new Error('What came with that link is not a talk, so nothing is shown.');
      if (did === 'open') return 'talk';
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOpening(false);
    }
    return null;
  };
  /** And an answer somebody was sent as a link (lib/answerlink). Where its words are not to be shown, /answer says why. */
  const onFrom = async (hash: string): Promise<boolean> => {
    setOpening(true);
    try {
      const [{ goesOn }, { vouchedFor }, { talkText }] = await Promise.all([import('@/lib/answerlink'), import('@/lib/signedby'), import('@/lib/talk')]), came = await goesOn(hash, vouchedFor);
      if (came) return (await openTalk(new File([talkText(came.talk)], 'talk.txt'), { sent: true })) === 'open';
      location.replace(`/answer${hash}`);
    } catch {
      setError('That answer could not be opened here just now. Open the link again in a moment.');
    } finally {
      setOpening(false);
    }
    return false;
  };
  /** And one that was kept here, locked. Whether it is open now. */
  const back = async (text: string, kept: Run['kept']): Promise<boolean> => (await openTalk(new File([text], 'talk.txt'), { kept })) === 'open';
  /** More months, or another account, for the statement that is there. */
  const addMonths = (fs: File[]) => void take(async () => {
    const all = (await import('@/lib/months')).monthsOf(await opened(fs), held.current);
    if (!all) throw new Error(`${fs[0]!.name} has no line of a bank statement in it.`);
    return all;
  });
  /** The older one was the newer one after all. */
  /** A job beside the résumé that is there. What was kept back or sent by hand in it stays that way. */
  const addJob = async (job: string | null): Promise<boolean> => {
    const was = held.current, now = was && jobBeside(was, job);
    if (!now) return false;
    setMissed(null);
    setFile(keysToo(employersToo((await finder()).keepBack(now, was.hidden))));
    return true;
  };
  const turnAround = () => void take(async () => { const p = held.current?.pair; return (p && (await import('@/lib/twice')).versionsOf(p.now, p.was)) || held.current!; });
  const addWords = (name: string, words: string | null) => void take(() => {
    if (words === null) throw new Error('That site keeps its pages from handing anything over. Copy the part you mean and paste it into the box.');
    return { ...attachWords(name, words), ...(name === PASTED ? {} : { page: true as const }) };
  });
  /** The talks that are kept here, to ask about (lib/alltalks), with what stayed here when they were had. They are gone through as
   * what they are, whatever papers were spoken of in them. */
  const addTalks = (name: string, words: string, before: Hidden[]) => void take(async () => ({ ...attachWords(name, words), hidden: (await finder()).alsoIn(words, { text: '', hidden: before }).hidden }));
  /** An email copied out of a mail app, with its links where they came along. */
  const addPasted = (html: string, text: string, name = PASTED) => void take(async () => {
    const { pastedMail } = await import('@/lib/mail'), m = pastedMail(html, text);
    return { ...attachWords(name, m.text), mail: m.found };
  });
  /** Whoever asks went through what stays here, and changed something. */
  const keepBack = (hidden: Hidden[]) => setFile((f) => f && { ...f, hidden });
  /** A long paste is the text somebody wants to ask about, and the question field would cut it off. */
  const paste = (e: { clipboardData: DataTransfer; preventDefault(): void }) => {
    const f = e.clipboardData.files[0], text = e.clipboardData.getData('text/plain');
    if (!f && text.length <= PASTE_CHARS) return;
    e.preventDefault();
    if (text) addWords(PASTED, text);
    else addFile(f);
  };
  // A box on somebody's page is about that page, and a file let go on it is not opened.
  const ready = !onPage && !lines && !busy && !run?.paid && !run?.before.length;
  // Anywhere on the page: a file let go beside the field would otherwise open in place of the page.
  useEffect(() => {
    const hold = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      setOver(ready);
    };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = (e: DragEvent) => {
      setOver(false);
      const fs = [...(e.dataTransfer?.files ?? [])];
      if (!fs.length) return;
      e.preventDefault();
      if (ready) addFiles(fs);
    };
    window.addEventListener('dragover', hold);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', hold); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, [ready]);

  const ask = (q: string, model: string | null = null) => send(q, model, null);
  /** With `away`, by a computer that has heard none of it, with the talk along. */
  const follow = (q: string, away = false) => (run?.paid ? send(q, away ? null : run.paid.model, run, null, away) : Promise.resolve(false));
  /** The follow-up that found nobody, to a computer that has heard none of it, with the talk along. */
  const handOver = () => (run?.paid && alone ? send(alone, null, run, null, true) : Promise.resolve(false));
  /** The same question, sealed anew to a computer that has not answered it. What the others said stays on the page. */
  const other = () => (run?.paid && !run.before.length ? send(run.q, null, null, run) : Promise.resolve(false));

  /** The question that was turned away, now that there is a key to go on with. */
  const goOnWithKey = () => (dry ? send(...dry) : Promise.resolve(false));
  /** The question that was held back, with a few words where the phrase or the key stood. */
  const askRest = () => (rest ? send(...rest) : Promise.resolve(false));
  const plain = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => fetch(url, onPage ? { ...init, headers: { ...init.headers, [BOX_HEADER]: '1' } } : init);

  /** Whether it was answered. A follow-up that was not leaves the conversation as it stood, and so does a second asking. */
  async function send(q: string, model: string | null, from: Run | null, again: Run | null = null, over = false): Promise<boolean> {
    if (!q.trim() || busy) return false;
    const past = from?.paid ? { node: over ? null : from.paid.provider.address, turns: [...from.before, { q: from.q, a: from.text, file: from.file, signed: from.signed }] } : undefined;
    let along = again ? again.file : from ? null : file;
    const also = again?.paid ? [...again.also, { text: again.text, paid: again.paid, signed: again.signed }] : from?.also ?? [], not = again ? also.map((a) => a.paid.provider.address) : over ? [from!.paid!.provider.address] : [];
    setBusy(true);
    setError(null);
    setMissed(null);
    setAlone(null);
    setDry(null);
    setRest(null);
    t0.current = Date.now();
    setElapsed(0);
    let settled = false;
    const mine = ++talkNow.current, here = () => talkNow.current === mine;
    try {
      // A question about a file can name somebody the file does not, and that name stays here with the rest.
      const about = along ?? past?.turns.find((t) => t.file)?.file, now = about && !again ? (await finder()).alsoIn(q, about) : about;
      if (along) along = keysOut(now!);
      else if (past) past.turns = past.turns.map((t) => (t.file && t.file === about ? { ...t, file: now } : t));
      setRun({ before: past?.turns ?? [], also, q: q.trim(), file: along, asking: null, reading: false, both: false, node: null, text: '', paid: null, vouched: from?.vouched });
      await askSealed(q.trim(), model, (e) => {
        let off: AtHand | null = null;
        // One question uses one of the two: a holder's pass that was no good today is not spent on what a key paid for.
        if (e.t === 'paid') { settled = true; if (keys.current?.using) off = keys.current.answered(); else book.current?.answered(); }
        // That answer was paid for too. A second one for the same question is for whoever asks to say.
        if (e.t === 'thought') {
          if (keys.current?.using) { keys.current.answered(); throw new Error(THOUGHT); }
          book.current?.answered();
        }
        if (!here()) return;
        if (e.t === 'about') setRun((x) => x && { ...x, pages: e.pages });
        else if (e.t === 'asking') setRun((x) => x && { ...x, asking: { name: e.name, address: e.address, outside: e.outside }, reading: false, both: false, node: null, text: '', signed: null });
        else if (e.t === 'signed') setRun((x) => x && { ...x, signed: e.signed });
        else if (e.t === 'reading') setRun((x) => x && { ...x, reading: true, both: !!e.both });
        else if (e.t === 'node') setRun((x) => x && { ...x, node: { name: e.name, address: e.address, outside: e.outside, sealed: e.sealed, ms: e.ms }, text: '' });
        else if (e.t === 'text') setRun((x) => x && { ...x, text: x.text + e.d });
        else if (e.t === 'paid') {
          setRun((x) => x && { ...x, paid: e, key: off });
          if (!off) setStatus((s) => (s ? { ...s, spentToday: e.spentToday } : s));
        }
      }, keys.current!.through(book.current!.through(plain), plain), past, along, not, await lines?.());
      if (!here()) return true;
      if (!settled) throw new Error('The answer broke off. Ask again.');
      setFile(null);
      return true;
    } catch (e) {
      if (!here()) return true;
      setError(e instanceof TypeError ? 'The request did not reach the site. Try again in a moment.' : (e as Error).message);
      setRun((x) => from ?? again ?? (x?.text ? x : null));
      if (from && (over || e instanceof Alone)) setAlone(q.trim());
      const wallet = /^(?:OpensAWallet|HasAKey)$/.test((e as Error).name), bare = wallet ? (e as OpensAWallet).rest(q) : null;
      if (bare) setRest([bare, model, from, again, over]);
      if (e instanceof Said && e.status === 429 && !onPage && !keys.current?.using) setDry([q, model, from, again, over]);
      // What the site said no to, it says no to again: five questions in ten minutes, say.
      if (!from && !again && !wallet && !(e instanceof Said && e.status < 500)) setMissed({ q: q.trim(), model });
      return false;
    } finally {
      keys.current?.over();
      setPass(book.current?.held() ?? null);
      lookKey();
      if (here()) setBusy(false);
    }
  }

  const clear = () => {
    setRun(null);
    setError(null);
    setMissed(null);
    setAlone(null);
    setDry(null);
    setRest(null);
    look().catch(() => undefined);
  };

  /** Puts today's passes in the book. */
  const hold = (k: Kept) => {
    book.current?.keep(k);
    setPass(book.current?.held() ?? null);
  };

  return { run, busy: busy || opening, error, place: place && error === place.says ? place : null, missed, status, elapsed, file, over, addFile, addFiles, bring, onFrom, back, linked, notLinked: () => setLinked(null), addMonths, turnAround, addJob, addWords, addTalks, addPasted, removeFile: () => setFile(null), keepBack, paste, ask, follow, other, alone, handOver, clear, pass, hold, key, dry: !!dry, goOnWithKey, held: !!rest, askRest, lookKey };
}
