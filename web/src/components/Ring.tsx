import { useState } from 'react';
import { emptied, masked, onLines, type KeyIn, type Turn } from '@/lib/keysin';

const HEADS: Record<Turn, string> = { first: 'Change these first', soon: 'Then these', none: 'These can stay' };
const up = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The keys in a file, what each of them opens and where it is changed, and the file without them. */
export default function Ring({ keys, text }: { keys: KeyIn[]; text: string }) {
  const [copied, setCopied] = useState<boolean | null>(null), open = keys.filter((k) => k.turn !== 'none').length;
  const copy = async () => { try { await navigator.clipboard.writeText(emptied(text, keys)); setCopied(true); } catch { setCopied(false); } };
  return (
    <div className="kept__found kept__clauses ring">
      <p><b>{open === 0 ? `${keys.length === 1 ? 'The key' : `The ${keys.length} keys`} in it can stay` : keys.length === 1 ? 'There is a key in it, and it opens something' : open === keys.length ? `All ${keys.length} keys in it open something` : `${open} of the ${keys.length} keys in it ${open === 1 ? 'opens' : 'open'} something`}</b></p>
      {(['first', 'soon', 'none'] as const).map((t) => {
        const here = keys.filter((k) => k.turn === t);
        return here.length > 0 && (
          <section key={t} data-turn={t} aria-label={HEADS[t]}>
            {(keys.length > 1 || t !== 'none') && <h3>{HEADS[t]}</h3>}
            <dl>
              {here.map((k) => (
                <div key={k.word}>
                  <dt>{k.name ?? up(k.is)}<small>{masked(k)}, {onLines(k)}</small></dt>
                  <dd>{k.name && <><b>{up(k.is)}.</b> </>}{k.lets}</dd>
                  <dd>{k.where && t !== 'none' && <a href={k.where.to} target="_blank" rel="noreferrer">{k.where.says}</a>}</dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
      <div className="ring__do">
        <button type="button" className="pill pill--gray" onClick={() => void copy()}>{copied ? 'Copied without its keys' : 'Copy the file without its keys'}</button>
        <span role="status">{copied === false ? 'Your browser didn\u2019t allow that. Open \u201cSee what it reads\u201d and copy it there.' : copied ? 'An empty place by name stands where each key was. Hand that to anybody.' : ''}</span>
      </div>
      <p>Your browser goes by how a key looks, and tries none of them, so it can&rsquo;t say which still work. Deleting a line doesn&rsquo;t help if the file was ever in git: the old version is still there. Change the key, then tidy up.</p>
    </div>
  );
}
