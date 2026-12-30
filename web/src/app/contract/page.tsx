import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import TryBox from '@/components/TryBox';
import { KINDS } from '@/lib/clauses';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';

export const metadata: Metadata = {
  title: `Read a contract with a private AI before you sign — ${NAME}`,
  description: 'Drop a lease, a job offer or a subscription’s terms, or two versions of one to see what was changed. Your browser takes the names out and seals the rest to an AI that is not told who you are. Free, no account.',
};

/** One paper a lot of people sign without reading, and all it takes to ask about it. */
export default function Contract() {
  return (
    <div className="docs tryp scam">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="contract" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Before you sign</span>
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
          <span className="lead">Before you sign it,</span> ask an AI that isn’t told who you are.
        </h1>
        <p className="d-lead">Drop a lease, a job offer or a subscription’s terms. Your browser opens it, picks out the lines people read too late, takes the names out, and seals the rest to the computer that answers. No account, and this site can&apos;t read it.</p>

        <TryBox contract />

        <section className="scam__how" aria-label="Two versions of one contract">
          <h2><span className="lead">It came back with changes?</span> Drop both versions.</h2>
          <div>
            <p>Your browser lines the two up, clause by clause, and shows the words that were taken out and the words that were put in. A clause that only moved, or has another number now, isn’t called a change. No AI is in that, and nothing is sent.</p>
            <p>Then ask which change is worst for you. The computer that answers gets the changes on top of the newer version, with the names taken out of both.</p>
          </div>
        </section>

        <section className="scam__looks" aria-label="What your browser looks for">
          <h2><span className="lead">Ten kinds of lines your browser looks for.</span> No AI, and nothing is sent.</h2>
          <dl>
            {KINDS.map((l) => (
              <div key={l.k}>
                <dt>{l.k}</dt>
                <dd>{l.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="What the AI is told">
          <h2><span className="lead">The AI gets the terms.</span> Who they are for stays with you.</h2>
          <div>
            <p>Names, companies, addresses and numbers that your browser finds go as stand-ins such as Person A, and the real ones go back into the answer on your screen. You see the text before you ask, word for word, and can keep back anything it missed.</p>
            <p>A question carries about 2,000 words. Of a longer contract, the lines picked out above and the parts closest to your question go, out of the whole of it, and again for every follow-up.</p>
            <p><Link href="/private">Who can read what</Link></p>
          </div>
        </section>

        <section className="scam__how" aria-label="What it cannot do">
          <h2><span className="lead">It’s a second pair of eyes.</span> It isn’t a lawyer.</h2>
          <div>
            <p>Your browser goes by the words such lines are usually written with, in English, so it can miss one that is put some other way. A scan inside a PDF has no text in it, so take photos of its pages. A computer on the network reads those first and sees all of them, unless you draw over a part. The answer is an opinion from an open model, and it can be wrong, so look up the clause it names. For a house, a job or a company, have a lawyer read it too.</p>
            <p>When the answer quotes the contract, your browser looks the quote up in it, word for word. One that is a word off stands beside what the contract says, and a clause number the contract doesn’t have is named.</p>
            <p>Dates get counted again. When the answer says to give notice by December 1, your browser counts from the dates in the contract and tells you if sixty days before the end is another day.</p>
            <p>Asked another AI already? <Link href="/check">Hold its answer against the contract</Link>, and your browser looks it up the same way.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
