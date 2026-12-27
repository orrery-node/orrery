'use client';

import type { Attached } from '@/lib/attach';
import { shownWords, type Change } from '@/lib/versions';

const HOW = { changed: 'Changed', new: 'New', gone: 'Taken out' } as const;
/** As many as anybody reads one by one before asking to see the rest. */
const AT_ONCE = 12;
const count = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

function Row({ c }: { c: Change }) {
  return (
    <div>
      <dt>{HOW[c.how]}</dt>
      <dd>
        {c.at && <span className="num">{c.at}</span>}
        {shownWords(c.words).map((w, i) => <span key={i}>{i > 0 && ' '}{w.s === '-' ? <del data-short={w.say.length < 25 || undefined}>{w.say}</del> : w.s === '+' ? <ins data-short={w.say.length < 25 || undefined}>{w.say}</ins> : w.say}</span>)}
      </dd>
    </div>
  );
}

/** What was changed between two versions of a contract, word by word. */
export default function Changes({ pair, onTurn }: { pair: NonNullable<Attached['pair']>; onTurn?: () => void }) {
  const { changes, same, renumbered } = pair.found, n = (how: Change['how']) => changes.filter((c) => c.how === how).length;
  const say = [n('changed') && `${count(n('changed'), 'clause was', 'clauses were')} changed`, n('new') && `${n('new')} ${n('new') === 1 ? 'is' : 'are'} new`, n('gone') && `${n('gone')} ${n('gone') === 1 ? 'was' : 'were'} taken out`].filter(Boolean);
  return (
    <div className="kept__found kept__clauses kept__changes">
      <p><b>{changes.length ? say.join(', ') : 'Nothing was changed'}</b></p>
      {changes.length > 0 && <dl>{changes.slice(0, AT_ONCE).map((c, i) => <Row key={i} c={c} />)}</dl>}
      {changes.length > AT_ONCE && (
        <details>
          <summary>See the other {changes.length - AT_ONCE}</summary>
          <dl>{changes.slice(AT_ONCE).map((c, i) => <Row key={i} c={c} />)}</dl>
        </details>
      )}
      <p>
        {count(same, 'other clause says', 'other clauses say')} the same words in {pair.was.name} and in {pair.now.name}{renumbered > 0 && `, ${renumbered} of them under another number`}. Your browser compared them here, with no AI.
        {onTurn && changes.length > 0 && <> Is {pair.now.name} the older one? <button type="button" className="att__try" onClick={onTurn}>Turn them around</button></>}
      </p>
    </div>
  );
}
