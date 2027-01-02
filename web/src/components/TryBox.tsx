'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { fromAddress } from '@/lib/addressbar';
import { ANSWER } from '@/lib/answerlink';
import { toDraw, toTheDrawing } from '@/lib/draw';
import { fromLink, linkIn } from '@/lib/fromlink';
import { askedOf, fitting, joined, keepNotes, notesHere, onceMore, withNotes, type Note } from '@/lib/notes';
import { fromPage } from '@/lib/thispage';
import { NAME as SHARED_NAME, ONLY_A_LINK, shared } from '@/lib/sharein';
import { isGift } from '@/lib/gift';
import { SHARE_LEAVES_OUT, shareSealed } from '@/lib/live';
import { isAll, questionsFor } from '@/lib/attach';
import { inSeconds } from '@/lib/newcomers';
import Also from './Also';
import { AddBill, AddChat, AddContract, AddFile, AddMail, AddResults, AddResume, AddSecrets, AddStatement, FileName } from './Attach';
import HolderAsk from './HolderAsk';
import KeyAsk from './KeyAsk';
import KeptBack, { WhatItRead } from './KeptBack';
import LookedUp from './LookedUp';
import OpenThere from './OpenThere';
import ReadOn from './ReadOn';
import { useAsk, type Run } from './useAsk';
import { useMic } from './useMic';
import { SaveAnswer } from './SavePicture';
import Asked from './Asked';
import MoveTalk from './MoveTalk';
import Notes, { Along } from './Notes';
import ReadAloud from './ReadAloud';
import SaveTalk, { OpenTalk } from './SaveTalk';
import SendAnswer from './SendAnswer';
import Talks, { Came, LockTalks, Shut, Stays, useTalks } from './Talks';
import Vouched from './Vouched';
import Words from './Words';

const MODELS = ['glm-5.4', 'kimi-k3.1-pro', 'minimax-m4', 'glm-5.3', 'deepseek-v4.1-flash', 'qwen4-35b-a3b', 'gpt-oss-120b', 'llama-3.3-70b', 'deepseek-v3', 'qwen3-235b'];
/** How many of them, from the front, are new. */
const NEWEST = 6;

const short = (s: string, a = 4, b = 4) => `${s.slice(0, a)}\u2026${s.slice(-b)}`;
const Go = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
);

/** This browser's own store, or null in one that keeps nothing. */
const storeHere = (): Storage | null => { try { return window.localStorage; } catch { return null; } };

/** One press asks. The question goes to a node other people run when one is up, and what the page shows is what the
 * site's router says as it happens: which node took it, the words as they come in, what that node was paid. */
export default function TryBox({ mail = false, contract = false, statement = false, labs = false, bill = false, resume = false, chat = false, secrets = false, take = null, onLeft, first = null, start = null, away: unseen = false, onAgain }: { /** A talk from elsewhere, to go on with here. */ take?: File | null; /** It was taken off again. */ onLeft?: () => void; /** The page is about an email, so it asks for one. */ mail?: boolean; /** The page is about a contract. */ contract?: boolean; /** The page is about a bank statement. */ statement?: boolean; /** The page is about a blood test. */ labs?: boolean; /** The page is about a hospital bill. */ bill?: boolean; /** The page is about a résumé. */ resume?: boolean; /** The page is about a chat. */ chat?: boolean; /** The page is about keys that may have got out. */ secrets?: boolean; /** The model a page is about, chosen from the start. */ first?: string | null; /** An answer to go on from. */ start?: Run | null; /** What starting over means where that answer came from. */ /** It is on the page and out of sight. */ away?: boolean; onAgain?: () => void }) {
  const [own, setOwn] = useState('');
  const [model, setModel] = useState<string | null>(first);
  const [more, setMore] = useState(''), [all, setAll] = useState(false);
  const { run, busy, error, place, missed, status, elapsed, file, over, addFile, addFiles, bring, onFrom, back, linked, notLinked, addMonths, turnAround, addJob, addWords, addTalks, addPasted, removeFile, keepBack, paste: pasteLong, ask: send, follow, other, alone, handOver, clear, pass, hold, key, dry, goOnWithKey, held, askRest, lookKey } = useAsk(start, first);
  const box = useRef<HTMLDivElement>(null), now = useRef<HTMLDivElement>(null), go = useRef<HTMLButtonElement>(null), pen = useRef<HTMLButtonElement>(null);

  // Every talk stays in this browser, locked, for whoever set a passkey up for that.
  const talks = useTalks(run, busy, async (text, kept) => {
    if (!(await back(text, kept))) return false;
    setAway(false);
    requestAnimationFrame(() => {
      box.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
      box.current?.querySelector<HTMLElement>('.ask__opened')?.focus({ preventScroll: true });
    });
    return true;
  }, (name, words, hidden) => {
    addTalks(name, words, hidden);
    setOwn('');
    box.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    document.getElementById('try-prompt')?.focus({ preventScroll: true });
  }), mine = useRef<HTMLButtonElement>(null), lockUp = useRef<HTMLButtonElement>(null), said = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error && !run) said.current?.scrollIntoView({ block: 'nearest' }); }, [error, run]);
  // Whoever set it up, or said not now, goes on from what stands there now.
  const was = useRef(false), due = useRef(false);
  useEffect(() => {
    if (was.current && !talks.setting) due.current = true;
    was.current = talks.setting;
    // The line about it is there once this talk is put away.
    if (!due.current || (talks.on && !talks.held && !talks.miss)) return;
    due.current = false;
    requestAnimationFrame(() => (talks.on ? box.current?.querySelector<HTMLElement>('.ask__paid .stays') : lockUp.current)?.focus({ preventScroll: true }));
  }, [talks.setting, talks.on, talks.held, talks.miss]); // eslint-disable-line react-hooks/exhaustive-deps
  /** They are all removed, and with them the button that opened them. */
  const gone = () => requestAnimationFrame(() => document.getElementById('try-prompt')?.focus({ preventScroll: true }));

  // Both fields take what is said out loud, written down by the browser itself or by a computer of the network.
  const mic = useMic(own, setOwn, { far: status?.hears, off: unseen || busy || status?.online === false || !!run }), micMore = useMic(more, setMore, { far: status?.hears, off: unseen || busy || !run?.paid });

  // /network sends people here with a model in the address, once the site says it can be asked.
  const known = status?.newModels;
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get('model');
    if (want && known && [...MODELS, ...known].includes(want)) setModel(want);
  }, [known]);

  // On this site's own question page the newest models stand in the open. A page about a letter or a bill has them folded away.
  const models = [null, ...new Set([...MODELS, ...(first ? [first] : []), ...(known ?? [])])], quiet = mail || contract || statement || labs || bill || resume || chat || secrets || !!take;
  const shown = all ? models : models.filter((m, i) => (quiet ? model !== null && (m === null || m === model) : i <= NEWEST || m === model));

  // What it should know about whoever asks. A page about a letter or a bill sends what is on the paper and nothing else.
  const noted = !quiet && !file && !start, [notes, setNotes] = useState<Note[]>([]), [kept, setKept] = useState(true), [turned, setTurned] = useState<string[]>([]);
  const [writing, setWriting] = useState(false), [came, setCame] = useState<Note[] | null>(null);
  useEffect(() => {
    if (!noted) return;
    const read = () => setNotes(notesHere(storeHere())), other = (e: StorageEvent) => { if (e.storageArea === storeHere()) read(); };
    read();
    // Another tab of this page can add a line or take one out.
    window.addEventListener('storage', other);
    return () => window.removeEventListener('storage', other);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = (change: (n: Note[]) => Note[]) => { const n = change(kept ? notesHere(storeHere()) : notes); setNotes(n); setKept(keepNotes(storeHere(), n)); };
  const fit = (q: string): Note[] => (noted && q.trim() ? fitting(notes.length ? notes : notesHere(storeHere()), q) : []), near = fit(own);

  const ask = (q: string, about: Note[] = []) => {
    if (!q.trim() || busy) return;
    void send(withNotes(q, about), model);
    box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  /** A question that is not in the field, such as one of the page's own. When a note has to do with it, it is put there first
   * and waits for a press: what goes along is on the page before it goes. */
  const press = (q: string) => {
    if (!fit(q).length) return ask(q);
    setOwn(q);
    setTurned([]);
    mic.typed();
    requestAnimationFrame(() => { go.current?.focus(); document.getElementById('along')?.scrollIntoView({ block: 'nearest' }); });
  };

  // The question the page was opened with, from the address bar or in a link.
  useEffect(() => fromAddress((q, typed) => {
    setOwn(q);
    if (typed) press(q);
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Somebody would rather not go on with the computer an opened talk names. */
  const [away, setAway] = useState(false);
  // A talk that was had on another device, by its link.
  const arrive = (secret: string | null, sure = false) => {
    void bring(secret, sure).then((n) => {
      if (n === 'talk') setAway(false);
      // Beside the ones of an earlier link that nobody has said yes or no to yet.
      else if (n && 'talks' in n) talks.receive(n.talks);
      else if (n) { setCame((c) => [...(c ?? []), ...n.filter((x) => !c?.some((y) => y.t === x.t))]); setWriting(true); }
    }).then(() => box.current?.scrollIntoView({ block: 'start', behavior: 'instant' }));
  };
  useEffect(() => fromLink((secret) => arrive(secret)), []); // eslint-disable-line react-hooks/exhaustive-deps
  // An answer somebody was sent, to go on from. The address loses it once it is read.
  useEffect(() => {
    const { hash, pathname, search } = location;
    if (!hash.startsWith(ANSWER)) return;
    history.replaceState(history.state, '', pathname + search);
    void onFrom(hash).then((open) => { if (open) requestAnimationFrame(() => document.getElementById('try-more')?.focus()); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The words of the page somebody was reading, from the bookmark. They wait here for a question.
  useEffect(() => fromPage((name, words) => {
    addWords(name, words);
    box.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    document.getElementById('try-prompt')?.focus({ preventScroll: true });
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Something shared from another app of the phone. It waits here for a question too, and nothing is asked by itself.
  const [about, setAbout] = useState<string | null>(null);
  useEffect(() => void shared().then((c) => {
    if (!c) return;
    if ('says' in c) return setAbout(c.says);
    if ('files' in c.it) addFiles(c.it.files);
    else if ('words' in c.it) addWords(c.it.name, c.it.words);
    else addPasted('', 'link' in c.it ? c.it.link : c.it.message, SHARED_NAME);
    if ('link' in c.it) setAbout(ONLY_A_LINK);
    box.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  /** On the page about scams, whatever is pasted is the email or the message, however short. */
  const pastedOne = (e: { clipboardData: DataTransfer | null; preventDefault: () => void }): boolean => {
    const d = e.clipboardData, text = d?.getData('text/plain') ?? '';
    if (!mail || file || !d || d.files[0] || text.length < 40) return false;
    e.preventDefault();
    addPasted(d.getData('text/html'), text);
    return true;
  };
  const paste = (e: React.ClipboardEvent) => {
    // A page that was put on a phone's Home Screen has no address bar to open a link in, and keeps its talks by itself.
    const link = linkIn(e.clipboardData.getData('text/plain'), location.host);
    if (link) { e.preventDefault(); return arrive(link); }
    if (!pastedOne(e)) pasteLong(e);
  };
  // Nobody has to find the field first.
  const anywhere = useRef(pastedOne);
  useEffect(() => { anywhere.current = pastedOne; });
  useEffect(() => {
    if (!mail) return;
    const on = (e: ClipboardEvent) => { if (!(e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable]'))) anywhere.current(e); };
    window.addEventListener('paste', on);
    return () => window.removeEventListener('paste', on);
  }, [mail]);

  const goOn = async () => {
    const q = more.trim();
    if (!q || busy) return;
    setMore('');
    now.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (await follow(q, away)) setAway(false);
    else setMore(q);
  };

  const again = () => {
    if (onAgain) return onAgain();
    // A question that was answered isn't in the way of the next one.
    if (run?.paid && askedOf(run.before[0]?.q ?? run.q).q === own.trim()) setOwn('');
    if (run) talks.fresh();
    clear();
    setAway(false);
    setTurned([]);
    setMore('');
    box.current?.scrollIntoView({ block: 'nearest' });
  };

  useEffect(() => { if (take) addFile(take); }, [take]); // eslint-disable-line react-hooks/exhaustive-deps
  const had = useRef(false);
  useEffect(() => {
    if (!file && had.current && !run) onLeft?.();
    had.current = !!file;
  }, [file]); // eslint-disable-line react-hooks/exhaustive-deps

  const off = status?.online === false;
  const picture = !file && status?.draws?.left ? toDraw(own) : null;
  const next = model ? null : status?.next, waits = status?.waits ?? {};
  const who = run?.node ?? run?.asking;
  /** The box is out, and the node goes through all of it before its first word. */
  const reading = !!run?.reading && !run.node;

  // The key in this browser goes on where the free questions stop, and a follow-up that waited is no longer in its field.
  const keyAsk = <KeyAsk mine={key} waits={dry} from={status?.keys?.[0] ?? null} busy={busy} onHave={lookKey} onAsk={() => void goOnWithKey().then((ok) => { if (ok) setMore(''); })} />;
  // Under the question it is about, and under an answer that broke off below all of it.
  const trouble = <>{error && (
    <p ref={said} className="try__error" data-place={place ? '' : undefined} role="alert">
      {error} {place && <OpenThere place={place} className="ask__retry" />} {missed && <button type="button" className="ask__retry" disabled={busy} onClick={() => { setModel(null); void send(onceMore(missed.q, notes, turned), null); }}>{missed.model ? 'Ask any other model' : 'Ask again'}</button>} {held && <button type="button" className="ask__retry" disabled={busy} onClick={() => { setMore(''); void askRest(); }}>Ask without it</button>} {alone && <button type="button" className="ask__retry" disabled={busy} onClick={() => { setMore(''); void handOver().then((ok) => { if (ok) setAway(false); }); }}>Let another computer read the talk and go on</button>} {run && <button type="button" className="ask__retry" onClick={again}>Start over</button>}
    </p>
  )}{dry && keyAsk}</>;

  const panel = writing && (noted || came) && (
    <Notes notes={notes} came={came} kept={kept} onKeep={keep} onClose={() => { setWriting(false); requestAnimationFrame(() => pen.current?.focus()); }} onCame={(take) => { if (take) keep((n) => joined(n, came!).all); setCame(null); }} />
  );

  return (
    <div className="ask" ref={box}>
      {linked && (
        <div className="ask__linked" role="alert">
          <p>You opened a link from another device. A talk that comes with it takes the place of what is on this page{run?.paid && !talks.safe ? ', and this talk is kept nowhere unless you save it' : ''}.</p>
          <div className="notes__do">
            <button type="button" className="pill" onClick={() => arrive(linked, true)}>Open it</button>
            <button type="button" className="pill pill--gray" onClick={notLinked}>Stay here</button>
          </div>
        </div>
      )}
      <Came talks={talks} beside={!!run} />
      {run && came && panel}
      {!run && (
        <>
          {about && <p className="ask__opened" role="status">{about}</p>}
          {file && (
            <div className="ask__file">
              <FileName file={file} onRemove={removeFile} />
              <KeptBack file={file} onChange={keepBack} onOther={addFile} onMonths={addMonths} onTurn={turnAround} onJob={addJob} />
            </div>
          )}
          {mail && !file ? (
            <AddMail onFile={addFile} onText={(t) => addPasted('', t)} disabled={off || busy} />
          ) : contract && !file ? (
            <AddContract onFiles={addFiles} disabled={off || busy} />
          ) : statement && !file ? (
            <AddStatement onFiles={addFiles} disabled={off || busy} />
          ) : labs && !file ? (
            <AddResults onFiles={addFiles} disabled={off || busy} />
          ) : bill && !file ? (
            <AddBill onFiles={addFiles} disabled={off || busy} />
          ) : chat && !file ? (
            <AddChat onFiles={addFiles} disabled={off || busy} />
          ) : secrets && !file ? (
            <AddSecrets onFiles={addFiles} disabled={busy} />
          ) : resume && !file ? (
            <AddResume onFiles={addFiles} disabled={off || busy} />
          ) : (
            <ul className="ask__qs">
              {questionsFor(file, mail).map((q) => (
                <li key={q}>
                  <button type="button" onClick={() => press(q)} disabled={off || busy}>
                    <span>{q}</span>
                    <Go />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form className="ask__own" data-over={over || undefined} onSubmit={(e) => { e.preventDefault(); ask(own, near.filter((n) => !turned.includes(n.t))); }}>
            <label className="sr" htmlFor="try-prompt">Your question</label>
            <input id="try-prompt" value={own} maxLength={400} autoComplete="off" placeholder={file ? 'Or ask your own about it' : mail ? 'Paste the email or text here' : contract ? 'Paste the contract here' : statement ? 'Or paste its lines here' : labs ? 'Paste the results here' : bill ? 'Paste the charges here' : resume ? 'Paste its words here' : chat ? 'Or paste its lines here' : secrets ? 'Or paste its lines here' : 'Or ask your own'} onChange={(e) => { mic.typed(); setOwn(e.target.value); }} onPaste={paste} />
            {mic.button}
            <AddFile onFiles={addFiles} disabled={off || busy} />
            <button ref={go} className="pill" type="submit" aria-describedby={near.length ? 'along-says' : undefined} disabled={off || !own.trim()}>Ask</button>
          </form>
          {mic.line}
          {picture && <p className="along"><span>This box answers in words.</span> <Link href="/draw" onClick={() => toTheDrawing(picture)}>Have it drawn instead</Link><span>, sealed the same way and free.</span></p>}
          <Stays talks={talks} at="before" whole={isAll(file)} />
          <Along fit={near} out={turned} more={notes.length - near.length} onTurn={(t) => setTurned((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))} onOpen={() => setWriting(true)} />
          {panel}
          {talks.list ? <Talks talks={talks} onGone={gone} onClose={() => { talks.close(); requestAnimationFrame(() => mine.current?.focus()); }} /> : !talks.came && <Shut talks={talks} onGone={gone} />}
          {trouble}
          <div className="ask__foot">
            <p>
              {off
                ? 'The demo is offline right now.'
                : next
                  ? <>Next to answer: <Link href={`/address/${next.address}`}>{next.name}</Link>, a computer we don&apos;t run</>
                  : model ? `The network answers with ${model}${waits[model] ? `, usually after ${inSeconds(waits[model])}` : ''}` : status ? 'The network picks who answers' : 'Reading the network\u2026'}
            </p>
            <div className="ask__models" role="radiogroup" aria-label="Model">
              {shown.map((m) => (
                <button key={m ?? 'any'} type="button" role="radio" aria-checked={model === m} onClick={() => setModel(m)}>{m ?? 'Any'}{m && waits[m] ? <>{' '}<small>{inSeconds(waits[m])}</small></> : null}</button>
              ))}
              {!all && <button type="button" className="ask__all" onClick={() => setAll(true)}>{shown.length ? `${models.length - shown.length} more models` : 'Choose the model'}</button>}
              {shown.some((m) => m && waits[m]) && <p>The seconds are how long each one usually takes to begin.</p>}
            </div>
            {!file && <Link href="/models">Ask four at once</Link>}
            {!file && <OpenTalk onFile={addFile} disabled={busy} />}
            {!file && talks.on && !talks.list && <button ref={mine} type="button" className="ask__open" disabled={busy || talks.asking} onClick={() => void talks.show()}>{talks.asking ? 'Waiting for your passkey' : 'Your talks'}</button>}
            {noted && !writing && <button ref={pen} type="button" className="ask__open" onClick={() => setWriting(true)}>{notes.length ? `Your ${notes.length === 1 ? 'note' : `${notes.length} notes`}` : 'What it should know about you'}</button>}
            <Link href="/app" className="onphone">Keep it on your phone</Link>
          </div>
          {!dry && keyAsk}
          <HolderAsk pass={pass} hold={hold} />
        </>
      )}

      {run && (
        <article className="ask__run" aria-live="polite" aria-busy={busy}>
          {run.before.map((t, i) => (
            <div className="ask__turn" key={i}>
              <Asked q={t.q} as="h3" />
              {t.file && <><FileName file={t.file} asked={t.q} /><WhatItRead file={t.file} asked={t.q} /></>}
              <p><Words text={t.a} /></p>
              <LookedUp answer={t.a} turns={run.before.slice(0, i + 1)} />
              <Vouched by={run.vouched?.[run.also.length + i]} />
              {i === 0 && <Also answers={run.also} asked={t} vouched={run.vouched} />}
            </div>
          ))}
          <div ref={now} />
          <Asked q={run.q} />
          {run.file && <><FileName file={run.file} asked={run.q} /><WhatItRead file={run.file} asked={run.q} /></>}
          {run.opened && <p className="ask__opened" tabIndex={-1}>{run.came ? <>This talk came over from another device, and its link is used up. If somebody else sent you that link, the words here are theirs, and the computer that answered may be too.</> : run.sent ? <>Somebody sent you this. The question is theirs, and the computer that answered may be too.</> : <>{!run.kept ? 'Saved' : talks.held ? 'Kept here' : 'From a talk'} on {run.opened}.</>} <Link href={`/address/${run.paid!.provider.address}`}>{run.paid!.provider.name}</Link> answered with {run.paid!.model}. {away ? <>Your next question goes to another computer, with the talk, sealed.</> : <>Your next question goes back to it with the talk, sealed.</>} <button type="button" className="ask__retry" disabled={busy} onClick={() => setAway(!away)}>{away ? 'Go back to the first one' : 'Ask another computer instead'}</button></p>}
          {!run.opened && <ol className="ask__way">
            <li className={run.node || reading ? 'is-done' : 'is-now'}>
              <b>{run.node || reading ? (reading || run.node?.sealed ? 'Sealed' : 'Sent') : 'Sending'}</b>
              <span>{who ? (reading || run.node?.sealed === 'browser' ? `here, to ${who.name}\u2019s ${run.both ? 'two keys' : 'key'}` : `to ${who.name}`) : 'picking a computer'}</span>
            </li>
            <li className={run.paid ? 'is-done' : run.node || reading ? 'is-now' : ''}>
              <b>{run.paid ? 'Answered' : reading ? 'Reading' : 'Answering'}</b>
              <span>{run.paid ? `in ${(run.paid.totalMs / 1000).toFixed(1)} s` : run.node || reading ? `${(elapsed / 1000).toFixed(1)} s` : 'waiting'}</span>
            </li>
            <li className={run.paid ? 'is-done is-paid' : ''}>
              <b>{run.paid ? 'Paid' : 'Payment'}</b>
              <span>{run.paid?.cost ? `$${run.paid.cost}` : run.paid ? 'with the next answer' : 'after the answer'}</span>
            </li>
          </ol>}
          <p className="ask__a">
            <Words text={run.text} live={busy} />
            {busy && <i aria-hidden="true" />}
          </p>
          {run.paid && <ReadAloud text={run.text} asked={run.q} away={unseen} />}
          {run.paid && <ReadOn pages={run.pages} />}
          {run.paid && <LookedUp answer={run.text} turns={[...run.before, run]} />}
          {run.opened && <Vouched by={run.vouched?.[run.also.length + run.before.length]} last />}
          {run.paid && !run.before.length && !start && !run.opened && <button type="button" className="other" disabled={busy} onClick={() => void other()}>Ask another computer the same question</button>}
          {!run.before.length && <Also answers={run.also} asked={run} vouched={run.vouched} />}
          {run.paid && (
            <form className="ask__own ask__more" onSubmit={(e) => { e.preventDefault(); void goOn(); }}>
              <label className="sr" htmlFor="try-more">A follow-up</label>
              <input id="try-more" autoFocus={!!start} value={more} maxLength={400} autoComplete="off" enterKeyHint="send" placeholder="Ask a follow-up" onChange={(e) => { micMore.typed(); setMore(e.target.value); }} />
              {micMore.button}
              <button className="pill" type="submit" disabled={busy || !more.trim()}>Ask</button>
            </form>
          )}
          {run.paid && micMore.line}
          {run.opened && <Stays talks={talks} at="opened" />}
          {(run.came || run.kept) && <div className="saves"><SaveTalk run={run} /><MoveTalk run={run} /></div>}
          {run.opened && <div className="cta"><button type="button" className="pill pill--gray" onClick={again}>Ask something else</button></div>}
          {run.paid && !run.opened && (
            <div className="ask__paid">
              <p>
                <Link href={`/address/${run.paid.provider.address}`}>{run.paid.provider.name}</Link>
                {run.paid.outside ? ', a computer we don\u2019t run, ' : ', a node we run, '}
                keeps all of it. The program took $0. Your browser sealed the question to it, so this site never saw what you asked{isAll(run.file) ? ' or your talks' : run.file ? ' or the file' : ''}, and that computer can&apos;t see who did.{run.both && ' There are two locks on the question, X25519 and ML-KEM-768, so a copy somebody keeps today stays shut even if one is broken later.'} A follow-up goes to it alone.{run.key && <> This answer came off {isGift(run.key.line) ? 'what you were given' : 'your key'}, {run.key.left.toLocaleString('en-US')} of {run.key.total.toLocaleString('en-US')} left.</>}
                {run.paid.channel && (
                  <> The money is locked for it on Solana in <a className="num" href={`https://solscan.io/account/${run.paid.channel.address}`} target="_blank" rel="noopener noreferrer">{short(run.paid.channel.address)}</a>, ${run.paid.channel.signed} signed to it so far.</>
                )}
              </p>
              <div className="saves"><SaveAnswer run={run} /><SendAnswer run={run} /><SaveTalk run={run} /><MoveTalk run={run} />{talks.may && !talks.setting && <button ref={lockUp} type="button" className="pill pill--gray" onClick={talks.ask}>Keep my talks, locked</button>}</div>
              {talks.setting && <LockTalks talks={talks} />}
              <Stays talks={talks} at="after" />
              <div className="cta">
                <button type="button" className="pill pill--gray" onClick={again}>Ask something else</button>
                <Link href="/run" className="pill pill--gray">Get paid like this</Link>
                <a className="ghost" href={shareSealed(run.paid.outside)} target="_blank" rel="noopener noreferrer">Share</a>
              </div>
              <p className="ask__left">{SHARE_LEAVES_OUT} The picture and the link have your question in them, so whoever gets one can tell that you asked. Your browser makes both, and this site gets neither. The saved talk has everything in it, the real names too{talks.safe ? '' : ', and this page keeps nothing of the talk once you close it'}.</p>
            </div>
          )}
        </article>
      )}

      {run && trouble}
    </div>
  );
}
