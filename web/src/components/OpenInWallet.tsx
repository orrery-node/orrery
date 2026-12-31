'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { phoneOf } from '@/lib/homescreen';
import { openIn, WALLET_APPS } from '@/lib/openin';

/** Said where a wallet is needed and this browser has none. On a phone the wallet is an app, and these open the page in it. */
export default function OpenInWallet({ to, say, go, children, otherwise }: { to?: string; say: string; go: string; children?: ReactNode; otherwise: ReactNode }) {
  const [page, setPage] = useState<{ path: string; origin: string } | null>(null);
  useEffect(() => {
    if (phoneOf(navigator.userAgent, navigator.maxTouchPoints)) setPage({ path: to ?? location.pathname, origin: location.origin });
  }, [to]);
  if (!page) return <p className={say}>{otherwise}</p>;
  return (
    <>
      <p className={say}>Your wallet is an app on this phone, with a browser of its own. Tap yours to open this there.{children && <> {children}</>}</p>
      <div className={go}>
        {WALLET_APPS.map((a, i) => <a key={a.name} className={i ? 'pill pill--gray' : 'pill'} href={openIn(a, page.path, page.origin)}>{a.name}</a>)}
      </div>
    </>
  );
}
