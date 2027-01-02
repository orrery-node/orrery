'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { carried, codeOf, compared, fromLink, inkAt, ridgesOf, type Both, type Ridges, type Trait } from '@/lib/print';
import { useAsk } from './useAsk';
import Reply from './Reply';

const WIDE = 300, HIGH = 392, INK = [22, 19, 15] as const;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rolls the print onto the card from left to right, as an inked finger is. Returns how to stop. */
function roll(canvas: HTMLCanvasElement, r: Ridges, done: () => void): () => void {
  const k = Math.min(2, Math.max(1, window.devicePixelRatio || 1)), w = Math.round(WIDE * k), h = Math.round(HIGH * k), x = canvas.getContext('2d');
  canvas.width = w; canvas.height = h; if (!x) { done(); return () => {}; }
  let at = 0, frame = 0; const step = still() ? w : Math.ceil(w / 34);
  const next = () => {
    const n = Math.min(step, w - at), im = x.createImageData(n, h);
    for (let i = 0; i < n; i++) for (let j = 0; j < h; j++) { const o = (j * n + i) * 4; im.data[o] = INK[0]; im.data[o + 1] = INK[1]; im.data[o + 2] = INK[2]; im.data[o + 3] = Math.max(0, Math.min(1, inkAt(r, (at + i + 0.5) / w, (j + 0.5) / h))) * 236; }
    x.putImageData(im, at, 0); at += n;
    if (at < w) frame = requestAnimationFrame(next); else done();
  };
  frame = requestAnimationFrame(next);
  return () => cancelAnimationFrame(frame);
}

/** Sixteen things any page reads of a browser without asking, drawn as one print: each is one place where a ridge stops or
 * splits. All of it is read, drawn and compared in this browser. */
export default function Fingerprint() {
  const asked = useAsk(), { run, busy, status, ask } = asked, reply = useRef<HTMLDivElement>(null);
  const ink = useRef<HTMLCanvasElement>(null), [all, setAll] = useState<Trait[] | null>(null), [rolled, setRolled] = useState(false), [on, setOn] = useState<string | null>(null), [both, setBoth] = useState<Both | null>(null), [copied, setCopied] = useState(''), [q, setQ] = useState('');

  useEffect(() => {
    let gone = false, stop = () => {};
    void import('@/lib/traits').then((m) => m.traits()).then((t) => {
      if (gone) return; setAll(t); setBoth(fromLink(location.hash, t));
      if (ink.current) stop = roll(ink.current, ridgesOf(t), () => { if (!gone) setRolled(true); });
    });
    return () => { gone = true; stop(); };
  }, []);
  useEffect(() => {
    if (!all) return; const again = () => setBoth(fromLink(location.hash, all));
    addEventListener('hashchange', again); return () => removeEventListener('hashchange', again);
  }, [all]);

  // the eight furthest left are named on the left, the others on the right, each side from top to bottom, so no two lines cross
  const named = useMemo(() => {
    if (!all) return []; const f = ridgesOf(all).faults, by = all.map((t, i) => ({ t, x: f[i].x, y: f[i].y })).sort((a, b) => a.x - b.x), half = Math.ceil(by.length / 2);
    return [by.slice(0, half), by.slice(half)].flatMap((side, right) => side.sort((a, b) => a.y - b.y).map((s, row) => ({ ...s, right: !!right, row, n: row + 1 + right * half })));
  }, [all]);
  const picked = all?.find((t) => t.id === on) ?? null, said = both ? compared(both) : null, moved = (t: Trait) => !!both?.other.some((o) => o.id === t.id), off = status?.online === false;

  const copy = async () => {
    if (!all) return; const url = `${location.origin}/fingerprint#${carried(all)}`;
    try { await navigator.clipboard.writeText(url); setCopied('Copied. Open it in a private window.'); } catch { location.hash = carried(all); setCopied('It\u2019s in the address bar now. Copy it from there.'); }
  };
  const go = async () => {
    requestAnimationFrame(() => reply.current?.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' }));
    await ask(q);
  };

  return (
    <section className="fp" aria-label={'Your browser\u2019s fingerprint'}>
      <div className="fp__card" data-rolled={rolled || undefined}>
        <div className="fp__print">
          <canvas ref={ink} role="img" aria-label="A fingerprint in black ink, drawn from sixteen things your browser tells any page" />
          {named.map((m) => <i key={m.t.id} data-on={on === m.t.id || undefined} data-moved={moved(m.t) || undefined} style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }} aria-hidden="true" />)}
        </div>
        <svg className="fp__lines" viewBox="0 0 1000 660" preserveAspectRatio="none" aria-hidden="true">
          {named.map((m) => { const x = 325 + m.x * 350, y = 72 + m.y * 458, ly = 82 + m.row * 62; const d = m.right ? `M${x} ${y} L724 ${ly} H752` : `M${x} ${y} L276 ${ly} H248`; return <g key={m.t.id} data-on={on === m.t.id || undefined} data-moved={moved(m.t) || undefined}><path d={d} vectorEffect="non-scaling-stroke" /><path d={d} vectorEffect="non-scaling-stroke" /></g>; })}
        </svg>
        <p className="fp__code"><b>{all ? codeOf(all) : ''}</b><span>{all ? 'Drawn here, sent to nobody' : 'Reading your browser'}</span></p>
        <ul>
          {named.map((m) => (
            <li key={m.t.id} data-right={m.right || undefined} data-moved={moved(m.t) || undefined} style={{ '--row': m.row } as CSSProperties}>
              <button type="button" aria-pressed={on === m.t.id} onClick={() => setOn(on === m.t.id ? null : m.t.id)}><b>{m.t.name}</b><span>{m.t.value}</span>{on === m.t.id && <em>{m.t.means}</em>}</button>
            </li>
          ))}
        </ul>
      </div>
      <p className="fp__full" role="status">{picked ? <><b>{picked.name}</b> {picked.value}<small>{picked.means}</small></> : 'Press a name to read all of it. Each one is a place where a ridge stops or splits.'}</p>

      <div className="fp__again">
        {said
          ? <><h2><span className="lead">{said.lead}</span> {said.is}</h2><p>{said.why}</p></>
          : <><h2><span className="lead">Now try to lose it.</span> Same page, other window.</h2><p>Copy the link and open it in a private window, with your VPN on, or after clearing your cookies. The page there compares the two and marks what moved. Yours travels behind the #, which a browser never sends to a site.</p></>}
        <div className="fp__go"><button type="button" className={said ? 'pill pill--gray' : 'pill'} disabled={!all} onClick={() => void copy()}>{said ? 'Copy this one' : 'Copy the link'}</button><span role="status">{copied}</span></div>
      </div>

      <form className="fp__ask" onSubmit={(e) => { e.preventDefault(); if (q.trim() && !busy && !off) void go(); }}>
        <h2><span className="lead">Ask without it.</span> The one who answers gets a question and no browser.</h2>
        <p><label htmlFor="fp-q" className="sr">Your question</label><input id="fp-q" value={q} maxLength={400} dir="auto" autoComplete="off" placeholder={'Ask something you\u2019d rather not be known by'} disabled={busy || !!run} onChange={(e) => setQ(e.target.value)} /><button type="submit" className="pill" disabled={!q.trim() || busy || off || !!run}>{off ? 'Offline right now' : 'Ask, locked'}</button></p>
        <small>It leaves in a box only one computer can open. None of the sixteen is in it. <Link href="/leak">See what this page can&rsquo;t do</Link></small>
      </form>
      <Reply asked={asked} at={reply} again="Something else" onAgain={() => setQ('')} />
    </section>
  );
}
