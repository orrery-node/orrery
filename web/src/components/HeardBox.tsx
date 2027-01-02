'use client';

import { useEffect, useRef, useState } from 'react';
import { handed } from '@/lib/belongs';
import { had, heard, sentence, state, summed, took, type Host, type Trail } from '@/lib/heard';
import { SAMPLE_HEARD, sampleHeard } from '@/lib/sampleheard';

const MOST = 400_000_000, SHOWN = 6, KEEP = 'heard-sentence', many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;

/** One line for an address: every call it got, along the time the recording lasted, and the ones that had the sentence in them. */
function Strip({ h, lasted }: { h: Host; lasted: number }) {
  const x = (at: number) => 4 + (992 * Math.min(at, lasted)) / Math.max(1, lasted), of = (is: string) => h.beats.filter((b) => b.is === is);
  const quiet = [...new Set(of('none').map((b) => Math.round(x(b.at))))].map((v) => `M${v} 11v10`).join('');
  return (
    <svg viewBox="0 0 1000 32" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 16H1000" className="hrd__line" />
      <path d={quiet} className="hrd__call" />
      {of('unread').map((b, i) => <path key={`u${i}`} d={`M${x(b.at)} 6v20`} className="hrd__box" />)}
      {[...of('some'), ...of('all')].map((b, i) => <path key={`w${i}`} d={`M${x(b.at)} 2v28`} className="hrd__word" data-is={b.is} />)}
    </svg>
  );
}

function Row({ h, t }: { h: Host; t: Trail }) {
  const is = state(h, t.words);
  return (
    <li data-is={is}>
      <p><b>{h.host}</b><span>{h.is ? `${h.is.of}. ${h.is.does}.` : h.own ? 'The page itself' : 'Another address'}</span></p>
      <Strip h={h} lasted={t.lasted} />
      <p><b>{had(h, t.words)}</b><span>{many(h.calls, 'call')}{h.mails.length > 0 && `, and ${h.mails.length === 1 ? 'an email address' : 'email addresses'}: ${h.mails.slice(0, 2).join(', ')}`}</span></p>
    </li>
  );
}

/** What the browser wrote down about a page, and who in it was sent one sentence. Opens with a real recording of this site. */
export default function HeardBox({ ours, said }: { ours: Trail; said: string }) {
  const [trail, setTrail] = useState<Trail | null>(ours), [name, setName] = useState(''), [words, setWords] = useState(said), [mine, setMine] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [over, setOver] = useState(false), [copied, setCopied] = useState<boolean | null>(null);
  const input = useRef<HTMLInputElement>(null), file = useRef(''), turn = useRef(0), box = useRef<HTMLDivElement>(null);
  const fresh = () => { const s = sentence(); setMine(s); setCopied(null); try { localStorage.setItem(KEEP, s); } catch { /* it is there until the page is closed */ } };
  useEffect(() => { let had_ = ''; try { had_ = localStorage.getItem(KEEP) ?? ''; } catch { /* the same */ } if (had_) setMine(had_); else fresh(); const f = handed('/heard'); if (f) void add(f, had_ || said); }, []);

  const read = async (text: string, called: string, what: string) => {
    const now = ++turn.current; file.current = text; setName(called); setWords(what); setError(''); setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    try { const t = await heard(text, what); if (turn.current === now) setTrail(t); } catch (e) { if (turn.current === now) { setTrail(null); setError((e as Error).message); } }
    if (turn.current === now) setBusy(false);
  };
  const add = async (f?: File, what = mine || words) => {
    if (!f) return;
    if (f.size > MOST) { setTrail(null); setName(f.name); setError('That recording is too large to read here. Clear the list in the Network tab, reload the page once and make a shorter one.'); return; }
    await read(await f.text().catch(() => ''), f.name, what);
    box.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const again = () => { turn.current++; file.current = ''; setBusy(false); setName(''); setError(''); setWords(said); setTrail(ours); };
  const retype = (v: string) => { setWords(v); if (file.current) void read(file.current, name, v); };
  const copy = async () => { try { await navigator.clipboard.writeText(mine); setCopied(true); } catch { setCopied(false); } };

  const s = trail && summed(trail), got = s ? [...s.got, ...s.part] : [], others = got.filter((h) => !h.own), calm = trail?.hosts.filter((h) => state(h, trail.words) === 'none') ?? [], loud = trail?.hosts.filter((h) => state(h, trail.words) !== 'none') ?? [], room = Math.max(0, SHOWN - loud.length), rest = calm.slice(room);
  return (
    <>
      <div ref={box} className="agn hrd" data-over={over || undefined} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }} onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files[0]); }}>
        <div className="agn__file">
          <p className="agn__have"><b>{name || 'orrerynode.com'}</b>{!name && <span>a real question here, recorded on 2 January 2027</span>}{name === SAMPLE_HEARD && <span>nobody&rsquo;s, to see what this finds</span>}</p>
          <div className="agn__acts hrd__acts">
            {name && <button type="button" onClick={again}>Ours</button>}
            {name !== SAMPLE_HEARD && <button type="button" onClick={() => void read(sampleHeard(mine || said), SAMPLE_HEARD, mine || said)}>A bad one</button>}
            <button type="button" className="pill" onClick={() => input.current?.click()}>Add your recording</button>
            <input ref={input} type="file" hidden accept=".har,application/json" aria-label="A recording of a page, a .har file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void add(f); }} />
          </div>
        </div>
        <div className="hrd__top" aria-live="polite">
          {error ? <p className="hrd__no">{error}</p> : trail && s && (
            <>
              <p className="hrd__is" data-off={got.length > 0 || undefined} data-dim={(name !== '' && got.length === 0 && s.dark.length > 0) || undefined}>{busy ? 'Reading' : name ? s.says : 'Only a locked box went out'}</p>
              <p>
                {many(trail.calls, 'call')} in {took(trail.lasted)}, {trail.hosts.length === 1 ? `all to ${trail.hosts[0].host}` : `to ${many(trail.hosts.length, 'address', 'addresses')}`}.
                {got.length === 0 && s.dark.length === 0 && ' If you typed something else there, put that in below.'}
                {got.length === 0 && s.dark.length > 0 && (name ? ` ${many(s.dark.length, 'address', 'addresses')} got something that can\u2019t be read from here, packed or locked, so it may have been in there. If you typed something else, put that in below.` : ' Your words aren\u2019t in any of them. The box is locked in the browser to the computer that answers, and our site can\u2019t open it.')}
                {others.length > 0 && got.length > others.length && ` The page you typed it to has to get it, that is how it answers. ${others.length === 1 ? 'The other one doesn\u2019t' : `The other ${others.length} don\u2019t`}.`}
              </p>
              {trail.early && <p className="hrd__early"><b>It left before you sent it.</b> {trail.early.host} had &ldquo;{trail.early.said.trim()}&rdquo; {trail.early.before < 950 ? 'just' : took(trail.early.before)} before the whole of it went.</p>}
            </>
          )}
          <label className="hrd__for"><span>Looking for</span><input type="text" value={words} readOnly={!name} spellCheck={false} onChange={(e) => retype(e.target.value)} /></label>
        </div>
        {trail && !error && (
          <>
            <ul className="hrd__rows" data-busy={busy || undefined}>{[...loud, ...calm.slice(0, room)].map((h) => <Row key={h.host} h={h} t={trail} />)}</ul>
            {rest.length > 0 && <details className="hrd__rest"><summary>{many(rest.length, 'more address', 'more addresses')} that got none of it</summary><ul className="hrd__rows">{rest.slice(0, 200).map((h) => <Row key={h.host} h={h} t={trail} />)}</ul></details>}
          </>
        )}
      </div>

      <section className="hrd__do" aria-label="Make a recording">
        <h2><span className="lead">Now the AI you use.</span> It takes a minute.</h2>
        <ol>
          <li>
            <h3>Open the recorder</h3>
            <p>Go to the page where you type to it. Press F12, or Option, Command and I on a Mac, choose Network, and load the page once more.</p>
          </li>
          <li>
            <h3>Type this to it, by hand</h3>
            <p className="hrd__say">{mine || '\u00a0'}</p>
            <p className="hrd__hand"><button type="button" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</button><button type="button" onClick={fresh}>Another one</button><span role="status">{copied === false ? 'Your browser didn\u2019t allow that.' : ''}</span></p>
            <p>Nobody has typed it before, so wherever it turns up it is yours. By hand, because then you also see who was listening while you typed.</p>
          </li>
          <li>
            <h3>Save it and drop it above</h3>
            <dl>
              <div><dt>Chrome, Edge, Brave</dt><dd>The arrow pointing down in the Network tab, &ldquo;Export HAR (sanitized)&rdquo;</dd></div>
              <div><dt>Firefox</dt><dd>The gear in the Network tab, &ldquo;Save All As HAR&rdquo;</dd></div>
              <div><dt>Safari</dt><dd>&ldquo;Export&rdquo; in the Network tab. The Develop menu comes with &ldquo;Show features for web developers&rdquo;, under Advanced in the settings</dd></div>
            </dl>
          </li>
        </ol>
      </section>
    </>
  );
}
