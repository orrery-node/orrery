import type { Metadata } from 'next';
import Link from 'next/link';
import Elsewhere from '@/components/Elsewhere';
import Filmed from '@/components/Filmed';
import { Mark } from '@/components/Mark';
import { Arrow, CopyButton, NavGround } from '@/components/parts';
import { NAME, NPM_URL, REPO_URL, X_URL } from '@/brand';
import { USES, USES_USD } from '@/lib/uses';
import './uses.css';

const ABOUT = 'Five real runs of a private AI, recorded: a lease, a crash log, a database, a pull request and a letter. The command for each, what it answered and what the answer cost.';

const TITLE = 'Five things you wouldn’t paste into a chatbot';
export const metadata: Metadata = {
  title: `What to ask a private AI: a lease, a log, a database — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-uses.jpg', width: 1280, height: 670, alt: 'A receipt for five private AI answers, $0.005111 in all' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-uses.jpg'] },
};

/** Text with `code` in it. */
const Said = ({ text }: { text: string }) => <>{text.split('`').map((t, i) => (i % 2 ? <code key={i}>{t}</code> : t))}</>;

export default function Uses() {
  return (
    <div className="uses">
      <NavGround />
      <header className="nav">
        <Link href="/" className="nav__brand" aria-label={`${NAME} home`}>
          <Mark id="uses" />
          <span className="grad">{NAME}</span>
        </Link>
        <nav className="nav__links" aria-label="Pages">
          <Link href="/integrations">Integrations</Link>
          <Link href="/agents">Agents</Link>
          <Link href="/private">Private</Link>
          <Link href="/run">Run a node</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Elsewhere />
        <div className="nav__cta">
          <Link href="/try" className="pill">Try it</Link>
        </div>
      </header>

      <main>
        <section className="uses__top">
          <h1><span className="lead">Five things you wouldn’t paste into a chatbot.</span> Half a cent for all of them.</h1>
          <p>The files are made up. The runs are real, at the speed they had. Each was sealed on the computer it started on, a Mac we don’t run opened it and answered, and this site paid without being able to read a word: <span className="num">${USES_USD}</span> in all.</p>
        </section>

        {USES.map((u) => (
          <section className="uses__one" id={u.id} key={u.id}>
            <div className="uses__text">
              <h2><span className="lead">{u.lead}</span> {u.rest}</h2>
              <p><Said text={u.said} /></p>
              <p className="uses__usd"><b className="num">${u.usd}</b> for the answer</p>
            </div>
            <div className="uses__run">
              <Filmed of={u.take} />
              <h3>With yours</h3>
              <div className="uses__line"><pre className="num">{u.line}</pre><CopyButton text={u.line} /></div>
              {(u.note || u.more) && <p className="uses__note">{u.note}{u.more && <Link href={u.more.to}>{u.more.says}</Link>}</p>}
            </div>
          </section>
        ))}

        <section className="uses__who">
          <h2><span className="lead">One computer reads it.</span> It isn’t told whose it is.</h2>
          <div>
            <p>What you send is sealed to the key of the node that answers. That node opens it and reads all of it. It gets no name, no account and no address of yours. This site passes the sealed box on, pays, and has nothing that opens it.</p>
            <p>So the one thing worth taking out is a name written in the file itself. The answer rarely needs it. Up to 16 KB goes at once, question included, which is a contract of about 2,500 words.</p>
          </div>
        </section>

        <section className="uses__close">
          <h2><span className="lead">Got a file open right now?</span> Ask about it in your browser.</h2>
          <p>A <Link href="/contract">contract to sign</Link> and an <Link href="/scam">email you doubt</Link> have a page each, and so do <Link href="/statement">a bank statement</Link>, <Link href="/blood-test">a blood test</Link>, <Link href="/hospital-bill">a hospital bill</Link>, <Link href="/resume">your résumé</Link> and <Link href="/chat">your group chat</Link>: your browser reads those by itself first, before anything is sent. <Link href="/invoices">A stack of invoices</Link> becomes one table, and <Link href="/folder">a whole folder</Link> takes one question about all of it. <Link href="/translate">A letter in a language you can&apos;t read</Link> comes back beside its translation. Already asked another AI? <Link href="/check">Hold its answer against the file</Link>, or <Link href="/history">bring everything you told it</Link>. Pasted a key into one? <Link href="/secrets">See what it opens</Link>. Want a picture and not words? <Link href="/draw">Have one drawn</Link>. Want to watch where a question goes? <Link href="/dark">Ask in the dark</Link>.</p>
          <div className="cta cta--center">
            <Link href="/try" className="pill">Ask with a file</Link>
            <Link href="/integrations" className="ghost">Keep the tool you have <Arrow /></Link>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span className="foot__brand"><Mark id="uses-foot" /> <span className="grad">{NAME}</span></span>
        <nav aria-label="Elsewhere">
          <Link href="/docs">Docs</Link>
          <a href={NPM_URL} rel="noopener noreferrer" target="_blank">npm</a>
          {REPO_URL && <a href={REPO_URL}>GitHub</a>}
          {X_URL && <a href={X_URL} rel="noopener noreferrer" target="_blank">X</a>}
        </nav>
        <span className="foot__note">Settles on Solana</span>
      </footer>
    </div>
  );
}
