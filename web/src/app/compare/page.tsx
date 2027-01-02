import type { Metadata } from 'next';
import Link from 'next/link';
import Elsewhere from '@/components/Elsewhere';
import { Mark } from '@/components/Mark';
import { Arrow, CopyButton, NavGround } from '@/components/parts';
import { NAME, NPM_URL, REPO_URL, TICKER, X_URL } from '@/brand';
import { ASK_LINE } from '@/lib/askline';
import { FIRST, FIRST_READ, OTHERS, READ, ROWS } from '@/lib/compare';
import { ONE_LINE } from '@/lib/first-computer';
import { PAIRS, nameOf } from '@/lib/pairs';
import '../onchain/onchain.css';
import './compare.css';

const TITLE = 'Private AI inference. Settled on Solana.';
const ABOUT = `${NAME} next to Venice, AntSeed, Surplus and Chutes: the cut in between, how it is paid, what you need to call it and who can read your question on its way.`;

export const metadata: Metadata = {
  title: `${NAME} next to Venice, AntSeed, Surplus and Chutes`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-compare.jpg', width: 1280, height: 670, alt: `A table of five projects for private AI inference, with ${NAME} filled in green` }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', images: ['/og-compare.jpg'] },
};

export default function Compare() {
  return (
    <div className="onc cmp">
      <NavGround />
      <header className="nav">
        <Link href="/" className="nav__brand" aria-label={`${NAME} home`}>
          <Mark id="compare" />
          <span className="grad">{NAME}</span>
        </Link>
        <nav className="nav__links" aria-label="Pages">
          <Link href="/run">Run a node</Link>
          <Link href="/onchain">On-chain</Link>
          <Link href="/private">Private</Link>
          <Link href="/changelog">Changelog</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Elsewhere />
        <div className="nav__cta">
          <Link href="/try" className="pill">Try it</Link>
        </div>
      </header>

      <main>
        <section className="cmp__top">
          <h1><span className="lead">Private AI inference.</span> Settled on Solana.</h1>
          <p>Five projects that sell answers from AI models, side by side. Each cell about somebody else links to the page of theirs it came from.</p>
        </section>

        <section className="cmp__stage" aria-label="The comparison">
          <table className="cmp__table">
            <thead>
              <tr>
                <td />
                <th scope="col" className="cmp__us">{NAME}<span>${TICKER}, on Solana</span></th>
                {OTHERS.map((o, n) => <th scope="col" key={o.name}><Link href={`/compare/${PAIRS[n].slug}`}>{o.name}</Link><span>{o.on}</span></th>)}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r, i) => (
                <tr key={r.asks}>
                  <th scope="row">{r.asks}</th>
                  <td className="cmp__us" data-k={NAME}>{i === 0 && <b>0%</b>}<span>{r.ours}</span></td>
                  {r.theirs.map((t, n) => <td key={OTHERS[n].name} data-k={OTHERS[n].name}><a href={t.from} target="_blank" rel="noopener noreferrer">{t.says}</a></td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cmp__read">Read in each project’s own documentation on {READ}. Something out of date? <a href={X_URL ?? REPO_URL ?? NPM_URL} target="_blank" rel="noopener noreferrer">Tell us</a> and we read it again.</p>
        </section>

        <section className="onc__part cmp__first">
          <h2><span className="lead">Before the first answer.</span> What goes into the tray.</h2>
          <p>What an AI API wants from you before it says a word. Each line links to the page of theirs it came from, read on {FIRST_READ}.</p>
          <ol>
            {FIRST.map((f) => (
              <li key={f.slug} className={f.from ? undefined : 'cmp__ours'}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/trays/${f.slug}.webp`} alt={`A grey tray for ${f.name}. In it: ${f.says.toLowerCase().replace('usdc', 'USDC')}`} width={960} height={640} loading="lazy" decoding="async" />
                <h3>{f.name}</h3>
                <p>{f.from ? <a href={f.from} target="_blank" rel="noopener noreferrer">{f.says}</a> : f.says}</p>
                {f.then && <p className="cmp__then">{f.then}</p>}
              </li>
            ))}
          </ol>
        </section>

        <section className="onc__part">
          <h2><span className="lead">Our column runs.</span> Try both ends of it.</h2>
          <dl className="cmp__ends">
            <div>
              <dt>Ask</dt>
              <dd>
                <p>Your computer looks the node’s key up on Solana, seals the question to it, and orrerynode.com pays for the answer.</p>
                <div className="cmp__code"><pre className="num">{ASK_LINE}</pre><CopyButton text={ASK_LINE} /></div>
              </dd>
            </div>
            <div>
              <dt>Answer</dt>
              <dd>
                <p>A Mac or Linux computer gets a model, a listing on Solana and a wallet that USDC lands in. <Link href="/run">Windows has its own line</Link>.</p>
                <div className="cmp__code"><pre className="num">{ONE_LINE[1].line}</pre><CopyButton text={ONE_LINE[1].line} /></div>
              </dd>
            </div>
            <div>
              <dt>Enclaves</dt>
              <dd>
                <p>Here others are ahead: Venice and Chutes answer from hardware enclaves today. Ours has the protocol and the check your own router makes, and waits for its first node. <Link href="/private">How <code>:private</code> works</Link></p>
              </dd>
            </div>
          </dl>
        </section>

        <section className="onc__close">
          <h2><span className="lead">See the 0% for yourself.</span> Every payout to a node is on Solana.</h2>
          <div className="cta cta--center">
            <Link href="/try" className="pill">Ask it something</Link>
            <Link href="/onchain" className="ghost">What goes on Solana <Arrow /></Link>
          </div>
          <p className="cmp__others">One at a time: {PAIRS.map((o, i) => <span key={o.slug}>{i > 0 && (i === PAIRS.length - 1 ? ' and ' : ', ')}<Link href={`/compare/${o.slug}`}>{nameOf(o)}</Link></span>)}</p>
        </section>
      </main>

      <footer className="foot">
        <span className="foot__brand"><Mark id="compare-foot" /> <span className="grad">{NAME}</span></span>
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
