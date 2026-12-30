'use client';

import { useState } from 'react';
import { timeOf, type Found } from '@/lib/recorded';
import { inOneLine, STATE, STATE_LINE, stepsShort, wordsOf, type Step } from '@/lib/steps';
import { SIGNED_MEANS } from '@/lib/signedtalk';

const PAGE = 200, clock = (f: Found) => timeOf(f).slice(11, 19);

/** One step in full: what somebody wanted, what the model was sent last, and what it made of it. */
function Whole({ f }: { f: Found }) {
  const { kept } = f;
  return (
    <div className="stp__whole">
      <p data-state={f.state}>{STATE_LINE[f.state]}</p>
      <dl>
        {f.wish !== undefined && <div><dt>A person asked for</dt><dd>{wordsOf(f.wish)}</dd></div>}
        <div><dt>{f.wish === undefined ? 'It was asked' : 'Then it was sent'}</dt><dd>{wordsOf(f.asked) || 'Nothing'}</dd></div>
        {kept.answer.trim() && <div><dt>It said</dt><dd>{kept.answer.trim()}</dd></div>}
        {kept.calls?.map((c, i) => <div key={i}><dt>It had the agent run</dt><dd><code>{c.name} {c.arguments}</code></dd></div>)}
        <div><dt>When</dt><dd>{timeOf(f).slice(0, 19).replace('T', ' ')} UTC</dd></div>
        <div><dt>Which computer</dt><dd>{f.who ?? `${kept.by.name}, as this file calls it`}, with {kept.model}<br /><code>{kept.by.address}</code></dd></div>
      </dl>
    </div>
  );
}

/** Every step in an agent's record, oldest first, with the changed ones to jump to. */
export default function Steps({ steps }: { steps: Step[] }) {
  const [open, setOpen] = useState<number | null>(null), [shown, setShown] = useState(PAGE);
  const short = stepsShort(steps), off = steps.filter((s) => s.state === 'changed' || s.state === 'broken');
  // The name in its listing, where a signature led there. Nothing is under the one in the file.
  const by = new Map<string, { name: string; who?: string; n: number }>();
  for (const s of steps) if (s.state !== 'broken') { const b = by.get(s.kept.by.address) ?? { name: s.kept.by.name, n: 0 }; b.n++; b.who ??= s.who; by.set(s.kept.by.address, b); }
  const go = (line: number) => {
    setShown((n) => Math.max(n, steps.findIndex((s) => s.line === line) + 1));
    setOpen(line);
    requestAnimationFrame(() => document.getElementById(`stp-${line}`)?.scrollIntoView({ block: 'nearest' }));
  };
  return (
    <div className="agn__two stp">
      <ol className="stp__all">
        {steps.slice(0, shown).map((s) => (
          <li key={s.line} id={`stp-${s.line}`} data-state={s.state}>
            <button type="button" aria-expanded={open === s.line} onClick={() => setOpen(open === s.line ? null : s.line)}>
              <time>{s.state === 'broken' ? `line ${s.line}` : clock(s)}</time>
              <span data-runs={s.state !== 'broken' && !!s.kept.calls?.length || undefined}>{s.state === 'broken' ? 'A line that broke off' : inOneLine(s.kept)}</span>
              <em>{STATE[s.state]}</em>
            </button>
            {open === s.line && (s.state === 'broken' ? <div className="stp__whole"><p data-state="broken">{STATE_LINE.broken}</p></div> : <Whole f={s} />)}
          </li>
        ))}
        {steps.length > shown && <li><button type="button" className="stp__more" onClick={() => setShown(shown + PAGE)}>{Math.min(PAGE, steps.length - shown)} more of {steps.length.toLocaleString('en-US')}</button></li>}
      </ol>
      <div className="agn__found" aria-live="polite">
        <p className="prf__is" data-off={short.off || undefined}>{short.is}</p>
        {off.length > 0 && (
          <p className="stp__off">
            {off.slice(0, 12).map((s) => <button key={s.line} type="button" onClick={() => go(s.line)}>line {s.line}</button>)}
            {off.length > 12 && <span>and {off.length - 12} more</span>}
          </p>
        )}
        <ul>
          {[...by].sort(([, a], [, b]) => b.n - a.n).map(([address, b]) => (
            <li key={address}>
              <b>{b.who ?? b.name}</b>
              <span>{b.n === 1 ? 'One step' : `${b.n.toLocaleString('en-US')} steps`}{b.who ? '' : ', by its name in this file'}</span>
            </li>
          ))}
        </ul>
        <p className="agn__hint">{SIGNED_MEANS} A step that was taken out of the file altogether can&rsquo;t be seen here, and what a step cost is the router&rsquo;s own note.</p>
      </div>
    </div>
  );
}
