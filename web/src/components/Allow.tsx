'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import AllowCard from './AllowCard';
import KeyShop from './KeyShop';
import { choices, forgetGiven, fromApp, givenTo, hand, keepList, listOfKey, noteGiven, putBack, takeFrom, type App, type Frame, type Given } from '@/lib/allowance';
import { buy, dropKey, keepKey, keptKeys, keyIn, NotPaid, type Kept, type OnSale } from '@/lib/keybuy';

const store = () => { try { return localStorage; } catch { return null; } };
const frame = () => window as unknown as Frame;
const s = (n: number) => (n === 1 ? '' : 's');
/** A press this soon after the window came up was meant for what was there before. */
const TOO_SOON_MS = 700;

type Mine = { key: Kept; left: number; signed: boolean };
/** The first key in this browser that has answers left. One whose list was never signed here counts as full. */
const find = (): Mine | null => keptKeys(store()).filter((k) => k.paid).map((key) => { const l = listOfKey(store(), key.line); return { key, left: l?.length ?? key.answers, signed: l !== null }; }).find((m) => m.left > 0) ?? null;

/** Nobody asked: somebody opened the address by hand, or wants to know what they gave. */
function Alone({ quiet }: { quiet: boolean }) {
  const [given, setGiven] = useState<Given[]>([]);
  useEffect(() => setGiven(givenTo(store())), []);
  return (
    <section className="alw alw--alone">
      <h1 className="alw__title">{quiet ? <>The app that opened this window <b>didn&rsquo;t say what it wants.</b></> : <>No app is asking <b>right now.</b></>}</h1>
      <p>This window comes up when an app wants private answers from <Link href="/key">your key</Link>. You say how many it may use, and it never gets the key.</p>
      {given.length > 0 && (
        <>
          <h2>What you gave</h2>
          <dl>
            {given.map((g, i) => <div key={i}><dt>{g.at}</dt><dd><span className="num">{g.answers}</span> on {new Date(g.when).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</dd></div>)}
          </dl>
          <p className="alw__fine">Only this browser keeps this list. <button type="button" className="alw__plain" onClick={() => { forgetGiven(store()); setGiven([]); }}>Clear it</button></p>
        </>
      )}
      <p className="alw__fine"><Link href="/apps">For people who build apps</Link></p>
    </section>
  );
}

/** The window an app opens to be given answers. */
export default function Allow() {
  const [app, setApp] = useState<App | null | undefined>(undefined), [alone, setAlone] = useState<'opened by hand' | 'quiet' | null>(null), [mine, setMine] = useState<Mine | null | undefined>(undefined), [n, setN] = useState(0);
  const [doing, setDoing] = useState<'signing' | 'giving' | 'given' | null>(null), [said, setSaid] = useState<string | null>(null), [ripe, setRipe] = useState(false), [pasted, setPasted] = useState('');
  const heard = useRef(false);

  const look = useCallback(() => setMine(find()), []);
  useEffect(() => {
    look();
    const stop = fromApp((a) => { heard.current = true; setApp(a); }, frame());
    if (!stop) { setAlone('opened by hand'); return; }
    const t = setTimeout(() => { if (!heard.current) setAlone('quiet'); }, 5_000);
    return () => { stop(); clearTimeout(t); };
  }, [look]);
  // The first look at what is asked takes a moment, and so does the one after the window was behind another.
  useEffect(() => {
    if (!app) return;
    let t: ReturnType<typeof setTimeout>;
    const wait = () => { setRipe(false); clearTimeout(t); t = setTimeout(() => setRipe(true), TOO_SOON_MS); };
    wait();
    window.addEventListener('focus', wait);
    return () => { clearTimeout(t); window.removeEventListener('focus', wait); };
  }, [app, mine]);
  useEffect(() => { if (app && mine) setN((was) => { const c = choices(app.answers, mine.left); return c.includes(was) ? was : c.includes(app.answers) ? app.answers : (c.at(-1) ?? 0); }); }, [app, mine]);

  const no = () => { frame().opener?.postMessage({ allow: 'no' }, app!.origin); window.close(); };
  const give = async () => {
    if (!app || !mine || !n || doing) return;
    setSaid(null);
    const { key } = mine;
    try {
      if (!mine.signed) {
        setDoing('signing');
        const sale = await fetch('/api/key').then((r) => (r.ok ? (r.json() as Promise<OnSale>) : null), () => null);
        if (!sale) throw new Error('This site doesn\u2019t take keys right now. Nothing was given.');
        const got = await buy(key, sale, (u, i) => fetch(u, i), null);
        if (!keepList(store(), key.line, got.passes)) throw new Error('This browser keeps nothing for this site, so nothing can be given from here.');
      }
      setDoing('giving');
      const passes = takeFrom(store(), key.line, n);
      if (passes.length !== n) throw new Error('Those answers were given from another window. Look again.');
      if (!(await hand(app, passes, frame()))) {
        putBack(store(), key.line, passes);
        throw new Error(`${app.at} didn\u2019t take them, so they are back on your key.`);
      }
      noteGiven(store(), { at: app.at, answers: n, when: new Date().toISOString() });
      setDoing('given');
      setTimeout(() => window.close(), 1_800);
    } catch (e) {
      if (e instanceof NotPaid) dropKey(store(), key.line);
      setSaid((e as Error).message);
      setDoing(null);
      look();
    }
  };
  const paste = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const k = keyIn(pasted, location.host);
      keepKey(store(), { ...k, paid: true });
      setPasted('');
      setSaid(null);
      look();
    } catch (err) {
      setSaid((err as Error).message);
    }
  };

  if (alone && app === undefined) return <Alone quiet={alone === 'quiet'} />;
  if (app === undefined || mine === undefined) return null;
  if (app === null) return <section className="alw alw--alone"><h1 className="alw__title">This website <b>can&rsquo;t be given answers.</b></h1><p>It has to come over https and say how many it wants.</p></section>;
  if (mine === null) {
    return (
      <section className="alw">
        <h1 className="alw__title"><b>{app.at}</b> asks for {app.answers} private answer{s(app.answers)}.</h1>
        <p>They come from a key you paid for once. There is none with answers left in this browser. Buy one here, and you say next how many this app may use.</p>
        <KeyShop onHave={look} />
        <form className="alw__paste" onSubmit={paste}>
          <label htmlFor="alw-key">You have a key</label>
          <div>
            <input id="alw-key" type="password" autoComplete="off" spellCheck={false} placeholder="ork-" value={pasted} onChange={(e) => setPasted(e.target.value)} />
            <button type="submit" className="pill pill--gray" disabled={!pasted.trim()}>Use it</button>
          </div>
        </form>
        {said && <p className="alw__said" role="alert">{said}</p>}
        <button type="button" className="alw__plain" onClick={no}>Don&rsquo;t give it any</button>
      </section>
    );
  }
  const given = doing === 'given';
  return (
    <AllowCard at={app.at} asked={app.answers} total={mine.key.answers} left={mine.left} n={n} onPick={setN} gone={given} busy={doing !== null}>
      {given ? <p role="status">You can close this window.</p> : (
        <>
          <p>It gets {n === 1 ? 'one number that is' : `${n} numbers, each`} good for one answer, and never your key. For more it has to ask you here again. What it doesn&rsquo;t use stays with it.</p>
          <div className="alw__go">
            <button type="button" className="pill" disabled={!ripe || doing !== null || !n} onClick={() => void give()}>{doing === 'signing' ? 'Getting them signed\u2026' : doing === 'giving' ? 'Giving\u2026' : `Give ${n} answer${s(n)}`}</button>
            <button type="button" className="pill pill--gray" disabled={doing !== null} onClick={no}>No</button>
          </div>
          {said && <p className="alw__said" role="alert">{said}</p>}
          <p className="alw__fine">What you type in {app.at}, its page can read. From there a question leaves in a box that this site can&rsquo;t open.</p>
        </>
      )}
    </AllowCard>
  );
}
