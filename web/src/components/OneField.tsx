'use client';

import { useState, type ReactNode } from 'react';

type Said = { ok: boolean; text: string };

/** One field, one button and one answer under them: what is typed goes to `api` as `field`, and the site says what it
 * found. `more` adds what else came back with a good answer. */
export default function OneField<T extends object>(o: {
  id: string; api: string; field: string; label: string; placeholder: string; url?: boolean;
  button: string; busy: string; idle: string; asking: string; failed: string; more?: (got: Partial<T>) => ReactNode;
}) {
  const [typed, setTyped] = useState('');
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<(Said & Partial<T>) | null>(null);

  async function ask() {
    setAsking(true);
    setSaid(null);
    try {
      const r = await fetch(o.api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ [o.field]: typed }) });
      const j = (await r.json()) as Partial<Said> & Partial<T>;
      if (typeof j.text !== 'string') throw new Error('no answer');
      setSaid({ ...j, ok: j.ok === true, text: j.text });
    } catch {
      setSaid({ ok: false, text: o.failed } as Said & Partial<T>);
    } finally {
      setAsking(false);
    }
  }

  return (
    <>
      <form
        className="acheck"
        onSubmit={(e) => {
          e.preventDefault();
          if (!asking) void ask();
        }}
      >
        <label className="sr" htmlFor={o.id}>{o.label}</label>
        <input
          id={o.id}
          className="num"
          type="text"
          inputMode={o.url ? 'url' : 'text'}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setSaid(null);
          }}
          placeholder={o.placeholder}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
          required
        />
        <button type="submit" disabled={asking}>{asking ? o.busy : o.button}</button>
      </form>
      <div role="status">
        <p className={`acheck__said${said ? (said.ok ? ' is-ok' : '') : ' is-idle'}`}>{said ? said.text : asking ? o.asking : o.idle}</p>
        {said && o.more?.(said)}
      </div>
    </>
  );
}
