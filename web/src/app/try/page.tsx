import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import TryBox from '@/components/TryBox';
import PageBookmark from '@/components/PageBookmark';
import PaidTape from '@/components/PaidTape';
import Filmed from '@/components/Filmed';
import WalletTry from '@/components/WalletTry';
import { CopyButton } from '@/components/parts';
import { NAME, PROGRAM_ID } from '@/brand';
import { RELEASES } from '@/data/changelog';
import { SHORTCUT, SHORTCUT_FOUR } from '@/lib/addressbar';
import { ASK_FROM, ASK_LINE, DESK_FROM, DESK_HTML, JS_GET, JS_SWAP, PY_CODE, PY_LINE, PY_SWAP } from '@/lib/askline';
import '../docs/docs.css';
import './try.css';

export const metadata: Metadata = {
  title: `Ask a private AI, free, no account — ${NAME}`,
  description: `One press, and a computer somewhere else answers and gets paid for that one answer on Solana mainnet. No account, no wallet. The same ${NAME} router you install from npm, running on this site with a small wallet of its own.`,
};

const STEPS = [
  { k: 'Pick', v: 'The site runs the same router you get from npm, with a small wallet of its own. One press goes to a node other people run. Each gets its turn, and one that begins to answer sooner gets more of them. Name a model, and it goes to a node that serves it, other people\u2019s first.' },
  { k: 'Seal', v: 'Your browser checks that the node signed its own key, and seals the question to it. This site passes the box on and holds nothing that opens it, and what it sends along says nothing about you: the node sees one payer, the same for every visitor. A PDF, a Word file, an email or text you add is read in your browser and goes into the same seal; a photo is shown to you first, to draw over what should stay here, and is sealed to a computer that writes down the rest; of a long one, the parts closest to your question. The names and numbers your browser finds in it stay with you: stand-ins such as Person A go in their place, and the answer on your screen has the real ones back. The answer comes back the same way. If the node does not start in time, your browser seals the question again, to the next one. A follow-up carries what was said before inside the same seal, and goes to the computer that heard it or to nobody.' },
  { k: 'Check', v: 'The provider confirms on chain that the channel is real and funded, and that everything before this answer is signed. Then it streams.' },
  { k: 'Pay', v: 'The node says how many tokens it was. The site checks that against the node’s published prices and signs a new 88-byte running total. The node redeems it on Solana when it likes.' },
];

export default function Try() {
  return (
    <div className="docs tryp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="try" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Try it</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/models">Models</Link>
          <Link href="/network">Network</Link>
          <Link href="/prices">Prices</Link>
          <Link href="/integrations">Integrations</Link>
          <Link href="/changelog">Changelog</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
        <Link href="/docs#install" className="pill d-nav__cta">Install</Link>
      </header>

      <main className="tryp__main">
        <h1>
          <span className="lead">Press one.</span> Someone else’s computer answers it.
        </h1>
        <p className="d-lead">You watch it get paid for that one answer, on Solana mainnet. No account, no wallet, nothing to install. That computer reads your question without seeing who asked, and this site can&apos;t read it. When a node we run answers, it asks only model servers listed as storing neither the question nor the answer.</p>

        <TryBox />

        <PaidTape />

        <section className="tryp__how" aria-label="What happens">
          <h2>
            <span className="lead">What just happened.</span> Four steps, two machines.
          </h2>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.k}>
                <span className="num tryp__n">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <span className="cap">{s.k}</span>
                  <p>{s.v}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="d-lead">There is a machine that shows it with your own question. <Link href="/dark">Ask in the dark</Link>.</p>
          <p className="tryp__prog num">
            program <a href={`https://solscan.io/account/${PROGRAM_ID}`} target="_blank" rel="noopener noreferrer">{PROGRAM_ID}</a>
          </p>
        </section>

        <section className="tryp__own" id="address-bar">
          <h2>
            <span className="lead">Ask from your address bar.</span> Type ask, press Tab, then your question.
          </h2>
          <div className="installbar">
            <code className="num">{SHORTCUT}</code>
            <CopyButton text={SHORTCUT} />
          </div>
          <p className="d-lead">In Chrome, open Settings, Search engine, Manage search engines and site search. Next to Site search press Add, name it {NAME}, make the shortcut <code>ask</code>, and paste this as the URL. What you type after it is asked as soon as you press Enter. With <code>{SHORTCUT_FOUR}</code> four models answer it side by side.</p>
          <p className="d-lead">Your browser never sends this site what comes after the #. It seals the question here, like any other. Chrome does keep it in your history, and may show it to your search engine for suggestions while you type, as it does with a search. For a question nobody should come across, open this page and type it in the box.</p>
        </section>

        <section className="tryp__own" id="this-page">
          <h2>
            <span className="lead">Ask about the page you&apos;re reading.</span> One click on a bookmark.
          </h2>
          <PageBookmark name={NAME} site="https://orrerynode.com" />
          <p className="d-lead">On any page, pick out the part you mean, or nothing for all of it, and click the bookmark. This page opens with those words beside the question box. Type your question, and your browser seals both to the computer that answers. That computer reads the words and isn&apos;t told what page they came from. Leave out what it shouldn&apos;t see.</p>
          <p className="d-lead">The bookmark does nothing until you click it, and then it reads that one page. The words go from one tab to the other inside your browser, and this site is never sent them. A few sites cut the tie between tabs. There, copy the part you mean and paste it here.</p>
        </section>

        <section className="tryp__own" id="email">
          <h2>
            <span className="lead">Not sure about an email?</span> Your browser checks it before the AI does.
          </h2>
          <p className="d-lead">Add the email as a file, and your browser says where its links lead and who sent it. Your name and address stay here. <Link href="/scam">Is this email or text a scam?</Link></p>
        </section>

        <section className="tryp__own" id="contract">
          <h2>
            <span className="lead">Got something to sign?</span> Have it read first.
          </h2>
          <p className="d-lead">Add the contract, and your browser picks out what renews by itself, what you would have to give back and what the other side can change alone. <Link href="/contract">Read a contract before you sign it</Link></p>
        </section>

        <WalletTry />

        {RELEASES.some((r) => r.version === ASK_FROM) && (
          <section className="tryp__own" id="terminal">
            <h2>
              <span className="lead">Ask from a terminal.</span> Same seal, still no wallet.
            </h2>
            <div className="installbar">
              <code className="num">
                <span>$</span> {ASK_LINE}
              </code>
              <CopyButton text={ASK_LINE} />
            </div>
            <p className="d-lead">The question is sealed on your computer to the key in the node&apos;s listing on Solana, which your computer reads for itself. This site pays and can&apos;t open it. Pipe a file or a diff in, up to 16 KB with the question, and it goes along.</p>
            <Filmed of="terminal" />
            <div className="cta">
              <Link href="/uses" className="ghost">A crash log, a database and a pull request, the same way</Link>
            </div>
          </section>
        )}

        <section className="tryp__own" id="python">
          <h2>
            <span className="lead">Ask from Python.</span> One file, nothing to install.
          </h2>
          <div className="installbar tryp__html">
            <code className="num">{PY_LINE}</code>
            <CopyButton text={PY_LINE} />
          </div>
          <div className="installbar tryp__html">
            <code className="num">{PY_CODE}</code>
            <CopyButton text={PY_CODE} />
          </div>
          <p className="d-lead">A program written for openai&apos;s client changes its import and the name of the model. Streaming and tools work as they did, and no key is needed.</p>
          <div className="installbar tryp__html">
            <code className="num">{PY_SWAP}</code>
            <CopyButton text={PY_SWAP} />
          </div>
          <Filmed of="python" />
          <p className="d-lead">It looks the node&apos;s key up in its listing on Solana, seals the question to it on your computer and opens the answer there. <a href="/ask.py">Read all of it</a> first: everything that touches your question is in that one file.</p>
          <div className="cta">
            <Link href="/docs#python" className="ghost">Follow-ups, files and your own desk</Link>
          </div>
        </section>

        <section className="tryp__own" id="javascript">
          <h2>
            <span className="lead">Ask from JavaScript.</span> Keep the SDK you have.
          </h2>
          <div className="installbar">
            <code className="num">
              <span>$</span> {JS_GET}
            </code>
            <CopyButton text={JS_GET} />
          </div>
          <div className="installbar tryp__html">
            <code className="num">{JS_SWAP}</code>
            <CopyButton text={JS_SWAP} />
          </div>
          <p className="d-lead">Everything after that line stays as you wrote it, streaming, tools and model names included. Each request is sealed inside your program to a node&apos;s key in its listing on Solana, and this site pays for the answer. Anthropic&apos;s SDK and Vercel&apos;s AI SDK take the same word.</p>
          <Filmed of="javascript" />
          <div className="cta">
            <Link href="/docs#javascript" className="ghost">Your own desk, and answers you pay for</Link>
          </div>
        </section>

        {RELEASES.some((r) => r.version === DESK_FROM) && (
          <section className="tryp__own" id="website">
            <h2>
              <span className="lead">Put it on your website.</span> Two lines of HTML, your wallet pays.
            </h2>
            <div className="installbar tryp__html">
              <code className="num">{DESK_HTML}</code>
              <CopyButton text={DESK_HTML} />
            </div>
            <p className="d-lead">Run <code>orrery desk</code> and your visitors ask without a wallet or an account. Their browser seals the question, so your server passes on a box it can&apos;t open. You set the most it may cost for an answer, a day and a visitor.</p>
            <div className="cta">
              <Link href="/docs#website" className="ghost">How to set it up</Link>
            </div>
          </section>
        )}

        <section className="tryp__own">
          <h2>
            <span className="lead">Run it yourself.</span> Same router, your wallet, any tool.
          </h2>
          <div className="installbar">
            <code className="num">
              <span>$</span> npx -y orrery-node router --wallet ~/.config/solana/id.json
            </code>
            <CopyButton text="npx -y orrery-node router --wallet ~/.config/solana/id.json" />
          </div>
          <p className="d-lead">Then point Aider, Continue or any OpenAI SDK at http://127.0.0.1:7171/v1. Your own router has no daily limit but the one you set.</p>
          <div className="cta">
            <Link href="/docs#quickstart" className="pill">Quickstart</Link>
            <Link href="/run" className="ghost">Run a node instead</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
