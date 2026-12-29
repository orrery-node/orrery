import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Against from '@/components/Against';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './check.css';

export const metadata: Metadata = {
  title: `Did the AI make that up? Check it against the file — ${NAME}`,
  description: 'Paste what ChatGPT, Claude or any other AI said about a contract, a bill or a report, and drop the file. Your browser looks up every quote, clause number, amount and date. No AI, no account, nothing sent.',
};

/** An answer from any AI, held against the file it is about. */
export default function Check() {
  return (
    <div className="docs tryp scam chk">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="check" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Check an answer</span>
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
          <span className="lead">Did the AI make that up?</span> Hold its answer against the file.
        </h1>
        <p className="d-lead">Paste what ChatGPT, Claude or any other AI told you about a contract, a bill or a report, and drop the file. Your browser looks up every quote, clause number, amount and date. No AI is in that and nothing is sent, so it works with the Wi-Fi off.</p>

        <Against />

        <section className="scam__looks" aria-label="What gets looked up">
          <h2><span className="lead">Four things a file can settle.</span> Your browser looks up each.</h2>
          <dl>
            <div>
              <dt>Quotes</dt>
              <dd>What stands in quotation marks, word for word. One that is a word off stands beside what the file says.</dd>
            </div>
            <div>
              <dt>Clause numbers</dt>
              <dd>Whether the contract has a clause with that number at all.</dd>
            </div>
            <div>
              <dt>Amounts of money</dt>
              <dd>Whether it is in the file, or can be worked out from what is there: a sum, a year of a monthly charge, 5% of the rent.</dd>
            </div>
            <div>
              <dt>Dates</dt>
              <dd>Counted again from the dates in the file. Sixty days before the lease ends is one day, and the answer may have named another.</dd>
            </div>
          </dl>
        </section>

        <section className="scam__how" aria-label="What it cannot tell">
          <h2><span className="lead">It checks the facts.</span> The advice is yours to weigh.</h2>
          <div>
            <p>An answer can quote a clause word for word and leave out the sentence after it that matters. An amount can be in the file and still be the wrong one. Your browser tells you what is there, and not what it means. When it can&apos;t find something, that is a reason to look, and not proof that it is wrong.</p>
            <p>It doesn&apos;t look up names or anything said without a quote, a number or a date. It goes by English words. A scan has no text in it to read.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="Asking here">
          <h2><span className="lead">Ask here, and it happens by itself.</span> Under every answer about a file.</h2>
          <div>
            <p>Drop the file on <Link href="/try">the question field</Link>, and your browser takes the names out, seals the question to the computer that answers, and holds what comes back against the file. There are pages for <Link href="/contract">a contract</Link>, <Link href="/hospital-bill">a hospital bill</Link>, <Link href="/statement">a bank statement</Link> and <Link href="/invoices">invoices</Link>.</p>
            <p><Link href="/docs#check"><code>orrery check</code></Link> does the same in a terminal, for a script or a coding agent.</p>
            <p>Somebody gave you a talk saved from here? <Link href="/signed">See who signed it</Link>, and whether a word was changed since.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
