import { useMemo, useState } from 'react';
import { DAY, HOUR, sayDay, sayQuiet, sayTime, sayWait, type Rhythm, type Said } from '@/lib/rhythm';

/** The picture starts at six in the morning, so that a night stays in one piece. */
const WIDE = 1000, TALL = 288, clock = (at: number) => ((at / HOUR + 18) % 24) / 24;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** Every message of a chat as a dot, where its day and its hour meet, and what the times say about who wrote them. */
export default function Beat({ r }: { r: Rhythm }) {
  const [near, setNear] = useState<Said | null>(null), first = Math.floor(r.said[0].at / DAY) * DAY, span = Math.max(DAY, r.said[r.said.length - 1].at - first + DAY / 2);
  const x = (at: number) => ((at - first) / span) * WIDE, y = (at: number) => 8 + clock(at) * (TALL - 16);
  // Two people who answer within a minute stand side by side and not on top of each other.
  const people = r.people.slice(0, 6), side = new Map(people.map((p, i) => [p.who, (i - (Math.min(people.length, 3) - 1) / 2) * 7])), rest = r.people.slice(6), [top] = [...r.people].sort((a, b) => b.starts - a.starts), two = r.people.length === 2;
  const dots = useMemo(() => people.map((p) => r.said.filter((s) => s.who === p.who).map((s) => `M${(x(s.at) + side.get(p.who)!).toFixed(1)} ${y(s.at).toFixed(1)}h0`).join('')), [r]); // eslint-disable-line react-hooks/exhaustive-deps
  const months = useMemo(() => { const out: { at: number; says: string }[] = [], d = new Date(first); d.setUTCDate(1); for (let i = 0; i < 400 && d.getTime() < first + span; i++, d.setUTCMonth(d.getUTCMonth() + 1)) if (d.getTime() >= first) out.push({ at: d.getTime(), says: MONTHS[d.getUTCMonth()] }); const every = Math.ceil(out.length / 8); return out.filter((_, i) => i % every === 0); }, [first, span]);
  const find = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top; let best: Said | null = null, far = 26 ** 2;
    for (const s of r.said) { const d = (((x(s.at) + (side.get(s.who) ?? 0)) / WIDE) * b.width - px) ** 2 + ((y(s.at) / TALL) * b.height - py) ** 2; if (d < far) { far = d; best = s; } }
    if (best !== near) setNear(best);
  };
  const last = r.left[r.left.length - 1];
  return (
    <div className="kept__found kept__clauses kept__out beat">
      <p>
        <b>{top.starts / r.talks >= 0.6 || (!two && top.starts / r.talks >= 0.4) ? `${top.who} writes first in ${top.starts} of ${r.talks} conversations` : two ? 'You start about as often as each other' : 'Nobody is always the one who starts'}</b>
      </p>
      <div className="beat__sky" role="img" aria-label={`${r.said.length} messages from ${sayDay(r.said[0].at, true)} to ${sayDay(r.said[r.said.length - 1].at, true)}, each a dot at its day and hour. The list below says what they come to.`} onPointerMove={find} onPointerDown={find} onPointerLeave={() => setNear(null)}>
        <svg viewBox={`0 0 ${WIDE} ${TALL}`} preserveAspectRatio="none" aria-hidden="true">
          {r.quiet && <rect className="beat__quiet" x={x(r.quiet.from)} width={Math.max(2, x(r.quiet.to) - x(r.quiet.from))} y="0" height={TALL} />}
          {[0.25, 0.5, 0.75].map((k) => <path key={k} className="beat__line" d={`M0 ${8 + k * (TALL - 16)}H${WIDE}`} />)}
          {dots.map((d, i) => <path key={people[i].who} className="beat__dots" data-who={Math.min(i, 2)} d={d} />)}
          {r.left.map((l, i) => <path key={i} className="beat__left" d={`M${(x(l.at) + (side.get(l.who) ?? 0)).toFixed(1)} ${y(l.at).toFixed(1)}h0`} />)}
          {near && <path className="beat__near" d={`M${(x(near.at) + (side.get(near.who) ?? 0)).toFixed(1)} ${y(near.at).toFixed(1)}h0`} />}
        </svg>
        {r.quiet && <span className="beat__says" style={{ left: `${((x(r.quiet.from) + x(r.quiet.to)) / 2 / WIDE) * 100}%` }}>{sayQuiet(r.quiet.to - r.quiet.from)}</span>}
        {['6 am', 'noon', '6 pm', 'midnight'].map((t, i) => <i key={t} style={{ top: `${((i * 0.25 * (TALL - 16)) / TALL) * 100}%` }}>{t}</i>)}
      </div>
      <div className="beat__months" aria-hidden="true">{months.map((m) => <span key={m.at} style={{ left: `${(x(m.at) / WIDE) * 100}%` }}>{m.says}</span>)}</div>
      <p className="beat__one" aria-live="off">{near ? <><b>{near.who}</b>, {sayDay(near.at)} at {sayTime(near.at)}: {near.text.slice(0, 140)}</> : r.left.length ? 'Each dot is a message. A ring is a question nobody answered for six hours or more.' : 'Each dot is a message.'}</p>
      <dl>
        {people.map((p, i) => (
          <div key={p.who} data-who={Math.min(i, 2)}>
            <dt>{p.who}</dt>
            <dd><i className="dates__at" aria-hidden="true"><b style={{ left: 0, width: `${(p.starts / r.talks) * 100}%` }} /></i></dd>
            <dd><b>starts {p.starts} of {r.talks}</b><small>{[`${p.said} messages`, p.wait !== null && `answers in ${sayWait(p.wait)}`, p.sorry > 0 && `sorry ${p.sorry === 1 ? 'once' : `${p.sorry} times`}`, p.left > 0 && `${p.left} question${p.left === 1 ? '' : 's'} unanswered`].filter(Boolean).join(', ')}</small></dd>
          </div>
        ))}
      </dl>
      <p>
        {rest.length > 0 && <>{rest.length} more {rest.length === 1 ? 'person' : 'people'} wrote less. </>}
        {r.quiet && <>The longest silence was {sayQuiet(r.quiet.to - r.quiet.from)}, from {sayDay(r.quiet.from)} to {sayDay(r.quiet.to)}, and {r.quiet.broke} broke it. </>}
        {last && <>The last question left standing is {last.who}&rsquo;s, on {sayDay(last.at)}: &ldquo;{last.text.slice(0, 90)}{last.text.length > 90 ? '…' : ''}&rdquo; </>}
        Your browser counted this from the times, with no AI. After six hours without a word the next message counts as a new conversation.
      </p>
    </div>
  );
}
