import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import TryBox from '@/components/TryBox';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';

const TITLE = 'What will they ask you first?';
const ABOUT = 'Drop your résumé. Your browser finds the gaps and adds up the years, then a private AI says what an interviewer will ask first. Your name stays with you. No account.';

export const metadata: Metadata = {
  title: `Check your résumé with a private AI — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-resume.jpg', width: 1280, height: 670, alt: 'A résumé on a dark desk, with green tiles over the name and the employers and a brass bracket around a gap of 18 months' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-resume.jpg'] },
};

/** What the browser goes by, in the words of somebody who would do the same with a calendar. */
const RULES = [
  { k: 'A gap', v: 'Three months or more with nothing listed. School counts as something. Where only years are written, the gap is made as short as it can have been.' },
  { k: 'A short stay', v: 'A job that ended in under a year. The one you have now isn’t counted.' },
  { k: 'The years you claim', v: 'If the summary says eleven years, the jobs under it are added up. Two jobs at the same time count once.' },
  { k: 'The job you want', v: 'Paste the posting under your dates. Every word it asks with is looked up in your résumé, whatever its ending, and what isn’t there stands next to the line that wants it.' },
  { k: 'Other people', v: 'The part under References goes nowhere. Those names and numbers aren’t yours to hand out.' },
];

/** The page with somebody's name, street and every boss they ever had on it, read without any of that. */
export default function ResumePage() {
  return (
    <div className="docs tryp scam">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="resume" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Your résumé</span>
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
          <span className="lead">What will they ask you first?</span> Find out before they’ve read your name.
        </h1>
        <p className="d-lead">Drop your résumé. Your browser puts every job on a calendar, finds the months with nothing in them and adds up the years. Paste the job too, and it shows which of their words you don’t have. Then ask an open model what an interviewer would. It reads Person A where your name is, and Company A where you work. No account, and this site can&apos;t read any of it.</p>

        <TryBox resume />

        <section className="scam__how" aria-label="What the AI is told">
          <h2><span className="lead">The AI reads the work.</span> Whose it is stays with you.</h2>
          <div>
            <p>A résumé has your name, your street, your phone number and everybody you ever worked for on one page. Your browser swaps them for stand-ins before it seals the rest to the computer that answers, and puts them back into the answer on your side.</p>
            <p>It can miss one, a small place most of all, so the page shows you every word that goes before it does. Type what it missed and that stays too.</p>
            <p>The gaps are counted here and go along as they are, because a language model is poor at counting months.</p>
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
          <h2><span className="lead">It wasn’t there.</span> Only you know what the gap was.</h2>
          <div>
            <p>It can tell you that they will ask, and how to say it in one sentence. The reason is yours to fill in, and so is whether you give one.</p>
            <p>It is an open model and not a recruiter, and it can be wrong about your line of work. It needs a PDF, a Word file or text with words in it, and it reads dates the way résumés in English write them.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
