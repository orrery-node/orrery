import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import NewList from '@/components/NewList';
import WalletLookup from '@/components/WalletLookup';
import { CopyButton } from '@/components/parts';
import { NAME, TICKER } from '@/brand';
import { usd } from '@/lib/rehearsal';
import { enclaveNote } from '@/lib/private-claims';
import { genesis } from '@/lib/genesis';
import { modelPath, plain } from '@/lib/models';
import { faceWords, shareNode } from '@/lib/node-face';
import { standing, type Standing } from '@/lib/standing';
import { validAddress, wallet, type WalletChannel } from '@/lib/wallet';
import '../../docs/docs.css';
import '../../network/network.css';
import '../address.css';

export const dynamic = 'force-dynamic';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const day = (s: number) => (s ? new Date(s * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—');
const when = (s: number) => (s ? `${new Date(s * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })} UTC` : '—');
const sum = (xs: string[]) => xs.reduce((a, b) => a + BigInt(b), 0n);
const solscan = (a: string) => `https://solscan.io/account/${a}`;
const money = (u: bigint) => {
  const s = usd(u);
  const [w, f] = s.split('.');
  const t = f.replace(/0+$/, '');
  return `$${w}.${t.length < 2 ? t.padEnd(2, '0') : t}`;
};

export async function generateMetadata({ params }: { params: Promise<{ wallet: string }> }): Promise<Metadata> {
  const { wallet: w } = await params;
  const node = validAddress(w) ? (await wallet(w)) : null;
  if (node?.isNode && node.nodes[0]) {
    const { title, description } = faceWords(node.nodes[0]);
    const card = { title, description };
    return { title, description, openGraph: { ...card, type: 'website', url: `/address/${w}`, siteName: NAME }, twitter: { ...card, card: 'summary_large_image', site: '@OrreryNode' } };
  }
  return { title: `${short(w)} — ${NAME}`, description: `What ${w} did on ${NAME}, read from the program on Solana: channels it opened, what providers redeemed, and any node it runs.` };
}

function status(c: WalletChannel) {
  if (!c.closingAt) return 'open';
  return c.closingAt * 1000 > Date.now() ? `closing ${when(c.closingAt)}` : 'can close';
}

function ChannelTable({ rows, who }: { rows: WalletChannel[]; who: 'provider' | 'payer' }) {
  return (
    <div className="nt__scroll">
      <table className="nt__table addr__table">
        <thead>
          <tr>
            <th>{who === 'provider' ? 'Paid to' : 'Opened by'}</th>
            <th className="nt__hide-s">Channel</th>
            <th className="r">Deposit</th>
            <th className="r">Redeemed<span className="nt__hide-s"> by the node</span></th>
            <th className="r nt__hide-s">Opened</th>
            <th className="nt__hide-s">State</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.address}>
              <td>
                {who === 'provider' ? (
                  <Link href={`/address/${c.provider}`} className="addr__who">{c.providerName ?? short(c.provider)}</Link>
                ) : (
                  <Link href={`/address/${c.payer}`} className="addr__who num">{short(c.payer)}</Link>
                )}
              </td>
              <td className="num nt__hide-s"><a href={solscan(c.address)} target="_blank" rel="noopener noreferrer" className="addr__link">{short(c.address)}</a></td>
              <td className="r num">{money(BigInt(c.deposit))}</td>
              <td className="r num green">{money(BigInt(c.redeemed))}</td>
              <td className="r nt__hide-s addr__dim">{when(c.openedAt)}</td>
              <td className="nt__hide-s addr__dim">{status(c)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const JOIN = 'npx -y orrery-node join';

/** For whoever runs the node, often from a phone: is it on, is it in the Genesis pool, and what to do when it is not. */
function Now({ s, address }: { s: Standing; address: string }) {
  const at = s.checkedAt ? ` at ${new Date(s.checkedAt).toISOString().slice(11, 16)} UTC` : '';
  const watch = `https://orrerynode.com/api/node/${address}`, turned = s.turned, since = turned && when(turned.since / 1000);
  return (
    <section className="addr__now" aria-label="Right now">
      <div className="addr__state">
        <h2><i className={s.state === 'on' && !turned?.all ? 'is-on' : undefined} aria-hidden="true" />{turned?.all ? 'On, and its model is not answering' : s.state === 'on' ? 'On the network' : s.state === 'off' ? 'Off right now' : 'Taken off the network'}</h2>
        {s.state === 'on' && !turned?.all && <p>It answered the last check{at}. Every node is checked {s.often ? 'twice a minute' : 'once an hour'}.</p>}
        {turned && (turned.down
          ? <p>The node is there, and since {since} it says that the model server behind it does not answer. So this site sends nobody to it until it does, and looks twice a minute.</p>
          : turned.all
          ? <p>The node takes a question, and since {since} the model server behind it has turned every one away. So this site sends nobody to it, and asks again by itself, an hour apart at most, until it answers one.</p>
          : <p>Its model server has turned questions with {turned.models.join(', ')} away since {since}. Until it answers one, this site offers only its other models.</p>)}
        {turned && <p className="addr__small">Is it yours? Ask the model server something on the computer it runs on. One that is still loading its model, has run out of memory or has gone to sleep looks like this from here.</p>}
        {s.state === 'off' && <p>It did not answer the last check{at}{s.offSince ? `, nor any since ${when(s.offSince / 1000)}` : ''}. Is it yours? Type this on the computer it runs on, and the same node comes back:</p>}
        {s.state === 'closed' && <p>Its operator closed the listing, so no router asks it. This line on the same computer brings it back:</p>}
        {s.state !== 'on' && (
          <div className="addr__cmd">
            <code className="num"><span>$</span> {JOIN}</code>
            <CopyButton text={JOIN} />
          </div>
        )}
        {s.state === 'off' && <p className="addr__small">Add <code>--always-on</code> and it starts again by itself after a restart. The next check is within the hour.</p>}
      </div>
      {s.pool && (
        <div className="addr__pool">
          <h2>{s.pool.in ? 'In the Genesis pool' : 'Not in the Genesis pool yet'}</h2>
          {s.pool.each !== null && <p className="addr__each num">{Math.floor(s.pool.each).toLocaleString('en-US')} <span>${TICKER}</span></p>}
          <p>
            {s.pool.in
              ? `Its share if the week ended now. It is paid to a node that still answers on ${when(s.pool.until / 1000)}, so keep it on.`
              : `The share it would get as things stand. It is ${s.pool.text}, and it has to answer on ${when(s.pool.until / 1000)}.`}
          </p>
          {!s.pool.in && s.state === 'on' && <p><Link href="/run#asknow">Have the demo ask it now</Link></p>}
        </div>
      )}
      {s.state !== 'closed' && (
        <p className="addr__watch">
          <span>Want to hear when it goes off? Give this address to any uptime monitor. It answers 200 while the node is on, and 503 while it is off or its model is not answering.</span>
          <code className="num">{watch.replace('https://', '').replace(address, short(address))}</code>
          <CopyButton text={watch} />
        </p>
      )}
    </section>
  );
}

export default async function Address({ params }: { params: Promise<{ wallet: string }> }) {
  const { wallet: raw } = await params;
  const address = validAddress(raw);
  if (!address) notFound();
  const w = await wallet(address);
  const deposited = sum(w.channels.map((c) => c.deposit));
  const redeemed = sum(w.channels.map((c) => c.redeemed));
  const open = w.channels.filter((c) => !c.closingAt).length;
  const nothing = w.checked && !w.channels.length && !w.nodes.length;
  const g = w.isNode ? await genesis() : null;
  const now = g?.checked ? standing(g.rows, address, g.pool.tokens, Date.now(), g.away.get(address)) : null;

  return (
    <div className="docs netp addr">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="addr" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">{w.isNode ? 'Node' : 'Wallet'}</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/network">Network</Link>
          <Link href="/try">Try it</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
        <Link href="/run" className="pill d-nav__cta">Run a node</Link>
      </header>

      <main className="netp__main">
        <div className="netp__head">
          <p className="netp__live">
            <span className="cap"><i aria-hidden="true" /> Read from Solana mainnet</span>
            <span className="num">{w.checked ? `at ${new Date(w.at).toISOString().slice(11, 16)} UTC, again thirty minutes later` : 'the chain could not be read just now'}</span>
          </p>
          <h1 className="addr__h1">
            <span className="lead">{w.isNode ? `${w.nodes[0]?.name ?? 'A node'}.` : 'A wallet on Orrery.'}</span> <span className="num addr__addr">{short(address)}</span>
          </h1>
          <div className="addr__full">
            <code className="num">{address}</code>
            <CopyButton text={address} />
            <a href={solscan(address)} target="_blank" rel="noopener noreferrer" className="ghost">Solscan</a>
            {w.isNode && w.nodes[0]?.active && <a href={shareNode(w.nodes[0])} target="_blank" rel="noopener noreferrer" className="ghost">Share this node</a>}
          </div>
        </div>

        {w.isNode && w.nodes[0]?.active && <NewList node={address} />}

        {now && <Now s={now} address={address} />}

        {!w.isNode ? (
          <dl className="nt nt__stats addr__stats">
            <div><dt>SOL</dt><dd className="num">{w.sol !== null ? w.sol.toFixed(4) : '—'}</dd></div>
            <div><dt>USDC</dt><dd className="num">{w.usdc !== null ? `$${usd(BigInt(w.usdc), 2)}` : '—'}</dd></div>
            <div><dt>Channels on chain</dt><dd className="num">{w.channels.length}</dd></div>
            <div><dt>Open now</dt><dd className="num">{open}</dd></div>
            <div><dt>Deposited</dt><dd className="num">{money(deposited)}</dd></div>
            <div><dt>Paid out to nodes</dt><dd className="num green">{money(redeemed)}</dd></div>
          </dl>
        ) : null}

        {w.channels.length ? (
          <section className="nt addr__sec">
            <div className="nt__bar"><div className="nt__title"><span className="nt__dot" aria-hidden="true" />As a router: channels it opened</div></div>
            <ChannelTable rows={w.channels} who="provider" />
            <p className="addr__note">Redeemed is what a node has claimed on chain so far. A router signs a running total after every answer; the node redeems it when it likes, so the latest answers can still be waiting. A closed channel leaves the chain, and its payout stays in the node&apos;s total.</p>
          </section>
        ) : null}

        {w.nodes.map((n) => (
          <section key={n.address} className="nt addr__sec">
            <div className="nt__bar">
              <div className="nt__title">
                <span className="nt__dot" aria-hidden="true" />
                {w.isNode ? 'Node account' : 'As a node'}: {n.name ?? short(n.address)}
                {n.enclave ? <span className="nt__tag">enclave</span> : null}
                {!n.active ? <span className="nt__tag">inactive</span> : null}
              </div>
              <a href={solscan(n.address)} target="_blank" rel="noopener noreferrer" className="addr__link num">{short(n.address)}</a>
            </div>
            <dl className="nt__stats addr__nodestats">
              <div><dt>Earned, all time</dt><dd className="num green">{money(BigInt(n.settled))}</dd></div>
              <div><dt>Redeems</dt><dd className="num">{n.redeems}</dd></div>
              <div><dt>Channels opened to it</dt><dd className="num">{n.channels}</dd></div>
              <div><dt>Listed</dt><dd className="num">{day(n.registeredAt)}</dd></div>
              <div><dt>Place on the list</dt><dd className="num">{n.place} of {n.listed}</dd></div>
              <div><dt>Last redeem</dt><dd className="num">{n.lastSettledAt ? when(n.lastSettledAt) : '—'}</dd></div>
            </dl>
            {n.models.length ? (
              <p className="addr__models">
                <span>Serves</span>
                {n.models.map((m) => (plain(m) ? <Link key={m} href={modelPath(m)} className="nt__chip">{m}</Link> : <span key={m} className="nt__chip">{m}</span>))}
              </p>
            ) : null}
            <p className="addr__private"><Link href="/private">Private inference</Link>. {enclaveNote({ teeKind: n.teeKind, image: n.image, expiresAt: n.enclaveUntil, models: n.models })}</p>
            {n.routers.length ? <ChannelTable rows={n.routers} who="payer" /> : <p className="addr__note">No open channels to this node right now.</p>}
          </section>
        ))}

        {nothing ? (
          <section className="addr__empty">
            <h2><span className="lead">Nothing here yet.</span> This address hasn&apos;t opened a channel or listed a node.</h2>
            <div className="cta">
              <Link href="/try" className="pill">Ask the network something</Link>
              <Link href="/run" className="ghost">Run a node</Link>
            </div>
          </section>
        ) : null}

        <section className="addr__look">
          <p>Look up another address</p>
          <WalletLookup />
        </section>
      </main>
    </div>
  );
}
