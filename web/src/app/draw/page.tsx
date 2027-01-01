import type { Metadata } from 'next';
import Link from 'next/link';
import DrawBox from '@/components/DrawBox';
import Elsewhere from '@/components/Elsewhere';
import { Mark } from '@/components/Mark';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './draw.css';

const TITLE = 'Draw anything. This site never learns what.';
const ABOUT = 'Say what the picture should show. Your browser seals the words to the computer that draws, and the picture comes back sealed. Free, with no account.';

export const metadata: Metadata = {
  title: `Private AI pictures, no account — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/draw-sample.jpg', width: 1376, height: 768, alt: 'A fox in a yellow raincoat reading a letter under a street lamp in the rain, drawn by an open model' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/draw-sample.jpg'] },
};

/** Who learns what when somebody has a picture drawn. */
const SIDES = [
  { k: 'Your browser', v: 'Has the words, the picture and a key made for this one picture. Close the tab, and all three are gone.' },
  { k: 'This site', v: 'Sees that somebody at your internet address had a picture drawn, and pays for it. Every box that leaves is as long as every other, so its size says nothing either.' },
  { k: 'The computer that draws', v: 'Reads the words and draws. It hears from this site and not from you. When a node we run draws, it asks only model servers listed as storing neither the words nor the picture.' },
];

/** A picture drawn by a computer that is not told who asked for it. */
export default function DrawPage() {
  return (
    <div className="docs tryp scam drwp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="draw" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Draw a picture</span>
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
          <span className="lead">Draw anything.</span> This site never learns what.
        </h1>
        <p className="d-lead">Say what the picture should show. Your browser seals the words to the computer that draws, the picture comes back sealed, and it opens here. No account, no wallet, nothing to install.</p>

        <DrawBox />

        <section className="scam__looks" aria-label="Who learns what">
          <h2><span className="lead">Who asked, and what for.</span> Two halves, kept apart.</h2>
          <dl>
            {SIDES.map((s) => (
              <div key={s.k}>
                <dt>{s.k}</dt>
                <dd>{s.v}</dd>
              </div>
            ))}
          </dl>
          <p className="drwp__plain">Today the computer that draws is one we run as well, so that the two halves never meet is our word. Anybody can list the same model on a computer of their own, and pictures go there first from then on. <Link href="/run">How to list one</Link></p>
        </section>

        <section className="scam__how" aria-label="What it does not draw">
          <h2><span className="lead">Private, and not for everything.</span> Some pictures hurt somebody.</h2>
          <div>
            <p>Our node has a second model read the words before anything is drawn. It turns down sexual pictures, real people, papers made to look real, and cruelty. One that is turned down costs you none of your pictures, and the node writes down that it happened and not what was asked.</p>
            <p>The maker of the model that draws here puts a mark in each picture that says an AI drew it. You can&apos;t see it, and it is there so that other people can find out. Don&apos;t put a name into the words that has no business there: the computer that draws reads all of them.</p>
            <p>For as many as you like, start your own router and ask it the way a program asks OpenAI for a picture. It pays the node straight from your wallet. <Link href="/docs#draw">How that works</Link></p>
          </div>
        </section>
      </main>
    </div>
  );
}
