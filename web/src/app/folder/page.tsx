import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import FolderBox from '@/components/FolderBox';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './folder.css';

export const metadata: Metadata = {
  title: `Ask a whole folder one question, privately — ${NAME}`,
  description: 'Pick a folder of contracts, bills and letters and ask one question about all of it. Your browser reads and searches the files, and only the paragraphs that matter are sealed and sent. No account.',
};

/** What leaves with a question, and what never does. */
const GOES = [
  { k: 'Goes along', v: 'Your question, and the paragraphs that are lit. Each file gets a number, and its first line goes too when the paragraph is from further down. When you ask about time, so do the days your browser counted in those files.' },
  { k: 'Stays here', v: 'Every other paragraph, and the names of your files. They come back into the answer in this browser, where the AI wrote a number.' },
  { k: 'Goes as a stand-in', v: 'Names, addresses and account numbers your browser finds. The AI reads Person A. Somebody one file only mentions is known from another that says who it is. It can still miss one, so open the paragraphs before you ask.' },
  { k: 'Never goes, whatever you ask', v: 'Of a blood test, any line but the results. Of a hospital bill, any line but the charges.' },
];

/** The drawer everybody has: a hundred papers, and one thing you need to know about all of them. */
export default function FolderPage() {
  return (
    <div className="docs tryp scam folder">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="folder" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Your folder</span>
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
          <span className="lead">Ask a whole folder.</span> The AI gets a few paragraphs of it.
        </h1>
        <p className="d-lead">Contracts, bills, letters, notes: your browser reads all of them and finds the paragraphs your question is about. Only those are sealed and sent. The answer says which file each thing is from.</p>

        <FolderBox />

        <section className="scam__looks" aria-label="What leaves with a question">
          <h2><span className="lead">You see what leaves before it does.</span> The rest never moves.</h2>
          <dl>
            {GOES.map((g) => (
              <div key={g.k}>
                <dt>{g.k}</dt>
                <dd>{g.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="How it finds them">
          <h2><span className="lead">No AI reads your folder to search it.</span> Your browser counts words.</h2>
          <div>
            <p>A paragraph is close to a question when it has the words in it that few others have, or the words a contract uses for the same thing: ask about leaving early and it looks for termination and notice too. That takes a fraction of a second for two thousand files. No index is built on a server, and closing the tab forgets all of it.</p>
            <p>So a paper that says it in words you wouldn&apos;t think of can be missed. A scan or a photo has no words to find. And a question about every single file, such as the sum of all your bills, needs each one read whole: <Link href="/invoices">that is a table</Link>.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="The dates coming up">
          <h2><span className="lead">It counts the days you have left.</span> You don&apos;t have to ask.</h2>
          <div>
            <p>A contract seldom names the day that matters. It says that it renews unless you write at least sixty days before the end, and somewhere else when it began and for how long. Your browser puts the three together and gives you a date, next to the bills that are due and the prices that change.</p>
            <p>No AI does that, and no line of it leaves. The calendar file has each day with the line it is from, so a calendar you keep online will have them too. Your terminal does the same: <code>orrery dates ~/Documents</code>, from 1.22.0.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="After the answer">
          <h2><span className="lead">Then it checks the answer.</span> Against your files, not against another AI.</h2>
          <div>
            <p>Every amount, date and quote in the answer is looked up in the files it came from, in this browser. One that isn&apos;t there is named, with how to get to it when there is a way. A date can be in a file and still be the wrong one, so press the name of a file to read the paragraphs yourself.</p>
            <p>This site pays for a few questions at a time and carries boxes it can&apos;t open. The computer that answers reads the paragraphs, and isn&apos;t told whose they are. <Link href="/private">Who can read what</Link></p>
          </div>
        </section>
      </main>
    </div>
  );
}
