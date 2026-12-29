'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SIGNED_MEANS, vouchLine } from '@/lib/signedtalk';
import type { Shown } from '@/lib/signedby';
import { isRecordText } from '@/lib/recorded';
import { MOST_RECORD, type Step } from '@/lib/steps';
import { SIGNED_TALK } from '@/data/signed';
import Steps from './Steps';

const NAME = 'talk-example.txt', MOST = 8_000_000;
const NOT_ONE = 'This isn\u2019t a talk saved from Orrery, so no computer signed it.';

/** Told in a few words before the lines that say it answer by answer. */
function inShort(all: Shown[]): { is: string; off: boolean } {
  const n = all.length, changed = all.filter((a) => a.vouch.state === 'changed').length, held = all.filter((a) => a.vouch.state === 'held').length, here = all.every((a) => a.vouch.asked === 'all');
  if (changed) return { is: n === 1 ? 'This was changed' : `${changed} of ${n} answers ${changed === 1 ? 'was' : 'were'} changed`, off: true };
  if (held === n) return here ? { is: 'Not a word was changed', off: false } : { is: 'Not a word was changed, but this isn\u2019t all of it', off: true };
  if (all.every((a) => a.vouch.state === 'none')) return { is: 'Nobody signed this', off: true };
  return { is: held ? `${held} of ${n} answers can be vouched for` : 'Nobody can vouch for this', off: true };
}

/** The first question at the top of the field: what comes before it says where the file is from, and is a scroll away. */
function toTalk(t: HTMLTextAreaElement) {
  const at = t.value.indexOf('=== You ==='), d = t.cloneNode() as HTMLTextAreaElement;
  if (at < 0) return void (t.scrollTop = 0);
  d.removeAttribute('id');
  d.value = t.value.slice(0, at);
  Object.assign(d.style, { position: 'absolute', visibility: 'hidden', width: `${t.clientWidth}px`, height: '0', minHeight: '0', paddingBottom: '0' });
  t.after(d);
  // The last line of it is the empty one the question begins on.
  t.scrollTop = d.scrollHeight - parseFloat(getComputedStyle(t).lineHeight);
  d.remove();
}

/** A saved talk that somebody sent, and what its signatures are worth. Opens with a real one, so that there is something to
 * change. The file stays in the browser: this site is asked for the key of the computer that answered, once. */
export default function Proof() {
  const [text, setText] = useState(SIGNED_TALK), [name, setName] = useState(NAME), [found, setFound] = useState<Shown[] | null>(null), [error, setError] = useState(''), [over, setOver] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null), input = useRef<HTMLInputElement>(null), look = useRef<ReturnType<typeof import('@/lib/signedby').remembering>>(undefined);
  const sample = name === NAME, [came, setCame] = useState(0);
  // What an agent was told, kept by a router. It is not put in the field: a day of it is thousands of long lines.
  const [steps, setSteps] = useState<Step[] | null>(null), [read, setRead] = useState<number | null>(null), record = useRef(0);
  useLayoutEffect(() => { if (field.current) toTalk(field.current); }, [came]);

  useEffect(() => {
    if (!text.trim()) { setFound(null); setError(''); return; }
    let on = true;
    const wait = setTimeout(async () => {
      try {
        const { remembering, shownIn } = await import('@/lib/signedby'), all = await shownIn(text, (look.current ??= remembering()));
        if (!on) return;
        setFound(all);
        setError(all ? '' : NOT_ONE);
      } catch (e) {
        if (on) { setFound(null); setError((e as Error).message); }
      }
    }, 120);
    return () => { on = false; clearTimeout(wait); };
  }, [text]);

  const take = async (words: string, called: string) => {
    const mine = ++record.current;
    setName(called); setText(''); setFound(null); setError(''); setSteps(null); setRead(0);
    const [{ remembering, verify }, { stepsIn }] = await Promise.all([import('@/lib/signedby'), import('@/lib/steps')]);
    const all = await stepsIn(words, (look.current ??= remembering()), verify, (n) => { if (record.current === mine) setRead(n); return record.current === mine; });
    if (record.current !== mine) return;
    setSteps(all); setRead(null);
  };
  const drop = () => { record.current++; setSteps(null); setRead(null); };
  const add = async (f: File | undefined) => {
    if (!f) return;
    if (isRecordText(await f.slice(0, 400).text().catch(() => ''))) {
      if (f.size > MOST_RECORD) return setError('That record is too large to read here. orrery verify reads one of any size.');
      return take(await f.text().catch(() => ''), f.name);
    }
    if (f.size > MOST) return setError('That file is too large to be a saved talk.');
    const words = await f.text().catch(() => '');
    drop();
    setName(f.name);
    setText(words);
    setCame((n) => n + 1);
  };
  const empty = () => { drop(); setName(''); setText(''); field.current?.focus(); };
  const short = found && inShort(found);
  return (
    <div
      className="agn prf"
      data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files[0]); }}
    >
      <div className="agn__file">
        <p className="agn__have">
          <b>{name || (text.trim() || steps ? 'Pasted text' : 'No file yet')}</b>
          {sample && <span>a real answer, to try this on</span>}
        </p>
        <input ref={input} type="file" accept=".txt,.jsonl,text/plain" hidden aria-label="The saved talk or the record" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void add(f); }} />
        <p className="agn__acts">
          <button type="button" onClick={() => input.current?.click()}>{sample || !(text || steps) ? 'Open a file' : 'Another file'}</button>
          {text || steps ? <button type="button" onClick={empty}>{sample ? 'Start empty' : 'Clear'}</button> : <button type="button" onClick={() => { setName(NAME); setText(SIGNED_TALK); setCame((n) => n + 1); }}>Show the example</button>}
          {sample && text !== SIGNED_TALK && <button type="button" onClick={() => setText(SIGNED_TALK)}>Put it back</button>}
        </p>
      </div>

      {steps ? (
        <Steps key={record.current} steps={steps} />
      ) : (
        <div className="agn__two">
          <div className="agn__said">
            <label htmlFor="prf-text">The file, as it is</label>
            <textarea
              ref={field}
              id="prf-text"
              value={text}
              spellCheck={false}
              placeholder="Drop the file here, or paste all of its words"
              onChange={(e) => { if (isRecordText(e.target.value)) return void take(e.target.value, ''); drop(); setText(e.target.value); if (!name && e.target.value) setName(''); }}
            />
            {sample && <p className="agn__hint">Change one word of the answer and watch.</p>}
          </div>

          <div className="agn__found" aria-live="polite">
            {short && found ? (
              <>
                <p className="prf__is" data-off={short.off || undefined}>{short.is}</p>
                <ul>
                  {found.map(({ q, vouch }, i) => (
                    <li key={i}>
                      <b>{q}</b>
                      <span>{vouchLine(vouch)}</span>
                    </li>
                  ))}
                </ul>
                <p className="agn__hint">{SIGNED_MEANS}</p>
              </>
            ) : (
              <p className="agn__is">
                {error || (read !== null ? `Reading it\u2026${read ? ` ${read.toLocaleString('en-US')} steps so far` : ''}` : text.trim() ? 'Reading it\u2026' : 'Add the file somebody gave you, and here is who signed each answer in it.')}
                {error === NOT_ONE && <> <Link href="/check">Check an answer from any AI</Link> against the file it is about instead.</>}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
