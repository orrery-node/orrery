import type { Labs, Test } from '@/lib/labs';

/** Where a number stands against its range, drawn. The words beside it say the same. */
function Mark({ t }: { t: Test }) {
  const one = /^(?:under|up to)/.test(t.range) ? 'upper' : /^(?:over|at least)/.test(t.range) ? 'lower' : 'both';
  return <i className="res__at" data-ends={one} aria-hidden="true">{t.at !== undefined && <b data-out={t.side ? true : undefined} style={{ left: `${t.at * 100}%` }} />}</i>;
}

function Row({ t }: { t: Test }) {
  return (
    <div>
      <dt>{t.name}{t.is && <small>{t.is}</small>}</dt>
      <dd>{/\d/.test(t.range) && <Mark t={t} />}</dd>
      <dd><b>{t.value}{t.unit === '%' && '%'}</b>{t.unit && t.unit !== '%' && ` ${t.unit}`}<small>{t.side === 'above' || t.side === 'below' ? `${t.side} ${t.range ? t.range.replace(/^\D+/, '') : 'the range'}` : t.side ? (/\d/.test(t.range) || !t.range ? `marked by the laboratory${t.range && `, ${t.range}`}` : `expected: ${t.range.toLowerCase()}`) : t.range}</small></dd>
    </div>
  );
}

/** What of a lab report is outside its range, as this browser found it, then the rest, and then all that ever goes of it. */
export default function Results({ l, stays, goes, photo, open }: { /** Read off a photo, by a computer that saw every line of it. */ photo?: boolean; l: Labs; /** Names and numbers that were found in its other lines. */ stays: string; /** The words the computer that answers reads. */ goes: string; open?: boolean }) {
  const rest = l.tests.filter((t) => !t.side), n = l.out.length;
  return (
    <div className="kept">
      <div className="kept__found kept__clauses kept__out res">
        <p><b>{n ? `${n} of ${l.tests.length} results ${n === 1 ? 'is' : 'are'} outside the range` : `All ${l.tests.length} results are inside their range`}</b></p>
        {n > 0 && <dl>{l.out.map((t, i) => <Row key={i} t={t} />)}</dl>}
        {rest.length > 0 && (
          <details>
            <summary>See the {n ? `${rest.length} inside it` : rest.length}</summary>
            <dl>{rest.map((t, i) => <Row key={i} t={t} />)}</dl>
          </details>
        )}
        <p>Your browser held each number against the range printed beside it, with no AI. It doesn&apos;t know how much any of it matters, and it can miss a test.</p>
      </div>
      <p><b>Only these tests, numbers and ranges go, whatever you ask.</b> Every other line of it {photo ? 'goes no further' : 'stays in this browser'}{stays && `, with ${stays} your browser found there`}. This site can&apos;t read any of it.</p>
      <details open={open}>
        <summary>See what it reads</summary>
        <pre>{goes}</pre>
      </details>
    </div>
  );
}
