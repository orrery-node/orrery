import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import HomeScreen from '@/components/HomeScreen';
import ShareIn from '@/components/ShareIn';
import TryBox from '@/components/TryBox';
import { NAME } from '@/brand';
import '../docs/docs.css';
import '../try/try.css';
import './app.css';

export const metadata: Metadata = {
  title: `Private AI on your phone, no app store, no account — ${NAME}`,
  description: `Keep ${NAME} on your home screen and ask an open model from there. Your phone seals each question to the computer that answers it, and the app keeps no list of what you asked unless you lock one there yourself. No app store, no account, no wallet.`,
};

/** Where the app on a phone opens (see manifest.ts). In a browser it also says how to put it there; opened from the home
 * screen it is the question box and nothing before it. */
export default function App() {
  return (
    <div className="docs tryp appp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="app" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">On your phone</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/models">Models</Link>
          <Link href="/network">Network</Link>
          <Link href="/private">Private</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
        <nav className="appp__nav" aria-label="In the app">
          <Link href="/models">Four at once</Link>
          <Link href="/run">Nodes</Link>
        </nav>
      </header>

      <main className="tryp__main">
        <div className="appp__web">
          <h1>
            <span className="lead">Private AI on your phone.</span> No app store, no account.
          </h1>
          <p className="d-lead">Keep this page on your home screen and it opens like any other app, straight to the question. Your phone seals what you ask to the computer that answers. That computer isn&apos;t told who asked, and this site can&apos;t read it.</p>
          <HomeScreen />
          <ShareIn />
          <h2 className="appp__first">Or ask it something first</h2>
        </div>
        <h1 className="appp__home">
          <span className="lead">Ask away.</span> The AI isn&apos;t told who you are.
        </h1>

        <TryBox />

        <p className="appp__keeps">The app keeps no list of what you ask, unless you tell it to: then your talks stay on the phone, locked with a passkey. Without that, close it and the conversation is gone from your phone. Notes you wrote about yourself stay on it until you remove them. The computer that answers does read your question, so leave out names it doesn&apos;t need. <Link href="/private">Who can read what</Link></p>
      </main>
    </div>
  );
}
