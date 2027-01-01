'use client';

import Link from 'next/link';
import { useState } from 'react';
import ShareHolding from './ShareHolding';
import { amountIn, gets, needed, nextUp, shareSaid, SQUARES, type Step, type TierNode } from '@/lib/holding';

const n = (x: number) => x.toLocaleString('en-US');
const pct = (bp: number) => `${bp / 100}%`;
/** Names shown before the rest is a number. */
const NAMED = 5;

/** An amount of $OREY and what it gets, worked out here in the page. Nothing is looked up and nothing is sent. */
export default function Holding({ supply, steps, nodes, half, ticker }: { supply: number; steps: Step[]; nodes: TierNode[]; /** Half of what this site's own desk is paid is set aside for holders. */ half: boolean; ticker: string }) {
  const [typed, setTyped] = useState(n(needed(supply, 10)));
  const amount = Math.min(amountIn(typed) ?? 0, Math.floor(supply)), wrong = typed.trim() !== '' && amountIn(typed) === null;
  const lit = (amount * 10_000) / supply, g = gets(steps, nodes, amount, supply), next = nextUp(steps, nodes, amount, supply);
  const marks = new Map(steps.map((s) => [s.bp, s.asks]));
  const set = (squares: number) => setTyped(n(needed(supply, squares)));
  const first = needed(supply, 1);

  return (
    <section className="hold" aria-label={`What an amount of ${ticker} gets`}>
      <div className="hold__side">
        <div className="hold__own">
          <label htmlFor="hold-n">Say you hold</label>
          <span className="hold__in">
            <input id="hold-n" className="num" value={typed} inputMode="decimal" autoComplete="off" spellCheck={false} aria-invalid={wrong} aria-describedby="hold-share"
              onChange={(e) => setTyped(e.target.value)} onBlur={() => amountIn(typed) !== null && setTyped(n(amount))} />
            <span>${ticker}</span>
          </span>
          <span id="hold-share" className="hold__share" role="status">{wrong ? 'A number, like 250,000 or 1.5m' : <><b className="num">{shareSaid(amount, supply)}</b> of all there is</>}</span>
        </div>

        <div className="hold__field" aria-hidden="true">
          {Array.from({ length: SQUARES }, (_, i) => {
            const part = Math.max(0, Math.min(1, lit - i)), mark = marks.get(i + 1);
            return (
              <span key={i} className={`hold__sq${part >= 1 ? ' is-full' : ''}${mark ? ' is-mark' : ''}`} style={part > 0 && part < 1 ? { backgroundImage: `linear-gradient(to right, var(--green) ${part * 100}%, transparent ${part * 100}%)` } : undefined} onClick={() => set(i + 1)}>
                {mark ? <i>{pct(i + 1)}</i> : null}
              </span>
            );
          })}
        </div>
        <input className="hold__slide" type="range" min={0} max={SQUARES} step={1} value={Math.min(SQUARES, Math.floor(lit + 1e-9))} onChange={(e) => set(Number(e.target.value))} aria-label="Share of the supply" aria-valuetext={`${shareSaid(amount, supply)} of the supply`} />
        <p className="hold__note">One square is 0.01% of all ${ticker}, <span className="num">{n(first)}</span> of them. The number stays in this page, and no wallet is looked up.</p>
      </div>

      <div className="hold__gets">
        <dl>
          {steps.length > 0 && (
            <div>
              <dt><b>{g.asks}</b> private questions a day, on us</dt>
              <dd>
                {g.asks ? 'Your wallet signs one line that moves nothing. Each question then goes out with a pass that says a holder is asking, and not which one. They come out of a daily pot, filled again at 00:00 UTC.' : `They start at ${pct(steps[steps.length - 1].bp)}, which is ${n(first)} $${ticker}.`}{' '}
                <Link href="/try#holders">Ask yours</Link>
              </dd>
            </div>
          )}
          <div>
            <dt><b>{pct(g.off)}</b> {g.at.length === 1 ? 'less for every answer, at one node' : g.at.length ? `less for every answer, at ${g.at.filter((x) => x.off === g.off).length === g.at.length ? '' : 'the best of '}${g.at.length} nodes` : 'off the price of an answer'}</dt>
            <dd>
              {g.at.length ? (
                <>
                  {g.at.slice(0, NAMED).map((x, i) => (
                    <span key={x.address}>{i ? ', ' : ''}<Link href={`/address/${x.address}`}>{x.name}</Link>{x.off === g.off ? '' : ` (${pct(x.off)})`}</span>
                  ))}
                  {g.at.length > NAMED ? ` and ${g.at.length - NAMED} more` : ''}. Pay from the wallet that holds, and the node charges the lower price by itself.
                </>
              ) : nodes.length ? 'Nodes write in their own price lists from which share they charge less.' : 'The nodes’ price lists could not be read just now.'}
            </dd>
          </div>
          {half && (
            <div>
              <dt><b>Half</b> of every payment at our desk, set aside for holders</dt>
              <dd>In USDC, split by how much each wallet holds. Nothing to stake, sign or claim. <Link href="/docs#paid">How it is divided</Link></dd>
            </div>
          )}
        </dl>
        <p className="hold__next" role="status">
          {next ? <>With <b className="num">{n(next.more)}</b> more it is {[next.asks > g.asks && steps.length ? `${next.asks} questions a day` : '', next.off > g.off ? `${pct(next.off)} less` : ''].filter(Boolean).join(' and ') || 'less at more nodes'}.</> : 'That is every step there is today.'}
        </p>
        <ShareHolding key={`${g.asks} ${g.off}`} steps={steps} nodes={nodes} amount={amount} supply={supply} ticker={ticker} />
      </div>
    </section>
  );
}
