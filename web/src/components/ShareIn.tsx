'use client';

import { useEffect } from 'react';
import { ready } from '@/lib/sharein';

/** Apps of the phone beside Orrery in the list, as plain shapes: whose they are doesn't matter. */
const OTHERS = ['M5 8h14v9H9l-4 3z', 'M4 7h16v11H4zM4 8l8 6 8-6', 'M7 4h10v16H7zM10 8h4M10 11h4'];

/** That something can be shared to the app from any other one on the phone. Being on the page is what sets that up. */
export default function ShareIn() {
  useEffect(() => void ready(), []);
  return (
    <section className="sin" aria-labelledby="sin-h">
      <h2 id="sin-h"><span className="lead">Then share to it.</span> From any app on the phone.</h2>
      <div>
        <ol className="hs__steps">
          <li>Mark the words, or open the photo or the PDF.</li>
          <li>Tap Share.</li>
          <li>Pick Orrery. It waits beside the question box, and names and numbers in it stay on your phone.</li>
        </ol>
        <p className="sin__note">That works on Android, once Orrery is installed from Chrome. Your phone hands it over itself, so it doesn&rsquo;t pass through us. An iPhone lets no website into that list: copy the words there, open Orrery and paste them.</p>
      </div>
      <figure className="sin__phone" aria-label="A message, marked, and the list a phone shows when you share it, with Orrery in it">
        <p className="sin__from">+44 7700 900142</p>
        <p className="sin__text"><mark>Your parcel is held at our depot. Pay the &pound;1.45 fee today or it goes back: parcel-fee.example</mark></p>
        <div className="sin__sheet">
          <span>Share</span>
          <ul>
            <li className="sin__us"><img src="/app-192.png" alt="" width={56} height={56} /><b>Orrery</b></li>
            {OTHERS.map((d) => (
              <li key={d}><i><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg></i></li>
            ))}
          </ul>
        </div>
      </figure>
    </section>
  );
}
