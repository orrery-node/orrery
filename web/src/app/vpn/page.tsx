import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Postcard from '@/components/Postcard';
import { EFF, LEARNS, POLICY, READ } from '@/lib/postcard';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './vpn.css';

const TITLE = 'Does a VPN hide what you ask ChatGPT?';
const ABOUT = 'It hides one line: where you write from. Your words, your account and your time zone arrive as before. Write a question on a postcard, switch a VPN on, and see what ChatGPT still reads. Then lock it and ask.';

export const metadata: Metadata = {
  title: `Does a VPN hide what you ask ChatGPT? — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-vpn.jpg', width: 1280, height: 670, alt: 'A postcard with a question and a name on it. A rubber stamp has just printed somewhere else over the address of its sender. The question and the name can still be read' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-vpn.jpg'] },
};
export const dynamic = 'force-static';

const COLUMNS = ['Where you are', 'Who you are', 'What you asked'];

export default function VpnPage() {
  return (
    <div className="docs tryp scam vpn">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="vpn" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">What a VPN hides</span>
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
          <span className="lead">Does a VPN hide</span> what you ask ChatGPT?
        </h1>
        <p className="d-lead">No. It hides where you write from, and that&apos;s one line of the card. Write a question on it, switch the VPN on, and read what still arrives.</p>

        <Postcard />

        <section className="scam__how" aria-label="Who learns what">
          <h2><span className="lead">Three things about you.</span> Who gets which.</h2>
          <table className="vpn__who">
            <thead>
              <tr><th scope="col"><span className="sr">Who</span></th>{COLUMNS.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
            </thead>
            <tbody>
              {LEARNS.map((r) => (
                <tr key={r.who} data-ours={r.ours}>
                  <th scope="row">{r.who}</th>
                  {r.cells.map((c, i) => <td key={c} data-k={COLUMNS[i].split(' ')[0]}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="scam__how" aria-label="What a VPN is for">
          <h2><span className="lead">A VPN is good at the road.</span> It ends at the door.</h2>
          <div>
            <p>It keeps the sites you open from your internet provider and from the caf&eacute;&apos;s Wi-Fi, and your address from the sites. On that road your words were locked already, as on every site with https. At the other end ChatGPT unlocks them, and no VPN reaches that far. &ldquo;A VPN is not a tool for anonymity,&rdquo; says <a href={EFF}>the Electronic Frontier Foundation</a>.</p>
            <p>Signed out, the account goes from the card. The words, the time zone and an address still arrive. <a href={POLICY}>OpenAI&apos;s privacy policy</a> names prompts, account information, internet address and time zone among what it collects. We read both pages on {READ.replace(/ /g, '\u00a0')}. On a work account there&apos;s one more reader: <Link href="/at-work">your employer</Link>.</p>
            <p>One more thing stays the same with a VPN on: <Link href="/fingerprint">the fingerprint your browser leaves</Link>.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="What we see">
          <h2><span className="lead">This site sees your address too.</span> So use both.</h2>
          <div>
            <p>Every site does. Our host writes each visit down and keeps it for 14 days: the address, the browser and the page. What you ask isn&apos;t in it, because your browser locks it first, for the one computer that answers. <Link href="/vault">We broke in to check</Link></p>
            <p>That computer does read your question. Write your name in it and it has your name. It isn&apos;t told your address, and there&apos;s no account to tell it about. <Link href="/private">Who can read what</Link></p>
            <p>The postmark on the card is drawn from the clock in your browser. This page sent that nowhere.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
