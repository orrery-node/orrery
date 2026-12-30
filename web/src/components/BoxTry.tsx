'use client';

import { useEffect } from 'react';

/** The real line at work on this page: the same script anybody else would paste, about the sample beside it. */
export default function BoxTry({ about, asks }: { about: string; asks: string[] }) {
  useEffect(() => {
    const s = document.createElement('script');
    s.src = '/private.js';
    Object.assign(s.dataset, { about, in: '#box-here', ask: asks.join('|') });
    document.body.append(s);
    return () => { s.remove(); document.querySelector('#box-here iframe')?.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div id="box-here" className="emb__box" />;
}
