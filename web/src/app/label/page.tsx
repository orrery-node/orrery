import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import AppLabels from '@/components/AppLabels';
import { LABELS, READ } from '@/lib/applabels';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './label.css';

const TITLE = 'Which AI app collects the most about you?';
const ABOUT = 'Apple has every app say on a label what it may link to you. Meta AI\u2019s has 15 lines, Gemini\u2019s 13, ChatGPT\u2019s, Claude\u2019s and Grok\u2019s 8. Press a line to see who else has it, what it may be used for, and what ours would have to say.';

export const metadata: Metadata = {
  title: `Which AI app collects the most about you? — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-label.jpg', width: 1280, height: 670, alt: 'Paper labels hanging from a brass rail under the names Gemini, ChatGPT, Claude, Grok and Venice, each headed Data Linked to You and as long as its list. Health and financial info are marked in yellow' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-label.jpg'] },
};
export const dynamic = 'force-static';

const tracks = LABELS.find((l) => l.app === 'Grok')!;

export default function LabelPage() {
  return (
    <div className="docs tryp scam labp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="label" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">App labels</span>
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
          <span className="lead">Which AI app</span> collects the most about you?
        </h1>
        <p className="d-lead">Apple has every app say it on a label. Press a line to see who else has it, and what ours would have to say.</p>

        <AppLabels />

        <section className="scam__how" aria-label="What a label is">
          <h2><span className="lead">Each company fills in its own.</span> Apple doesn&apos;t check it.</h2>
          <div>
            <p>Apple prints that over every label. The word on it is &ldquo;may&rdquo;: a line says what an app can collect, not that it did, and it can depend on the features you use or on your age.</p>
            <p>Three of the eight name third-party advertising: ChatGPT&apos;s and Copilot&apos;s for usage data, and Meta AI&apos;s for 12 of its 15 lines, photos, search history and financial info among them.</p>
            <p>{tracks.app}&apos;s has a second list, Data Used to Track You, with {tracks.track!.slice(0, -1).join(', ').toLowerCase()} and {tracks.track!.at(-1)!.toLowerCase()} on it. In Apple&apos;s words they <q>may be used to track you across apps and websites owned by other companies</q>. Copilot&apos;s has identifiers on that list.</p>
            <p>To read the label of any other app, open its page in the App Store and scroll down to App Privacy. These eight were read there on {READ.replace(/ /g, '\u00a0')}, in the United States:</p>
          </div>
          <ul className="lab__read">
            {LABELS.map(({ app, url, version, lines }) => <li key={app}><a href={url}>{app} {version}</a> {lines.length === 1 ? '1 line' : `${lines.length} lines`}</li>)}
          </ul>
        </section>

        <section className="scam__how" aria-label="An AI without an account">
          <h2><span className="lead">A label needs a person.</span> Here there&apos;s no account.</h2>
          <div>
            <p>Nobody signs up here, so there&apos;s nobody to link a question to. Your browser locks the question for one computer on the network, which reads it, answers, and isn&apos;t told whose it is. Write your name in it, and it has your name.</p>
            <p>It goes on your home screen without a store. <Link href="/app">Put it there</Link>, <Link href="/try">ask something first</Link>, or read <Link href="/private">who can read what</Link>.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
