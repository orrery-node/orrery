// Six pages that read a file of yours, as the six things that stand for them. They come after the question box and the dark
// room: somebody who has no question yet mostly has one of these files. Pictures only, no script.
import Link from 'next/link';
import './bench.css';

export type Piece = { of: string; asks: string; says: string; shows: string; size: [number, number] };
export const PIECES: Piece[] = [
  { of: 'history', asks: 'What did you tell ChatGPT?', says: 'Your export, month by month, and the passwords in it', shows: 'A wooden card drawer labelled ChatGPT, pulled out and full of cards', size: [1296, 800] },
  { of: 'resume', asks: 'What will they ask you first?', says: 'Your résumé, with its gaps on a calendar', shows: 'A résumé on a desk with green strips over the name and the employers', size: [632, 800] },
  { of: 'signed', asks: 'Did an AI really say that?', says: 'An answer saved here, and whether its seal still holds', shows: 'A seal of green wax on a letter', size: [632, 800] },
  { of: 'chat', asks: 'Who always writes first?', says: 'A WhatsApp chat on a clock, and who keeps whom waiting', shows: 'The brass drum of a music box, a pin for every message', size: [856, 800] },
  { of: 'secrets', asks: 'Is there a key in there?', says: 'A .env or a log, and what each key opens', shows: 'A wooden key board with a red tag over each key', size: [632, 800] },
  { of: 'heard', asks: 'Who else hears what you type?', says: 'Your browser’s recording of any AI’s page, and every address that got your words', shows: 'Five brass horns turned to one sentence, each with a strip of paper it wrote down', size: [1080, 800] },
];

export default function Bench() {
  return (
    <section className="bench" id="bring" aria-labelledby="bring-h">
      <div className="bench__head">
        <h2 id="bring-h"><span className="lead">Bring a file.</span> See what it says about you.</h2>
        <p>Your browser works these out by itself, and the file stays with you. Ask the private AI about it, and what it needs to read leaves sealed.</p>
      </div>
      <ul className="bench__row">
        {PIECES.map((p) => (
          <li key={p.of} className={`bench__piece bench__piece--${p.of}`}>
            <Link href={`/${p.of}`}>
              <img src={`/bench/${p.of}.webp`} alt={p.shows} width={p.size[0]} height={p.size[1]} loading="lazy" decoding="async" />
              <span className="bench__words"><b>{p.asks}</b><span>{p.says}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
