import type { Metadata } from 'next';
import Link from 'next/link';
import Elsewhere from '@/components/Elsewhere';
import Eyes from '@/components/Eyes';
import { Mark } from '@/components/Mark';
import { Arrow, CopyButton, NavGround } from '@/components/parts';
import { NAME, NPM_URL, REPO_URL, X_URL } from '@/brand';
import { BOX, FILE, FILE_NAME, FOR_CLAUDE, FOR_CODEX, FOR_JSON, RUN, SEES } from '@/lib/agents';
import { ADDS, IN_CURSOR, IN_VSCODE } from '@/lib/install';
import { LONGEST } from '@/lib/passon';
import '../onchain/onchain.css';
import './agents.css';

const TITLE = 'Your agent uses the file. It never sees it.';
const ABOUT = 'Give Claude, Codex, Cursor or any MCP agent a private model that reads your files for it. The agent gets a name, a size and the answer. No wallet and no API key.';

export const metadata: Metadata = {
  title: `Private AI for agents — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-agents.jpg', width: 1280, height: 670, alt: 'A lease drawn as rows of dots, one for each byte an agent was not shown' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', images: ['/og-agents.jpg'] },
};

const CLIENTS = [
  { name: 'Claude Code', code: FOR_CLAUDE },
  { name: 'Codex', code: FOR_CODEX },
  { name: 'Cursor, Claude Desktop and the rest', code: FOR_JSON },
];

export default function Agents() {
  return (
    <div className="onc agt">
      <NavGround />
      <header className="nav">
        <Link href="/" className="nav__brand" aria-label={`${NAME} home`}>
          <Mark id="agents" />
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
        <Eyes>
          <ol className="eyes__stops">
            <li className="eyes__top" data-stop="you">
              <h1><span className="lead">Your agent uses the file.</span> It never sees it.</h1>
              <div>
                <p>Name a folder. Your agent asks about a file in it, a private model on another computer reads the file, and the answer comes back. No wallet and no API key.</p>
                <div className="cta">
                  <a href="#connect" className="pill">Connect your agent</a>
                  <Link href="/docs#agent-files" className="ghost">Read the docs <Arrow /></Link>
                </div>
              </div>
            </li>
            <li data-stop="agent">
              <div>
                <h2>Your agent sees a name</h2>
                <p>It can list the folder: <code>{FILE_NAME}</code>, {(FILE.length / 1024).toFixed(1)} KB. The words stay on your computer. {NAME} reads them there and seals them in with the question.</p>
                <p className="eyes__said"><b>It asks</b>{RUN.ask}</p>
              </div>
            </li>
            <li data-stop="site">
              <div>
                <h2>The site that pays sees a box</h2>
                <p>{BOX.toLocaleString('en-US')} bytes, padded, so a note and a page look the same. orrerynode.com hands it to the node and pays for the answer on Solana. That is why you need no wallet.</p>
              </div>
            </li>
            <li data-stop="node">
              <div>
                <h2>The node reads it</h2>
                <p>It opens the box with the key it listed on Solana, finds the clause and writes the answer. It sees which site sent the box, not who asked.</p>
              </div>
            </li>
            <li data-stop="back">
              <div>
                <h2>Your agent gets the answer</h2>
                <p className="eyes__said eyes__said--got"><b>It gets</b>{RUN.answer}</p>
                <p>A real one: {RUN.node} answered with {RUN.model} in {RUN.seconds} seconds, for ${RUN.usd}. The agent was the official MCP client, on a computer with no wallet.</p>
              </div>
            </li>
          </ol>
        </Eyes>

        <section className="onc__part" id="connect">
          <h2><span className="lead">One line connects it.</span> Then ask your agent about a file by name.</h2>
          <p className="onc__note">The first needs no folder. In the others, put your own at the end.</p>
          <div className="agt__clients">
            <div>
              <h3>Cursor and VS&nbsp;Code, in one click</h3>
              <div className="agt__one">
                <p className="agt__press"><a href={IN_CURSOR} className="pill pill--gray">Add to Cursor</a><a href={IN_VSCODE} className="pill pill--gray">Add to VS Code</a></p>
                <p>Your agent gets a private model to ask. The editor shows you the command before it adds it: <code>{ADDS}</code></p>
                <p>It needs Node.js 22 or newer. If nothing opens, Cursor takes the JSON at the bottom, and VS&nbsp;Code takes this command under <code>MCP: Add Server</code>.</p>
              </div>
            </div>
            {CLIENTS.map((c) => (
              <div key={c.name}>
                <h3>{c.name}</h3>
                <div className="agt__code"><pre className="num">{c.code}</pre><CopyButton text={c.code} /></div>
              </div>
            ))}
          </div>
        </section>

        <section className="onc__part">
          <h2><span className="lead">Four parties, one question.</span> This is who sees what.</h2>
          <div className="onc__scroll">
            <table className="onc__sees agt__sees">
              <thead><tr><th><span className="sr">who</span></th><th>The file</th><th>The question</th><th>The answer</th><th>Who asked</th></tr></thead>
              <tbody>
                {SEES.map((r) => <tr key={r.who}><th scope="row">{r.who}</th><td data-k="The file">{r.file}</td><td data-k="The question">{r.question}</td><td data-k="The answer">{r.answer}</td><td data-k="Who asked">{r.asker}</td></tr>)}
              </tbody>
            </table>
          </div>
          <p className="onc__note">An answer can quote the file, and your agent reads the answer. Ask for the figure when you don&rsquo;t want the sentence it came from.</p>
        </section>

        <section className="onc__part">
          <h2><span className="lead">Only the folder you name.</span> Everything else is refused before anything is sent.</h2>
          <dl className="agt__rules">
            <div><dt>What it reads</dt><dd>Text files, up to 1 MB each and eight to a question. Nothing outside the folder, and nothing whose name starts with a dot.</dd></div>
            <div><dt>How long a question can be</dt><dd>orrerynode.com carries {LONGEST.question.toLocaleString('en-US')} bytes, about 2,500 words with the file. <Link href="/docs#website">A desk of your own</Link> carries 64 KB, and your own router a whole file.</dd></div>
            <div><dt>What you still do</dt><dd>An agent with its own file tools can open what it can reach. Keep the folder outside the project it works in.</dd></div>
          </dl>
        </section>

        <section className="onc__close">
          <h2><span className="lead">Somebody&rsquo;s computer answers.</span> It could be yours, and it gets paid.</h2>
          <div className="cta cta--center">
            <Link href="/run" className="pill">Run a node</Link>
            <Link href="/onchain" className="ghost">What goes on Solana <Arrow /></Link>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span className="foot__brand"><Mark id="agents-foot" /> <span className="grad">{NAME}</span></span>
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
