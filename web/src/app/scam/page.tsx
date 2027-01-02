import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import TryBox from '@/components/TryBox';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import './scam.css';

export const metadata: Metadata = {
  title: `Is this email or text a scam? Ask a private AI, free — ${NAME}`,
  description: 'Paste an email or a text message. Your browser checks where its links lead, takes your name and address out, and seals the rest to an AI that is not told who you are. Free, no account.',
};

const LOOKS = [
  { k: 'Where each link leads', v: 'The words of a link can say one address and open another. Your browser compares the two, and names every place the links go.' },
  { k: 'What a link is dressed up as', v: 'yourbank.com.card-check.example has nothing to do with your bank: it belongs to whoever has card-check.example. Your browser says what an address starts with and where it leads, and says so too when a short link such as bit.ly hides its end.' },
  { k: 'Where it came from', v: 'The name on an email is whatever its sender typed. The address behind it is harder to choose, so the two are held side by side.' },
  { k: 'Where your answer would go', v: 'An email can come from one place and take its answers in another, such as a free mailbox anybody can open.' },
  { k: 'What your mail server wrote down', v: 'When the email arrived, that server tested whether the sender’s address was faked. Your browser reads the result out of the file, and believes it only in that server’s name.' },
  { k: 'What you were not shown', v: 'An email can carry words its reader never sees, written for a filter or for an AI. What was switched off or shrunk to nothing is left out.' },
];

/** One question a lot of people have, and all it takes to ask it: an email, its file, and what the browser can tell alone. */
export default function Scam() {
  return (
    <div className="docs tryp scam">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="scam" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Is it a scam?</span>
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
          <span className="lead">Is this a scam?</span> Ask an AI that isn’t told who you are.
        </h1>
        <p className="d-lead">Paste an email or a text message. Your browser checks where the links lead, takes your name and address out, and seals the rest to the computer that answers. No account, and this site can&apos;t read it.</p>

        <TryBox mail />

        <section className="scam__how" aria-label="How to get the email here">
          <h2><span className="lead">Copy it and paste it.</span> Or bring the file, which says more.</h2>
          <div>
            <p><b>Paste it.</b> Select the whole email, or hold the text message until your phone offers to copy it, and paste it into the box above. When its links come along, your browser checks where each of them leads. With <Link href="/app">Orrery on an Android phone</Link> you don&rsquo;t even copy: share the message to it.</p>
            <p><b>Or add the email’s file.</b> What your mail server found out about the sender is only in there. In Gmail, on a computer: open the email, press More, then Download message. Any app that can save an email as an .eml file will do.</p>
            <p><b>Not a screenshot.</b> Where a link goes is nowhere in a picture of it.</p>
          </div>
        </section>

        <section className="scam__film" aria-label="A recording of this page being used">
          <h2><span className="lead">Watch one go through.</span> 27 seconds, start to end.</h2>
          <video src="/media/scam-paste.mp4" poster="/media/scam-paste.jpg" width={1440} height={810} controls muted playsInline preload="none" aria-label="An email about a parcel is copied and pasted here. The browser says where its link really leads, and an AI answers." />
          <p>Recorded on this page on December 27, at the speed it had. We made up the email. N3uroniK Mac, a computer we don&apos;t run, answered in 2.0 seconds and was paid $0.000643. It read Person A where the email says Nina Petrova.</p>
        </section>

        <section className="scam__looks" aria-label="What your browser checks">
          <h2><span className="lead">Six things your browser checks by itself.</span> No AI, and nothing is sent.</h2>
          <dl>
            {LOOKS.map((l) => (
              <div key={l.k}>
                <dt>{l.k}</dt>
                <dd>{l.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="What the AI is told">
          <h2><span className="lead">The AI gets the message.</span> Your part of it stays with you.</h2>
          <div>
            <p>Names, email addresses, phone numbers, street addresses and accounts that your browser finds go as stand-ins such as Person A. Every link goes as the place it leads to and no further, because what comes after that is often a key to your account. You see the text before you ask, word for word.</p>
            <p>The answer is an opinion from an open model, and it can be wrong. An email that passes every check can still lie. Before you pay or type a password, go to the company’s site yourself and not through the link.</p>
            <p><Link href="/private">Who can read what</Link></p>
          </div>
        </section>
      </main>
    </div>
  );
}
