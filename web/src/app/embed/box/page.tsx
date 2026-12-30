import type { Metadata } from 'next';
import PageBox from '@/components/PageBox';
import { NAME } from '@/brand';
import './box.css';

export const metadata: Metadata = {
  title: `Ask private AI about this page — ${NAME}`,
  description: 'A question box for other websites. The page it stands on can\u2019t read what is asked in it.',
  robots: { index: false, follow: false },
};

/** What public/private.js puts on somebody else's page. */
export default function BoxPage() {
  return <PageBox />;
}
