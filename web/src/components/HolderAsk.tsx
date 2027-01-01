'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { takePasses, type Kept, type Open } from '@/lib/holderpass';
import { canSign, connectWallet, discoverWallets, signMessage, type StandardWallet } from '@/lib/walletpay';
import OpenInWallet from './OpenInWallet';

const share = (bp: number) => `${bp / 100}%`;

/** A holder's private questions for the day. Shows nothing where this site has none to give. */
export default function HolderAsk({ pass, hold }: { pass: Kept | null; hold: (k: Kept) => void }) {
  const [open, setOpen] = useState<Open | null>(null);
  const [wallets, setWallets] = useState<StandardWallet[]>([]);
  const [looked, setLooked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/pass').then((r) => r.json()).then((o: Open) => setOpen(o.open ? o : null)).catch(() => undefined);
    const stop = discoverWallets(window, (w) => setWallets(w.filter(canSign)));
    const t = setTimeout(() => setLooked(true), 900);
    return () => { stop(); clearTimeout(t); };
  }, []);

  // The panel comes after the page has loaded, so a link to it is followed once it is there.
  const come = useCallback((el: HTMLDivElement | null) => { if (el && location.hash === '#holders') el.scrollIntoView({ block: 'center' }); }, []);

  if (pass) {
    return (
      <div className="hask" id="holders" ref={come}>
        <p><b className="num">{pass.passes.length}</b> of {pass.asks} holder questions left today. Each one goes with a pass that says a holder is asking, and not which one.</p>
      </div>
    );
  }
  if (!open) return null;

  const take = async (w: StandardWallet) => {
    setBusy(true);
    setSaid(null);
    try {
      const account = await connectWallet(w);
      if (!account) return;
      const got = await takePasses(account.address, (m) => signMessage(w, account, m), open, async (body) => {
        const r = await fetch('/api/pass', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> };
      });
      if ('passes' in got) hold(got);
      else setSaid(`This wallet holds ${got.share} of the supply. Daily questions start at ${share(open.tiers[0].bp)}.`);
    } catch (e) {
      setSaid(e instanceof Error && e.message ? e.message.slice(0, 200) : 'The wallet did not sign.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hask" id="holders" ref={come}>
      <h3>Hold $OREY, ask every day</h3>
      <p>This site pays for your private questions, by the share of the supply you hold. Your wallet signs one line to show it. Nothing moves, and nothing is staked. <Link href="/holders">What else holding does</Link></p>
      <dl>
        {open.tiers.map((t) => (
          <div key={t.bp}>
            <dt>Hold {share(t.bp)}</dt>
            <dd><b className="num">{t.asks}</b> a day</dd>
          </div>
        ))}
      </dl>
      {wallets.length > 0 ? (
        <div className="hask__go">
          {wallets.map((w) => (
            <button key={w.name} type="button" className="pill pill--gray" disabled={busy} onClick={() => void take(w)}>
              {busy ? 'Checking\u2026' : `Check with ${w.name}`}
            </button>
          ))}
        </div>
      ) : looked && <OpenInWallet to="/try" say="hask__none" go="hask__go" otherwise={<>No Solana wallet found in this browser. On a phone, open this page inside your wallet&rsquo;s own browser.</>} />}
      {said && <p className="hask__said" role="alert">{said}</p>}
      <details>
        <summary>Why a pass doesn&rsquo;t say which holder is asking</summary>
        <p>Your browser makes a random number for each question and blinds it. This site signs the blinded number once it has seen what your wallet holds, and your browser takes the blinding off. What comes out proves that the site signed it, and matches nothing it saw while signing. Your browser also checks that the key which signed yours is the one shown here to everybody, before a wallet was connected. It is RFC 9497, the VOPRF mode.</p>
        <p>What the site does see is your internet address, as any site does, when you sign and when you ask. The fewer holders ask on a day, the smaller the crowd you are in. The computer that answers reads the question and sees neither your address nor your wallet.</p>
        <p className="num hask__key">Today&rsquo;s key {open.key}</p>
      </details>
    </div>
  );
}
