import type { Metadata } from 'next';
import Link from 'next/link';
import AskSeveral from '@/components/AskSeveral';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import { NAME } from '@/brand';
import { dollars, firstWord, modelBoard, perMillion } from '@/lib/board';
import { board } from '@/lib/boardnow';
import { aPicture } from '@/lib/listings';
import { answerFrom, KEPT, modelPath, plain, serversOf } from '@/lib/models';
import { choices } from '@/lib/several';
import '../docs/docs.css';
import '../try/try.css';
import './models.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `Ask several AI models at once, privately, no account — ${NAME}`,
  description: 'One question, up to four open models, their answers side by side. Your browser seals it to each computer that answers, and this site pays. Or pick one model from the list.',
};

export default async function Models() {
  const b = await board(), now = modelBoard(b.rows.filter((r) => r.live)).filter((m) => plain(m.id));
  const away = b.checked ? KEPT.filter((id) => !now.some((m) => m.id === id)) : [];
  const { all, first } = choices(b.rows, (b.asks ?? []).filter(plain), b.last), several = first.length > 1;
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
        {several ? (
          <>
            <h1><span className="lead">One question.</span> {['', '', 'Two', 'Three', 'Four'][first.length]} models, side by side.</h1>
            <p className="d-lead">Each runs on a computer that listed itself on Solana. Your browser seals the question to every one of them, and this site pays for the answers. No account.</p>
            <AskSeveral all={all} first={first} />
          </>
        ) : (
          <>
            <h1><span className="lead">Pick a model.</span> Ask it without an account.</h1>
            <p className="d-lead">Each of these runs on a computer that listed itself on Solana. Your question is sealed in your browser to the one that answers, and this site pays for that one answer.</p>
          </>
        )}

        {several && <h2 className="mdl__or">Or pick one.</h2>}
        {b.checked ? (
          <ol className="mdl__list">
            {now.map((m) => {
              const cost = answerFrom(serversOf(b.rows, m.id));
              return (
                <li key={m.id}>
                  <Link href={modelPath(m.id)}>
                    <span className="mdl__name">{m.id}</span>
                    <span className="mdl__by">{m.nodes === 1 ? m.low.name : `${m.nodes} computers`}{m.fast && !m.picture && <>, first word in {firstWord(m.fast.ms)}</>}</span>
                    <span className="mdl__cost">{m.picture ? <><b className="num">{aPicture(m.low.output)}</b> a picture</> : m.low.output && cost !== null ? <><b className="num">{dollars(String(cost))}</b> for 300 words</> : <><b className="num">{perMillion(m.low.input)}</b> per million tokens in</>}</span>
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
