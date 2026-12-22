'use client';

import { useState } from 'react';

type Said = { ok: boolean; text: string };

/** One field: does this address answer from outside its operator's network? */
export default function AddressCheck() {
  const [address, setAddress] = useState('');
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);

  async function check() {
    setAsking(true);
    setSaid(null);
    try {
      const r = await fetch('/api/outside', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address }) });
      const j = (await r.json()) as Partial<Said>;
      if (typeof j.text !== 'string') throw new Error('no answer');
      setSaid({ ok: j.ok === true, text: j.text });
    } catch {
      setSaid({ ok: false, text: 'This site could not run the check just now. Try again in a minute.' });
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
          if (!asking) void check();
        }}
      >
        <label className="sr" htmlFor="acheck-address">Your node&apos;s public address</label>
        <input
          id="acheck-address"
          className="num"
          type="text"
          inputMode="url"
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            setSaid(null);
          }}
          placeholder="https://gpu.example.com"
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
          required
        />
        <button type="submit" disabled={asking}>{asking ? 'Checking' : 'Check'}</button>
      </form>
      <p className={`acheck__said${said ? (said.ok ? ' is-ok' : '') : ' is-idle'}`} role="status">
        {said ? said.text : asking ? 'Asking your address from here. This takes up to eight seconds.' : 'Your address is used for this one check and is not kept.'}
      </p>
    </>
  );
}
