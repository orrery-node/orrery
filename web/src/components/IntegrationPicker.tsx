'use client';

import { useState, type ReactNode } from 'react';
import { CopyButton } from '@/components/parts';
import { INTEGRATIONS, ROUTER_CMD, WALLETLESS, type Block } from '@/data/integrations';

type Shown = { id: string; name: string; kind: string; steps: string[]; blocks: Block[]; rehearsed?: boolean; film?: string };
const OWN: Shown[] = INTEGRATIONS.map(({ code, lang, ...x }) => ({ ...x, blocks: [{ where: lang, lang, code }] }));

/** Who pays, then which tool. `limits` says what a question may be when this site pays; `takes` are the recordings of the
 * tools that have one, by id. */
export default function IntegrationPicker({ limits, takes }: { limits: string; takes: Record<string, ReactNode> }) {
  const [own, setOwn] = useState(false);
  const [picked, setPicked] = useState({ free: WALLETLESS[0].id, own: OWN[0].id });
  const list: Shown[] = own ? OWN : WALLETLESS;
  const it = list.find((x) => x.id === picked[own ? 'own' : 'free']) ?? list[0];
  return (
    <>
      <div className="igp__who" role="group" aria-label="Who pays">
        <button type="button" aria-pressed={!own} onClick={() => setOwn(false)}>No wallet</button>
        <button type="button" aria-pressed={own} onClick={() => setOwn(true)}>Your own wallet</button>
      </div>
      {own ? (
        <>
          <p className="igp__pays">Your wallet pays each computer for its answer, so nothing is rationed. Coding agents belong here, because they send far more than 16 KB at a time. Start the router first and leave it running.</p>
          <div className="installbar igp__bar">
            <code className="num"><span>$</span> {ROUTER_CMD}</code>
            <CopyButton text={ROUTER_CMD} />
          </div>
        </>
      ) : <p className="igp__pays">{limits}</p>}
      <section className="ip" aria-label="Tools">
        <div className="ip__list" role="tablist" aria-label="Tool">
          {list.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={x.id === it.id} className={`ip__tab${x.id === it.id ? ' is-on' : ''}`} onClick={() => setPicked({ ...picked, [own ? 'own' : 'free']: x.id })}>
              <span className="ip__name">{x.name}</span>
              <span className="ip__kind">{x.kind}</span>
            </button>
          ))}
        </div>
        <div className="ip__panel" role="tabpanel">
          <div className="ip__head">
            <h2>{it.name}</h2>
            {it.rehearsed ? <span className="ip__tag">checked in the rehearsal</span> : null}
            {it.film ? <a className="ip__film" href={it.film} target="_blank" rel="noreferrer">Watch it run</a> : null}
          </div>
          {it.steps.length === 1 ? <p className="ip__steps ip__steps--one">{it.steps[0]}</p> : (
            <ol className="ip__steps">
              {it.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          )}
          {it.blocks.map((b) => (
            <div className="ip__code" key={b.where}>
              <div className="ip__codehead"><span>{b.where}</span><CopyButton text={b.code} /></div>
              <pre className="num"><code>{b.code}</code></pre>
            </div>
          ))}
          {own ? null : takes[it.id]}
        </div>
      </section>
    </>
  );
}
