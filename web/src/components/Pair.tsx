import type { Metadata } from 'next';
import Link from 'next/link';
import Elsewhere from '@/components/Elsewhere';
import { Mark } from '@/components/Mark';
import { Arrow, CopyButton, NavGround } from '@/components/parts';
import { NAME, NPM_URL, REPO_URL, TICKER, X_URL } from '@/brand';
import { ASK_LINE, FREE_ROUTER } from '@/lib/askline';
import { OTHERS, PROOF, PROOF_READ, READ, ROWS } from '@/lib/compare';
import { HERE, PAIRS, PAIRS_READ, nameOf } from '@/lib/pairs';

const bySlug = (slug: string) => PAIRS.find((p) => p.slug === slug)!;

export const pairMeta = (slug: string): Metadata => {
  const p = bySlug(slug), title = `${NAME} vs ${nameOf(p)}: private AI inference compared`;
  return {
    title: { absolute: title },
    description: p.about,
    openGraph: { title, description: p.about, images: [{ url: '/og-compare.jpg', width: 1280, height: 670, alt: `A table of five projects for private AI inference, with ${NAME} filled in green` }] },
    twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', images: ['/og-compare.jpg'] },
  };
};

const out = { target: '_blank', rel: 'noopener noreferrer' } as const;

export default function Pair({ slug }: { slug: string }) {
  const p = bySlug(slug), name = nameOf(p);
  return (
    <div className="onc cmp">
      <NavGround />
      <header className="nav">
        <Link href="/" className="nav__brand" aria-label={`${NAME} home`}>
          <Mark id="pair" />
          <span className="grad">{NAME}</span>
        </Link>
        <nav className="nav__links" aria-label="Pages">
          <Link href="/run">Run a node</Link>
          <Link href="/onchain">On-chain</Link>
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
        <section className="cmp__top">
          <h1><span className="lead">{NAME} and {name}.</span> {p.head}</h1>
          <p>{p.about}</p>
        </section>

        <section className="cmp__stage" aria-label="The comparison">
          <table className="cmp__table cmp__table--two">
            <thead>
              <tr>
                <td />
                <th scope="col" className="cmp__us">{NAME}<span>${TICKER}, on Solana</span></th>
                <th scope="col">{name}<span>{OTHERS[p.n].on}</span></th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r, i) => (
                <tr key={r.asks}>
                  <th scope="row">{r.asks}</th>
                  <td className="cmp__us" data-k={NAME}>{i === 0 && <b>0%</b>}<span>{r.ours}</span></td>
                  <td data-k={name}><a href={r.theirs[p.n].from} {...out}>{r.theirs[p.n].says}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="onc__part">
          <h2><span className="lead">Which one to take</span> depends on what you’re after.</h2>
          <div className="cmp__take">
            <div>
              <h3>{NAME} for</h3>
              <ul>{p.ours.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
            <div>
              <h3>{name} for</h3>
              <ul>{p.theirs.map((t) => <li key={t.says}><a href={t.from} {...out}>{t.says}</a></li>)}</ul>
            </div>
          </div>
          <p className="cmp__read">Read in {name}’s own documentation, the table on {READ} and this list on {PAIRS_READ}. “{PROOF}” is from {PROOF_READ}. Something out of date? <a href={X_URL ?? REPO_URL ?? NPM_URL} {...out}>Tell us</a> and we read it again.</p>
        </section>

        <section className="onc__part">
          <h2><span className="lead">Already calling {name}?</span> Change the address.</h2>
          <dl className="cmp__ends">
            <div>
              <dt>Leave this running</dt>
              <dd>
                <p>A router on your own computer. It speaks the OpenAI and Anthropic APIs and seals each request before it leaves.</p>
                <div className="cmp__code"><pre className="num">{FREE_ROUTER}</pre><CopyButton text={FREE_ROUTER} /></div>
              </dd>
            </div>
            <div>
              <dt>In your program</dt>
              <dd>
                <p>The rest of it stays, the model name included: with <code>auto</code>, whichever open model is up answers.</p>
                <div className="cmp__code">
                  <pre className="num cmp__swap"><del>{p.calls.says}</del>{'\n'}<ins>{HERE}</ins></pre>
                  <CopyButton text={HERE} />
                </div>
              </dd>
            </div>
            <div>
              <dt>Who pays</dt>
              <dd>
                <p>orrerynode.com does, for a few short questions at a time. Long requests and coding agents run <Link href="/docs">from a wallet of your own</Link>. The computer that answers reads the question. While a site pays, it isn’t told who asked.</p>
              </dd>
            </div>
            <div>
              <dt>Or just once</dt>
              <dd>
                <div className="cmp__code cmp__code--first"><pre className="num">{ASK_LINE}</pre><CopyButton text={ASK_LINE} /></div>
              </dd>
            </div>
          </dl>
        </section>

        <section className="onc__close">
          <h2><span className="lead">Ask {NAME} itself.</span> It has this table in front of it, and what {name} is better at.</h2>
          <div className="cta cta--center">
            <Link href={`/try#q=${encodeURIComponent(`How does ${NAME} compare with ${name}?`)}`} className="pill">How do the two compare?</Link>
            <Link href="/compare" className="ghost">All five in one table <Arrow /></Link>
          </div>
          <p className="cmp__others">{NAME} next to {PAIRS.filter((o) => o.slug !== slug).map((o, i, all) => <span key={o.slug}>{i > 0 && (i === all.length - 1 ? ' and ' : ', ')}<Link href={`/compare/${o.slug}`}>{nameOf(o)}</Link></span>)}</p>
        </section>
      </main>

      <footer className="foot">
        <span className="foot__brand"><Mark id="pair-foot" /> <span className="grad">{NAME}</span></span>
        <nav aria-label="Elsewhere">
          <Link href="/docs">Docs</Link>
          <a href={NPM_URL} {...out}>npm</a>
          {REPO_URL && <a href={REPO_URL}>GitHub</a>}
          {X_URL && <a href={X_URL} {...out}>X</a>}
        </nav>
        <span className="foot__note">Settles on Solana</span>
      </footer>
    </div>
  );
}
