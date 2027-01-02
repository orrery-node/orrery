import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import AtWork from '@/components/AtWork';
import { PLANS, READ } from '@/lib/atwork';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './at-work.css';

const TITLE = 'Can your boss read what you ask ChatGPT?';
const ABOUT = 'On a work account, yes: OpenAI, Anthropic and Microsoft say on their own pages how. Write a question on a form with carbon paper under it and see who gets a copy. Then ask it where there is no account for anybody to open.';

export const metadata: Metadata = {
  title: `Can your boss read what you ask ChatGPT? — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-at-work.jpg', width: 1280, height: 670, alt: 'A clipboard with a form on it. The top sheet and a sheet of carbon paper are lifted, and the yellow copy under them has the same question in blue: how do I quit without my boss finding out? At its top stands: your employer’s copy' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-at-work.jpg'] },
};
export const dynamic = 'force-static';

export default function AtWorkPage() {
  return (
    <div className="docs tryp scam atw">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="at-work" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">At work</span>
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
          <span className="lead">Can your boss read</span> what you ask ChatGPT?
        </h1>
        <p className="d-lead">On a work account, yes. Write a question on the form, say where you&apos;d ask it, and see who gets a copy.</p>

        <AtWork />

        <section className="scam__how" aria-label="What each plan gives an employer">
          <h2><span className="lead">They say so themselves.</span> Plan by plan.</h2>
          <dl className="aw__plans">
            {PLANS.map((p) => (
              <div key={p.plan}>
                <dt>{p.plan}</dt>
                <dd>{p.can} <q>{p.quote}</q> <a href={p.url}>{p.by}, {p.of}</a></dd>
              </div>
            ))}
          </dl>
          <p>Read on {READ.replace(/ /g, '\u00a0')}. Whether your employer may look is another matter: that depends on where you live and on what you signed. <Link href="/contract">Put your contract on the table</Link></p>
        </section>

        <section className="scam__how" aria-label="What to do">
          <h2><span className="lead">Your phone, your data,</span> no account.</h2>
          <div>
            <p>Use your own phone, and not the office Wi-Fi. Software on a company computer can record the screen, and a certificate on it can open what goes over the network. No website can do anything about that, and this one can&apos;t either.</p>
            <p>An account of your own keeps your employer out. The AI company still has the question, with your name on it. <Link href="/vpn">A VPN doesn&apos;t change that</Link>, and its app <Link href="/label">says on a label what it links to you</Link></p>
            <p>Here there&apos;s no account, so there&apos;s no admin to open one. Your browser locks the question for one computer on the network, which reads it, answers, and isn&apos;t told who you are or where you work. Write your name in it, and it has your name. <Link href="/private">Who can read what</Link></p>
          </div>
        </section>
      </main>
    </div>
  );
}
