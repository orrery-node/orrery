'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { handed } from '@/lib/belongs';
import type { Kind, Told } from '@/lib/history';
import { pastText, sayOn, type Past } from '@/lib/past';
import TryBox from './TryBox';
import { pngOf, useShared } from './useShared';

const n = (x: number) => x.toLocaleString('en-US'), some = (x: number, one: string, more = `${one}s`) => `${n(x)} ${x === 1 ? one : more}`;
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }), hour = (h: number) => (h === 0 ? 'midnight' : h === 12 ? 'noon' : `${h % 12} ${h < 12 ? 'am' : 'pm'}`);
const POST = `https://x.com/intent/post?${new URLSearchParams({ text: 'Everything I ever typed into ChatGPT, counted in my own browser. Nothing was sent to anybody.\n\norrerynode.com/history\n\n@OrreryNode' })}`;
const ROWS = 12;

type Open = { name: string; all: Past[]; told: Told; /** Ours, for whoever has no file yet. */ made: boolean; from: string };
type Only = { says: string; /** As it stands after the number of talks. */ how: string; in: Set<Past> };

/** What was told to another AI, read and counted in this tab. One talk at a time can be gone on with, and that one is what leaves. */
export default function ToldBox() {
  const input = useRef<HTMLInputElement>(null), top = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), find = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<Open | null>(null), [reading, setReading] = useState<number | null>(null), [error, setError] = useState<string | null>(null), [over, setOver] = useState(false);
  const [take, setTake] = useState<{ file: File; of: Past } | null>(null);
  // What reads the file is here before the file is, so the network can be off by then.
  useEffect(() => { void import('@/lib/history'); }, []);

  const read = async (file: File, made = false) => {
    setError(null); setTake(null); setOpen(null); setReading(0);
    try {
      const { readExport, countPast } = await import('@/lib/history'), all = await readExport(file, setReading);
      const told = await countPast(all), both = new Set(all.map((t) => t.from));
      setOpen({ name: file.name, all, told, made, from: both.size > 1 ? 'ChatGPT and Claude' : all[0].from });
      requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    } catch (e) {
      setError(`${file.name} ${(e as Error).message || 'can\u2019t be read here'}.`);
    } finally { setReading(null); }
  };
  // One that was dropped on a question box came along with the visitor.
  useEffect(() => { const f = handed('/history'); if (f) void read(f); }, []);
  const sample = () => {
    setError(null); setReading(0);
    void fetch('/samples/chatgpt-export.json').then(async (r) => { if (!r.ok) throw new Error(); await read(new File([await r.blob()], 'chatgpt-export.json'), true); }).catch(() => { setReading(null); setError('The one we made up could not be loaded. Try again in a moment.'); });
  };
  const goOn = (t: Past) => {
    setTake({ file: new File([pastText(t)], `${t.title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'A talk'}.txt`, { type: 'text/plain' }), of: t });
    requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };

  return (
    <div className="told" ref={top} data-over={over || undefined} onDragOver={(e) => { if (!e.dataTransfer.types.includes('Files') || (e.target as HTMLElement).closest('.told__box')) return; e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { setOver(false); const f = e.dataTransfer.files[0]; if (!f || (e.target as HTMLElement).closest('.told__box')) return; e.preventDefault(); void read(f); }}>
      <input ref={input} type="file" accept=".zip,.json,application/zip,application/json" hidden aria-label="Your export" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
      {!open && (
        <div className="att__mail told__add">
          <button type="button" className="att__drop" disabled={reading !== null} onClick={() => input.current?.click()}>
            <b>{reading === null ? 'Add your export' : reading ? `${n(reading)} talks read` : 'Reading it'}</b>
            <span>The zip from ChatGPT or Claude, or the conversations.json inside it</span>
          </button>
          <p className="att__none">No file yet? Look at <button type="button" className="att__try" disabled={reading !== null} onClick={sample}>a year of somebody we made up</button>.</p>
        </div>
      )}
      {error && <p className="try__error" role="alert">{error}</p>}
      {open && <Counted open={open} find={find} picked={take?.of ?? null} onPick={goOn} onOther={() => { setOpen(null); setTake(null); requestAnimationFrame(() => top.current?.querySelector<HTMLElement>('.att__drop')?.focus()); }} />}
      {take && (
        <section className="told__box" ref={box} aria-label="Go on with it here">
          <h2><span className="lead">{take.of.title}</span> What do you want to know?</h2>
          <TryBox key={`${take.of.at} ${take.of.title}`} take={take.file} onLeft={() => { setTake(null); requestAnimationFrame(() => find.current?.focus()); }} />
        </section>
      )}
    </div>
  );
}

function Counted({ open, find, picked, onPick, onOther }: { open: Open; find: React.RefObject<HTMLInputElement | null>; picked: Past | null; onPick: (t: Past) => void; onOther: () => void }) {
  const { told: t, all, from, made } = open;
  const [near, setNear] = useState<number | null>(null), [only, setOnly] = useState<Only | null>(null), [look, setLook] = useState(''), [rows, setRows] = useState(ROWS), list = useRef<HTMLDivElement>(null);
  const most = Math.max(...t.months.map((m) => m.said), 1), peak = t.months.findIndex((m) => m.said === most), top = t.hours.indexOf(Math.max(...t.hours)), own = useMemo(() => new Map(all.map((p) => [p, p.lines.filter((l) => l.mine).length])), [all]);
  const want = look.trim().toLowerCase(), found = useMemo(() => all.filter((p) => (!only || only.in.has(p)) && (!want || p.title.toLowerCase().includes(want) || p.lines.some((l) => l.text.toLowerCase().includes(want)))), [all, only, want]);
  const m = t.months[near ?? peak];
  const { is, share } = useShared(async () => {
    const { paintTold, WIDE, TALL } = await import('@/lib/toldcard'), sans = getComputedStyle(document.body).fontFamily, canvas = Object.assign(document.createElement('canvas'), { width: WIDE, height: TALL });
    await document.fonts.load(`500 68px ${sans}`);
    paintTold(canvas.getContext('2d')!, t, from, sans);
    return pngOf(canvas);
  }, 'what-i-told-it.png');
  const press = (r: Only) => { setOnly(only?.says === r.says ? null : r); setRows(ROWS); if (only?.says !== r.says) requestAnimationFrame(() => list.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); };
  const years = t.months.map((x, i) => ({ i, y: new Date(x.at).getUTCFullYear(), first: i === 0 || new Date(x.at).getUTCMonth() === 0 })).filter((x) => x.first).filter((x, k, a) => k > 0 || !a[1] || (a[1].i / t.months.length) > 0.07);

  return (
    <>
      <div className="told__sum">
        <p className="told__big"><b>{n(t.words)}</b> words {made ? 'she' : 'you'} typed into {from}</p>
        <p className="told__in">In {some(t.talks, 'talk')} on {some(t.days, 'day')}{t.from ? <>, from {sayOn(t.from)} to {sayOn(t.to)}</> : null}. Printed, at 250 words a page, that&rsquo;s {some(Math.max(1, Math.round(t.words / 250)), 'page')}.</p>
        {t.months.length > 1 && (
          <>
            <div className="told__bars" role="img" aria-label={`Messages by month. The most were ${most} in ${MONTH.format(t.months[peak].at)}.`} onPointerLeave={() => setNear(null)}>
              {t.months.map((x, i) => <i key={x.at} data-top={i === (near ?? peak) || undefined} onPointerEnter={() => setNear(i)} onPointerDown={() => setNear(i)}><b style={{ height: x.said ? `${Math.max(2, (x.said / most) * 100)}%` : 0 }} /></i>)}
            </div>
            <div className="told__years" aria-hidden="true">{years.map((y) => <span key={y.i} style={{ left: `${(y.i / t.months.length) * 100}%` }}>{y.y}</span>)}</div>
            <p className="told__near"><b>{MONTH.format(m.at)}</b>, {some(m.said, 'message')}</p>
          </>
        )}
        <dl className="told__facts">
          <div><dt>Most often</dt><dd>around {hour(top)}</dd></div>
          <div><dt>Between midnight and five</dt><dd>{some(t.night, 'message')}</dd></div>
          <div><dt>The longest</dt><dd><button type="button" className="att__try" onClick={() => onPick(t.longest)}>{t.longest.title}</button></dd></div>
        </dl>
        <div className="told__do">
          {!made && <button type="button" className="pill" disabled={is === 'making'} onClick={() => void share()}>Share the numbers</button>}
          <button type="button" className={made ? 'pill' : 'pill pill--gray'} onClick={onOther}>{made ? 'Add your own' : 'Add another'}</button>
          <p role="status">
            {is === 'copied' && <>Copied as a picture, with the counts on it and none of the words. <a href={POST} target="_blank" rel="noopener noreferrer">Paste it into a post on X</a></>}
            {is === 'saved' && <>Saved as a picture, with the counts on it and none of the words. <a href={POST} target="_blank" rel="noopener noreferrer">Attach it to a post on X</a></>}
            {is === 'failed' && <>This browser can&rsquo;t make the picture. Take a screenshot.</>}
          </p>
        </div>
      </div>

      {(t.kinds.length > 0 || t.about.length > 0) && (
        <div className="told__what">
          {t.kinds.length > 0 && <Rows title={`Typed in by ${made ? 'her' : 'you'}`} rows={t.kinds.map((k) => { const says = some(k.things, ...SAYS[k.kind]); return { says, how: `with ${says}`, in: k.in }; })} only={only} onPress={press} />}
          {t.about.length > 0 && <Rows title="Talks that mention" rows={t.about.map((a) => ({ says: made ? a.name.replace(/your/i, (w) => (w === 'Your' ? 'Her' : 'her')).replace(/you$/, 'her') : a.name, how: `that mention${a.in.size === 1 ? 's' : ''} ${(made ? a.name.replace(/your/i, 'her').replace(/you$/, 'her') : a.name).replace(/^./, (c) => c.toLowerCase())}`, in: a.in }))} only={only} onPress={press} />}
        </div>
      )}

      <div className="told__list" ref={list}>
        <h2><span className="lead">Pick one.</span> Go on with it in private.</h2>
        <div className="ask__own">
          <label className="sr" htmlFor="told-look">Find a word in {made ? 'her' : 'your'} talks</label>
          <input ref={find} id="told-look" type="search" value={look} maxLength={100} autoComplete="off" placeholder="Find a word" onChange={(e) => { setLook(e.target.value); setRows(ROWS); }} />
        </div>
        <p className="told__near" role="status">{only ? <>{some(found.length, 'talk')} {only.how}. <button type="button" className="att__try" onClick={() => setOnly(null)}>Show all</button></> : want ? some(found.length, 'talk') : `${some(t.talks, 'talk')}, the newest first`}</p>
        <ul>
          {found.slice(0, rows).map((p, i) => (
            <li key={`${p.at} ${i}`} data-on={p === picked || undefined}>
              <p><b>{p.title}</b><span>{p.at ? `${sayOn(p.at)}, ` : ''}{some(own.get(p)!, 'message')}</span></p>
              <button type="button" className="pill pill--gray" onClick={() => onPick(p)} aria-label={`Go on with ${p.title}`}>Go on here</button>
            </li>
          ))}
        </ul>
        {found.length > rows && <button type="button" className="att__try told__more" onClick={() => setRows(rows + 40)}>Show {Math.min(40, found.length - rows)} more</button>}
      </div>
    </>
  );
}

const SAYS: Record<Kind, [string, string]> = { email: ['email address', 'email addresses'], phone: ['phone number', 'phone numbers'], address: ['street address', 'street addresses'], number: ['account or ID number', 'account or ID numbers'], card: ['card number', 'card numbers'], key: ['password or key', 'passwords or keys'], date: ['date of birth', 'dates of birth'] };

function Rows({ title, rows, only, onPress }: { title: string; rows: Only[]; only: Only | null; onPress: (r: Only) => void }) {
  return (
    <div>
      <h3>{title}</h3>
      <ul>
        {rows.map((r) => <li key={r.says}><button type="button" aria-pressed={only?.says === r.says} onClick={() => onPress(r)}><span>{r.says}</span><small>{r.in.size === 1 ? '1 talk' : `${n(r.in.size)} talks`}</small></button></li>)}
      </ul>
    </div>
  );
}
