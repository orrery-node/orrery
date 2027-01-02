import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Proof from '@/components/Proof';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import '../check/check.css';
import './signed.css';

const TITLE = 'Did an AI really say that?';
const ABOUT = 'Anybody can edit a screenshot of an AI answer. Answers from the Orrery network are signed by the computer that gave them, with a key listed on Solana. Drop the file and see whether a word was changed.';

export const metadata: Metadata = {
  title: `Did an AI really say that? Check who signed it — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-signed.jpg', width: 1280, height: 670, alt: 'A green wax seal in pieces on a letter in which one word was changed' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-signed.jpg'] },
};

/** For whoever is handed an answer and wonders whether it was edited on the way. */
export default function Signed() {
  return (
    <div className="docs tryp scam chk sgn">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="signed" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Signed answers</span>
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
          <span className="lead">Did an AI really say that?</span> See who signed it.
        </h1>
        <p className="d-lead">Anybody can edit a screenshot. A computer on this network signs its answer with the key it has listed on Solana, and a saved talk keeps the signature. Drop the file somebody gave you and see whether a word was changed. It never leaves your browser.</p>

        <Proof />

        <section className="scam__looks" aria-label="What a signature settles">
          <h2><span className="lead">Four things a signature settles.</span> The key comes from Solana, not from the file.</h2>
          <dl>
            <div>
              <dt>Who said it</dt>
              <dd>Which computer gave the answer. Its key is in its listing on Solana, where the file can&apos;t change it.</dd>
            </div>
            <div>
              <dt>Every word</dt>
              <dd>One word more or less, a full stop, a different number: the signature no longer fits.</dd>
            </div>
            <div>
              <dt>The question</dt>
              <dd>Whether it is all that was asked. An instruction that went first, or an earlier question cut out of the file, doesn&apos;t stay hidden.</dd>
            </div>
            <div>
              <dt>The time</dt>
              <dd>The day and the minute, by the clock of the computer that answered.</dd>
            </div>
          </dl>
        </section>

        <section className="scam__how" aria-label="What it cannot tell">
          <h2><span className="lead">It proves who said it.</span> Not that it is right.</h2>
          <div>
            <p>A wrong answer carries as good a signature as a right one. It also doesn&apos;t prove which model really ran: the computer signs the name it lists. To hold what an answer says against the paper it is about, there is <Link href="/check">a page for that</Link>.</p>
            <p>Who asked is not in the signature. This page asks the site for one thing, the key that computer has in its listing, and says nothing of the talk. With <Link href="/docs#signed"><code>orrery verify</code></Link> your own computer reads that key from Solana.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="For an agent">
          <h2><span className="lead">What was your agent told to do?</span> Drop its record here too.</h2>
          <div>
            <p><code>orrery router --record agent.jsonl</code> keeps every answer an agent gets, in a file on your computer: what the model was sent, what it said, the commands it had run, each under the signature of the computer that said it. Here it opens step by step, and a command somebody changed since stands out. <Link href="/docs#record">How to keep one</Link>.</p>
            <p>The file is read in your browser, like a talk. For one of any size there is <code>orrery verify agent.jsonl</code>.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="Getting one">
          <h2><span className="lead">Want one of your own?</span> Ask, and save the talk.</h2>
          <div>
            <p>Ask on <Link href="/try">the question field</Link>, free and with no account, and press &ldquo;Save the talk&rdquo; under the answer. The file is plain text. Whoever you send it to drops it here, and needs no account either. A shorter one fits into <Link href="/answer">a link</Link>, which opens by itself.</p>
            <p>Answers are signed by nodes that run version 1.23.0 or newer. One that isn&apos;t signed says so here. For an app, <Link href="/docs#signed">a chat request can ask for the signature</Link>.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
