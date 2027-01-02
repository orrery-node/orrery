import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import { CA, NAME, PROGRAM_ID, TICKER } from '@/brand';
import { burnState } from '@/lib/burn';
import '../docs/docs.css';
import '../prices/prices.css';
import './burn.css';

export const revalidate = 3600;

const TITLE = '9,662,852 $OREY are gone';
const ABOUT = `Our dev wallet burned all 9,662,852 $${TICKER} it held, 98 seconds after launch. Any node can burn more with a share of what it earns, and routers check it on Solana.`;

export const metadata: Metadata = {
  title: `The $${TICKER} that is gone, and how a node burns more — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-burn.jpg', width: 1280, height: 670, alt: 'A sheet with the 9,662,852 $OREY of our dev wallet on it, burning on a brass stand' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-burn.jpg'] },
};

/** The one burn that isn't a node's: everything the dev wallet held, in one transaction on 6 November 2026. */
const FIRST = { at: '2026-11-06 12:52', burned: 9_662_852.858663, burnTx: '422enoX2FsA8q85WL5vM81yYHpeYRrTKsWeHG31Skfjgmd8fDDUZNS7u14vXq4Z6wR3JtDVf87sWT8egLGmRR5eH' };

const STEPS = [
  ['A node pledges', 'A share of every USDC it redeems, written in the price list whose hash sits in its account on Solana.'],
  ['It gets paid', 'Routers pay it per answer. When it redeems, the pledge comes due on exactly that amount.'],
  [`It buys ${TICKER} and burns it`, 'Its own software buys on the market with the pledged share and burns what it bought. Nobody presses a button.'],
  ['Routers check, then prefer it', 'Each router reads the buy and the burn from chain itself. Nodes that keep their pledge rank higher and serve the :burn route.'],
];

const n = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-4)}`;
const tx = (s: string) => `https://solscan.io/tx/${s}`;

export default async function Burn() {
  const b = await burnState();
  return (
    <div className="docs pcp brn">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="burn" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Burn</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/network">Network</Link>
          <Link href="/try">Try it</Link>
          <Link href="/private">Private</Link>
          <Link href="/prices">Prices</Link>
          <Link href="/changelog">Changelog</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
        <Link href="/docs#install" className="pill d-nav__cta">Install</Link>
      </header>
      <main className="pcp__main">
        <p className="pcp__live">
          <span className="cap"><i aria-hidden="true" /> Read from Solana mainnet</span>
          <span className="num">
            {b.checked ? `at ${b.at.slice(11, 16)} UTC, again every hour` : 'the chain could not be read just now'} · program{' '}
            <a href={`https://solscan.io/account/${PROGRAM_ID}`} target="_blank" rel="noopener noreferrer">{PROGRAM_ID.slice(0, 4)}…{PROGRAM_ID.slice(-4)}</a>
          </span>
        </p>
        <h1>
          <span className="lead">{n(Math.floor(FIRST.burned))} ${TICKER} are gone.</span> A node can burn more with what it earns.
        </h1>
        <p className="d-lead">
          That was everything our dev wallet held, burned in <a href={tx(FIRST.burnTx)} target="_blank" rel="noopener noreferrer">one transaction</a> 98 seconds after launch. From here on it’s up to the nodes: each one may pledge a share of what it earns, and routers read every burn from Solana before they believe it.
        </p>

        {b.checked && !b.pledgers.length && (
          <p className="brn__stage"><b>Where this stands.</b> The software is out and any node can pledge today. None on mainnet has so far, and that includes ours: half of what our desk is paid is <Link href="/holders">set aside for holders</Link> in USDC instead.</p>
        )}

        <dl className="brn__stats">
          <div><dt>{TICKER} supply now</dt><dd className="num">{b.supply === null ? '—' : n(b.supply)}</dd></div>
          <div><dt>Burned by our dev wallet</dt><dd className="num">{n(Math.floor(FIRST.burned))}</dd></div>
          <div><dt>Burned by nodes</dt><dd className="num">{b.checked ? n(b.burned, b.burned ? 2 : 0) : '—'}</dd></div>
          <div><dt>Nodes pledging</dt><dd className="num">{b.checked ? b.pledgers.length : '—'}</dd></div>
        </dl>

        <h2 className="brn__h2">How a node burns</h2>
        <ol className="brn__steps">
          {STEPS.map(([t, d], i) => (
            <li key={t}><span className="num">{i + 1}</span><div><h3>{t}</h3><p>{d}</p></div></li>
          ))}
        </ol>

        <h2 className="brn__h2">Burn from your own computer</h2>
        <dl className="brn__own">
          <div>
            <dt>A node</dt>
            <dd><code>{'"burn": { "share": 2000 }'}</code><p>In provider.json: 20% of what the node redeems. Your wallet signs the new price list once. <code>orrery provider burn</code> says what is due.</p></dd>
          </div>
          <div>
            <dt>A page that sells answers</dt>
            <dd><code>orrery desk --charge 0.02 --burn 50</code><p>Half of every payment. It buys once ten cents have come together, and your page lists each buy and each burn.</p></dd>
          </div>
        </dl>

        <h2 className="brn__h2">Nodes that pledged</h2>
        {b.pledgers.length ? (
        <div className="brn__wrap">
          <table>
            <thead><tr><th>node</th><th>pledge</th><th>redeemed</th><th>spent on burns</th><th>burned</th><th>pledge kept</th></tr></thead>
            <tbody>
              {b.pledgers.map((p) => (
                <tr key={p.address}>
                  <td><Link href={`/address/${p.address}`}>{p.name}</Link></td>
                  <td className="num">{p.share / 100}%</td>
                  <td className="num">${n(p.redeemed, 6)}</td>
                  <td className="num">${n(p.spent, 6)}</td>
                  <td className="num">{n(p.burned, 2)}</td>
                  <td className="num">{Math.round(p.kept * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        ) : <p className="brn__empty">{b.checked ? 'No node on mainnet has pledged yet. This page looks again every hour.' : 'The chain could not be read just now. This page tries again within the hour.'}</p>}

        <h2 className="brn__h2">Burns</h2>
        <div className="brn__wrap">
          <table>
            <thead><tr><th>when (UTC)</th><th>who</th><th>USDC spent</th><th>{TICKER} burned</th><th>buy</th><th>burn</th></tr></thead>
            <tbody>
              {b.rows.map((r) => (
                <tr key={r.burnTx}>
                  <td className="num">{r.at ? new Date(r.at).toISOString().slice(0, 16).replace('T', ' ') : '—'}</td>
                  <td>{r.node}</td>
                  <td className="num">${n(r.usdc, 6)}</td>
                  <td className="num">{n(r.burned, 2)}</td>
                  <td className="num"><a href={tx(r.swapTx)} target="_blank" rel="noopener noreferrer">{short(r.swapTx)}</a></td>
                  <td className="num"><a href={tx(r.burnTx)} target="_blank" rel="noopener noreferrer">{short(r.burnTx)}</a></td>
                </tr>
              ))}
              <tr>
                <td className="num">{FIRST.at}</td>
                <td>Our dev wallet</td>
                <td>—</td>
                <td className="num">{n(FIRST.burned, 2)}</td>
                <td>at launch</td>
                <td className="num"><a href={tx(FIRST.burnTx)} target="_blank" rel="noopener noreferrer">{short(FIRST.burnTx)}</a></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="brn__note">A node’s burn is listed once this page has read both transactions on Solana: its wallet bought, and its wallet burned. Anybody can burn their own {TICKER} too. Those aren’t listed here, but the supply above counts them.</p>

        <p className="brn__foot">
          Holder prices are set by a wallet’s share of {TICKER}’s supply, read from chain, so every burn moves every holder toward the next tier. Token: <a href={`https://solscan.io/token/${CA}`} target="_blank" rel="noopener noreferrer" className="num">{CA ? short(CA) : ''}</a>. Ask only burning nodes by adding <code>:burn</code> to a model name.
        </p>
      </main>
    </div>
  );
}
