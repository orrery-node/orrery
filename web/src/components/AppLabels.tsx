'use client';

import { useState, type CSSProperties } from 'react';
import { LABELS, onWhose, OURS, whoHas, type Kind } from '@/lib/applabels';

/** Paper labels on a brass rail, each as long as its list, and a hook with nothing on it. A line that is pressed is
 * marked on every label that has it. */
export default function AppLabels() {
  const [kind, setKind] = useState<Kind>('Health & Fitness'), has = whoHas(kind);
  return (
    <div className="lab">
      <p className="lab__now" aria-live="polite"><b>{kind}</b> is {onWhose(kind)}.</p>
      <div className="lab__wall">
        <ol className="lab__rail" aria-label="The labels">
          {LABELS.map(({ app, lines }, i) => (
            <li key={app} className="lab__hook" style={{ '--i': i, '--n': lines.length } as CSSProperties}>
              <h2 className="lab__plate">{app}</h2>
              <div className="lab__tag">
                <div className="lab__paper">
                  <p>Data Linked to You</p>
                  <ul>
                    {lines.map((l) => <li key={l.kind}><button type="button" aria-pressed={l.kind === kind} onClick={() => setKind(l.kind)}><span>{l.kind}</span></button></li>)}
                  </ul>
                </div>
              </div>
            </li>
          ))}
          <li className="lab__hook lab__hook--ours">
            <h2 className="lab__plate">Orrery</h2>
            <i className="lab__ring" aria-hidden="true" />
            <p className="lab__none">Not in the App Store, so it has no label. <span>For {kind}, it would say:</span></p>
            <p className="lab__would">{OURS[kind]}</p>
          </li>
        </ol>
      </div>
      <div className="lab__said">
        <h2>{kind}: what it may be used for</h2>
        <p>A line can hold several things, and not each of them goes to every use.</p>
        <dl>
          {has.map(({ app, what, uses }) => <div key={app}><dt>{app}</dt><dd><b>{what}.</b> For {uses}.</dd></div>)}
          <div className="lab__ours"><dt>Orrery</dt><dd>{OURS[kind]}</dd></div>
        </dl>
      </div>
    </div>
  );
}
