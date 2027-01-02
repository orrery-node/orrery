// Six pages that read a file of yours, as the six things that stand for them. They come after the question box and the dark
// room: somebody who has no question yet mostly has one of these files. Under them three that need none: taps a page
// could leak through, a postcard and a form to write a question on, for whoever isn't sure yet that it matters where they ask. Pictures only, no script.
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
/** For these nobody has to bring a thing. */
export const CARDS: Piece[] = [
  { of: 'leak', asks: 'Can the page leak it?', says: 'It tries, in eight real ways, and your browser stops each one', shows: 'Eight brass taps on one pipe, all running ink into glasses, and the green wheel that shuts them', size: [2528, 800] },
  { of: 'vpn', asks: 'Does a VPN hide what you ask?', says: 'Write it on a postcard, switch the VPN on, and read what still arrives', shows: 'A postcard with somewhere else stamped over the address it came from, and the question still readable', size: [1240, 800] },
  { of: 'at-work', asks: 'Can your boss read it?', says: 'Write it on a form with carbon paper under it, and see who gets a copy', shows: 'A clipboard whose top sheet is lifted, and the yellow copy for the employer under it', size: [1240, 800] },
];

function Row({ of }: { of: Piece[] }) {
  return (
    <ul className="bench__row">
      {of.map((p) => (
        <li key={p.of} className={`bench__piece bench__piece--${p.of}`}>
          <Link href={`/${p.of}`}>
            <img src={`/bench/${p.of}.webp`} alt={p.shows} width={p.size[0]} height={p.size[1]} loading="lazy" decoding="async" />
            <span className="bench__words"><b>{p.asks}</b><span>{p.says}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Bench() {
  return (
    <section className="bench" id="bring" aria-labelledby="bring-h">
      <div className="bench__head">
        <h2 id="bring-h"><span className="lead">Bring a file.</span> See what it says about you.</h2>
        <p>Your browser works these out by itself, and the file stays with you. Ask the private AI about it, and what it needs to read leaves sealed.</p>
      </div>
      <Row of={PIECES} />
      <h3 className="bench__then"><span className="lead">No file?</span> Write one question and watch who gets it.</h3>
      <Row of={CARDS} />
    </section>
  );
}
