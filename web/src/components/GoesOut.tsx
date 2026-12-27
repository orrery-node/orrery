'use client';

import type { ReactNode } from 'react';
import { dayOf, inAYear, money, type Comes, type Statement } from '@/lib/statement';

/** As many as anybody reads one by one before asking to see the rest. */
const AT_ONCE = 14;

function Row({ c, sign, ended }: { c: Comes; sign: string; ended?: boolean }) {
  return (
    <div>
      <dt>{c.who}</dt>
      <dd>
        {c.varies && 'about '}{c.was !== undefined && <><del>{money(c.was, sign)}</del> </>}<b>{money(c.cents, sign)}</b> every {c.every}
        {c.since !== undefined && <>, <span>since {dayOf(c.since)}</span></>}
      </dd>
      <dd className="num">{ended ? `last on ${dayOf(c.last)}` : `${money(c.year, sign)} a year`}</dd>
    </div>
  );
}

/** What leaves an account by itself, as this browser found it in the statement. */
export default function GoesOut({ s, between = 0, more }: { s: Statement; /** Payments from one account to another, which are left out. */ between?: number; more?: ReactNode }) {
  const fees = s.fees.reduce((n, f) => n + f.cents, 0), up = s.comes.filter((c) => c.was !== undefined && c.was < c.cents).length;
  return (
    <div className="kept__found kept__clauses kept__out">
      <p><b>{s.comes.length ? `${money(inAYear(s), s.sign)} a year goes out by itself` : s.fixed.length ? 'Nothing here comes back but rent, loans and transfers' : 'Nothing in it comes back yet'}</b>{up > 0 && `, and ${up === 1 ? 'one of these costs' : `${up} of these cost`} more than before`}</p>
      {s.comes.length > 0 && <dl>{s.comes.slice(0, AT_ONCE).map((c, i) => <Row key={i} c={c} sign={s.sign} />)}</dl>}
      {s.comes.length > AT_ONCE && (
        <details>
          <summary>See the other {s.comes.length - AT_ONCE}</summary>
          <dl>{s.comes.slice(AT_ONCE).map((c, i) => <Row key={i} c={c} sign={s.sign} />)}</dl>
        </details>
      )}
      {(s.fixed.length > 0 || s.ended.length > 0) && (
        <details>
          <summary>{[s.fixed.length && 'Rent, loans and transfers', s.ended.length && `${s.ended.length} that stopped`].filter(Boolean).join(', and ')}</summary>
          <dl>
            {s.fixed.map((c, i) => <Row key={i} c={c} sign={s.sign} />)}
            {s.ended.map((c, i) => <Row key={`e${i}`} c={c} sign={s.sign} ended />)}
          </dl>
        </details>
      )}
      <p>
        {fees > 0 && <>The bank took {money(fees, s.sign)} in fees. </>}Your browser went through {s.rows} lines, {dayOf(s.from)} to {dayOf(s.to)}, by dates and amounts, with no AI. It can miss a charge that changes a lot, and one seen once isn&apos;t in it.{between > 0 && ` ${between === 1 ? 'A payment' : `${between} payments`} from one of these accounts to another ${between === 1 ? 'is' : 'are'} left out.`} {more}
      </p>
    </div>
  );
}
