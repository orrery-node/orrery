import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import TryBox from '@/components/TryBox';
import { CopyButton } from '@/components/parts';
import { NAME } from '@/brand';
import { dollars, firstWord, modelBoard, perMillion } from '@/lib/board';
import { board } from '@/lib/boardnow';
import { aPicture } from '@/lib/listings';
import { answerFrom, KEPT, linesFor, modelIn, modelPath, plain, serversOf } from '@/lib/models';
import '../../docs/docs.css';
import '../../try/try.css';
import '../models.css';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

/** The model of this address and who serves it, or null for one nobody serves and nobody has kept a page for. */
const about = cache(async (param: string) => {
  const id = modelIn(param);
  if (!id) return null;
  const b = await board(), servers = serversOf(b.rows, id);
  if (!servers.length && !KEPT.includes(id)) return null;
  const draws = servers.some((s) => s.terms.picture), talks = !draws && servers.some((s) => s.terms.output > 0);
  // While the site's own router is away, the box says so itself.
  return { id, b, servers, draws, talks, asks: talks && (b.asks === null || b.asks.includes(id)) };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await about((await params).id);
  if (!a) return { title: `No such model — ${NAME}`, robots: { index: false } };
  const title = a.asks ? `Ask ${a.id} privately, free, no account — ${NAME}` : `${a.id}, private, paid per answer on Solana — ${NAME}`;
  const description = a.asks
    ? `${a.id}, answered on somebody else’s computer without an account. Your question is sealed in your browser, and this site pays for the answer on Solana.`
    : `Who serves ${a.id} on ${NAME}, what each computer charges for it, and how soon it says its first word. Read from Solana.`;
  return { title: { absolute: title }, description, openGraph: { title, description }, twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title, description }, ...(KEPT.includes(a.id) ? {} : { robots: { index: false, follow: true } }) };
}

export default async function Model({ params }: Props) {
  const a = await about((await params).id);
  if (!a) notFound();
  const { id, b, servers, draws, talks, asks } = a, cost = answerFrom(servers), lines = linesFor(id);
  const others = modelBoard(b.rows.filter((r) => r.live)).map((m) => m.id).filter((x) => x !== id && plain(x));
  return (
    <div className="docs mdl">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="model" />
          <span className="grad">{NAME}</span>
        </Link>
        <Link href="/models" className="d-nav__here">Models</Link>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/network">Network</Link>
          <Link href="/prices">Prices</Link>
          <Link href="/integrations">Integrations</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/models" className="d-nav__back">Every model</Link>
        <Elsewhere />
        <Link href="/docs#install" className="pill d-nav__cta">Install</Link>
      </header>

      <main className="mdl__main">
        <h1><span className="lead">{id}.</span> {asks || !b.checked ? 'Ask it without an account.' : draws ? 'It draws.' : servers.length ? 'Ask it from your own router.' : 'Nobody serves it right now.'}</h1>
        {asks ? (
          <>
            <p className="d-lead">
              Your browser seals the question to a computer that serves it. That computer reads it and isn&apos;t told who asked. This site pays for the answer and can&apos;t read either one.
              {servers.some((s) => s.row.team) && ' When the node we run answers, it asks only model servers listed as storing neither the question nor the answer.'}
            </p>
            <TryBox first={id} />
          </>
        ) : !b.checked ? (
          <p className="mdl__wait">Solana did not answer this page a moment ago. Load it again in a minute.</p>
        ) : servers.length ? (
          <p className="d-lead">
            {draws ? <><Link href="/draw">Have it draw something</Link> here, free and sealed in your browser.</> : talks ? 'This site isn’t asking it for visitors right now.' : 'It turns text into vectors, so there is nothing to chat with.'} With <Link href="/docs#install">a router and a wallet of your own</Link>, any OpenAI client can call it by this name.
          </p>
        ) : (
          <p className="d-lead">The first computer that serves it is listed on this page, with its price and what it was paid.</p>
        )}

        {servers.length > 0 && (
          <section className="mdl__part">
            <h2><span className="lead">Who serves it.</span> {servers.length === 1 ? 'One computer' : `${servers.length} computers`} right now.</h2>
            <table className="mdl__table">
                <thead>
                  <tr>
                    <th scope="col">Computer</th>
                    {draws ? <th scope="col">A picture</th> : <><th scope="col">In, per million tokens</th>
                    <th scope="col">Out</th>
                    <th scope="col">Reads</th>
                    <th scope="col">First word</th></>}
                    <th scope="col">Paid so far</th>
                  </tr>
                </thead>
                <tbody>
                  {servers.map(({ row: r, terms: m }) => (
                    <tr key={r.address}>
                      <th scope="row"><Link href={`/address/${r.address}`}>{r.name}</Link>{r.team && <span>run by us</span>}</th>
                      {draws ? <td className="num" data-k="A picture">{aPicture(m.output)}</td> : <><td className="num" data-k="In, per million tokens">{perMillion(m.input)}</td>
                      <td className="num" data-k="Out">{m.output ? perMillion(m.output) : '—'}</td>
                      <td className="num" data-k="Reads">{m.context ? `${Math.round(m.context / 1024)}K tokens` : '—'}</td>
                      <td className="num" data-k="First word">{firstWord(r.firstWordMs)}</td></>}
                      <td className="num" data-k="Paid so far">{dollars(r.paidUnits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            <p className="mdl__note">
              {cost !== null && talks && <>An answer of 300 words costs about <b className="num">{dollars(String(cost))}</b> at the lowest price here, and all of it goes to that computer. </>}
              Prices are held to a hash on Solana. The name is the one each computer lists, and nobody approves a listing.
            </p>
          </section>
        )}

        {asks && (
          <section className="mdl__part">
            <h2><span className="lead">Use it in what you build.</span> Same seal, no key.</h2>
            <div className="mdl__line"><pre className="num">{lines.terminal}</pre><CopyButton text={lines.terminal} /></div>
            <div className="mdl__line"><pre className="num">{lines.python}</pre><CopyButton text={lines.python} /></div>
            <div className="cta">
              <Link href="/try#javascript" className="ghost">JavaScript</Link>
              <Link href="/integrations" className="ghost">Coding agents and chat apps</Link>
            </div>
          </section>
        )}

        <section className="mdl__part">
          <h2><span className="lead">Have the hardware?</span> Serve <span className="mdl__id">{id}</span> and be on this page.</h2>
          <p className="d-lead">One command finds the models on your computer and lists them on Solana. Your prices are yours to set, and the whole price of every answer goes to your wallet.</p>
          <div className="cta">
            <Link href="/run" className="pill">Run a node</Link>
          </div>
        </section>

        {others.length > 0 && (
          <nav className="mdl__others" aria-label="Other models">
            <h2>Other models</h2>
            <ul>{others.map((x) => <li key={x}><Link href={modelPath(x)}>{x}</Link></li>)}</ul>
          </nav>
        )}
      </main>
    </div>
  );
}
