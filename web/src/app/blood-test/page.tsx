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
  title: `Read your blood test results in private — ${NAME}`,
  description: 'Drop the PDF of your blood test. Your browser finds what is outside its range and says what each test measures. Ask a private AI, and only tests and numbers go. No account.',
};

/** What the browser goes by, in the words of somebody who would do the same with a pencil. */
const RULES = [
  { k: 'Outside the range', v: 'The number is held against the range printed beside it. A mark from the laboratory, such as H, L or a star, counts too.' },
  { k: 'How far out', v: 'The dot stands where the number is, and the line is the range. A little out can matter and far out can be harmless, so the picture is no verdict.' },
  { k: 'What it measures', v: 'One line for each of the usual tests, the same for everybody. No AI writes it.' },
  { k: 'An answer in words', v: 'Positive, trace or not detected, held against the word the laboratory expects.' },
];

/** The page people least want an account to remember, and all it takes to ask about it. */
export default function BloodTestPage() {
  return (
    <div className="docs tryp scam">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="blood-test" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Your blood test</span>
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
          <span className="lead">What does your blood test say?</span> Ask without telling anybody whose it is.
        </h1>
        <p className="d-lead">Drop the PDF from your clinic or your laboratory. Your browser finds what is outside its range and says what each test measures. Ask about it, and only the tests and their numbers go. Only have the paper? Take a photo and draw over your name, because a computer on the network reads that one first. No account, and this site can&apos;t read any of it.</p>

        <TryBox labs />

        <section className="scam__how" aria-label="What the AI is told">
          <h2><span className="lead">The AI gets the numbers.</span> Whose they are stays with you.</h2>
          <div>
            <p>What leaves this page is a list of tests, numbers and ranges, sealed to the computer that answers. No other line of the report goes with any question, so your name, your date of birth, your doctor and the day it was taken stay in this browser.</p>
            <p>A photo has to be read by a computer on the network before your browser can go through it, and that computer sees all of it. So the page shows you the photo first, and you draw over your name.</p>
            <p>Age, sex and medicines can change what a result means, and they aren’t on that list. Write them into your question when you want them counted.</p>
            <p><Link href="/private">Who can read what</Link></p>
          </div>
        </section>

        <section className="scam__looks" aria-label="What your browser goes by">
          <h2><span className="lead">Your browser reads it first.</span> No AI, and nothing is sent.</h2>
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
          <h2><span className="lead">It isn’t a doctor.</span> It gets you ready to talk to one.</h2>
          <div>
            <p>Use it to understand the words before an appointment, or to find what is worth asking there. The answer comes from an open model and can be wrong. If your doctor or the laboratory called you about a result, or you feel ill, go to them and not to an AI.</p>
            <p>It needs a PDF, a text or a table with words in it: a photo or a scan has none to read. It goes by the way reports in English are laid out and can miss a test. When one is missing, write it into your question.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
