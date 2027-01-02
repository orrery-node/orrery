import type { Metadata } from 'next';
import Link from 'next/link';
import DarkRoom from '@/components/DarkRoom';
import { NAME } from '@/brand';
import { board } from '@/lib/boardnow';
import './dark.css';

const TITLE = 'Ask in the dark';
const ABOUT = 'Turn off the light and ask an AI what you wouldn\u2019t say out loud. Your browser locks the question for one computer on Solana, and that computer can\u2019t see who asked.';

export const metadata: Metadata = {
  title: `Ask a private AI in the dark \u2014 ${NAME}`,
  description: ABOUT,
  openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-dark.jpg', width: 1280, height: 640, alt: 'A planet machine in brass and stone in a dark room, its lamp lit' }] },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', title: TITLE, description: ABOUT, images: ['/og-dark.jpg'] },
};

// The planets are the computers that answer at this moment.
export const dynamic = 'force-dynamic';

/** What each part of the machine is, in the order a question meets them. */
const PARTS = [
  { k: 'The lamp is you', v: 'The question is locked here, in your browser, with the key of one computer. What leaves is a closed box.' },
  { k: 'The arm is this site', v: 'It carries the box and pays for the answer. It has no key to the box, so it never reads the question or the answer.' },
  { k: 'The planet is somebody\u2019s computer', v: 'It opens the box, reads the question and answers. It hears from this site and not from you, and it is paid in USDC on Solana.' },
];

/** The machine from our films, in a browser, with a real question in it. */
export default async function DarkPage() {
  const seats = (await board()).rows.filter((r) => r.live && !r.mute).slice(0, 5).map((r) => ({ address: r.address, name: r.name }));
  return (
    <main className="dk">
      <DarkRoom seats={seats} />
      <section className="dk__parts" aria-labelledby="dk-parts">
        <h2 id="dk-parts">What the machine shows</h2>
        <dl>{PARTS.map((p) => <div key={p.k}><dt>{p.k}</dt><dd>{p.v}</dd></div>)}</dl>
        <p>There is room for another planet. <Link href="/run">Put your computer on it</Link>, or read <Link href="/private">who can read what</Link>.</p>
      </section>
    </main>
  );
}
