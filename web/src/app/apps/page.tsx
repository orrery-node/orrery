import type { Metadata } from 'next';
import Link from 'next/link';
import AppTry, { AllowLook } from '@/components/AppTry';
import Elsewhere from '@/components/Elsewhere';
import { Mark } from '@/components/Mark';
import { CopyButton } from '@/components/parts';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import '../allow/allow.css';
import './apps.css';

export const metadata: Metadata = {
  title: `Private AI in your app, paid by its users — ${NAME}`,
  description: 'Import one file. Whoever uses your app says how many answers it may use, from a key they paid for. No API key to guard, no AI bill, and no question on your server.',
};

const CODE = `import { connect } from 'https://orrerynode.com/app.js';

button.onclick = async () => {
  const ai = await connect({ answers: 20 });
  const { answer } = await ai.ask('What does this clause mean?');
};`;
const SDK = `const ai = await connect({ answers: 20 });
const client = new OpenAI({ ...ai, dangerouslyAllowBrowser: true });`;

const HOLDS = [
  { k: 'Your app', v: 'So many signed numbers, each good for one answer. With none left it has to ask again. It never sees the key they came from, and nobody can take more with what it holds.' },
  { k: 'Your server', v: 'Nothing. A question is sealed in the browser and goes to the computer that answers it by way of orrerynode.com. Your server isn\u2019t on that road, so it has no key to guard and no prompt to lose.' },
  { k: 'orrerynode.com', v: 'A box it can\u2019t open, the model that was asked for, your app\u2019s web address and the internet address it was sent from. The number says that an answer was paid for, and not with which key.' },
  { k: 'The computer that answers', v: 'The question. Not who asked, nor in which app: the box reaches it from orrerynode.com.' },
];

const CODES = [
  { k: 'blocked', v: 'The browser stopped the window. Call connect() in a click.' },
  { k: 'refused', v: 'The answer was no.' },
  { k: 'closed', v: 'The window was closed before anything was given.' },
  { k: 'empty', v: 'None of the answers are left. Call connect() again.' },
  { k: 'no_answer', v: 'No computer answered, or orrerynode.com said no. The message says why.' },
];

const code = (text: string, label: string) => (
  <div className="apps__code">
    <pre aria-label={label}><code>{text}</code></pre>
    <CopyButton text={text} />
  </div>
);

/** Private AI for people who build apps: their users bring the answers. */
export default function AppsPage() {
  return (
    <div className="docs tryp scam apps">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="apps" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">For your app</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/uses">Uses</Link>
          <Link href="/models">Models</Link>
          <Link href="/private">Private</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
      </header>

      <main className="tryp__main">
        <h1>
          <span className="lead">Private AI in your app.</span> Its users bring the answers.
        </h1>
        <p className="d-lead">Import one file. Whoever uses your app says how many answers it may use, from <Link href="/key">a key they paid for</Link>. You have no API key to guard, no AI bill, and no question on your server.</p>
        {code(CODE, 'The lines for your app')}

        <section className="apps__show" aria-label="The two lines at work">
          <div>
            <AppTry />
            <h2><span className="lead">Six lines of a notes app.</span> No account, no server.</h2>
            <p>Press the button and it asks you for five answers, the way your app would. With no key yet, the window sells you one.</p>
          </div>
          <div>
            <AllowLook />
            <h2><span className="lead">What your users see.</span> They choose, on our page.</h2>
            <p>Each dot is an answer on their key. The green ones go to the app. This one is to play with, and nothing is given.</p>
          </div>
        </section>

        <section className="scam__looks" aria-label="Who holds what">
          <h2><span className="lead">Who holds what.</span> And who doesn&apos;t.</h2>
          <dl>
            {HOLDS.map((h) => (
              <div key={h.k}>
                <dt>{h.k}</dt>
                <dd>{h.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="With the OpenAI library">
          <h2><span className="lead">You have the OpenAI library already?</span> Keep it.</h2>
          <div>
            {code(SDK, 'The lines for the OpenAI library')}
            <p>Text messages go through as they are, streamed or whole. Tools, pictures and set formats don&apos;t, and the library is told so. The model a request names is not the one that answers, and settings like temperature are left out: say <code>connect({'{'} model: &apos;gpt-oss-120b&apos; {'}'})</code>, or the site picks one that is up. A program on a server uses <Link href="/docs#paid"><code>sealed()</code></Link> from the package with a key of its own.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="When it doesn't work out">
          <h2><span className="lead">Five ways it can end</span> without an answer.</h2>
          <dl className="apps__codes">
            {CODES.map((c) => (
              <div key={c.k}>
                <dt><code>{c.k}</code></dt>
                <dd>{c.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="Before you ship it">
          <h2><span className="lead">Before you ship it,</span> what it can&apos;t do.</h2>
          <div>
            <p>Your page can read what people type into it and what comes back, like any page. We can&apos;t keep you from sending that to your server. If your visitors should be able to ask without your page reading along, put <Link href="/embed">the question box</Link> on it instead: a browser keeps that one apart.</p>
            <p>The first time a key is used in a browser, its list is signed again. orrerynode.com sees that, and a question from the same internet address a moment later, so it could guess that the two belong together. What was asked it can&apos;t read.</p>
            <p>An answer an app was given is spent like cash. What it doesn&apos;t use stays in its storage in that browser, so ask for a few at a time.</p>
            <p>The two files are <a href="/app.js">short</a> <a href="/ask.js">and served as they were written</a>. Your app has to come over https. If it names the hosts it trusts, add orrerynode.com to <code>script-src</code> and <code>connect-src</code>. If it sends <code>Cross-Origin-Opener-Policy</code>, use <code>same-origin-allow-popups</code>, or the window can&apos;t answer.</p>
            <p>The answers come from an open model and can be wrong.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
