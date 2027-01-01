'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { connectWallet, discoverWallets, signAndSend, type StandardWallet } from '@/lib/walletpay';
import type { Change, Price } from '@/lib/relist';
import { aPicture } from '@/lib/listings';
import OpenInWallet from './OpenInWallet';

type Waiting = { hash: string; wallet: string; rows: Change[]; same: number };
type Stage = 'waiting' | 'signed' | 'live';

const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const said = (e: unknown) => (e instanceof Error && e.message ? e.message : String(e)).slice(0, 160);
const short = (a: string) => `${a.slice(0, 4)}\u2026${a.slice(-4)}`;
const cents = (units: number) => {
  const n = units / 1e6;
  return n === 0 ? '$0' : `$${n >= 0.1 ? n.toFixed(2) : String(Number(n.toFixed(4)))}`;
};
/** In and out side by side; one above the other on a phone. */
const both = (p: Price | null, picture?: true) =>
  p && picture ? <>{aPicture(p.output)} a picture</> : p ? (
    <>
      <span className="newl__p">{cents(p.input)}</span>
      <span className="newl__or"> / </span>
      <span className="newl__p">{cents(p.output)}</span>
    </>
  ) : (
    '\u2014'
  );

/** On a node's page while its new price list waits: what changes, and the one signature that puts it on Solana. */
export default function NewList({ node }: { node: string }) {
  const [w, setW] = useState<Waiting | null>(null);
  const [stage, setStage] = useState<Stage>('waiting');
  const [wallets, setWallets] = useState<StandardWallet[]>([]);
  const [looked, setLooked] = useState(false);
  const [busy, setBusy] = useState<{ name: string; says: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const tries = useRef(0);

  const look = useCallback(async (): Promise<number> => {
    const r = await fetch(`/api/relist?node=${node}`).catch(() => null);
    if (r?.status === 200) setW((await r.json()) as Waiting);
    return r?.status ?? 0;
  }, [node]);

  useEffect(() => {
    void look();
  }, [look]);

  const waits = w !== null;
  useEffect(() => {
    if (!waits) return;
    const stop = discoverWallets(window, setWallets);
    const t = setTimeout(() => setLooked(true), 900);
    return () => {
      stop();
      clearTimeout(t);
    };
  }, [waits]);

  // Signed: the node looks at its listing each time it is asked for the list that waited, and has none once it switched.
  useEffect(() => {
    if (stage !== 'signed') return;
    const t = setInterval(async () => {
      tries.current += 1;
      if ((await look()) === 204) setStage('live');
      else if (tries.current > 24) {
        clearInterval(t);
        setSlow(true);
      }
    }, 5_000);
    return () => clearInterval(t);
  }, [stage, look]);

  async function sign(wallet: StandardWallet) {
    if (!w || busy) return;
    setError(null);
    try {
      setBusy({ name: wallet.name, says: `Waiting for ${wallet.name}\u2026` });
      const account = await connectWallet(wallet);
      if (!account) return setError(`${wallet.name} did not share an account.`);
      const r = await fetch('/api/relist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ node, wallet: account.address, hash: w.hash }),
      });
      const j = (await r.json().catch(() => ({}))) as { transaction?: string; error?: string };
      if (r.status === 409) void look();
      if (r.status !== 200 || !j.transaction) return setError(j.error ?? `Something went wrong (${r.status}).`);
      setBusy({ name: wallet.name, says: `Sign it in ${wallet.name}\u2026` });
      await signAndSend(wallet, account, fromB64(j.transaction));
      tries.current = 0;
      setStage('signed');
    } catch (e) {
      setError(`${wallet.name} did not send it: ${said(e)}`);
    } finally {
      setBusy(null);
    }
  }

  if (!w) return null;
  return (
    <section className="newl" aria-label="A new price list">
      <div className="newl__say">
        <h2>{stage === 'live' ? 'The new prices are live' : stage === 'signed' ? 'Signed. The node is switching' : 'New prices wait for a signature'}</h2>
        {stage === 'live' && <p>Solana names the new list, and the node sells by it. Nobody had to restart anything.</p>}
        {stage === 'signed' && (
          <p>{slow ? 'The node has not taken it up yet. It looks at its listing every minute, and at once when it is started again.' : 'It finishes the answers it is giving, then sells by the new list. That takes a few seconds.'}</p>
        )}
        {stage === 'waiting' && (
          <p>
            The node still sells at today&apos;s prices. When the wallet that owns it, <span className="num">{short(w.wallet)}</span>, signs once, it switches by itself. No money moves but the network fee.
          </p>
        )}
        {stage === 'waiting' && (
          <div className="newl__sign">
            {wallets.map((x) => (
              <button key={x.name} type="button" className="pill" disabled={!!busy} onClick={() => sign(x)}>
                {busy?.name === x.name ? busy.says : `Sign with ${x.name}`}
              </button>
            ))}
            {!wallets.length && looked && <OpenInWallet say="newl__none" go="newl__apps" otherwise="Is it yours? Open this page in the browser of your wallet app, or in one with the wallet installed." />}
          </div>
        )}
        {error && <p className="newl__err" role="alert">{error}</p>}
      </div>
      <div className="nt__scroll">
        <table className="nt__table newl__table">
          <thead>
            <tr>
              <th>Per million tokens, in / out</th>
              <th className="r">{stage === 'live' ? 'Before' : 'Today'}</th>
              <th className="r">{stage === 'live' ? 'Now' : 'New'}</th>
            </tr>
          </thead>
          <tbody>
            {w.rows.map((c) => (
              <tr key={c.id}>
                <td>
                  <span className="newl__id">{c.id}</span>
                  {!c.was && <span className="nt__tag">new</span>}
                  {!c.now && <span className="nt__tag">leaves</span>}
                </td>
                <td className="r num">{both(c.was, c.picture)}</td>
                <td className={c.now ? 'r num green' : 'r num'}>{both(c.now, c.picture)}</td>
              </tr>
            ))}
            {!w.rows.length && (
              <tr>
                <td colSpan={3}>Every price stays. Something else in the list changes, such as its name or its terms for holders.</td>
              </tr>
            )}
          </tbody>
        </table>
        {w.rows.length > 0 && w.same > 0 && <p className="newl__same">{w.same} other {w.same === 1 ? 'model stays as it is' : 'models stay as they are'}.</p>}
      </div>
    </section>
  );
}
