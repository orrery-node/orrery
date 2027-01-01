'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { AtHand } from '@/lib/allowance';
import { DREW } from '@/lib/gallery';
import { brought, draw, MOST_WORDS, SHAPES, type Drawn, type Shape } from '@/lib/draw';
import { payer, PictureKey } from '@/lib/keydraw';
import type { OpensAWallet } from '@/lib/walletkey';
import KeyAsk from './KeyAsk';
import SharePicture from './SharePicture';

/** Who draws right now, as GET /api/try says it. */
type Draws = { name: string; model: string; outside: boolean; price: string; left: number; each: number; /** How many answers of a key a picture takes, when one can pay for it. */ takes?: number };
type Made = Drawn & { /** Of a key. */ paid?: number; url: string; words: string; shape: Shape; box: string };

const SAMPLE = { url: '/draw-sample.jpg', words: 'A fox in a yellow raincoat reading a letter under a street lamp at night, rain, cinematic film still', shape: 'wide' as Shape };
const IDEAS = ['A lighthouse in a storm, oil on canvas', 'A tiny ramen shop cut open like a doll\u2019s house', 'An astronaut watering tomatoes on the moon'];
/** Enough of the box to fill the frame. All of it is as long for every picture. */
const SHOWN = 3_600;
const get: typeof fetch = (url, init) => fetch(url, init);
const bring = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
const store = () => { try { return localStorage; } catch { return null; } };
const cents = (usd: string) => `$${Number(usd).toFixed(3).replace(/0$/, '')}`;

/** One line of words, and a picture in return. While it is drawn the frame is filled with what this site was handed: the
 * sealed box, letter for letter. */
export default function DrawBox() {
  const [words, setWords] = useState(''), [shape, setShape] = useState<Shape>('wide'), [draws, setDraws] = useState<Draws | null | undefined>(undefined);
  // The free ones of this address are drawn, which only the site knows; what it sells them for and the key that is here.
  const [dry, setDry] = useState(false), [sold, setSold] = useState<{ answers: number; usd: string } | null>(null), [mine, setMine] = useState<AtHand | null>(null);
  const [made, setMade] = useState<Made[]>([]), [at, setAt] = useState(0), [box, setBox] = useState<string | null>(null), [by, setBy] = useState(''), [began, setBegan] = useState(0), [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null), [instead, setInstead] = useState<string | null>(null), [seal, setSeal] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null), frame = useRef<HTMLElement>(null), why = useRef<HTMLDivElement>(null), urls = useRef<string[]>([]), busy = box !== null;

  const lookKey = (takes: number | undefined) => setMine(takes ? payer(store(), takes) ?? payer(store(), 1) : null);
  const look = () => void fetch('/api/try?still').then((r) => r.json()).then((s: { draws?: Draws; keys?: { answers: number; usd: string }[] }) => { setDraws(s.draws ?? null); setSold(s.keys?.[0] ?? null); lookKey(s.draws?.takes); }, () => setDraws(null));
  useEffect(() => {
    look();
    const w = brought();
    if (w) { setWords(w); field.current?.focus({ preventScroll: true }); }
    const all = urls.current;
    return () => { for (const u of all) URL.revokeObjectURL(u); };
  }, []);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [busy]);

  // What was refused, and the way on from there, stand above the frame that was brought into view.
  useEffect(() => { if (error) bring(why.current); }, [error]);

  const go = async (asked: string, withKey = false) => {
    const w = asked.trim(), takes = withKey ? draws?.takes : undefined;
    if (!w || busy || (withKey && !takes)) return field.current?.focus();
    setError(null); setInstead(null); setSeal(false); setBox(''); setBegan(Date.now()); setNow(Date.now());
    // All of the frame, so that whoever waits sees what left and then the picture.
    bring(frame.current);
    let sealed = '';
    try {
      const d = await draw(w, shape, (e) => { sealed = e.box; setBox(e.box); setBy(e.by); }, get, undefined, takes ? new PictureKey(store(), takes) : undefined), url = URL.createObjectURL(new Blob([d.bytes], { type: d.type }));
      urls.current.push(url);
      setMade((m) => [{ ...d, url, words: w, shape, box: sealed, ...(takes ? { paid: takes } : {}) }, ...m]);
      setAt(0);
      look();
      window.dispatchEvent(new CustomEvent(DREW, { detail: d.mark }));
    } catch (e) {
      if ((e as { status?: number }).status === 429 && !takes) setDry(true);
      setError((e as Error).message);
      setInstead((e as Error).name === 'OpensAWallet' ? (e as OpensAWallet).rest(w) : null);
    } finally {
      if (takes) lookKey(takes);
      setBox(null);
    }
  };

  const shown = made[at], on = busy ? shape : (shown ?? SAMPLE).shape, secs = Math.max(0, Math.round((now - began) / 1_000)), none = draws === null, out = !!draws && draws.left < 1, over = (out || dry) && !!draws?.takes;
  const letters = busy ? box : seal && shown ? shown.box : null;

  return (
    <div className="drw">
      <form className="drw__form" onSubmit={(e) => { e.preventDefault(); void go(words); }}>
        <label htmlFor="drw-words">What should it show?</label>
        <textarea id="drw-words" ref={field} rows={2} maxLength={MOST_WORDS} value={words} placeholder="A paper boat on a flooded street at dawn, soft light" onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void go(words); } }} />
        <div className="drw__row">
          <div role="radiogroup" aria-label="Shape">
            {SHAPES.map((s) => (
              <button key={s.k} type="button" role="radio" aria-checked={shape === s.k} disabled={busy} onClick={() => setShape(s.k)}><i style={{ aspectRatio: s.css }} aria-hidden="true" />{s.k.replace(/^./, (c) => c.toUpperCase())}</button>
            ))}
          </div>
          <button type="submit" className="pill" disabled={busy || none || out || dry || !words.trim()}>{busy ? 'Drawing' : 'Draw it'}</button>
        </div>
      </form>
      {error && (
        <div className="drw__error" role="alert" ref={why}>
          <p>{error}</p>
          {instead && <button type="button" className="pill pill--gray" onClick={() => { setWords(instead); void go(instead); }}>Draw it without that</button>}
        </div>
      )}
      {draws?.takes && (over || mine) && <KeyAsk mine={mine} waits={over} from={sold} busy={busy} onHave={() => lookKey(draws.takes)} onAsk={() => void go(words, true)} picture={draws.takes} />}
      <ul className="drw__ideas" aria-label="Try one of these">
        {IDEAS.map((i) => <li key={i}><button type="button" disabled={busy} onClick={() => { setWords(i); field.current?.focus(); }}>{i}</button></li>)}
      </ul>
      <p className="drw__foot">
        {draws === undefined ? 'Looking for a computer that draws.'
          : none ? <>No computer that draws is up right now. <Link href="/run">Yours can be one</Link>.</>
            : out ? <>Today&rsquo;s free pictures are all drawn. It starts again at 00:00 UTC, and <Link href="/docs#draw">your own router</Link> draws whenever you like.</>
              : dry ? <>Your {draws.each} free pictures of today are drawn. They start again at 00:00 UTC.</>
              : <>Free, {draws.each} a day for each address. {draws.left} {draws.left === 1 ? 'is' : 'are'} left today for everybody. {draws.name} draws now, at {cents(draws.price)} a picture, and this site pays.</>}
      </p>

      <figure className="drw__frame" ref={frame} data-shape={on} aria-busy={busy}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={(shown ?? SAMPLE).url} className={shown ? 'is-new' : undefined} src={(shown ?? SAMPLE).url} alt={(shown ?? SAMPLE).words} data-under={letters !== null || undefined} />
        {letters !== null && <p className="drw__box" aria-hidden="true">{letters.slice(0, SHOWN)}</p>}
        {letters !== null && <p className="drw__says">{busy ? (by && box ? `Sealed. ${by} is drawing.` : 'Sealing your words.') : 'What this site was handed.'}{busy && <span className="num">{secs} s</span>}</p>}
      </figure>

      <div className="drw__under">
        {busy ? <p>This is what the site is handed in place of your words. It has no key that opens it.</p>
          : shown ? (
            <>
              <p>
                Drawn by <Link href={`/address/${shown.address}`}>{shown.by}</Link>, {shown.outside ? 'a computer we don\u2019t run' : 'a node we run'}, in {Math.round(shown.ms / 1_000)} seconds.{shown.paid ? ` It took ${shown.paid === 1 ? 'one answer' : `${shown.paid} answers`} of your key.` : shown.cost ? ` This site paid ${cents(shown.cost)} for it on Solana.` : ''} It is in this tab only, so save it.
              </p>
              <div>
                <button type="button" className="ghost" aria-pressed={seal} onClick={() => setSeal(!seal)}>{seal ? 'Show the picture' : 'What this site saw'}</button>
                <a className="pill pill--gray" href={shown.url} download={`orrery-${made.length - at}.${shown.ext}`}>Save it</a>
                <SharePicture key={shown.url} of={shown} />
              </div>
            </>
          ) : <p>An example: &ldquo;{SAMPLE.words}.&rdquo; Drawn by the model that draws here.</p>}
      </div>
      {made.length > 1 && (
        <ul className="drw__made" aria-label="Your pictures">
          {made.map((m, i) => (
            <li key={m.url}>
              <button type="button" aria-label={m.words} aria-pressed={i === at} disabled={busy} onClick={() => { setAt(i); setSeal(false); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt="" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
