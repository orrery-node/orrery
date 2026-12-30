import { inMoney, type Ask, type Bill, type Item } from '@/lib/charges';

function Worth({ a, is }: { a: Ask; is?: string }) {
  return (
    <div>
      <dt>{a.name}{is && <small>{is}</small>}</dt>
      <dd>{a.say}</dd>
      <dd className="num">{inMoney(a.cents)}</dd>
    </div>
  );
}
const dayOf = (on: number): string => new Date(on * 86_400_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const Line = ({ i }: { i: Item }) => (
  <div>
    <dt>{i.name}{i.is && <small>{i.is}</small>}</dt>
    <dd>{[i.on !== undefined && dayOf(i.on), i.code, i.times && `${i.times} times`].filter(Boolean).join(', ')}</dd>
    <dd className="num">{inMoney(i.cents)}</dd>
  </div>
);

/** What on a medical bill is worth a question, as this browser found it, then every charge, and then all that ever goes of it. */
export default function Charges({ b, stays, goes, photo, open }: { /** Read off a photo, by a computer that saw every line of it. */ photo?: boolean; b: Bill; /** Names and numbers that were found in its other lines. */ stays: string; /** The words the computer that answers reads, with each question. */ goes: string; open?: boolean }) {
  const n = b.ask.length, isOf = (a: Ask) => b.items.find((i) => i.name === a.name && i.code === a.code)?.is;
  return (
    <div className="kept">
      <div className="kept__found kept__clauses kept__out bill">
        <p><b>{b.worth ? `${inMoney(b.worth)} of this bill is worth a question` : n ? 'One thing on this bill is worth a question' : `Nothing stands out on the ${b.items.length} lines of this bill`}</b>{b.worth > 0 && `, out of ${inMoney(b.sum)} on ${b.items.length} lines`}</p>
        {n > 0 && <dl>{b.ask.map((a, i) => <Worth key={i} a={a} is={isOf(a)} />)}</dl>}
        {b.said !== undefined && b.said !== b.sum && <p>Its lines add up to {inMoney(b.sum)}, and the bill says {inMoney(b.said)}.</p>}
        <details>
          <summary>See all {b.items.length} charges</summary>
          <dl>{b.items.map((i, k) => <Line key={k} i={i} />)}</dl>
        </details>
        <p>Your browser went through it by dates, codes and sums, with no AI. That something is here doesn&apos;t make it wrong: two scans in a day can be right. It can miss a line too.</p>
      </div>
      <p><b>Only charges go, whatever you ask.</b> Each question below takes along what was found for it. One you write takes the list of charges, with day 1 and day 2 for the dates. Every other line {photo ? 'goes no further' : 'stays in this browser'}{stays && `, with ${stays} your browser found there`}. This site can&apos;t read any of it.</p>
      <details open={open}>
        <summary>See what it reads</summary>
        <pre>{goes}</pre>
      </details>
    </div>
  );
}
