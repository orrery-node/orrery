import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import HeardBox from '@/components/HeardBox';
import { heard } from '@/lib/heard';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import '../check/check.css';
import './heard.css';

const TITLE = 'Who else hears what you type?';
const ABOUT = 'While you type to an AI, its page can call other addresses. Your browser can write down every one. Drop that recording and see who got your words, and who got them before you pressed send. Nothing is sent.';

export const metadata: Metadata = {
  title: `Who else hears what you type to an AI? — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-heard.jpg', width: 1280, height: 670, alt: 'Five brass listening horns turned toward a strip of paper with one sentence on it, each with a slip of what it caught hanging from its mouth. Their plates say: saves drafts, films the screen, the AI itself, counts visits, shows ads' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-heard.jpg'] },
};
export const dynamic = 'force-static';

/** What was typed for the recording that this page opens with (public/orrerynode.har). */
const SAID = 'My walrus Bartholomew misplaced 4417 umbrellas';
const FINDS = [
  { k: 'Your words', v: 'As you typed them, inside a web address, in base64, written as numbers, or packed with gzip. A piece of the sentence counts too, and it says which.' },
  { k: 'The half-typed ones', v: 'If the beginning of your sentence went out before the whole of it did, somebody was listening while you typed.' },
  { k: 'Who they are', v: 'The ones that many pages call are named, with what they are for: counting visits, filming the screen, collecting errors, showing ads.' },
  { k: 'Your email address', v: 'Which of them were sent one. It is shown here with its middle left out.' },
];

export default async function HeardPage() {
  const ours = await heard(await readFile(join(process.cwd(), 'public/orrerynode.har'), 'utf8'), SAID);
  return (
    <div className="docs tryp scam chk heard">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="heard" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Who hears it</span>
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
          <span className="lead">Who else hears what you type?</span> Your browser wrote it down.
        </h1>
        <p className="d-lead">While you type to an AI, its page can call other addresses: one counts visits, one films the screen, one saves your draft before you press send. Your browser can put every call in one file. Drop it here and see who got your words. It is read in your browser, and nothing of it is sent.</p>

        <HeardBox ours={ours} said={SAID} />

        <section className="scam__how" aria-label="The same on this site">
          <h2><span className="lead">We did it to ourselves first.</span> {ours.calls} calls, and your words in none.</h2>
          <div>
            <p>The recording at the top is a real one: somebody asks <Link href="/try">our own box</Link> where a walrus should look for its umbrellas, and gets an answer. Your browser locks the question to the key of the one computer that answers. So our own address gets a box too, and can&apos;t open it.</p>
            <p>Don&apos;t take our word for it. <a href="/orrerynode.har" download>Save our file</a> and look for the walrus, or make one yourself. That computer does read the question, and isn&apos;t told who asked. <Link href="/private">Who can read what</Link></p>
          </div>
        </section>

        <section className="scam__looks" aria-label="What it looks for">
          <h2><span className="lead">Your browser does the looking.</span> No AI, and no upload.</h2>
          <dl>
            {FINDS.map((l) => (
              <div key={l.k}>
                <dt>{l.k}</dt>
                <dd>{l.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="What it cannot see">
          <h2><span className="lead">It sees your side only.</span> Not what they do with it.</h2>
          <div>
            <p>The AI itself has to get your words, that is how it answers. What happens to them on its servers afterwards, and whom it hands them to from there, stands in no recording.</p>
            <p>It can miss words that were cut up letter by letter. Where something couldn&apos;t be read, packed in a way of its own or locked, it says so and doesn&apos;t call it clean. An app on a phone makes no such file: open the same AI in a browser. A VPN doesn&apos;t shorten the list: <Link href="/vpn">what it does change</Link>. A rule in the page does: <Link href="/leak">ours, tried eight ways</Link>.</p>
            <p>Keep the file to yourself. The whole conversation is in it, and your sign-in may be. Chrome leaves cookies out unless you ask for them.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
