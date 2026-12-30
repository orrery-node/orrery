import { askedOf } from '@/lib/notes';

/** A question, and under it the notes that went along with it. */
export default function Asked({ q, as: As = 'h2' }: { q: string; as?: 'h2' | 'h3' }) {
  const { q: asked, about } = askedOf(q);
  return (
    <>
      <As>{asked}</As>
      {about.length > 0 && <p className="along"><span>With it went, from your notes:</span> {about.join(' \u00b7 ')}</p>}
    </>
  );
}
