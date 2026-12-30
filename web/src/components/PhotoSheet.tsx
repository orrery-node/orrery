'use client';

// A photo before it goes. Whatever is drawn over is painted black here, in this browser, and what leaves is a new picture
// made of what can be seen: sealed, to a computer that writes down the words that are left on it.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { fitting, readOff, SIZES, type Read } from '@/lib/photo';
import './photo.css';

type Stroke = { wide: number; at: [number, number][] };
/** How wide a line is drawn, in pixels of the screen: a line of print for a mouse, a fingertip for a finger. */
const MOUSE = 16, FINGER = 22;

/** Shows one photo, and gives back the words on it. Closing it is no error anybody has to read. */
export function showPhoto(file: File, at = 1, of = 1): Promise<Read> {
  return new Promise((ok, no) => {
    const was = document.activeElement, host = document.body.appendChild(document.createElement('div')), root = createRoot(host);
    const close = () => { root.unmount(); host.remove(); if (was instanceof HTMLElement) was.focus({ preventScroll: true }); };
    root.render(<Sheet file={file} at={at} of={of} onRead={(r) => { close(); ok(r); }} onClose={(saw) => { close(); no(Object.assign(new Error(''), { saw })); }} />);
  });
}

/** The picture the right way up, no longer than the largest size that is sent. */
async function opened(file: File): Promise<HTMLCanvasElement> {
  const pic = await createImageBitmap(file).catch(async () => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.src = url;
    return img.decode().then(() => img).finally(() => URL.revokeObjectURL(url));
  });
  const [w, h] = pic instanceof HTMLImageElement ? [pic.naturalWidth, pic.naturalHeight] : [pic.width, pic.height], k = Math.min(1, SIZES[0]![0] / Math.max(w, h));
  const c = sheet(Math.round(w * k), Math.round(h * k));
  c.getContext('2d')!.drawImage(pic, 0, 0, c.width, c.height);
  if (!(pic instanceof HTMLImageElement)) pic.close();
  return c;
}
function sheet(w: number, h: number): HTMLCanvasElement {
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, w), height: Math.max(1, h) }), g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  return c;
}

function Sheet({ file, at, of, onRead, onClose }: { file: File; at: number; of: number; onRead: (r: Read) => void; /** With the computers that got the photo. */ onClose: (saw: string[]) => void }) {
  const box = useRef<HTMLDialogElement>(null), view = useRef<HTMLCanvasElement>(null), base = useRef<HTMLCanvasElement | null>(null), strokes = useRef<Stroke[]>([]), now = useRef<Stroke | null>(null), words = useRef<HTMLPreElement>(null), title = useRef<HTMLHeadingElement>(null), there = useRef(true), going = useRef<AbortController | null>(null), saw = useRef<string[]>([]);
  const [ready, setReady] = useState(false), [count, setCount] = useState(0), [error, setError] = useState<string | null>(null), [lost, setLost] = useState(false);
  const [busy, setBusy] = useState<{ name: string; text: string } | null>(null), [ms, setMs] = useState(0);

  const paint = () => {
    const c = view.current, g = c?.getContext('2d');
    if (!c || !g || !base.current) return;
    g.drawImage(base.current, 0, 0);
    g.strokeStyle = '#000';
    g.lineCap = 'square';
    g.lineJoin = 'round';
    for (const s of now.current ? [...strokes.current, now.current] : strokes.current) {
      g.lineWidth = s.wide;
      g.beginPath();
      s.at.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      // A tap is a square of its own.
      if (s.at.length === 1) g.lineTo(s.at[0]![0] + 0.1, s.at[0]![1]);
      g.stroke();
    }
  };

  useEffect(() => {
    there.current = true;
    if (!box.current!.open) box.current!.showModal();
    title.current!.focus();
    void opened(file).then((c) => {
      if (!there.current) return;
      base.current = c;
      Object.assign(view.current!, { width: c.width, height: c.height });
      setReady(true);
      paint();
    }, () => { setLost(true); setError(`This browser can\u2019t open ${file.name}. Take a screenshot of it, or save it as a JPEG, and add that.`); });
    // Closed on the way: whatever has not left yet stays here.
    return () => { there.current = false; going.current?.abort(); };
  }, [file]);

  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now(), id = setInterval(() => setMs(Date.now() - t0), 100);
    return () => clearInterval(id);
  }, [!busy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const p = words.current; if (p) p.scrollTop = p.scrollHeight; }, [busy?.text]);

  const spot = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = view.current!.getBoundingClientRect(), k = view.current!.width / r.width;
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };
  const down = (e: React.PointerEvent) => {
    if (!ready || busy || !e.isPrimary || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const k = view.current!.width / view.current!.getBoundingClientRect().width;
    now.current = { wide: ((e.pointerType === 'mouse' ? MOUSE : FINGER) / (window.visualViewport?.scale ?? 1)) * k, at: [spot(e)] };
    paint();
  };
  const move = (e: React.PointerEvent) => {
    if (!now.current || !e.isPrimary) return;
    now.current.at.push(spot(e));
    paint();
  };
  const up = () => {
    if (!now.current) return;
    strokes.current.push(now.current);
    now.current = null;
    setCount(strokes.current.length);
  };
  /** A second finger came down: it was a zoom and not a line. */
  const not = () => { now.current = null; paint(); };
  const undo = () => { strokes.current.pop(); setCount(strokes.current.length); paint(); };

  /** Stopped or not wanted after all. The one it is on its way to has it, as far as anybody can tell. */
  const shut = () => onClose(busy?.name && !saw.current.includes(busy.name) ? [...saw.current, busy.name] : saw.current);

  const send = async () => {
    if (!ready || busy) return;
    setError(null);
    setMs(0);
    setBusy({ name: '', text: '' });
    const { signal } = (going.current = new AbortController());
    try {
      const from = view.current!;
      const picture = await fitting(async (longest, quality) => {
        const k = Math.min(1, longest / Math.max(from.width, from.height)), c = sheet(Math.round(from.width * k), Math.round(from.height * k));
        c.getContext('2d')!.drawImage(from, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', quality);
      });
      const r = await readOff(picture, (b) => { if (there.current) setBusy(b); }, (url, init) => fetch(url, init), signal, saw.current);
      if (there.current) onRead(r);
    } catch (e) {
      if (!there.current) return;
      setError(e instanceof TypeError ? 'The request did not reach the site. Try again in a moment.' : (e as Error).message);
      setBusy(null);
    }
  };

  return (
    <dialog ref={box} className="photo" aria-labelledby="photo-h" onCancel={(e) => { e.preventDefault(); shut(); }}>
      <div className="photo__in" data-busy={busy ? '' : undefined}>
        <div className="photo__pic" data-busy={busy ? '' : undefined}>
          <canvas ref={view} width={3} height={4} hidden={!ready} role="img" aria-label="Your photo. Draw over what should stay here." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={not} />
        </div>
        <div className="photo__head">
          {of > 1 && <p className="photo__n">Photo {at} of {of}</p>}
          <h2 id="photo-h" ref={title} tabIndex={-1}>{busy ? 'Writing down what it says' : 'Draw over what should stay here'}</h2>
          {busy ? (
            <>
              <p role="status">{busy.name ? `Sealed. ${busy.name} is reading it, ${(ms / 1000).toFixed(1)} s` : 'Sealing it'}</p>
              {busy.text && <pre ref={words} tabIndex={0}>{busy.text}</pre>}
            </>
          ) : (
            <>
              {!lost && <p>The computer that reads this photo sees all of it, your name too, unless you cover it. What you cover is painted black before anything leaves.</p>}
              {!lost && !error && <p>Your browser also takes out when and where it was taken. Each photo is one of your five questions in ten minutes.<span> Two fingers zoom in, for a finer line.</span></p>}
              {error && <p className="photo__no" role="alert">{error}</p>}
            </>
          )}
        </div>
        <div className="photo__do">
          {!lost && <button type="button" className="pill" disabled={!ready || !!busy} onClick={() => void send()}>{busy ? 'Reading it' : error ? 'Try again' : 'Seal it and read it'}</button>}
          {!lost && !busy && <button type="button" className="ghost" disabled={!count} onClick={undo}>Undo</button>}
          <button type="button" className="ghost" onClick={shut}>{busy ? 'Stop' : 'Cancel'}</button>
        </div>
      </div>
    </dialog>
  );
}
