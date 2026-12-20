import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { NAME, SITE_URL } from '@/brand';
import './globals.css';
import './site.css';

const sans = localFont({ src: '../fonts/instrument-sans-latin.woff2', weight: '400 700', variable: '--font-sans', display: 'swap' });
const mono = localFont({ src: '../fonts/geist-mono-latin.woff2', weight: '100 900', variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `${NAME} — AI inference, peer to peer`,
  description: `${NAME} is a peer-to-peer AI inference network on Solana. A router on your computer picks a provider for every request and pays it directly. The program takes 0%.`,
  openGraph: {
    title: `${NAME} — AI inference, peer to peer`,
    description: 'A router on your computer, providers anyone can run, payments straight to them on Solana. Zero cut in between.',
    images: [{ url: '/og.jpg', width: 1280, height: 640, alt: `${NAME}: AI inference, peer to peer. Zero cut in between.` }],
  },
  twitter: { card: 'summary_large_image', site: '@OrreryNode', creator: '@OrreryNode', images: ['/og.jpg'] },
};

export const viewport: Viewport = { themeColor: '#000000', colorScheme: 'dark' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        {children}
      </body>
    </html>
  );
}
