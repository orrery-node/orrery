import type { Metadata } from 'next';
import Link from 'next/link';
import BillCheck from '@/components/BillCheck';
import Elsewhere from '@/components/Elsewhere';
import { Mark } from '@/components/Mark';
import { Arrow, NavGround } from '@/components/parts';
import { NAME, NPM_URL, REPO_URL, X_URL } from '@/brand';
import './bill.css';

const TITLE = 'What your AI cost, proved. What you asked, not in it.';
const ABOUT = `Check an AI bill against Solana in your browser. Every answer an ${NAME} router pays for goes into one hash, the program keeps it, and the file with the lines holds no question and no answer.`;

export const metadata: Metadata = {
  title: `Check an AI bill against Solana — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-bill.jpg', width: 1280, height: 670, alt: 'A strip of paper made of dots, 32 to a row and one row for each answer. The last row is green: the one Solana keeps' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', images: ['/og-bill.jpg'] },
};

export default function BillPage() {
  return (
    <div className="billp">
      <NavGround />
      <header className="nav">
        <Link href="/" className="nav__brand" aria-label={`${NAME} home`}>
          <Mark id="bill" />
          <span className="grad">{NAME}</span>
        </Link>
        <nav className="nav__links" aria-label="Pages">
          <Link href="/onchain">On-chain</Link>
          <Link href="/run">Run a node</Link>
          <Link href="/network">Network</Link>
          <Link href="/private">Private</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Elsewhere />
        <div className="nav__cta">
          <Link href="/try" className="pill">Try it</Link>
        </div>
      </header>

      <main>
        <BillCheck />
        <section className="billp__how">
          <div>
            <h2>Make one</h2>
            <p>Your router writes a line for each answer it pays for. The lines stay on your computer until you hand them to somebody.</p>
            <pre><code>npx orrery-node bill --out bill.json</code></pre>
          </div>
          <div>
            <h2>What is in it</h2>
            <p>For each answer: when, a request number, the model, tokens in and out, and what it cost. The counts are the node&rsquo;s, paid at the prices it pinned on Solana.</p>
            <pre><code>npx orrery-node bill --check bill.json</code></pre>
          </div>
          <div>
            <h2>Where it goes</h2>
            <p>Nowhere. The file is read in this tab and the page asks its server for one thing, the channel&rsquo;s account on Solana. <Link href="/onchain#fields">What that account holds <Arrow /></Link></p>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span className="foot__brand"><Mark id="bill-foot" /> <span className="grad">{NAME}</span></span>
        <nav aria-label="Elsewhere">
          <Link href="/docs">Docs</Link>
          <a href={NPM_URL} rel="noopener noreferrer" target="_blank">npm</a>
          {REPO_URL && <a href={REPO_URL}>GitHub</a>}
          {X_URL && <a href={X_URL} rel="noopener noreferrer" target="_blank">X</a>}
        </nav>
        <span className="foot__note">Settles on Solana</span>
      </footer>
    </div>
  );
}
