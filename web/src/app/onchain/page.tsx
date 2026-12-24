import type { Metadata } from 'next';
import Link from 'next/link';
import Deal from '@/components/Deal';
import Elsewhere from '@/components/Elsewhere';
import { Mark } from '@/components/Mark';
import { Arrow, NavGround } from '@/components/parts';
import { NAME, NPM_URL, PROGRAM_ID, REPO_URL, X_URL } from '@/brand';
import { mainnet } from '@/lib/chain';
import { bytesOf, CHANNEL_ACCOUNT, NODE_ACCOUNT, ON_CHAIN, SEES, STOPS, type Field } from '@/lib/onchain';
import { usd } from '@/lib/rehearsal';
import './onchain.css';

export const dynamic = 'force-dynamic';

const TITLE = 'The deal is on Solana. The conversation isn’t.';
const ABOUT = `On-chain private inference, drawn to scale: the ${ON_CHAIN} bytes ${NAME} keeps on Solana when somebody pays a node for answers, and the question that never goes there.`;

export const metadata: Metadata = {
  title: `On-chain private inference — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-onchain.jpg', width: 1280, height: 670, alt: 'A planet of 628 green dots, one for each byte kept on Solana, inside a ring of 4,096 white dots, one for each byte of a sealed question' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', images: ['/og-onchain.jpg'] },
};

function Account({ name, fields }: { name: string; fields: Field[] }) {
  return (
    <div className="onc__acct">
      <h3>{name} <span className="num">{bytesOf(fields)} bytes</span></h3>
      <table>
        <thead className="sr"><tr><th>field</th><th>bytes</th><th>what it says</th></tr></thead>
        <tbody>
          {fields.map((f) => <tr key={f.field}><td className="num">{f.field}</td><td className="num">{f.bytes}</td><td>{f.says}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

export default async function OnChain() {
  const live = await mainnet();
  return (
    <div className="onc">
      <NavGround />
      <header className="nav">
        <Link href="/" className="nav__brand" aria-label={`${NAME} home`}>
          <Mark id="onchain" />
          <span className="grad">{NAME}</span>
        </Link>
        <nav className="nav__links" aria-label="Pages">
          <Link href="/run">Run a node</Link>
          <Link href="/network">Network</Link>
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
        <Deal>
          <ol className="deal__stops">
            <li className="deal__top" data-stop="top">
              <h1><span className="lead">The deal is on Solana.</span> The conversation isn&rsquo;t.</h1>
              <div className="deal__intro">
                <p>On-chain private inference, drawn to scale. One dot is one byte. The planet is everything our program keeps when somebody pays a node for answers. The ring is the question.</p>
                <div className="cta">
                  <Link href="/try" className="pill">Ask it something</Link>
                  <a href="#fields" className="ghost">Every field <Arrow /></a>
                </div>
              </div>
            </li>
            {STOPS.map((s) => (
              <li key={s.key} data-stop={s.key}>
                <div className="deal__stop">
                  <p className={`deal__n${s.key === 'question' ? '' : ' green'}`}>{s.bytes.toLocaleString('en-US')} <span>bytes</span></p>
                  <h2>{s.head}</h2>
                  <p>{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </Deal>

        <section className="onc__part">
          <h2><span className="lead">Ask here, without a wallet.</span> This is who sees what.</h2>
          <div className="onc__scroll">
            <table className="onc__sees">
              <thead><tr><th><span className="sr">who</span></th><th>What was asked</th><th>Who asked</th><th>Which node was paid</th></tr></thead>
              <tbody>
                {SEES.map((r) => <tr key={r.who}><th scope="row">{r.who}</th><td data-k="What was asked">{r.asked}</td><td data-k="Who asked">{r.asker}</td><td data-k="Which node was paid">{r.paid}</td></tr>)}
              </tbody>
            </table>
          </div>
          <p className="onc__note">Pay from your own wallet and Solana shows that wallet paid, still not what it asked. For a node that cannot read the question either, routers seal to hardware enclaves they check themselves. <Link href="/private">How that works, and where it stands</Link></p>
        </section>

        <section className="onc__part" id="fields">
          <h2><span className="lead">{ON_CHAIN} bytes, field by field.</span> The two accounts, as the program writes them.</h2>
          <div className="onc__accts">
            <Account name="The node" fields={NODE_ACCOUNT} />
            <Account name="The payment channel" fields={CHANNEL_ACCOUNT} />
          </div>
          <p className="onc__note"><code>usage_hash</code> is the whole bill in 32 bytes. From 1.18.0 <code>orrery bill</code> makes it again from the lines your router keeps, and proves what was spent to anybody without showing them a question. <Link href="/bill">Check one in your browser</Link></p>
          <p className="onc__note">
            {live.checked && live.deployed && <>{live.providers} nodes listed, {live.channels} channels opened and ${usd(BigInt(live.settledUnits))} paid through this program so far. </>}
            <a href={`https://solscan.io/account/${PROGRAM_ID}`} target="_blank" rel="noopener noreferrer">Read it on Solscan</a>
            {REPO_URL && <> or <a href={REPO_URL} target="_blank" rel="noopener noreferrer">read its source</a></>}
          </p>
        </section>

        <section className="onc__close">
          <h2><span className="lead">See it happen once.</span> Ask, then look the payment up.</h2>
          <div className="cta cta--center">
            <Link href="/try" className="pill">Ask it something</Link>
            <Link href="/run" className="ghost">Run a node <Arrow /></Link>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span className="foot__brand"><Mark id="onchain-foot" /> <span className="grad">{NAME}</span></span>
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
