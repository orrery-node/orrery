import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Fingerprint from '@/components/Fingerprint';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './fingerprint.css';

const TITLE = 'Your browser leaves a fingerprint. See yours';
const ABOUT = 'Sign out, clear your cookies, turn a VPN on: most browsers still leave the same one, and any page can take it without asking. This page draws yours in ink from sixteen things your browser tells everybody, and sends it to nobody.';

export const metadata: Metadata = {
  title: `Your browser leaves a fingerprint. See yours — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-fingerprint.jpg', width: 1280, height: 670, alt: 'A brass reading glass over a fingerprint in black ink. Lines run from places on it to names: screen, fonts installed, graphics chip, time zone' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-fingerprint.jpg'] },
};
export const dynamic = 'force-static';

export default function FingerprintPage() {
  return (
    <div className="docs tryp scam fpp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="fingerprint" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Your fingerprint</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/uses">Uses</Link>
          <Link href="/models">Models</Link>
          <Link href="/private">Private</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
      </header>

      <main className="tryp__main">
        <h1>
          <span className="lead">Your browser leaves a fingerprint.</span> This is yours.
        </h1>
        <p className="d-lead">Sign out, clear your cookies, turn a VPN on: most browsers still leave the same one. Any page can take it without asking. This one drew it for you and sent it to nobody.</p>

        <Fingerprint />

        <section className="scam__how" aria-label="Who takes it">
          <h2><span className="lead">Clearing cookies isn&apos;t enough.</span> Researchers checked.</h2>
          <div>
            <p>A team from Texas A&amp;M and Johns Hopkins changed browsers&apos; prints and watched what advertisers did. &ldquo;The researchers found that tracking occurred even when users cleared or deleted cookies.&rdquo; <a href="https://stories.tamu.edu/news/2025/06/26/websites-are-tracking-you-via-browser-fingerprinting/">Texas A&amp;M, June 2025</a></p>
            <p>ChatGPT&apos;s logs hold part of one: <a href="https://openai.com/policies/row-privacy-policy/">OpenAI&apos;s privacy policy</a> lists &ldquo;browser type and settings&rdquo; next to your internet address. It doesn&apos;t say that anybody puts a print together from it.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="What hides it">
          <h2><span className="lead">What does help?</span> A browser that answers wrong on purpose.</h2>
          <div>
            <p>Safari does it in a private window: it &ldquo;injects noise into various APIs&rdquo;, so a drawing and a tone come out a little different. You can switch it on for every window. <a href="https://webkit.org/blog/15697/private-browsing-2-0/">WebKit</a></p>
            <p>Tor Browser is built for it: it makes its users look as alike as it can. <a href="https://support.torproject.org/anti-fingerprinting/">Tor Project</a></p>
            <p>&ldquo;Do not track&rdquo; is a wish and hides nothing. It&apos;s one of the sixteen.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="What this site does with it">
          <h2><span className="lead">How rare is yours?</span> We can&apos;t tell you.</h2>
          <div>
            <p>That would take a list of everybody else&apos;s, and we don&apos;t keep one. No other page here puts a print together. This one does it in your browser, and <Link href="/leak">a rule your browser enforces</Link> keeps every page here from talking to any other company.</p>
            <p>A visit still leaves something. Our host writes down the address you come from, your browser&apos;s name and the page, and keeps it for 14 days. The computer that answers your question gets none of the three.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
