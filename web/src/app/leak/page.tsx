import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import LeakTry from '@/components/LeakTry';
import { PAGES, READ } from '@/lib/leak';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import '../vpn/vpn.css';
import './leak.css';

const TITLE = 'This page tries to leak what you type';
const ABOUT = 'Type something private. This page then tries eight real ways to send it to another company, and your browser refuses every one, because we told it to. See whom ChatGPT\u2019s, Grok\u2019s and Gemini\u2019s pages let it talk to.';

export const metadata: Metadata = {
  title: `This page tries to leak what you type — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-leak.jpg', width: 1280, height: 670, alt: 'Eight ways a page can pass your words on. Each runs up to one green line and is refused there' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-leak.jpg'] },
};
export const dynamic = 'force-static';

export default function LeakPage() {
  return (
    <div className="docs tryp scam leakp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="leak" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Leak test</span>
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
          <span className="lead">This page tries to leak</span> what you type.
        </h1>
        <p className="d-lead">Type something private and press the button. The page sends it to another company in eight real ways. Your browser refuses each one, because we told it to.</p>

        <LeakTry />

        <section className="scam__how" aria-label="Whom other AI pages may talk to">
          <h2><span className="lead">Every page hands your browser a list.</span> Here&apos;s who stands on theirs.</h2>
          <table className="vpn__who leak__who">
            <thead>
              <tr><th scope="col">Page</th><th scope="col">May send to</th><th scope="col">Pictures from</th></tr>
            </thead>
            <tbody>
              {PAGES.map((p) => (
                <tr key={p.who} data-ours={p.ours}>
                  <th scope="row">{p.who}</th>
                  <td data-k="Sends to"><div>{p.to}{p.names && <small>{p.names.join(', ')}</small>}</div></td>
                  <td data-k="Pictures"><div>{p.pictures}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>
            <p>A list says what a page is allowed to do. It doesn&apos;t say that your words went there: some of those companies take payments, show a map or open a file you picked. A picture counts because its address can carry words, which is all a tracking pixel is.</p>
            <p>We read each list on {READ.replace(/ /g, '\u00a0')}, signed out, from what the page sends every browser. Claude&apos;s page didn&apos;t let us read its list that way. A short list is nothing special: Duck.ai and Chutes keep one too.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="Read it yourself">
          <h2><span className="lead">One line shows ours.</span> Or anybody&apos;s.</h2>
          <pre tabIndex={0}><code>curl -sI https://orrerynode.com | grep -io &quot;connect-src[^;]*&quot;</code></pre>
          <div>
            <p>It prints <b>connect-src &apos;self&apos;</b>: this site, and no other. Every page here carries it, the one you ask on too. If a tracker ever got into our code, by mistake or inside a package, your browser would stop it on the spot.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="What the list can't do">
          <h2><span className="lead">A list can&apos;t stop a server.</span> A lock can.</h2>
          <div>
            <p>A company can still pass on what its own server received, and no browser sees that. So your question is locked before it leaves, for the one computer that answers it. This site gets a box it can&apos;t open. <Link href="/private">Who can read what</Link></p>
            <p>That computer does read your question, and isn&apos;t told who asked. Our host writes each visit down and keeps it for 14 days: the address, the browser and the page.</p>
            <p>Talks you keep stay in your browser, titles and all. There&apos;s no list of them here to send to anybody. To see whom another AI page really talked to, <Link href="/heard">record it and drop the file here</Link>. And this is <Link href="/fingerprint">what any page can read of your browser</Link>.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
