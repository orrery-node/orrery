'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { bookmark, bookmarkAddress } from '@/lib/thispage';

/** The bookmark to keep, and what it runs. React puts no code in a link, so the address is set on the element itself. */
export default function PageBookmark({ name, site }: { name: string; site: string }) {
  const link = useRef<HTMLAnchorElement>(null), [here, setHere] = useState(site), [pressed, setPressed] = useState(false);
  useEffect(() => {
    setHere(window.location.origin);
    link.current?.setAttribute('href', bookmarkAddress(window.location.origin));
  }, []);
  return (
    <>
      <div className="tryp__mark">
        <a ref={link} className="pill" href="#this-page" draggable onClick={(e) => { e.preventDefault(); setPressed(true); }}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="M4 2.5h8v11L8 10.4 4 13.5z" /></svg>
          Ask {name}
        </a>
        <p role="status" className="tryp__drag">{pressed ? 'Drag it up to your bookmarks bar. It works from there.' : 'Drag this to your bookmarks bar'}</p>
        <p className="tryp__touch">For a computer: a phone has no bookmarks bar to keep it on. There, <Link href="/app">keep the question box on your home screen</Link>.</p>
      </div>
      <details className="tryp__code">
        <summary>All it runs</summary>
        <pre className="num">{bookmark(here)}</pre>
      </details>
    </>
  );
}
