import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Filmed from '@/components/Filmed';
import IntegrationPicker from '@/components/IntegrationPicker';
import { NAME } from '@/brand';
import { LONGEST } from '@/lib/passon';
import '../docs/docs.css';
import './integrations.css';

export const metadata: Metadata = {
  title: `Private AI for Claude Code, Codex and OpenAI SDKs — ${NAME}`,
  description: 'Private AI in the tools you already use: the OpenAI SDKs, Claude Code, Codex, LangChain, Aider, Continue, Open WebUI. With no wallet, or paid from your own.',
};

const LIMITS = `orrerynode.com pays for the answers. You get five questions every ten minutes, each up to ${LONGEST.question / 1024} KB, and answers of up to ${LONGEST.answer.toLocaleString('en-US')} tokens.`;

export default function Integrations() {
  return (
    <div className="docs igp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="integrations" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Integrations</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/prices">Prices</Link>
          <Link href="/changelog">Changelog</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
        <Link href="/docs#install" className="pill d-nav__cta">Install</Link>
      </header>
      <main className="igp__main">
        <h1>
          <span className="lead">Keep your tools.</span> Change one line, and they ask privately.
        </h1>
        <p className="d-lead">
          Each request is sealed on your own computer, to the key of the computer that answers. That one is paid in USDC on Solana, answer by answer. <Link href="/no-account">No account and no API key</Link>.
        </p>
        <IntegrationPicker limits={LIMITS} takes={{ python: <Filmed key="python" of="python" />, javascript: <Filmed key="javascript" of="javascript" />, terminal: <Filmed key="terminal" of="terminal" /> }} />
        <p className="igp__more">For a whole team, <Link href="/docs#website">run the desk that pays</Link>. Your people type the same lines with your address in place of ours, and you see what it cost, never what they asked.</p>
      </main>
    </div>
  );
}
