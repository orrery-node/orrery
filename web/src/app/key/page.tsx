import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Globe from '@/components/Globe';
import KeyModels, { KeyPicture } from '@/components/KeyModels';
import KeyShop from '@/components/KeyShop';
import { NAME } from '@/brand';
import { LONGEST } from '@/lib/passon';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './key.css';

const IN = `${LONGEST.question / 1_024} KB`, OUT = `${LONGEST.answer.toLocaleString('en-US')} tokens`;

const TITLE = 'An API key we never see';
const ABOUT = 'Pay once for 50, 250 or 1,000 private AI answers. The key is made in your browser and works like any API key. This site can tell that an answer was paid for, and not with which key.';

export const metadata: Metadata = {
  title: `A private AI key the seller never sees — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-key-globe.jpg', width: 1280, height: 670, alt: 'A gumball machine with 50 green beads in its glass globe, one for each private answer' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-key-globe.jpg'] },
};

/** Answers paid for in advance, as a key made in the visitor's own browser. */
export default function Key() {
  return (
    <div className="docs tryp scam keyp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="key" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Get a key</span>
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
        <div className="keyp__top">
          <h1>
            <span className="lead">An API key</span> that we never get to see.
          </h1>
          <p className="d-lead">Pay once for a number of private answers. The key is made in this browser and works like any other: in a terminal, in the AI tools you have, on a server. This site can tell that an answer was paid for, and not with which key.</p>
          <Globe />
        </div>

        <KeyShop />

        <section className="scam__looks" aria-label="What one answer is">
          <h2><span className="lead">What one answer is.</span> All of it, before you pay.</h2>
          <dl>
            <div>
              <dt>Open models, one price</dt>
              <dd><KeyModels /> An answer counts one, whichever of them gives it. A model whose long answers cost more than that is not among them.</dd>
            </div>
            <div>
              <dt>{IN} in, {OUT} out</dt>
              <dd>A question can be around 2,500 words, with the talk so far and any file counted in. An answer can be around 700, and what the model thinks first takes up part of that.</dd>
            </div>
            <div>
              <dt>Wherever an AI&apos;s address can be typed in</dt>
              <dd>A terminal, your own program with the OpenAI SDK, a chat app that lets you choose where it asks. A coding agent sends whole projects with every step, and those don&apos;t fit in {IN}.</dd>
            </div>
            <KeyPicture />
            <div>
              <dt>No date on it</dt>
              <dd>Use one today and the next one in summer. A key is good for as long as this site answers.</dd>
            </div>
          </dl>
        </section>

        <section className="scam__looks" aria-label="How it works">
          <h2><span className="lead">Signed without being read.</span> The way it stays yours.</h2>
          <dl>
            <div>
              <dt>Your browser makes it</dt>
              <dd>The key turns into one number for each answer. Your browser scrambles them before anything is sent.</dd>
            </div>
            <div>
              <dt>The site signs what it can&apos;t read</dt>
              <dd>For your payment it signs the whole scrambled list (<a href="https://www.rfc-editor.org/rfc/rfc9497" rel="noopener noreferrer" target="_blank">RFC 9497</a>), with the one key it shows to everybody. Your browser checks that it was that one, and you can compare it with what somebody else sees.</dd>
            </div>
            <div>
              <dt>Each question brings one back</dt>
              <dd>Your computer takes the scrambling off, and the signature still holds. The site strikes that number off and passes your question on in a box it can&apos;t open.</dd>
            </div>
            <div>
              <dt>An app gets some of it, never all</dt>
              <dd>An app that knows how to ask opens a window here. You say how many answers it may use, and it never sees the key. <Link href="/apps">How that works</Link>.</dd>
            </div>
            <div>
              <dt>Nobody answers, nothing used</dt>
              <dd>A number counts once the model has answered, also when it only thought until its room was gone. On another computer the key alone is enough.</dd>
            </div>
          </dl>
        </section>

        <section className="scam__how" aria-label="What it does not hide">
          <h2><span className="lead">What it can&apos;t hide.</span> So you know before you pay.</h2>
          <div>
            <p>The purchase is a transfer on Solana, so anybody can see that your wallet paid this site. Like any website, this one sees your internet address when you buy and when you ask. And the computer that answers reads the question. It isn&apos;t told who paid for it.</p>
            <p>The first time a key is used on a new computer, its scrambled list is signed once more. This site sees the list come back, so it can tell that whoever asks from there is the one who bought it. It still can&apos;t read a question. A key bought in a terminal and used on the same computer skips that. And a key used on two computers at once finds its place by trying numbers, which shows that they belong together.</p>
            <p>Lose the key and nobody can bring it back. We can&apos;t tell which one was yours, so there is no refund either. In a terminal, <Link href="/docs#paid"><code>orrery key buy</code></Link> does the same with a wallet file.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
