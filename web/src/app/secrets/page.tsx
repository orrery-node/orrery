import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import TryBox from '@/components/TryBox';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';

const TITLE = 'Did a key slip into an AI?';
const ABOUT = 'Drop the .env, the log or the code you pasted. Your browser says what each key in it opens and where to change it, and gives you a copy without them. Nothing is sent.';

export const metadata: Metadata = {
  title: `Did a key slip into an AI? What each one opens — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-secrets.jpg', width: 1280, height: 670, alt: 'The key board of a small hotel with the twelve keys of one .env file on its hooks. The plate over each says what it opens: every order, real money, acts as you on GitHub. Four say there is nothing to change. Above it: See what each one opens' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-secrets.jpg'] },
};

/** What the browser goes by, in the words of somebody who would look through the file by hand. */
const RULES = [
  { k: 'How it begins', v: <>Many keys say whose they are: <code>sk_live_</code> is Stripe with real money behind it, <code>sk_test_</code> is its sandbox, <code>ghp_</code> is GitHub, <code>AKIA</code> is AWS, <code>xoxb-</code> is a Slack bot.</> },
  { k: 'What it says inside', v: <>A token that starts with <code>eyJ</code> can be read by anybody. Your browser reads when it ends, and whether it is Supabase&rsquo;s <code>service_role</code>, which no row level security holds up.</> },
  { k: 'The name before it', v: <>Where the value is only letters, its name counts: <code>SESSION_SECRET</code>, <code>AWS_SECRET_ACCESS_KEY</code>, <code>SMTP_PASSWORD</code>.</> },
  { k: 'An address with a password', v: <><code>postgres://shop:&hellip;@db</code> is a database, who signs in and the password, in one line.</> },
  { k: 'A wallet', v: 'Recovery phrases and secret keys are checked by their own sums, so twelve ordinary words aren\u2019t taken for one.' },
];

/** A file with keys in it that went somewhere it shouldn't have. */
export default function SecretsPage() {
  return (
    <div className="docs tryp scam">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="secrets" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Keys in a file</span>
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
          <span className="lead">Did a key slip into an AI?</span> See what it opens, and where to change it.
        </h1>
        <p className="d-lead">Drop the .env, the log or the code you pasted somewhere. Your browser finds the keys in it, says what each one opens and where to change it, and gives you a copy without them. That part works with your wifi off. Then a private AI can go through the rest. Where a key stood it reads [key&nbsp;1].</p>

        <TryBox secrets />

        <section className="scam__how" aria-label="What to do about a key that got out">
          <h2><span className="lead">Change the key,</span> not the line.</h2>
          <div>
            <p>A key that was pasted into a chat, a ticket or a public repo is a copy you can&apos;t take back. Deleting the message takes away your view of it. Git keeps every old version of a file, and a log goes to more places than you would think.</p>
            <p>So make a new key where the old one came from, put it in, check that everything still runs, and switch the old one off. The list leads to the right page for the ones it knows.</p>
            <p>For a wallet there is no new key. Whoever has the phrase has the wallet, so move what&apos;s in it.</p>
          </div>
        </section>

        <section className="scam__looks" aria-label="What your browser goes by">
          <h2><span className="lead">Your browser looks by itself.</span> No AI, and nothing is sent.</h2>
          <dl>
            {RULES.map((l) => (
              <div key={l.k}>
                <dt>{l.k}</dt>
                <dd>{l.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="Before you paste the next one">
          <h2><span className="lead">Before the next paste,</span> take them out.</h2>
          <div>
            <p>&ldquo;Copy the file without its keys&rdquo; leaves the name of each one standing with an empty place behind it. That is all an AI needs to fix a config, and it is yours to paste anywhere, in a box that isn&apos;t ours too.</p>
            <p>If you ask here, a key that is known for one can&apos;t be sent, even if you want to. The question and the rest of the file are sealed in your browser to the computer that answers, and this site can&apos;t open them. <Link href="/private">Who can read what</Link></p>
          </div>
        </section>

        <section className="scam__how" aria-label="What it cannot do">
          <h2><span className="lead">It tries no key.</span> It only knows their looks.</h2>
          <div>
            <p>Whether a key still works, or whether somebody used it, your browser can&apos;t tell. The place that gave it out may: look there for when it was last used.</p>
            <p>It can miss one, a password that looks like a word most of all. Look at what is left before you hand it on. On a Mac the file window hides names that start with a dot: press Command, Shift and the full stop, or drag the file in.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
