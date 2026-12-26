import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import { NAME } from '@/brand';
import { dollars, firstWord, modelBoard, perMillion } from '@/lib/board';
import { board } from '@/lib/boardnow';
import { answerFrom, KEPT, modelPath, plain, serversOf } from '@/lib/models';
import '../docs/docs.css';
import './models.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `Open models you can ask privately, no account — ${NAME}`,
  description: 'Every open model on the network with what an answer costs, how soon it starts and which computers serve it. Each one can be asked right on its page, without an account.',
};

export default async function Models() {
  const b = await board(), now = modelBoard(b.rows.filter((r) => r.live)).filter((m) => plain(m.id));
  const away = b.checked ? KEPT.filter((id) => !now.some((m) => m.id === id)) : [];
  return (
    <div className="docs mdl">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="models" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Models</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/network">Network</Link>
          <Link href="/prices">Prices</Link>
          <Link href="/integrations">Integrations</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Home</Link>
        <Elsewhere />
        <Link href="/run" className="pill d-nav__cta">Run a node</Link>
      </header>

      <main className="mdl__main mdl__main--wide">
        <h1><span className="lead">Pick a model.</span> Ask it without an account.</h1>
        <p className="d-lead">Each of these runs on a computer that listed itself on Solana. Your question is sealed in your browser to the one that answers, and this site pays for that one answer.</p>

        {b.checked ? (
          <ol className="mdl__list">
            {now.map((m) => {
              const cost = answerFrom(serversOf(b.rows, m.id));
              return (
                <li key={m.id}>
                  <Link href={modelPath(m.id)}>
                    <span className="mdl__name">{m.id}</span>
                    <span className="mdl__by">{m.nodes === 1 ? m.low.name : `${m.nodes} computers`}{m.fast && <>, first word in {firstWord(m.fast.ms)}</>}</span>
                    <span className="mdl__cost">{m.low.output && cost !== null ? <><b className="num">{dollars(String(cost))}</b> for 300 words</> : <><b className="num">{perMillion(m.low.input)}</b> per million tokens in</>}</span>
                  </Link>
                </li>
              );
            })}
            {away.map((id) => (
              <li key={id} className="is-off">
                <Link href={modelPath(id)}>
                  <span className="mdl__name">{id}</span>
                  <span className="mdl__by">nobody serves it right now</span>
                  <span className="mdl__cost">Yours could</span>
                </Link>
              </li>
            ))}
          </ol>
        ) : <p className="mdl__wait">Solana did not answer this page a moment ago. Load it again in a minute; the models are listed there either way.</p>}

        <section className="mdl__part">
          <h2><span className="lead">Yours isn&apos;t here?</span> List it, and it gets a page.</h2>
          <p className="d-lead">One command finds the models on your computer, sets prices you can change and lists them on Solana. The whole price of every answer goes to your wallet.</p>
          <div className="cta">
            <Link href="/run" className="pill">Run a node</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
