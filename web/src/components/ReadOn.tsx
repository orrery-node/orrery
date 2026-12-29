import Link from 'next/link';
import type { Page } from '@/lib/itself';

/** Under an answer about Orrery itself: the pages the answer was made from. The model wrote the answer, and these did not. */
export default function ReadOn({ pages }: { pages?: Page[] }) {
  if (!pages?.length) return null;
  return (
    <p className="readon">
      From this site: {pages.map((p, i) => <span key={p.go}>{i > 0 && ', '}<Link href={p.go}>{p.name}</Link></span>)}
    </p>
  );
}
