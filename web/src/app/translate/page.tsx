import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import TranslateBox from '@/components/TranslateBox';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './translate.css';

export const metadata: Metadata = {
  title: `Translate a private letter or contract — ${NAME}`,
  description: 'Drop a letter, a contract or a bill in a language you can\u2019t read. The names your browser finds stay with you, an open model translates the rest, and every number and date is looked up again. No account.',
};

/** What the browser holds the translation against, and what it leaves alone. */
const LOOKS = [
  { k: 'Amounts', v: '1.374,50 EUR and \u20ac1,374.50 are the same to it. A digit that changed on the way gets a mark.' },
  { k: 'Dates', v: '04.01.2027 is January 4, however much it looks like April. When that day isn\u2019t in the translation, it says so.' },
  { k: 'Paragraphs', v: 'Each one stands beside its own translation. One that was left out is asked for again.' },
  { k: 'Names', v: 'Each one your browser took out has to be back where it was.' },
];

/** A paper somebody has to act on and can't read: a letter from a landlord, an office, a hospital abroad. */
export default function TranslatePage() {
  return (
    <div className="docs tryp scam trlp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="translate" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Translate a paper</span>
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
          <span className="lead">Translate the letter.</span> The names stay with you.
        </h1>
        <p className="d-lead">Drop a letter, a contract or a bill in a language you can&apos;t read. The names your browser finds stay with you, the rest is sealed to the computer that translates it, and this site can&apos;t read a word. Then your browser looks up every number and date again.</p>

        <TranslateBox />

        <section className="scam__looks" aria-label="What your browser looks up">
          <h2><span className="lead">You can&apos;t check a language you don&apos;t read.</span> Your browser can check the facts.</h2>
          <dl>
            {LOOKS.map((l) => (
              <div key={l.k}>
                <dt>{l.k}</dt>
                <dd>{l.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="What it cannot tell">
          <h2><span className="lead">Good enough to know what it wants.</span> For a court, take a sworn translator.</h2>
          <div>
            <p>The translation comes from an open model. Your browser can say that every number is there again, and not that a sentence means the same. Before you sign or cancel anything over it, have somebody read it who knows the language.</p>
            <p>A number written out as a word is not looked up, and neither is a name your browser didn&apos;t know for one. It finds names in Latin letters. A scan inside a PDF has no words in it to translate, so take a photo of the page.</p>
            <p>A photo has to be read by a computer on the network first, and that computer sees all of it, the names too. The page shows you the photo before it goes, and you draw over what should stay with you.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="Who reads it">
          <h2><span className="lead">Whoever translates it has to read it.</span> It gets stand-ins for the names.</h2>
          <div>
            <p>A long paper goes in parts, and each part is a sealed question of its own. The computer that opens it hears from this site and not from you. A name your browser missed is in what it reads, so look at the words before they go. <Link href="/private">Who can read what</Link></p>
            <p>Split it, and no computer gets more than half of the parts. Each of them has a wallet and an internet address of its own. Somebody who runs two under two names would still get both shares, and nobody can tell that from here. The smaller models on the network translate less well than the one this page asks first.</p>
            <p>A whole contract is quicker from a terminal: <code>orrery translate contract.pdf</code> sends its parts side by side and writes both languages into one page. <Link href="/docs#translate">How it works</Link></p>
            <p>Want to know what to do about the letter? Drop it on <Link href="/try">the question field</Link> and ask, in your own language. There are pages for <Link href="/contract">a contract</Link> and <Link href="/scam">an email you doubt</Link>, too.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
