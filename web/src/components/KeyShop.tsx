'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { buy, canBuy, dropKey, keepKey, KEPT, keptKeys, listOf, markOf, newKey, NotPaid, signOnly, type Kept, type OnSale, type Step } from '@/lib/keybuy';
import { keepSigned, LISTS, listOfKey } from '@/lib/allowance';
import { emit } from '@/lib/bus';
import { connectWallet, discoverWallets, type StandardWallet } from '@/lib/walletpay';
import OpenInWallet from './OpenInWallet';

const SAYS: Record<Step, string> = { making: 'Making your key\u2026', signing: 'Your wallet is asking\u2026', paying: 'Paying on Solana\u2026', checking: 'Checking what came back\u2026' };
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const store = () => { try { return localStorage; } catch { return null; } };
const count = (n: number) => n.toLocaleString('en-US');

/** Fifty numbers this browser has just made the way a key makes them: what the site is sent, and what comes back with a
 * question. Nobody buys this one. */
function Numbers() {
  const [all, setAll] = useState<{ sent: string; back: string }[]>([]), [at, setAt] = useState(0);
  useEffect(() => {
    let here = true;
    void listOf(newKey('example', 50)).then((l) => here && setAll(l.map((b) => ({ sent: hex(b.element), back: hex(b.input) }))));
    return () => { here = false; };
  }, []);
  return (
    <figure className="keyn">
      <figcaption>What this site is sent when you buy <span>50 numbers, made by your browser just now</span></figcaption>
      <div className="keyn__all">
        {Array.from({ length: 50 }, (_, i) => (
          <button key={i} type="button" aria-pressed={i === at} aria-label={`Number ${i + 1}`} disabled={!all.length} onClick={() => setAt(i)}>{all[i]?.sent.slice(0, 6) ?? '\u00a0'}</button>
        ))}
      </div>
      <dl>
        <div><dt>Number {at + 1}, as it is sent</dt><dd>{all[at]?.sent ?? '\u00a0'}</dd></div>
        <div><dt>The same one, with your question</dt><dd>{all[at]?.back ?? '\u00a0'}</dd></div>
      </dl>
      <p>Only your browser can turn one into the other.</p>
    </figure>
  );
}

function Line({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false), t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(t.current), []);
  const copy = () => void navigator.clipboard?.writeText(text).then(() => { setCopied(true); clearTimeout(t.current); t.current = setTimeout(() => setCopied(false), 1_600); }, () => undefined);
  return (
    <div className="keyl">
      <code>{text}</code>
      <button type="button" onClick={copy} aria-label={`Copy ${label}`}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

/** Buys a key with the wallet in this browser. The key is kept here until its owner says they have it. `onHave`: the shop
 * stands in the window an app opened (/allow), which goes on by itself once there is a key. */
export default function KeyShop({ onHave }: { onHave?: () => void }) {
  const [sale, setSale] = useState<OnSale | null | undefined>(undefined), [size, setSize] = useState(50), [wallets, setWallets] = useState<StandardWallet[]>([]), [looked, setLooked] = useState(false);
  const [mine, setMine] = useState<Kept | null>(null), [step, setStep] = useState<Step | null>(null), [said, setSaid] = useState<string | null>(null), [buying, setBuying] = useState(false), busy = useRef(false);
  useEffect(() => {
    // The first one written down here. Another tab may add one or put one away, so this one looks again then.
    const look = () => { if (!busy.current) setMine(first()); }, other = (e: StorageEvent) => { if (e.key === KEPT || e.key === LISTS || e.key === null) look(); };
    look();
    window.addEventListener('storage', other);
    fetch('/api/key').then(async (r) => setSale(r.ok ? ((await r.json()) as OnSale) : null)).catch(() => setSale(null));
    const stop = discoverWallets(window, (w) => setWallets(w.filter(canBuy))), t = setTimeout(() => setLooked(true), 900);
    return () => { stop(); clearTimeout(t); window.removeEventListener('storage', other); };
  }, []);
  const pack = sale?.packs.find((p) => p.answers === size), file = useMemo(() => (mine ? `data:text/plain;charset=utf-8,${encodeURIComponent(`${mine.line}\n`)}` : ''), [mine]);
  const first = () => keptKeys(store()).find((k) => !onHave || !k.paid) ?? null;
  const hold = (k: Kept) => { keepKey(store(), k); setMine(k); emit('orrery:key', null); };
  const drop = (k: Kept) => { dropKey(store(), k.line); setMine(first()); emit('orrery:key', null); };

  const go = async (w: StandardWallet | null) => {
    if (!sale || busy.current) return;
    busy.current = true;
    setSaid(null);
    setBuying(w !== null);
    let k = mine, signed = false;
    try {
      const account = w && await connectWallet(w);
      if (w && !account) return;
      // Written down before the wallet signs, so a page that closes right then loses nothing.
      if (!k) { k = { ...newKey(location.host, size), paid: false }; hold(k); }
      // A browser that writes nothing down would lose the key with the page, and in an app's window it is never on the screen.
      if ((w || onHave) && !keptKeys(store()).some((x) => x.line === k!.line)) throw new Error(`This browser keeps nothing for this site, so a key bought here would be lost. Nothing was paid. Open ${onHave ? 'the app' : 'this page'} in an ordinary window.`);
      const bought = k, got = await buy(k, sale, (u, i) => fetch(u, i), w && account ? { address: account.address, sign: async (tx) => { const t = await signOnly(w, account, tx); signed = true; keepKey(store(), bought); return t; } } : null, setStep);
      keepSigned(store(), k.line, got.passes);
      hold({ ...k, paid: true, ...(got.transaction ? { transaction: got.transaction } : {}) });
      onHave?.();
    } catch (e) {
      // The wallet said no, or was never asked: nothing was bought, so there is nothing to finish.
      if (k && ((w && !signed) || e instanceof NotPaid)) drop(k);
      setSaid(e instanceof Error && e.message ? e.message.slice(0, 300) : 'The wallet did not sign.');
    } finally {
      busy.current = false;
      setStep(null);
      setBuying(false);
    }
  };

  if (mine?.paid && !onHave) {
    const left = listOfKey(store(), mine.line)?.length ?? mine.answers;
    return (
      <div className="keys keys--have">
        <section className="keys__box" aria-label="Your key">
          <h2>Your key, {left < mine.answers ? <>{count(left)} of {count(mine.answers)} answers left</> : <>good for {count(mine.answers)} answers</>}</h2>
          <Line text={mine.line} label="your key" />
          {left < mine.answers && <p>The others were used on this site or went to apps and people you gave them to, from this browser.</p>}
          <p>Keep it like a password. This site can&rsquo;t show it to you again, because it never had it.{mine.transaction && <> <a href={`https://solscan.io/tx/${mine.transaction}`} rel="noopener noreferrer" target="_blank">The payment</a> is on Solana.</>}</p>
          <div className="keys__go">
            <a className="pill" href={file} download="orrery-key.txt">Save as a file</a>
            <button type="button" className="pill pill--gray" onClick={() => drop(mine)}>I have it, forget it here</button>
          </div>
        </section>
        <section className="keys__use" aria-label="How to use it">
          <h3>Right here, in this browser</h3>
          <p>Ask on <a href="/try">the question page</a>. When your free questions are over, the next one goes on your key by itself.</p>
          <h3>For a friend</h3>
          <p><a href="/gift">Send some of them as a link</a>. Whoever opens it asks in private, with no account and no wallet.</p>
          <h3>An address on your computer for every AI tool you have</h3>
          <Line text={`npx -y orrery-node router --key ${mine.line}`} label="the command for your tools" />
          <h3>One question in a terminal</h3>
          <Line text={`npx -y orrery-node ask --key ${mine.line} "What is a payment channel?"`} label="the command for one question" />
          <h3>In a program, with the OpenAI SDK</h3>
          <Line text={`new OpenAI(sealed('${location.host}', { key: process.env.ORRERY_KEY }))`} label="the line for a program" />
        </section>
      </div>
    );
  }

  // Right under the button that was pressed, above the small print.
  const trouble = said && <p className="keys__said" role="alert">{said}</p>;
  return (
    <div className={onHave ? 'keys keys--in' : 'keys'}>
      <section className="keys__box" aria-label="Buy a key">
        {mine && !buying ? (
          <>
            <h2>One key isn&rsquo;t finished</h2>
            <p>A key for {count(mine.answers)} answers was made in this browser. If its payment went through, this gets its answers, and nothing more is paid.{sale === null && ' The site doesn\u2019t take keys right now. This one stays here until it does.'}</p>
            <div className="keys__go">
              <button type="button" className="pill" disabled={!sale || step !== null} onClick={() => void go(null)}>{step ? SAYS[step] : 'Get its answers'}</button>
            </div>
            {trouble}
          </>
        ) : sale === null ? (
          <p className="keys__none">Keys aren&rsquo;t on sale right now. Five questions are free, and <a href="/docs#paid">a program can pay for one answer at a time</a>.</p>
        ) : (
          <>
            <div className="keys__packs" role="radiogroup" aria-label="How many answers">
              {(sale?.packs ?? [50, 250, 1_000].map((answers) => ({ answers, usd: '' }))).map((p) => (
                <button key={p.answers} type="button" role="radio" aria-checked={p.answers === size} disabled={!sale || step !== null} onClick={() => setSize(p.answers)}>
                  <b className="num">{count(p.answers)}</b>
                  <span>answers</span>
                  <i className="num">{p.usd ? `$${p.usd}` : '\u00a0'}</i>
                </button>
              ))}
            </div>
            {wallets.length > 0 ? (
              <div className="keys__go">
                {wallets.map((w, i) => (
                  <button key={w.name} type="button" className={i ? 'pill pill--gray' : 'pill'} disabled={!pack || step !== null} onClick={() => void go(w)}>
                    {step && !i ? SAYS[step] : `Buy with ${w.name}`}
                  </button>
                ))}
              </div>
            ) : looked && (
              <OpenInWallet to="/key" say="keys__none" go="keys__go" otherwise={<>No Solana wallet found in this browser. On a phone, open this page inside your wallet&rsquo;s own browser.</>}>
                {onHave ? 'Buy the key there, copy it, and paste it here.' : 'The key is then in the wallet\u2019s browser. Copy it from there to use it anywhere else.'}
              </OpenInWallet>
            )}
            {trouble}
            <p className="keys__fine">One transfer of USDC on Solana, and nothing to sign up for. The network fee, about 0.000005 SOL, comes from your wallet if it has some SOL and from ours if it doesn&rsquo;t. This site pays for a limited number of answers a day. When they are gone, a key waits for the next day and loses nothing.</p>
            {sale && <p className="keys__fine">Every key bought here is signed with <code>{markOf(sale)}</code>. It is the same for everybody. If you and somebody else see two different ones, this site is telling buyers apart.</p>}
          </>
        )}
      </section>
      {!onHave && <Numbers />}
    </div>
  );
}
