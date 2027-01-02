import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import TryBox from '@/components/TryBox';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';

const TITLE = 'Who always writes first?';
const ABOUT = 'Drop a WhatsApp chat. Your browser counts who writes first, who keeps whom waiting and when it went quiet, then a private AI says who is in the wrong. It reads Person A and Person B.';

export const metadata: Metadata = {
  title: `Your group chat, counted, then read by a private AI — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-chat.jpg', width: 1280, height: 670, alt: 'The brass cylinder of a music box with a pin for each message of a chat, the green ones starting a conversation' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-chat.jpg'] },
};

/** What the browser goes by, in the words of somebody who would count it by hand. */
const RULES = [
  { k: 'Who writes first', v: 'After six hours without a word, whoever writes next has started a new conversation.' },
  { k: 'Who waits', v: 'The time between a message and the answer to it, when it comes within those six hours. The one in the middle of them all, so a single long night doesn’t count for more.' },
  { k: 'A question left', v: 'A message that ends in a question mark, and nobody else wrote for six hours or more.' },
  { k: 'The silence', v: 'The longest time nobody wrote, if it was two days or more, and who wrote first after it.' },
  { k: 'Sorry', v: 'Said in English, Spanish, French, German, Italian or Korean. Whether it was meant, your browser can’t tell.' },
];

/** Messages between people, which is where everybody else's words are too. */
export default function ChatPage() {
  return (
    <div className="docs tryp scam">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="chat" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Your group chat</span>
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
          <span className="lead">Who always writes first?</span> Count it, then ask who’s in the wrong.
        </h1>
        <p className="d-lead">Drop a chat with a friend, a partner or the whole family. Your browser puts every message on a clock and shows who starts, who waits and when it went quiet. Then ask an open model what it makes of it. It reads Person A and Person B, no account, and this site can&apos;t read any of it.</p>

        <TryBox chat />

        <section className="scam__how" aria-label="What the AI is told">
          <h2><span className="lead">It’s their chat too.</span> Nobody in it gets named.</h2>
          <div>
            <p>A chat is full of what other people said, and they aren’t here to agree. Your browser swaps everybody who speaks for a stand-in, and the names, numbers and addresses it finds in what they say. Mum stays Mum. Then it seals the rest to the computer that answers, and puts the names back into the answer on your side.</p>
            <p>It can miss one, a nickname most of all, so the page shows you every word that goes before it does. Type what it missed and that stays too.</p>
            <p>The counts go along as they are, because a language model is poor at counting hours.</p>
            <p><Link href="/private">Who can read what</Link></p>
          </div>
        </section>

        <section className="scam__looks" aria-label="What your browser goes by">
          <h2><span className="lead">Your browser counts it first.</span> No AI, and nothing is sent.</h2>
          <dl>
            {RULES.map((l) => (
              <div key={l.k}>
                <dt>{l.k}</dt>
                <dd>{l.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="What it cannot do">
          <h2><span className="lead">It has only read the chat.</span> You were there.</h2>
          <div>
            <p>It doesn’t know what was said on the phone, or that somebody had the worst month of their life and told nobody. A slow answer isn’t proof of anything.</p>
            <p>WhatsApp saves a chat under Export chat, without media. Lines copied out of Telegram or KakaoTalk carry their times too. A long chat goes with its end, and with the lines closest to what you ask.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
