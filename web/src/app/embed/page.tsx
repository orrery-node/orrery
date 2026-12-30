import type { Metadata } from 'next';
import Link from 'next/link';
import BoxTry from '@/components/BoxTry';
import Elsewhere from '@/components/Elsewhere';
import { Mark } from '@/components/Mark';
import { CopyButton } from '@/components/parts';
import { NAME } from '@/brand';
import { ASKS, BOXES_USD } from '@/lib/free';
import { ONE_TAG } from '@/lib/onpage';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './embed.css';

export const metadata: Metadata = {
  title: `Private AI on your website, in one line — ${NAME}`,
  description: 'One line of HTML puts a question box on your page. Visitors ask about what they are reading, and neither your website nor orrerynode.com can read the question. No API key, no AI bill, no account.',
};

const SEES = [
  { k: 'Your website', v: 'That somebody went into the box, and that it opened. Not a word of the question or the answer: a browser keeps a frame from another site apart from your page.' },
  { k: 'orrerynode.com', v: 'The internet address of whoever opens your page, and the name of your website: a browser gives both when it fetches any script, and the page\u2019s own address too where a website asks it to. Once somebody asks, a locked box it can\u2019t open and the model that was asked for.' },
  { k: 'The computer that answers', v: 'The question and the parts of your page closest to it. Not who asked: the box reaches it from orrerynode.com.' },
];

const SETS = [
  { k: 'data-about="#product"', v: 'The part of the page to ask about, and nothing else goes. Without it: main, or article, or all of it.' },
  { k: 'data-ask="Is it waterproof?|Can I return it?"', v: 'Up to three questions to offer, 90 letters each.' },
  { k: 'data-in="#help"', v: 'Where the box goes, when that is somewhere else. A React or Next.js site needs it, because React moves scripts.' },
  { k: 'data-tone="light"', v: 'Or dark. Without it the box goes by your page.' },
];

const SAMPLE_ASKS = ['If I quit on March 10, when does my health plan end?', 'When do I have to tell them I\u2019m pregnant?'];

/** One line of HTML, and a website answers questions it never sees. */
export default function EmbedPage() {
  return (
    <div className="docs tryp scam emb">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="embed" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">For your website</span>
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
          <span className="lead">Private AI on your website.</span> One line, and you never see what they ask.
        </h1>
        <p className="d-lead">Paste it where the box should stand. Visitors ask about the page in front of them, and an open model answers from its words. No API key, no AI bill, no account.</p>
        <div className="emb__line">
          <code className="num">{ONE_TAG}</code>
          <CopyButton text={ONE_TAG} />
        </div>

        <section className="emb__show" aria-label="The line at work">
          <article id="handbook" lang="en">
            <h2>Leave and benefits</h2>
            <p className="emb__from">Staff handbook of Harlow &amp; Finch, a company we made up</p>
            <p><b>Leaving.</b> Four weeks of notice, in writing, to your manager or to HR. Your last day is the end of the fourth week unless both sides agree on another one.</p>
            <p><b>Health plan.</b> It covers you until the last day of the month you leave in. After that you can keep it for up to eighteen months at your own cost.</p>
            <p><b>Vacation.</b> Twenty-two days a year. When you leave, up to ten unused days are paid with your last salary.</p>
            <p><b>Parental leave.</b> Sixteen weeks at full pay after twelve months with us, six weeks before that. Tell HR at least thirty days before the leave begins. You don&apos;t have to say earlier, or say why.</p>
            <p><b>Sick days.</b> Eight a year. A doctor&apos;s note is needed from the fourth day in a row.</p>
          </article>
          <div className="emb__side">
            <h2><span className="lead">Would you ask your employer&apos;s website this?</span> With this box it can&apos;t read it.</h2>
            <p>The box is the real thing, put here by the same line. Ask the handbook something you&apos;d rather not ask HR.</p>
            <BoxTry about="#handbook" asks={SAMPLE_ASKS} />
          </div>
        </section>

        <section className="scam__looks" aria-label="Who sees what">
          <h2><span className="lead">Three computers take part.</span> Only one can read the question.</h2>
          <dl>
            {SEES.map((s) => (
              <div key={s.k}>
                <dt>{s.k}</dt>
                <dd>{s.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="What it costs">
          <h2><span className="lead">Free for you and for them.</span> Up to a point.</h2>
          <div>
            <p>orrerynode.com pays the computers that answer, about {BOXES_USD} a day for all websites together, and {ASKS.questions} questions in {ASKS.minutes} minutes from one address. An answer costs a small part of a cent, so that goes a long way, and it does run out.</p>
            <p>You build an app and not a page? <Link href="/apps">Its users can bring the answers themselves.</Link></p>
            <p>A busy website pays for its own: <Link href="/docs#website"><code>orrery desk</code></Link> runs beside it with your wallet and gives the page a box of the same kind, with your limits. You see what you paid, and not what for.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="Settings">
          <h2><span className="lead">Four settings,</span> all of them optional.</h2>
          <dl className="emb__sets">
            {SETS.map((s) => (
              <div key={s.k}>
                <dt><code>{s.k}</code></dt>
                <dd>{s.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" aria-label="Before you paste it">
          <h2><span className="lead">Before you paste it,</span> choose what it may read.</h2>
          <div>
            <p>What the box is about goes to the computer that answers. Point <code>data-about</code> at words anybody may read, and leave the box off a page that shows one customer&apos;s own data.</p>
            <p>The answers come from an open model and can be wrong. The script is <a href="/private.js">short and served as it was written</a>, so you can read all it does first. Your page has to come over https. If your website names the hosts it trusts, add orrerynode.com to <code>script-src</code> and <code>frame-src</code>.</p>
            <p>Everything around the box is yours, so your visitors have your word that it is the real one: a website that wants to fool them could draw a box that only looks like it. Whoever doesn&apos;t trust a website can ask at <Link href="/try">orrerynode.com/try</Link> instead.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
