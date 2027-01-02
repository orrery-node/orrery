'use client';

import { useRef, useState } from 'react';
import { copiesOf, SAMPLE, saidOf, type Where } from '@/lib/atwork';
import { useAsk } from './useAsk';
import Reply from './Reply';

const ACCOUNTS: [Where['account'], string][] = [['work', 'A work account'], ['own', 'My own account'], ['none', 'Nothing, on this page']], COMPUTERS: [Where['computer'], string][] = [['company', 'A company computer'], ['mine', 'My own']];

function Pick<T extends string>({ name, of, is, on, off }: { name: string; of: [T, string][]; is: T; on: (v: T) => void; off: boolean }) {
  return (
    <fieldset disabled={off}>
      <legend>{name}</legend>
      {of.map(([v, says]) => <label key={v}><input type="radio" name={name} checked={is === v} onChange={() => on(v)} /><span>{says}</span></label>)}
    </fieldset>
  );
}

/** A question on a form with carbon paper under it: everybody who gets a copy has a sheet of their own. */
export default function AtWork() {
  const asked = useAsk(), { run, busy, status, ask } = asked;
  const [words, setWords] = useState(''), [at, setAt] = useState<Where>({ account: 'work', computer: 'mine' }), reply = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null);
  const copies = copiesOf(at), { lead, is, why } = saidOf(at), off = status?.online === false;
  const go = async () => {
    if (!words.trim() || busy || off) return;
    setAt({ ...at, account: 'none' });
    requestAnimationFrame(() => reply.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    await ask(words);
  };
  return (
    <section className="aw" aria-label="Your question and who gets a copy">
      <div className="aw__pick">
        <Pick name="Signed in with" of={ACCOUNTS} is={at.account} on={(account) => setAt({ ...at, account })} off={!!run} />
        <Pick name="On" of={COMPUTERS} is={at.computer} on={(computer) => setAt({ ...at, computer })} off={!!run} />
      </div>

      <div className="aw__board">
        <div className="aw__sheet">
          <label htmlFor="aw-q">What you ask</label>
          <textarea ref={field} id="aw-q" maxLength={400} dir="auto" value={words} placeholder={SAMPLE} readOnly={!!run} onChange={(e) => setWords(e.target.value)} />
        </div>
        {copies.map((c) => (
          <div key={c.of} className="aw__sheet" data-of={c.of}>
            <h3>{c.of}</h3>
            <p className="aw__words" aria-hidden="true">{words.trim() || SAMPLE}</p>
            <p className="aw__why">{c.why}</p>
          </div>
        ))}
      </div>

      <div className="aw__told" role="status">
        <h2><span className="lead">{lead}</span> {is}</h2>
        <p>{why}</p>
      </div>
      <div className="aw__go">
        <button type="button" className="pill" disabled={busy || off || !!run || !words.trim()} onClick={() => void go()}>{off ? 'Offline right now' : 'Ask it here'}</button>
        <p>{words.trim() || run ? 'Free, and you sign in with nothing.' : 'Write on the form first. Free, and you sign in with nothing.'}</p>
      </div>

      <Reply asked={asked} at={reply} again="New form" onAgain={() => { setWords(''); requestAnimationFrame(() => field.current?.focus({ preventScroll: true })); }} />
    </section>
  );
}
