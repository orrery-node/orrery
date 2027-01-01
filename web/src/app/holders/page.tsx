import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Holding from '@/components/Holding';
import { Arrow, CopyButton } from '@/components/parts';
import { BUY_URL, CA, NAME, TICKER } from '@/brand';
import { burnState } from '@/lib/burn';
import { TIERS } from '@/lib/holderday';
import { unitsOf } from '@/lib/holderpool';
import { holderNodes } from '@/lib/holdernodes';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './holders.css';

export const revalidate = 3600;

const TITLE = `Hold $${TICKER}, and private AI costs you less`;
const ABOUT = `Type how much $${TICKER} you hold and see what it gets you today: private AI questions every day, a lower price at every node that gives one, and half of what our desk is paid.`;

export const metadata: Metadata = {
  title: `What holding $${TICKER} gets you — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-holders.jpg', width: 1280, height: 670, alt: 'A hundred green squares for one percent of the supply. The first is marked 20, the tenth 50 and the last 100: private questions a day' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-holders.jpg'] },
};

/** What a holding of $OREY does today, for any amount. */
export default async function Holders() {
  const [{ supply }, nodes] = await Promise.all([burnState(), holderNodes()]);
  const daily = unitsOf(process.env.HOLDER_DAY_USD) > 0n;
  return (
    <div className="docs tryp scam hldp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="holders" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Holders</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/network">Network</Link>
          <Link href="/burn">Burn</Link>
          <Link href="/roadmap">Roadmap</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
      </header>

      <main className="tryp__main">
        <h1>
          <span className="lead">Hold ${TICKER},</span> and private AI costs you less.
        </h1>
        <p className="d-lead">Nothing to stake, nothing to lock up. This is what it does today, right in your own wallet.</p>

        {supply ? (
          <Holding supply={supply} steps={daily ? TIERS.map(({ bp, asks }) => ({ bp, asks })) : []} nodes={nodes} half={!!process.env.PAID_DESK} ticker={TICKER} />
        ) : (
          <p className="hold__none">Solana could not be read just now, so there is no supply to work a share out of. Try again in a few minutes.</p>
        )}

        <section className="scam__looks" aria-label="What else a holder gets">
          <h2><span className="lead">And when it gets busy,</span> holders go first.</h2>
          <dl>
            <div>
              <dt>The next free place</dt>
              <dd>When a node is answering all it can, the next place goes to whoever gets its largest holder discount. Some nodes keep a place that only holders use.</dd>
            </div>
            <div>
              <dt>Longer papers, longer answers</dt>
              <dd>A node can take a longer question from a holder than from anybody else, and give a longer answer.</dd>
            </div>
            <div>
              <dt>New models first</dt>
              <dd>A node can open a model to holders before it opens it to everybody.</dd>
            </div>
            <div>
              <dt>More questions for your computer</dt>
              <dd>Run a node from a wallet that holds ${TICKER}, and a question that could go to either of two equal nodes comes to yours.</dd>
            </div>
            <div>
              <dt>Tokens in a pool count</dt>
              <dd>What you have in a Meteora position of your own counts toward your share, next to what is in the wallet.</dd>
            </div>
          </dl>
          <p className="hldp__more"><Link href="/docs#holders">Every holder setting a node has</Link></p>
        </section>

        <section className="hldp__next" aria-label="What is next">
          <h2><span className="lead">2.0.0 is for whoever holds it.</span> What the network earns, shared with its holders, and ${TICKER} in more hands.</h2>
          <div className="cta">
            {BUY_URL ? <a href={BUY_URL} className="pill" rel="noopener noreferrer" target="_blank">Buy ${TICKER}</a> : null}
            <Link href="/roadmap" className="ghost">See the roadmap <Arrow /></Link>
          </div>
          {CA && (
            <div className="installbar hldp__ca">
              <code className="num"><span>CA</span> {CA}</code>
              <CopyButton text={CA} />
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
