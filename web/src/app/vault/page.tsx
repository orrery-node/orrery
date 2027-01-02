import type { Metadata } from 'next';
import Link from 'next/link';
import Elsewhere from '@/components/Elsewhere';
import { Mark } from '@/components/Mark';
import { Arrow, CopyButton, NavGround } from '@/components/parts';
import VaultDoor from '@/components/VaultDoor';
import { NAME, REPO_URL } from '@/brand';
import { BREAK_IN, BROKE_IN, mb, NOT_HERE, SHELVES } from '@/lib/vault';
import '../onchain/onchain.css';
import '../compare/compare.css';
import './vault.css';

const { asked, sealed, after, open } = BROKE_IN;
const TITLE = `We broke into our own AI site. 0 of ${asked} questions found`;
const ABOUT = `${asked} questions were on their way through ${NAME} when we wrote down everything it had in memory and searched it. Not one was there. See what is, for how long, and run the search yourself.`;

export const metadata: Metadata = {
  title: `Break in: what our server has of you — ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-vault.jpg', width: 1280, height: 640, alt: 'A round vault door standing open. The shelves behind it are empty but for one card' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-vault.jpg'] },
};

const Cells = ({ found }: { found: number }) => <div className="vlt__cells" aria-hidden="true">{Array.from({ length: asked }, (_, i) => <i key={i} className={i < found ? 'on' : undefined} />)}</div>;

/** What somebody who got into this server would find, and how we went looking for it. */
export default function Vault() {
  return (
    <div className="onc cmp vlt">
      <NavGround />
      <header className="nav">
        <Link href="/" className="nav__brand" aria-label={`${NAME} home`}>
          <Mark id="vault" />
          <span className="grad">{NAME}</span>
        </Link>
        <nav className="nav__links" aria-label="Pages">
          <Link href="/dark">Watch a question</Link>
          <Link href="/private">Private</Link>
          <Link href="/signed">Signed answers</Link>
          <Link href="/compare">Compare</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Elsewhere />
        <div className="nav__cta">
          <Link href="/try" className="pill">Try it</Link>
        </div>
      </header>

      <main>
        <section className="vlt__top">
          <VaultDoor />
          <div>
            <h1><span className="lead">Break in.</span> Your questions aren’t here.</h1>
            <p>We broke into our own server while {asked} questions were on their way through it, and searched everything it had in memory. We found none of them.</p>
            <a className="pill" href="#search">How we searched</a>
          </div>
        </section>

        <section className="onc__part" id="search">
          <h2><span className="lead">The same search, twice.</span> Once with questions nobody sealed.</h2>
          <div className="vlt__two">
            <figure>
              <figcaption>Asked the way this site asks, sealed in the browser</figcaption>
              <p className="vlt__n"><b>{sealed.questions}</b> of {asked} questions found</p>
              <Cells found={sealed.questions} />
              <p>What was there: {sealed.boxes} locked boxes, and no key to them.</p>
            </figure>
            <figure>
              <figcaption>Sent as plain words, the way a website usually gets them</figcaption>
              <p className="vlt__n"><b>{open.questions}</b> of {asked} questions found</p>
              <Cells found={open.questions} />
              <p>So the search works. It finds what is there.</p>
            </figure>
          </div>
          <dl className="cmp__ends">
            <div>
              <dt>Ask</dt>
              <dd><p>{asked} questions go in from {sealed.visitors} internet addresses. Each has a word in it that exists nowhere else, and so will its answer.</p></dd>
            </div>
            <div>
              <dt>Break in</dt>
              <dd><p>While the answers are being written, the site’s program is made to write all it has in memory to a file: every string and every buffer, {mb(sealed.bytes)}.</p></dd>
            </div>
            <div>
              <dt>Search it</dt>
              <dd><p>We look for the {asked} words, and for the {asked} out of the answers. None is there. The {sealed.visitors} internet addresses are: this site counts free questions by them, for ten minutes.</p></dd>
            </div>
            <div>
              <dt>Once more, after</dt>
              <dd><p>When the answers have gone by, we search again. {after.boxes ? `${after.boxes} boxes are left.` : 'Now the boxes are gone, too.'}</p></dd>
            </div>
          </dl>
          <p className="onc__note">This was the code that answers on orrerynode.com, on a computer of our own, with a stand-in for the node and its model. We ran it on 2 January 2027, and every release runs it again.</p>
        </section>

        <section className="onc__part">
          <h2><span className="lead">Don’t take our word.</span> Break in on your own computer.</h2>
          <div className="cmp__code"><pre className="num">{BREAK_IN}</pre><CopyButton text={BREAK_IN} /></div>
          <p className="onc__note">It takes ten seconds once it is installed, and needs Node.js 22 and pnpm, but no model, wallet or account. Read it first: it is <a href={`${REPO_URL}/blob/main/node/devtools/breakin.ts`} target="_blank" rel="noreferrer">one file</a>.</p>
        </section>

        <section className="onc__part">
          <h2><span className="lead">What we do have,</span> and until when.</h2>
          <div className="vlt__wrap">
            <table className="vlt__shelves">
              <thead><tr><th scope="col">What</th><th scope="col">How it lies here</th><th scope="col">Until when</th></tr></thead>
              <tbody>{SHELVES.map((s) => <tr key={s.what}><th scope="row">{s.what}</th><td>{s.how}</td><td>{s.till}</td></tr>)}</tbody>
            </table>
          </div>
          <dl className="vlt__none">{NOT_HERE.map(([what, why]) => <div key={what}><dt>{what}</dt><dd>{why}</dd></div>)}</dl>
        </section>

        <section className="onc__part">
          <h2><span className="lead">Somebody does read it:</span> the computer that answers.</h2>
          <dl className="cmp__ends">
            <div>
              <dt>The one that answers</dt>
              <dd><p>It has the key to your box and opens it, because somebody has to. Its name stands on the answer. Our software writes no question and no answer to its disk, and only <Link href="/private">an enclave</Link> can prove what it runs.</p></dd>
            </div>
            <div>
              <dt>Ways in without a lock</dt>
              <dd><p>A question from a post on X, asked through a Solana Blink, reaches this site as plain words. So does one that a program sends that way. We hand it on and don’t write it down, but a Blink’s question is part of a web address, and our host logs those.</p></dd>
            </div>
          </dl>
          <p className="vlt__more"><Link href="/dark">Watch a real question go by <Arrow /></Link></p>
        </section>
      </main>
    </div>
  );
}
