import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import TryBox from '@/components/TryBox';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';

export const metadata: Metadata = {
  title: `Find the subscriptions you still pay for — ${NAME}`,
  description: 'Drop a bank or card statement. Your browser finds every charge that comes back, the ones that went up, and what they add up to in a year. No bank login, no account, and nothing is sent.',
};

/** What the browser goes by, in the words of somebody who would look for the same with a pencil. */
const RULES = [
  { k: 'It comes back', v: 'One name and one amount, every week, two weeks, four weeks, month, three months or year. Three times at the least, and twice for a yearly one.' },
  { k: 'It went up', v: 'Another amount from the same name, on the day the old one was due. A free or cheap start that became the full price counts too.' },
  { k: 'Every four weeks', v: 'That is thirteen payments a year and not twelve, so the year is added up that way.' },
  { k: 'Another amount each time', v: 'Electricity or a phone bill: once in every month and never in between. The average is shown.' },
  { k: 'It stopped', v: 'A charge that came back for a while and hasn’t since. It is listed apart and not counted.' },
  { k: 'Fees and interest', v: 'What the bank or the card kept for itself, added up.' },
];

/** One file nobody would hand to a website, and all it takes to ask about it. */
export default function StatementPage() {
  return (
    <div className="docs tryp scam">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="statement" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Your statement</span>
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
          <span className="lead">What are you still paying for?</span> Your browser finds it in your bank statement.
        </h1>
        <p className="d-lead">Drop the file your bank lets you download. Your browser goes through it line by line, finds the charges that come back and the ones that went up, and adds up the year. No bank login, no account, and this site can&apos;t read any of it.</p>

        <TryBox statement />

        <section className="scam__how" aria-label="What the AI is told">
          <h2><span className="lead">The AI gets the list.</span> What you bought stays with you.</h2>
          <div>
            <p>Ask what you could cancel, and what leaves this page is a short list your browser made for that question, sealed to the computer that answers: names, amounts and sums, and none of the statement’s lines. People you sent money to go as stand-ins such as Person A.</p>
            <p>A question you write yourself takes all your browser found and the lines closest to it along, such as every one from that trip in August. You see the text before you ask.</p>
            <p><Link href="/private">Who can read what</Link></p>
          </div>
        </section>

        <section className="scam__looks" aria-label="What your browser goes by">
          <h2><span className="lead">Dates and amounts.</span> No AI, and nothing is sent.</h2>
          <dl>
            {RULES.map((l) => (
              <div key={l.k}>
                <dt>{l.k}</dt>
                <dd>{l.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="What it cannot do">
          <h2><span className="lead">It finds them.</span> Cancelling is up to you.</h2>
          <div>
            <p>Look for Download or Export beside your transactions, and take as many months as it offers in one CSV file. If your bank only has a PDF for each month, drop them all at once and your browser puts them together. The statements of a card and an account go together too, and what the card was paid from the account is left out. The columns can stand in any order: a minus sign, a word such as debit, or one column for money out and one for money in will all do.</p>
            <p>It can miss a charge that changes a lot or goes by two names, and a scan has no text in it to read. The answer comes from an open model and can be wrong, so hold it against the statement before you act on it.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
