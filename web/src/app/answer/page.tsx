import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Sent from '@/components/Sent';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './answer.css';

const TITLE = 'Somebody sent you an AI answer';
const ABOUT = 'Open it and see which computer signed it, and whether a word was changed. The words are in the link itself, and this site never gets them.';

/** What a chat shows of such a link before anybody opens it. The words in it aren't sent to this site, so the picture is the
 * same for every one. */
export const metadata: Metadata = {
  title: `Send an AI answer somebody can check — ${NAME}`,
  description: 'A link with a question, its answer and the signature of the computer that gave it. Whoever opens it sees whether a word was changed. The words never reach this site.',
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-answer.jpg', width: 1280, height: 670, alt: 'The 256 bits of a signed answer as small squares, each one in its place' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-answer.jpg'] },
};

/** An answer handed on as a link. Whoever opens one sees the answer and who signed it instead of how it works. */
export default function AnswerPage() {
  return (
    <div className="docs tryp scam ansp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="answer" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">A sent answer</span>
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
        <Sent>
          <h1><span className="lead">Send an AI answer</span> somebody can check.</h1>
          <p className="d-lead">A screenshot can be edited, and a shared chat stays with the company that runs it. This is a link with the question, the answer and the signature of the computer that gave it. The words never reach this site.</p>
        </Sent>

        <section className="scam__looks" aria-label="What is in the link">
          <h2><span className="lead">All of it is in the link.</span> We have no copy.</h2>
          <dl>
            <div>
              <dt>The questions and the answers</dt>
              <dd>After a follow-up that is the whole talk. They stand after the # of the link, which a browser doesn&apos;t send to a website. We see that somebody looked at this page, and the address of the computer whose key they asked for.</dd>
            </div>
            <div>
              <dt>Who gave the answer</dt>
              <dd>The computer signed its words, with the key it has listed on Solana. This page looks the key up there, and not in the link.</dd>
            </div>
            <div>
              <dt>Not who asked</dt>
              <dd>The link says nothing of who asked. No account or wallet stands behind it that could be looked up.</dd>
            </div>
            <div>
              <dt>Changed words stay hidden</dt>
              <dd>Anybody can make a link with anything in it. What no listed computer signed isn&apos;t shown here at all, and neither are words with characters in them that nobody can see.</dd>
            </div>
          </dl>
        </section>

        <section className="scam__how" aria-label="What to know before sending one">
          <h2><span className="lead">Before you send one.</span> It can&apos;t be taken back.</h2>
          <div>
            <p>Every question you asked before this answer goes along. Whoever has the link can read it and pass it on, and the app you send it with can see it. There is nothing here that we could delete. An answer about your file, or with a note about you, gets no link: save that talk as a file, and choose who gets it.</p>
            <p>A signature says which computer gave an answer. It does not say that the answer is right, or which model really ran. <Link href="/signed">What a signature settles</Link>, and what it can&apos;t.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="How to make one">
          <h2><span className="lead">To make one,</span> ask something.</h2>
          <div>
            <p>Ask on <Link href="/try">the question field</Link>, free and with no account, and press &ldquo;Send it as a link&rdquo; under the answer. The button is there when the computer that answered signs: a node on version 1.23.0 or newer does.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
