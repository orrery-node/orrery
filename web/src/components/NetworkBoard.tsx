'use client';

import Link from 'next/link';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { modelPath, plain } from '@/lib/models';
import { aPicture } from '@/lib/listings';
import { dollars, firstWord, inOrder, modelBoard, perMillion, type BoardRow, type Landed, type Sort } from '@/lib/board';
import { statusAt } from '@/lib/wake';

type Answer = { at: number; model: string; provider: string; inputTokens: number; outputTokens: number; cost: string; ttftMs: number; sealed: boolean };
type Line = { at: number; key: string; kind: 'answer' | 'paid' | 'listed'; node: string; address?: string; a?: Answer };

const SORTS: { k: Sort; label: string }[] = [
  { k: 'paid', label: 'Paid' },
  { k: 'fastest', label: 'Fastest' },
  { k: 'cheapest', label: 'Cheapest' },
  { k: 'newest', label: 'Newest' },
];
const KIND: Record<Line['kind'], string> = { answer: 'Answer', paid: 'Payout', listed: 'Listing' };
const SHOWN = 22;

const short = (a: string) => `${a.slice(0, 4)}\u2026${a.slice(-4)}`;
const solscan = (a: string) => `https://solscan.io/account/${a}`;
const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const age = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86_400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86_400)}d`;
};

/** Every node on the network as it is: its prices and payouts from its account on Solana, its first-word time and the
 * answers beside it from this site's own router. `at` is when the server drew it, so the first paint agrees with it. */
export default function NetworkBoard({ rows, landed, at }: { rows: BoardRow[]; landed: Landed[]; at: number }) {
  const [sort, setSort] = useState<Sort>('paid');
  const [model, setModel] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  /** The models the demo asks for a visitor right now. */
  const [askable, setAskable] = useState<ReadonlySet<string>>(new Set());
  const [now, setNow] = useState(at);

  useEffect(() => {
    let stop = false, since = Date.now();
    const load = () =>
      fetch(statusAt(Date.now() - since))
        .then((r) => r.json())
        .then((j: { recent?: Answer[]; models?: string[] }) => {
          if (stop) return;
          setAnswers(j.recent ?? []);
          setAskable(new Set(j.models ?? []));
        })
        .catch(() => undefined);
    load();
    const back = () => { if (!document.hidden) since = Date.now(); };
    document.addEventListener('visibilitychange', back);
    setNow(Date.now());
    const poll = setInterval(() => !document.hidden && load(), 10_000);
    const tick = setInterval(() => !document.hidden && setNow(Date.now()), 1000);
    return () => { stop = true; document.removeEventListener('visibilitychange', back); clearInterval(poll); clearInterval(tick); };
  }, []);

  const shown = useMemo(() => inOrder(rows, sort, model), [rows, sort, model]);
  const models = useMemo(() => modelBoard(rows), [rows]);
  const lines = useMemo<Line[]>(() => [
    ...answers.map((a): Line => ({ at: a.at, key: `a${a.at}${a.provider}`, kind: 'answer', node: a.provider, address: rows.find((r) => r.name === a.provider)?.address, a })),
    ...landed.map((l): Line => ({ at: l.at, key: `${l.kind}${l.address}`, kind: l.kind, node: l.node, address: l.address })),
  ].sort((x, y) => y.at - x.at).slice(0, SHOWN), [answers, landed, rows]);

  const top = Math.max(1, ...rows.map((r) => Number(r.paidUnits)));
  const up = rows.filter((r) => r.live && !r.mute).length;
  const quick = rows.filter((r) => r.live && !r.mute && r.firstWordMs !== null).sort((a, b) => a.firstWordMs! - b.firstWordMs!)[0];

  return (
    <section className="nt" aria-label="Every node on the network">
      <div className="nt__bar">
        <div className="nt__title">
          <span className="nt__dot is-live" aria-hidden="true" />
          <span>Live on Solana</span>
        </div>
        <div className="nt__controls">
          <div className="nt__tabs" role="tablist" aria-label="Order the nodes by">
            {SORTS.map((s) => (
              <button key={s.k} role="tab" aria-selected={sort === s.k} className={sort === s.k ? 'is-on' : ''} onClick={() => setSort(s.k)}>{s.label}</button>
            ))}
          </div>
          <label className="nt__select">
            <span className="sr">Model</span>
            <select value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="">All models</option>
              {models.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
            </select>
          </label>
        </div>
      </div>

      <dl className="nt__stats">
        <div><dt>Nodes listed</dt><dd className="num">{rows.length}</dd></div>
        <div><dt>Answering now</dt><dd className="num">{up}</dd></div>
        <div><dt>Models served</dt><dd className="num">{models.length}</dd></div>
        <div><dt>Payouts on Solana</dt><dd className="num">{rows.reduce((n, r) => n + r.payouts, 0).toLocaleString('en-US')}</dd></div>
        <div><dt>Soonest first word</dt><dd className="num">{firstWord(quick?.firstWordMs ?? null)}</dd></div>
        <div><dt>Cut in between</dt><dd className="num green">0%</dd></div>
      </dl>

      <div className="nt__body">
        <div className="nt__board">
          <div className="nt__scroll">
            <table className="nt__table">
              <thead>
                <tr>
                  <th className="nt__rank">#</th>
                  <th>Node</th>
                  <th className="nt__hide-s">{model ? `${model}, per M in / out` : 'Serves'}</th>
                  <th className="r">Paid to it</th>
                  <th className="r nt__hide-m">Payouts</th>
                  <th className="r nt__hide-m">Channels</th>
                  <th className="r nt__hide-s">First word</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const m = model ? r.models.find((x) => x.id === model) : null, isOpen = open === r.address;
                  const toggle = () => setOpen(isOpen ? null : r.address);
                  return (
                    <Fragment key={r.address}>
                      <tr className={`${isOpen ? 'is-open' : ''}${r.live ? '' : ' is-off'}`} onClick={toggle}>
                        <td className="nt__rank num">{String(r.n).padStart(2, '0')}</td>
                        <td>
                          <button className="nt__node" aria-expanded={isOpen} onClick={(e) => { e.stopPropagation(); toggle(); }}>
                            <span className="nt__name">
                              <i className={r.live && !r.mute ? 'nt__up-dot is-live' : 'nt__up-dot'} aria-hidden="true" />
                              {r.name}
                              {r.enclave && <span className="nt__tag">enclave</span>}
                              {r.team ? <span className="nt__tag">team</span> : r.newcomer && r.live ? <span className="nt__tag">first week</span> : null}
                            </span>
                            <span className="nt__meta">{!r.live ? 'off right now' : r.mute ? 'its model is not answering right now' : r.way ?? `listed ${day(r.listedAt)}`}</span>
                          </button>
                        </td>
                        <td className="nt__hide-s nt__serves">
                          {m ? <span className="num">{m.picture ? `${aPicture(m.output)} a picture` : `${perMillion(m.input)} / ${perMillion(m.output)}`}</span> : r.models.length ? (
                            <>
                              <span className="nt__chip">{r.models[0].id}</span>
                              {r.models.length > 1 ? <span className="nt__more">+{r.models.length - 1}</span> : null}
                            </>
                          ) : '\u2014'}
                        </td>
                        <td className="r nt__earned">
                          <span className="nt__bar-fill" style={{ width: `${(Number(r.paidUnits) / top) * 100}%` }} aria-hidden="true" />
                          <span className={r.paidUnits === '0' ? 'num' : 'num green'}>{dollars(r.paidUnits)}</span>
                        </td>
                        <td className="r num nt__hide-m">{r.payouts.toLocaleString('en-US')}</td>
                        <td className="r num nt__hide-m">{r.channels.toLocaleString('en-US')}</td>
                        <td className="r num nt__hide-s">{firstWord(r.firstWordMs)}</td>
                      </tr>
                      {isOpen ? (
                        <tr className="nt__detail">
                          <td colSpan={7}>
                            <div className="nt__detail-grid nt__detail-grid--two">
                              <div>
                                <p className="nt__h">Its price list, held to a hash on Solana. Dollars per million tokens</p>
                                {r.models.length ? (
                                  <table className="nt__mini">
                                    <thead><tr><th>Model</th><th className="r">In</th><th className="r">Out</th><th className="r nt__hide-s">Reads</th><th className="r"><span className="sr">Ask it</span></th></tr></thead>
                                    <tbody>
                                      {r.models.map((x) => (
                                        <tr key={x.id}>
                                          <td>{x.id}</td>
                                          {x.picture ? <td className="r num" colSpan={2}>{aPicture(x.output)} a picture</td> : <><td className="r num">{perMillion(x.input)}</td>
                                          <td className="r num">{x.output ? perMillion(x.output) : '\u2014'}</td></>}
                                          <td className="r num nt__hide-s">{x.context && !x.picture ? `${Math.round(x.context / 1024)}K` : '\u2014'}</td>
                                          <td className="r">{plain(x.id) && <Link href={modelPath(x.id)} className="nt__ask">{askable.has(x.id) ? 'Ask it' : 'Its page'}</Link>}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                ) : <p className="nt__none">Shown again when the node answers.</p>}
                              </div>
                              <dl className="nt__facts">
                                <div><dt>Account</dt><dd className="num"><a href={solscan(r.address)} target="_blank" rel="noopener noreferrer">{short(r.address)}</a></dd></div>
                                <div><dt>Listed</dt><dd>{day(r.listedAt)}, number {r.n}</dd></div>
                                <div><dt>Last payout</dt><dd>{r.lastPaidAt ? `${age(now - r.lastPaidAt)} ago` : 'none yet'}</dd></div>
                                <div><dt>Questions</dt><dd>{r.enclave ? 'sealed to its enclave' : 'sealed to its own key'}</dd></div>
                                {r.answers > 0 && <div><dt>{r.answers === 1 ? 'First word, last answer' : `First word, middle of ${Math.min(r.answers, 25)}`}</dt><dd className="num">{firstWord(r.firstWordMs)}</dd></div>}
                                <div><dt>Its page</dt><dd><Link href={`/address/${r.address}`}>Every channel it was paid through</Link></dd></div>
                              </dl>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
                <tr className="nt__next">
                  <td className="nt__rank num">{String(rows.length + 1).padStart(2, '0')}</td>
                  <td colSpan={6}><Link href="/run">This row is open. <span>List the computer you are on</span></Link></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="nt__models">
            <p className="nt__h">Every model on the network</p>
            <div className="nt__scroll">
              <table className="nt__table nt__table--models">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="r nt__hide-s">Nodes</th>
                    <th className="r">Lowest in / out, per M</th>
                    <th className="nt__hide-s">Soonest first word</th>
                    <th className="r"><span className="sr">Ask it</span></th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m.id} className={model === m.id ? 'is-open' : ''} onClick={() => setModel(model === m.id ? '' : m.id)}>
                      <td><button className="nt__node" onClick={(e) => { e.stopPropagation(); setModel(model === m.id ? '' : m.id); }}><span className="nt__name">{m.id}</span></button></td>
                      <td className="r num nt__hide-s">{m.nodes}</td>
                      <td className="r num">{m.picture ? `${aPicture(m.low.output)} a picture` : `${perMillion(m.low.input)} / ${m.low.output ? perMillion(m.low.output) : '\u2014'}`}</td>
                      <td className="nt__hide-s nt__meta-cell">{m.fast && !m.picture ? <>{m.fast.name} · <span className="num">{firstWord(m.fast.ms)}</span></> : '\u2014'}</td>
                      <td className="r">{plain(m.id) && <Link href={modelPath(m.id)} className="nt__ask" onClick={(e) => e.stopPropagation()}>{askable.has(m.id) ? 'Ask it' : 'Its page'}</Link>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <aside className="nt__tape" aria-label="What just happened">
          <div className="nt__tape-head">
            <span>As it happens</span>
            <span className="nt__live"><i aria-hidden="true" /> live</span>
          </div>
          <ol aria-live="off">
            {lines.map((l) => (
              <li key={l.key}>
                <span className={`nt__kind nt__kind--${l.kind}`}>{KIND[l.kind]}</span>
                <span className="nt__line">
                  {l.address ? <Link href={`/address/${l.address}`}><b>{l.node}</b></Link> : <b>{l.node}</b>}{' '}
                  {l.a ? (
                    <>answered {l.a.sealed ? 'a sealed question' : 'a question'} on {l.a.model} for <span className="green num">${l.a.cost}</span></>
                  ) : l.kind === 'paid' ? 'was paid in USDC on Solana' : 'listed itself on Solana'}
                </span>
                <span className="nt__age num">{age(now - l.at)}</span>
              </li>
            ))}
          </ol>
          <p className="nt__tape-note">Answers are the ones this site pays for. What was asked is not in them, and not on Solana.</p>
        </aside>
      </div>
    </section>
  );
}
