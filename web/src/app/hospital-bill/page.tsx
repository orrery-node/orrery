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
  title: `Check a hospital bill before you pay it — ${NAME}`,
  description: 'Drop an itemized hospital bill. Your browser finds charges that are there twice, extra room days and sums that don\u2019t come out. A private AI writes the letter. No account.',
};

/** What the browser goes by, in the words of somebody who would do the same with a pencil. */
const RULES = [
  { k: 'There twice', v: 'The same charge for the same money, twice or more on one day.' },
  { k: 'More days than nights', v: 'Days of room and board, held against the day you were let in and the day you went home.' },
  { k: 'Part of another', v: 'A blood test on a line of its own, billed the same day as the panel it belongs to.' },
  { k: 'After you left', v: 'A charge with a date outside your stay.' },
  { k: 'Everyday supplies', v: <>Gloves, gowns and sheets. The National Library of Medicine <a href="https://medlineplus.gov/ency/patientinstructions/000881.htm">tells patients</a> they belong to the hospital’s general costs.</> },
  { k: 'Sums', v: 'A count that doesn’t come to its price, and lines that don’t add up to the total.' },
];

/** The bill most people pay without reading, because every line of it is in code. */
export default function HospitalBillPage() {
  return (
    <div className="docs tryp scam">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="hospital-bill" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Your hospital bill</span>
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
          <span className="lead">Is that hospital bill right?</span> Find what to ask before you pay.
        </h1>
        <p className="d-lead">Drop the itemized bill. Your browser goes through every charge and picks out what is worth a question, with the sum. Then a private AI helps you ask, and only the charges go. Only have the paper? Take a photo and draw over your name, because a computer on the network reads that one first. No account, and this site can&apos;t read any of it.</p>

        <TryBox bill />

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

        <section className="scam__how" aria-label="What the AI is told">
          <h2><span className="lead">The AI gets the charges.</span> Whose they are stays with you.</h2>
          <div>
            <p>What leaves this page is a list of charges, codes and sums, sealed to the computer that answers. Dates go as day 1 and day 2. No other line of the bill goes with any question, so your name, your date of birth, your account number, the hospital and your doctor stay in this browser.</p>
            <p>A photo has to be read by a computer on the network before your browser can go through it, and that computer sees all of it. So the page shows you the photo first, and you draw over what is nobody’s business.</p>
            <p>The letter it writes has blanks where those belong. Fill them in after you copied it.</p>
            <p>Then your browser looks up every amount in the letter. One that isn’t on the bill, such as a total the AI added up itself, is named under it, with how to get to it.</p>
            <p><Link href="/private">Who can read what</Link></p>
          </div>
        </section>

        <section className="scam__how" aria-label="What it cannot do">
          <h2><span className="lead">It doesn’t say a charge is wrong.</span> It says what to ask about.</h2>
          <div>
            <p>Two scans in one day can be right, and so can a test that was done again. Only the billing office can look that up. It helps to hold the bill against your insurer’s letter about what it paid as well. The answer comes from an open model and can be wrong, and it isn’t a lawyer.</p>
            <p>It needs the itemized bill, with every charge on a line of its own. If yours only has totals, ask the billing office for the itemized one. It goes by the way bills in English are laid out and can miss a line, and a photo or a scan has no words for it to read.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
