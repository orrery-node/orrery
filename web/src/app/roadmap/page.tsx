import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import Road from '@/components/Road';
import { NAME } from '@/brand';
import { climb, legs } from '@/lib/road';
import '../docs/docs.css';
import '../try/try.css';
import './roadmap.css';

export const metadata: Metadata = {
  title: `Roadmap: where private AI on Solana goes — ${NAME}`,
  description: `What ${NAME} runs today, what the next release brings and what is built after that: your voice in the same sealed box, one private memory on all your devices, computers nobody can look into.`,
};

const MARKS = climb(), LAST = MARKS[MARKS.length - 1];
const date = (day: number) => new Date(Date.parse('2026-11-06T05:46:00Z') + day * 86_400_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** One line through every release so far, and on to what is not there yet. */
export default function Roadmap() {
  const one = MARKS.find((m) => m.version === '1.0.0');
  return (
    <div className="docs tryp roadp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="roadmap" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Roadmap</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/models">Models</Link>
          <Link href="/private">Private</Link>
          <Link href="/run">Run a node</Link>
          <Link href="/changelog">Changelog</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
      </header>

      <main className="roadp__main">
        <h1><span className="lead">The next AI</span> won&rsquo;t know who you are.</h1>
        <p className="d-lead">The biggest AI companies build machines that remember you. We build the other one: private AI on Solana, where the computer that answers can&rsquo;t see who asked. This is how far it got, and where it goes.</p>

        <Road marks={MARKS}>
          <section className="road__top" aria-label="Every release so far">
            <p className="road__count"><b>{MARKS.length}</b> releases in {Math.round(LAST.day) + 1} days</p>
            <div className="road__climb">
              <span style={{ left: 0 }}>{date(0)}</span>
              {one && <span style={{ left: `${(one.day / LAST.day) * 100}%` }}>{date(one.day)}, 1.0</span>}
              <span className="road__now">{date(LAST.day)}, {LAST.version}</span>
            </div>
          </section>
          {legs().map((leg) => (
            <section key={leg.id} className={`road__leg road__leg--${leg.id}`} aria-labelledby={`road-${leg.id}`}>
              <h2 id={`road-${leg.id}`}><span className="lead">{leg.lead}</span> {leg.title}</h2>
              {leg.stops.map((s) => (
                <div key={s.name} className="road__stop" data-live={leg.id === 'today' ? '1' : '0'}>
                  <i aria-hidden="true" />
                  <h3>{s.name}</h3>
                  <p>{s.is}</p>
                  {s.at && <Link href={s.at.href}>{s.at.say}</Link>}
                </div>
              ))}
            </section>
          ))}
        </Road>

        <section className="roadp__end" aria-label="What to do now">
          <h2><span className="lead">The road is public.</span> So is every step on it.</h2>
          <p>Each release says in plain words what changed, and nothing here has a date on it, because we would rather ship than guess. If you want one of these sooner, <a href="https://x.com/OrreryNode" rel="noopener noreferrer" target="_blank">tell us which</a>.</p>
          <p className="roadp__go">
            <Link href="/try" className="pill">Ask something private</Link>
            <Link href="/changelog">Read the changelog</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
