import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Gift from '@/components/Gift';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import '../key/key.css';
import './gift.css';

const TITLE = 'Private AI, as a gift';
const ABOUT = 'Open the link and ask any open model in private: no account, no wallet, nothing to install. The site that passes the question on can\u2019t read it.';

/** What a chat shows of a gift before anybody opens it. The numbers in the link aren't sent to this site, so the picture is
 * the same for every one. */
export const metadata: Metadata = {
  title: `Private AI answers, as a gift — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-gift.jpg', width: 1280, height: 670, alt: 'Five green blocks, each with the 128 characters that pay for one answer' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-gift.jpg'] },
};

/** Some answers of a key, handed on as a link. Whoever opens one sees what they were given instead of how to make one. */
export default function GiftPage() {
  return (
    <div className="docs tryp scam keyp giftp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="gift" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">A gift</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/key">Get a key</Link>
          <Link href="/models">Models</Link>
          <Link href="/private">Private</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
      </header>

      <main className="tryp__main">
        <Gift>
          <h1><span className="lead">Private AI answers,</span> as a gift.</h1>
          <p className="d-lead">Take some answers off your key and send them as a link. Whoever opens it asks any open model in private, with no account, no wallet and nothing to install.</p>
        </Gift>

        <section className="scam__looks" aria-label="What is in the link">
          <h2><span className="lead">What is in the link.</span> And what isn&apos;t.</h2>
          <dl>
            <div>
              <dt>Numbers, each good for one answer</dt>
              <dd>They come off the key before the link is on the screen. The key stays where it is, and nobody finds it from its numbers.</dd>
            </div>
            <div>
              <dt>Not who gave it</dt>
              <dd>This site signed the numbers without seeing them. When one comes back with a question it knows that an answer was paid for, and not whose key it was on.</dd>
            </div>
            <div>
              <dt>Nothing for this site</dt>
              <dd>The numbers stand after the # of the link, which a browser doesn&apos;t send to a website. We see that somebody looked at this page, and not whether they brought a gift.</dd>
            </div>
            <div>
              <dt>Like cash in an envelope</dt>
              <dd>Whoever has the link has the answers, and each works once. Send it to one person, or put it where a few can share it. There is no date on it.</dd>
            </div>
          </dl>
        </section>

        <section className="scam__how" aria-label="What it does not hide">
          <h2><span className="lead">What it can&apos;t hide.</span> So you know before you send one.</h2>
          <div>
            <p>Like any website, this one sees the internet address a question comes from. The app you send the link with can see the link. And the computer that answers reads the question. It isn&apos;t told who asked, or who paid.</p>
            <p>If you use the same key in a terminal too, it doesn&apos;t know which numbers you gave away, and may use one of them first. From version 1.24.0 <Link href="/docs#paid"><code>orrery key give 5</code></Link> makes the link in a terminal, and takes them from the end of its list.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
