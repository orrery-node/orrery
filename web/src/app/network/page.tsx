import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import NetworkBoard from '@/components/NetworkBoard';
import WalletLookup from '@/components/WalletLookup';
import { CopyButton } from '@/components/parts';
import { NAME, PROGRAM_ID } from '@/brand';
import { board } from '@/lib/boardnow';
import '../docs/docs.css';
import './network.css';
import '../address/address.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `The private AI network, live — ${NAME}`,
  description: `Every node on ${NAME}, live from Solana: the models it serves, its prices, what it was paid and how soon it says its first word. Nobody approves a node, and nobody keeps this list but the chain.`,
};

const INIT = 'npx -y orrery-node join';

export default async function Network() {
  const b = await board();
  return (
    <div className="docs netp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="network" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Network</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/prices">Prices</Link>
          <Link href="/changelog">Changelog</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Home</Link>
        <Elsewhere />
        <Link href="/run" className="pill d-nav__cta">Run a node</Link>
      </header>

      <main className="netp__main">
        <div className="netp__head">
          <h1>
            <span className="lead">The network, live.</span> Every computer that sells private answers, and what it was paid.
          </h1>
          <p className="d-lead">
            Each node&apos;s price list is held to a hash in its account on Solana, and every payout goes through the same account, so nobody keeps this board but the chain. A question never lands there: it travels sealed to one node&apos;s key, and only the money is public.
          </p>
          <p className="netp__live">
            <span className="netp__from"><i aria-hidden="true" /> Read from Solana mainnet</span>
            <span className="num">
              {b.checked ? `at ${b.at.slice(11, 16)} UTC, again every hour` : 'the chain could not be read just now'} · program{' '}
              <a href={`https://solscan.io/account/${PROGRAM_ID}`} target="_blank" rel="noopener noreferrer">{PROGRAM_ID.slice(0, 4)}…{PROGRAM_ID.slice(-4)}</a>
            </span>
          </p>
          <div className="netp__look">
            <WalletLookup />
            <p>Any wallet or node: what it paid, what it was paid, and through which channels.</p>
          </div>
        </div>

        {b.checked ? <NetworkBoard rows={b.rows} landed={b.landed} at={b.now} /> : <p className="netp__wait">Solana did not answer this page a moment ago. Load it again in a minute; the nodes are listed there either way.</p>}

        <section className="netp__own">
          <h2>
            <span className="lead">Your row goes here.</span> List a GPU, a Mac or a rack in one command.
          </h2>
          <div className="installbar">
            <code className="num">
              <span>$</span> {INIT}
            </code>
            <CopyButton text={INIT} />
          </div>
          <p className="d-lead">
            It finds the models on your vLLM, SGLang or Ollama server, writes prices you can change, finds a way in and lists the node on Solana. No port to open, no domain. Routers pay you per answer, straight to your wallet, with nothing taken out.
          </p>
          <div className="cta">
            <Link href="/run" className="pill">Run a node</Link>
            <Link href="/try" className="ghost">Ask the network something</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
