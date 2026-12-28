'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { attach, attachWords, PASTED, wentWith, type Attached } from '@/lib/attach';
import { hold, pieces, type Held } from '@/lib/check';
import { LEASE, LEASE_NAME, SAID } from '@/data/lease';
import { placeOf } from './LookedUp';

const SAMPLE: Attached[] = [{ name: LEASE_NAME, text: LEASE }];
/** A paste this long is an answer of somebody's own, and not a word changed in the one that is there. */
const OWN = 60, MOST_FILES = 6;

/** An answer from whatever AI beside what the browser finds of it in the file it is about. Opens with one that is made up,
 * so that there is something to see and to change. Nothing typed, pasted or dropped here is sent anywhere. */
export default function Against() {
  const [answer, setAnswer] = useState(SAID), [files, setFiles] = useState<Attached[]>(SAMPLE), [words, setWords] = useState(''), [error, setError] = useState(''), [over, setOver] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null), input = useRef<HTMLInputElement>(null);
  const said = useDeferredValue(answer), sample = files === SAMPLE;
  const held = useMemo(() => (said.trim() && files.length ? hold(said, files.map((f) => f.text).join('\n'), files.length > 1 ? 'in what you added' : placeOf(files[0]), files.map((f) => wentWith(f, said)).join('\n')) : []), [said, files]);
  const off = held.filter((h) => !h.holds), on = held.filter((h) => h.holds);

  // What opens a PDF, a Word file or an email comes along with the page, so that it works with the network gone.
  useEffect(() => { void import('@/lib/papers').catch(() => {}); void import('@/lib/mail').catch(() => {}); }, []);

  const clear = () => { setAnswer(''); setFiles([]); setWords(''); setError(''); field.current?.focus(); };
  const add = async (list: File[]) => {
    if (!list.length) return;
    setError('');
    try {
      if (list.length > MOST_FILES) throw new Error(`Up to ${MOST_FILES} files at once can be looked through here.`);
      const read = await Promise.all(list.map(async (f) => attach(f.name, new Uint8Array(await f.arrayBuffer()))));
      setFiles(read);
      setWords('');
      if (sample) setAnswer((a) => (a === SAID ? '' : a));
    } catch (e) { setError((e as Error).message); }
  };
  const paste = (text: string) => {
    setWords(text);
    setError('');
    try { setFiles(text.trim() ? [attachWords(PASTED, text)] : []); } catch (e) { setError((e as Error).message); }
  };
  const go = (h: Held) => {
    const [a, b] = h.at[0] ?? [], f = field.current;
    if (!f || a === undefined || b === undefined || said !== answer) return;
    f.focus();
    f.setSelectionRange(a, b);
  };

  const count = files.reduce((n, f) => n + (f.text.match(/\S+/g)?.length ?? 0), 0), pasted = files.length === 1 && files[0].name === PASTED;
  return (
    <div
      className="agn"
      data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}
    >
      <div className="agn__file">
        {files.length > 0 && !pasted ? (
          <p className="agn__have">
            <b>{files.length === 1 ? files[0].name : `${files.length} files`}</b>
            <span>{count.toLocaleString('en-US')} words{sample && ', made up to try this on'}</span>
          </p>
        ) : (
          <div className="agn__add">
            <button type="button" className="agn__drop" onClick={() => input.current?.click()}>
              <b>Add the file it&apos;s about</b>
              <span>Drop a PDF, a Word file, an email or text here, or choose one</span>
            </button>
            <textarea value={words} onChange={(e) => paste(e.target.value)} placeholder="Or paste its words" aria-label="The words of the file" spellCheck={false} />
          </div>
        )}
        <input ref={input} type="file" multiple hidden aria-label="The file the answer is about" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void add(f); }} />
        <p className="agn__acts">
          {files.length > 0 && <button type="button" onClick={() => input.current?.click()}>{sample ? 'Add your file' : 'Another file'}</button>}
          {(answer || files.length > 0) && <button type="button" onClick={clear}>{sample ? 'Start empty' : 'Clear'}</button>}
          {!answer && !files.length && <button type="button" onClick={() => { setAnswer(SAID); setFiles(SAMPLE); setWords(''); setError(''); }}>Show the example</button>}
        </p>
      </div>
      {error && <p className="agn__error" role="alert">{error}</p>}

      <div className="agn__two">
        <div className="agn__said">
          <label htmlFor="agn-said">What the AI said</label>
          <div className="agn__field">
            <div aria-hidden="true" className="agn__under">
              {pieces(said, held).map((p, i) => (p.held ? <mark key={i} data-holds={p.held.holds}>{p.text}</mark> : p.text))}{'\u200b'}
            </div>
            <textarea
              ref={field}
              id="agn-said"
              value={answer}
              spellCheck={false}
              placeholder="Paste the answer here, from ChatGPT, Claude, Gemini or any other"
              onChange={(e) => setAnswer(e.target.value)}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text/plain');
                if (!sample || answer !== SAID || text.trim().length < OWN) return;
                e.preventDefault();
                setAnswer(text);
                setFiles([]);
              }}
            />
          </div>
          {sample && <p className="agn__hint">Change a word and watch it get looked up again.</p>}
        </div>

        <div className="agn__found">
          {held.length > 0 ? (
            <>
              <div role="status">
                <p className="agn__big" data-off={off.length > 0 || undefined}><b>{off.length || held.length}</b> of {held.length}</p>
                <p className="agn__is">{off.length ? `need${off.length === 1 ? 's' : ''} a second look` : `match${held.length === 1 ? 'es' : ''} the file. What the answer makes of ${held.length === 1 ? 'it' : 'them'} is yours to judge.`}</p>
              </div>
              <ul>
                {[...off, ...on].map((h) => (
                  <li key={`${h.kind}${h.said}`} data-holds={h.holds}>
                    <button type="button" onClick={() => go(h)} title="Show it in the answer">
                      {h.kind === 'quote' ? <q>{h.said}</q> : <b>{h.said}</b>}
                    </button>
                    <span>{h.file ? <>There it says <q>{h.file.map((w, i) => <span key={i}>{i > 0 && ' '}{w.other ? <b>{w.say}</b> : w.say}</span>)}</q></> : h.says}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="agn__is" role="status">
              {!answer.trim() ? (files.length ? 'Now paste what the AI said about it.' : 'Paste what the AI told you, and add the file it was about.') : files.length ? `There is no quote, clause number, amount of money or date in this answer that a file could settle.` : 'Now add the file it was about.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
