import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import ToldBox from '@/components/ToldBox';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './history.css';

const TITLE = 'You told ChatGPT all of this';
const ABOUT = 'Drop the file ChatGPT or Claude gives you of the talks you kept. Your browser counts the words, the nights and the phone numbers in it, then you go on with any talk in private.';

export const metadata: Metadata = {
  title: `Read your ChatGPT export: what you told it, counted — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-history.jpg', width: 1280, height: 670, alt: 'A wooden card drawer labelled ChatGPT, pulled open, with a card for each talk in it' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-history.jpg'] },
};

/** Read on both firms' help pages on 2 January 2027. */
const ASK = [
  { k: 'ChatGPT', v: <>Settings, Data controls, Export. The link comes by email or text message. That can take up to 7 days, and the link works for 24 hours. <a href="https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data" target="_blank" rel="noopener noreferrer">OpenAI&rsquo;s own steps</a></> },
  { k: 'Claude', v: <>Settings, Privacy, Export data, in a browser and not in the phone app. The link comes by email, works for 24 hours and maybe only once. <a href="https://support.claude.com/en/articles/9450526-how-can-i-export-my-claude-data" target="_blank" rel="noopener noreferrer">Anthropic&rsquo;s own steps</a></> },
  { k: 'At work', v: 'A company’s workspace often leaves the button out. Whoever runs it can tell you.' },
];
const RULES = [
  { k: 'Words', v: 'What you typed or pasted. What it answered isn’t counted.' },
  { k: 'Numbers and addresses', v: 'In your own messages, by their shape. Your browser can miss one, or take something else for one.' },
  { k: 'What a talk mentions', v: 'By words such as doctor, salary, my boss or lawyer, and only in English.' },
  { k: 'The night', v: 'By the clock of the computer you’re on, from midnight to five.' },
];

/** What somebody told another AI, and how to take it along. */
export default function HistoryPage() {
  return (
    <div className="docs tryp scam hist">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="history" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">What you told it</span>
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
          <span className="lead">What did you tell ChatGPT?</span> Count it, then take it with you.
        </h1>
        <p className="d-lead">Ask for it and it gives you a copy of every talk you kept. Drop that file here. Your browser counts the words, the nights and the phone numbers in it, and nothing is sent. Then pick a talk and go on with it, sealed, with an open model that isn&rsquo;t told who you are.</p>

        <ToldBox />

        <section className="scam__looks" aria-label="How to get the file">
          <h2><span className="lead">Ask for it today.</span> It can take a week.</h2>
          <dl>{ASK.map((l) => <div key={l.k}><dt>{l.k}</dt><dd>{l.v}</dd></div>)}</dl>
        </section>

        <section className="scam__how" aria-label="Where it is counted">
          <h2><span className="lead">Turn your wifi off.</span> It still counts.</h2>
          <div>
            <p>Once this page is open, your browser has all it needs. It opens the file itself, with no AI and no server behind it, and forgets it when you close the tab.</p>
            <p>Turn the wifi on again when you want an answer. The talk you picked is the only one that goes, locked before it leaves for the computer that answers. This site carries a box it can&rsquo;t open. Names, numbers and addresses your browser finds are swapped first, and the page shows you every word that goes.</p>
            <p><Link href="/private">Who can read what</Link></p>
          </div>
        </section>

        <section className="scam__looks" aria-label="What your browser goes by">
          <h2><span className="lead">What it counts.</span> And what it can get wrong.</h2>
          <dl>{RULES.map((l) => <div key={l.k}><dt>{l.k}</dt><dd>{l.v}</dd></div>)}</dl>
        </section>

        <section className="scam__how" aria-label="Taking it off their computers">
          <h2><span className="lead">It stays there</span> until you delete it.</h2>
          <div>
            <p>That&rsquo;s how OpenAI puts it: chats &ldquo;remain saved to your account until you delete them&rdquo;. The button is under Settings, Data controls, Delete all. Take the file first, because an export can&rsquo;t bring back what&rsquo;s deleted.</p>
            <p>A deleted chat is then set to be gone from OpenAI&rsquo;s systems within 30 days, unless it was already cut loose from your account or has to be kept longer for security or the law.</p>
            <p><a href="https://help.openai.com/en/articles/8809935-how-to-delete-and-archive-chats-in-chatgpt" target="_blank" rel="noopener noreferrer">OpenAI on deleting chats</a>, read on 2 January 2027</p>
          </div>
        </section>
      </main>
    </div>
  );
}
