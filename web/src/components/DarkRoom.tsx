'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { NAME } from '@/brand';
import { afterPaint } from '@/lib/later';
import { armOf, nameOn, planetsSay, stageOf, tagsAt, type Seat } from '@/lib/darkroom';
import { Mark } from './Mark';
import type { Machine } from './planet-machine';
import { useAsk } from './useAsk';
import Words from './Words';

/** From the pillar to a planet, in milliseconds. */
const ROLLS = 2200;
const STARTERS = ['How do I tell my boss I\u2019m leaving? Two sentences.', 'I can\u2019t pay rent this month. What do I write to my landlord?', 'How do I ask a doctor about something embarrassing?'];

/** A workshop with a planet machine in it. Somebody turns off the light and asks, and the machine shows what really happens to
 * the question: which computer gets it, when that one has opened it, and the answer. */
export default function DarkRoom({ seats }: { seats: Seat[] }) {
  const { run, busy, error, missed, status, ask, follow, clear, dry, held, askRest } = useAsk();
  const [lit, setLit] = useState(true), [drawn, setDrawn] = useState(false), [own, setOwn] = useState(''), [there, setThere] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null), machine = useRef<Machine | null>(null), tags = useRef<(HTMLSpanElement | null)[]>([]), field = useRef<HTMLTextAreaElement>(null), said = useRef<HTMLDivElement>(null), litNow = useRef(true);
  const paid = run?.paid, who = run?.node ?? run?.asking, off = status?.online === false, spent = run?.text ?? '';
  const stage = stageOf({ lit, asked: !!run, answering: !!run?.node, there, words: !!spent || !!paid });

  const arm = who ? armOf(seats, who.address) : null, atRest = stage === 'day' || stage === 'night', names = useRef<string[]>([]);
  // Once somebody has the question, only that one's name stays.
  names.current = [0, 1, 2, 3, 4].map((a) => (atRest || a === arm ? nameOn(seats, a, who ?? null) : ''));

  useEffect(() => {
    let gone = false, mine: Machine | null = null;
    const el = canvas.current!, calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches, watch = new ResizeObserver(() => mine?.resize());
    const off = afterPaint(() => void import('./planet-machine').then((m) => m.planetMachine(el, calm)).then((m) => {
      if (gone) return m.stop();
      mine = machine.current = m;
      m.light(litNow.current);
      m.onFrame((spots) => {
        setDrawn(true);
        tagsAt(spots, names.current, el.clientWidth).forEach((at, i) => { const t = tags.current[i]; if (t) { t.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translateX(-50%)`; t.style.opacity = at.on ? '' : '0'; } });
      });
      watch.observe(el);
    }).catch(() => undefined));
    return () => { gone = true; off(); watch.disconnect(); mine?.stop(); machine.current = null; };
  }, []);

  useEffect(() => { litNow.current = lit; machine.current?.light(lit); }, [lit, drawn]);
  useEffect(() => {
    const m = machine.current;
    if (!m) return;
    if (atRest) m.go('idle');
    else if (arm !== null) m.go(stage, arm);
  }, [stage, atRest, arm, drawn]);
  // The box is with that computer as soon as it was sent. The bead takes as long as it takes to roll there, unless the answer is faster.
  useEffect(() => { setThere(false); if (!run?.reading) return; const id = setTimeout(() => setThere(true), ROLLS); return () => clearTimeout(id); }, [run?.reading, run?.asking?.address, run?.q]);
  // Not on a phone: its keyboard would cover the machine while the light goes out.
  useEffect(() => { if (stage === 'night' && window.matchMedia('(hover: hover)').matches) field.current?.focus({ preventScroll: true }); }, [stage]);
  useEffect(() => { if (said.current) said.current.scrollTop = said.current.scrollHeight; }, [spent, run?.q]);

  const go = async (q: string) => {
    if (!q.trim() || busy || off) return;
    setOwn('');
    if (!(await (paid ? follow(q) : ask(q)))) setOwn((now) => now || q);
  };
  // Turned by hand while nothing is asked.
  const from = useRef<number | null>(null);
  const hand = { onPointerDown: (e: React.PointerEvent) => { from.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }, onPointerMove: (e: React.PointerEvent) => { if (from.current === null) return; machine.current?.turn((from.current - e.clientX) * 0.005); from.current = e.clientX; }, onPointerUp: () => { from.current = null; }, onPointerCancel: () => { from.current = null; } };

  const form = (
    <form className="dk__form" onSubmit={(e) => { e.preventDefault(); void go(own); }}>
      <label htmlFor="dk-q" className="sr">{paid ? 'Ask a follow-up' : 'Your question'}</label>
      <textarea ref={field} id="dk-q" rows={paid ? 1 : 2} maxLength={400} dir="auto" value={own} enterKeyHint="send" placeholder={off ? 'Offline right now' : paid ? 'Ask a follow-up' : 'Your question'}
        onChange={(e) => { setOwn(e.target.value); machine.current?.tick(); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void go(own); } }} />
      <button type="submit" className="pill" disabled={busy || off || !own.trim()}>Ask</button>
    </form>
  );

  return (
    <section className="dk__room" data-stage={stage} data-lit={lit || undefined} data-drawn={drawn || undefined}>
      <picture className="dk__photo" aria-hidden="true">
        <source media="(max-aspect-ratio: 21/20)" srcSet={lit ? '/machine/day-tall.webp' : '/machine/night-tall.webp'} />
        <img src={lit ? '/machine/day.webp' : '/machine/night.webp'} alt="" />
      </picture>
      <canvas ref={canvas} className="dk__machine" role="img" aria-label={`A planet machine in brass and stone. ${seats.length ? `Each planet is a computer that answers now: ${seats.map((s) => s.name).join(', ')}.` : ''}`} {...hand} />
      <div className="dk__tags" aria-hidden="true">{[0, 1, 2, 3, 4].map((a) => <span key={a} ref={(el) => { tags.current[a] = el; }} data-on={a === arm || undefined}>{nameOn(seats, a, who ?? null)}</span>)}</div>

      <header className="dk__nav">
        <Link href="/" className="nav__brand"><Mark id="dark" /><span>{NAME}</span></Link>
        <nav aria-label="Pages"><Link href="/try">Try it</Link><Link href="/network">Network</Link><Link href="/private">Private</Link></nav>
        <button type="button" className="dk__switch" role="switch" aria-checked={lit} onClick={() => setLit(!lit)}><i aria-hidden="true" />Light</button>
      </header>

      <div className="dk__say">
        {stage === 'day' && (
          <>
            <h1>Ask in the dark</h1>
            <p>{planetsSay(seats.length)}</p>
            <button type="button" className="pill" onClick={() => setLit(false)}>Turn off the light</button>
          </>
        )}
        {stage === 'night' && (
          <>
            <h1>Ask what you <span>wouldn&rsquo;t say out loud</span></h1>
            {form}
            <ul className="dk__starters">{STARTERS.map((q) => <li key={q}><button type="button" disabled={busy || off} onClick={() => void go(q)}>{q}</button></li>)}</ul>
            {error
              ? <p className="dk__no" role="alert">{error} {missed && <button type="button" onClick={() => void ask(missed.q)}>Ask again</button>}{dry && !!status?.keys?.length && <Link href="/key">Go on now with a key</Link>}{held && <button type="button" onClick={() => void askRest()}>Ask without it</button>}</p>
              : <p className="dk__note">Free, with no account. Your browser locks it for one computer.</p>}
          </>
        )}
        {(stage === 'asking' || stage === 'inside') && (
          <div role="status">
            <h1>{stage === 'asking' ? <>{who ? 'Locked' : 'Locking it'} <span>{who ? <>Only <b>{who.name}</b> can open it</> : 'Finding a computer'}</span></> : <><b>{who?.name}</b> is reading it <span>It can&rsquo;t see who asked</span></>}</h1>
            <p className="dk__q">{run!.q}</p>
          </div>
        )}
        {stage === 'answered' && run && (
          <>
            <div className="dk__talk" ref={said} tabIndex={0} role="region" aria-label="The answer">
              {run.before.map((t, i) => <div key={i} className="dk__was"><p className="dk__q">{t.q}</p><p><Words text={t.a} /></p></div>)}
              <p className="dk__q">{run.q}</p>
              <p className="dk__a" aria-live="polite"><Words text={spent} live={busy} /></p>
            </div>
            {paid && (
              <p className="dk__paid">
                {paid.cost && <><b className="num">${paid.cost}</b> went to </>}<Link href={`/address/${paid.provider.address}`}>{paid.provider.name}</Link>{paid.outside ? ', a computer we don\u2019t run,' : ', a node we run,'} {paid.cost ? 'for that answer' : 'answered'}, {(paid.totalMs / 1000).toFixed(1)} seconds after you asked. This site never saw the question, and that computer can&rsquo;t see who asked.{paid.outside ? '' : ' It asks only model servers listed as storing neither the question nor the answer.'}
              </p>
            )}
            {error && <p className="dk__no" role="alert">{error}</p>}
            {paid && <>{form}<button type="button" className="dk__again" onClick={() => { clear(); setOwn(''); }}>Ask something else</button></>}
          </>
        )}
      </div>
    </section>
  );
}
