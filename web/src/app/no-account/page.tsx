import type { Metadata } from 'next';
import Link from 'next/link';
import Elsewhere from '@/components/Elsewhere';
import { Mark } from '@/components/Mark';
import { Arrow, CopyButton, NavGround } from '@/components/parts';
import Trays from '@/components/Trays';
import { NAME, NPM_URL, REPO_URL, X_URL } from '@/brand';
import { FREE_ROUTER } from '@/lib/askline';
import { ASKS } from '@/lib/free';
import { LONGEST } from '@/lib/passon';
import '../onchain/onchain.css';
import '../compare/compare.css';
import './no-account.css';

const TITLE = 'An AI API that only takes the question';
const ABOUT = 'One line starts an OpenAI-compatible API on your own computer. No account, no API key, no card. Each request is sealed there, before it leaves, and it starts free.';

export const metadata: Metadata = {
  title: `An AI API with no account and no API key — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-no-account.jpg', width: 1280, height: 640, alt: 'A row of grey trays on steel rollers in the dark. The nearest one holds a single green bead' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-no-account.jpg'] },
};

const CURL = `curl http://127.0.0.1:7171/v1/chat/completions \\
  -H 'content-type: application/json' \\
  -d '{"model": "auto", "messages": [
        {"role": "user", "content": "Can my landlord keep my deposit?"}]}'`;
const PYTHON = `from openai import OpenAI

ai = OpenAI(base_url="http://127.0.0.1:7171/v1", api_key="none")
print(ai.chat.completions.create(model="auto", messages=[
    {"role": "user", "content": "Can my landlord keep my deposit?"},
]).choices[0].message.content)`;

const code = (text: string) => <div className="cmp__code"><pre className="num">{text}</pre><CopyButton text={text} /></div>;

/** The endpoint for programs, for somebody who has just heard that it asks for nothing. */
export default function NoAccount() {
  return (
    <div className="onc cmp nac">
      <NavGround />
      <header className="nav">
        <Link href="/" className="nav__brand" aria-label={`${NAME} home`}>
          <Mark id="no-account" />
          <span className="grad">{NAME}</span>
        </Link>
        <nav className="nav__links" aria-label="Pages">
          <Link href="/integrations">Your tools</Link>
          <Link href="/models">Models</Link>
          <Link href="/private">Private</Link>
          <Link href="/compare">Compare</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Elsewhere />
        <div className="nav__cta">
          <Link href="/try" className="pill">Try it</Link>
        </div>
      </header>

      <main>
        <section className="nac__top">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/trays/belt.webp" alt="" width={2000} height={1050} fetchPriority="high" />
          <div>
            <h1><span className="lead">An AI API</span> that only takes the question.</h1>
            <p>No account, no API key, no card. One line starts an API on your own computer that your code already knows how to call.</p>
            {code(FREE_ROUTER)}
          </div>
        </section>

        <section className="onc__part">
          <h2><span className="lead">It speaks OpenAI’s API.</span> Point anything at it.</h2>
          <dl className="cmp__ends">
            <div>
              <dt>Open it</dt>
              <dd><p>Leave that line running. It needs Node.js 22 or later and nothing else, and serves <code>http://127.0.0.1:7171/v1</code> to the programs on your computer.</p></dd>
            </div>
            <div>
              <dt>Ask it</dt>
              <dd>{code(CURL)}</dd>
            </div>
            <div>
              <dt>From your code</dt>
              <dd>
                <p>OpenAI’s own client, with two settings. It wants a key, so give it any word.</p>
                {code(PYTHON)}
                <p className="nac__more"><Link href="/integrations">Claude Code, Codex, LangChain and the rest <Arrow /></Link></p>
              </dd>
            </div>
          </dl>
        </section>

        <Trays />

        <section className="onc__part">
          <h2><span className="lead">It can ask for nothing</span> because nobody in between can read you.</h2>
          <dl className="cmp__ends">
            <div>
              <dt>Your computer</dt>
              <dd><p>Looks up on Solana the key of the computer that will answer, and seals each request to it. What leaves is a box.</p></dd>
            </div>
            <div>
              <dt>orrerynode.com</dt>
              <dd><p>Gets the box, the model it is for and the internet address it came from. It pays for the answer in USDC and has no key that opens the box. <Link href="/vault">We broke in to check</Link>.</p></dd>
            </div>
            <div>
              <dt>The computer that answers</dt>
              <dd><p>Reads the question, because somebody has to. It isn’t told who asked: the box reaches it from orrerynode.com.</p></dd>
            </div>
          </dl>
        </section>

        <section className="onc__part">
          <h2><span className="lead">It starts free.</span> Then it costs cents, still without an account.</h2>
          <dl className="cmp__ends">
            <div>
              <dt>Free</dt>
              <dd><p>orrerynode.com pays for {ASKS.questions} requests every {ASKS.minutes} minutes from one address, each up to {LONGEST.question / 1024} KB, and answers of up to {LONGEST.answer.toLocaleString('en-US')} tokens, until what it pays in a day is used up.</p></dd>
            </div>
            <div>
              <dt>$1 for 50 answers</dt>
              <dd><p>A key your browser makes and this site never sees. All the site learns from it is that an answer was paid for. <Link href="/key">Make one <Arrow /></Link></p></dd>
            </div>
            <div>
              <dt>Your own wallet</dt>
              <dd><p>Pays each computer its own price, straight, with no limit from us. <Link href="/docs">How to set it up <Arrow /></Link></p></dd>
            </div>
            <div>
              <dt>Not here</dt>
              <dd><p>GPT, Claude and Gemini. Every model on the network is an open one: <Link href="/models">see them all</Link>.</p></dd>
            </div>
          </dl>
        </section>

        <section className="onc__close">
          <h2><span className="lead">No terminal at hand?</span> Ask in the browser.</h2>
          <div className="cta cta--center">
            <Link href="/try" className="pill">Ask it something</Link>
            <Link href="/compare" className="ghost">Next to the others <Arrow /></Link>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span className="foot__brand"><Mark id="no-account-foot" /> <span className="grad">{NAME}</span></span>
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
