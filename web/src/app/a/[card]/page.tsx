import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import { NAME, TICKER } from '@/brand';
import { cardHolder, cardMoney, cardSignedLine, cardWhen, readCard } from '@/lib/card';
import '../../docs/docs.css';
import '../../network/network.css';
import '../../address/address.css';
import '../card.css';

export const dynamic = 'force-dynamic';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export async function generateMetadata({ params }: { params: Promise<{ card: string }> }): Promise<Metadata> {
  const { card: token } = await params;
  const r = readCard(token);
  if (!r) return { title: NAME, robots: { index: false } };
  return {
    title: `${r.card.q} — answered on ${NAME}`,
    description: `${r.card.model} on ${r.card.gpu}, paid ${cardMoney(r.card.paid)} USDC on Solana. ${r.card.a}`.slice(0, 200),
    robots: { index: false },
  };
}

export default async function AnswerCardPage({ params }: { params: Promise<{ card: string }> }) {
  const { card: token } = await params;
  const r = readCard(token);
  if (!r) notFound();
  const c = r.card;
  const holder = r.signed ? cardHolder(c.off, TICKER) : null;

  return (
    <div className="docs netp addr acard">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="acard" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Answer</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/network">Network</Link>
          <Link href="/try">Try it</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/try" className="d-nav__back">Ask your own</Link>
        <Elsewhere />
        <Link href="/docs#provide" className="pill d-nav__cta">Run a node</Link>
      </header>

      <main className="netp__main">
        <div className="netp__head">
          <p className="netp__live">
            <span className="cap"><i aria-hidden="true" /> Answered on {NAME}</span>
            <span className="num">{cardWhen(c.at)}</span>
          </p>
          {!r.signed ? <p className="acard__warn">{cardSignedLine(r)}</p> : null}
          <h1 className="acard__q">{c.q}</h1>
        </div>

        <article className="acard__a">
          <p>{c.a}</p>
        </article>

        <dl className="nt nt__stats addr__stats acard__stats">
          <div>
            <dt>Answered by</dt>
            <dd>{c.node ? <Link href={`/address/${c.node}`} className="addr__who">{c.gpu}</Link> : c.gpu}</dd>
          </div>
          <div><dt>Model</dt><dd className="num">{c.model}</dd></div>
          <div><dt>Paid on Solana</dt><dd className="num green">{cardMoney(c.paid)} USDC</dd></div>
          <div><dt>To the program</dt><dd className="num green">$0</dd></div>
          {holder ? <div><dt>{`$${TICKER}`}</dt><dd className="acard__holder">{holder}</dd></div> : null}
        </dl>

        {r.signed ? (
          <p className="addr__note acard__sig">
            {cardSignedLine(r)} <Link href={`/address/${c.payer}`}>What {short(c.payer)} paid for on Solana</Link>
            {c.ch ? <> · <a href={`https://solscan.io/account/${c.ch}`} target="_blank" rel="noopener noreferrer">the channel it paid through</a></> : null}
          </p>
        ) : null}

        <section className="addr__empty acard__cta">
          <h2><span className="lead">Ask the network yourself.</span> Every answer is paid to the GPU that gave it, on Solana, with nothing taken in between.</h2>
          <div className="cta">
            <Link href="/try" className="pill">Ask something</Link>
            <Link href="/docs" className="ghost">Run your own router</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
