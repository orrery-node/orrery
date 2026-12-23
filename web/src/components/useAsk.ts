'use client';

import { useEffect, useRef, useState } from 'react';
import { eachLine, type LiveEvent, type Paid } from '@/lib/live';

type Node = { name: string; address: string; outside: boolean };
export type Run = { q: string; asking: Node | null; node: (Node & { sealed: 'enclave' | 'node' | null; ms: number }) | null; text: string; paid: Paid | null };
export type Status = { online: boolean; providers?: number; spentToday?: string; cap?: string; newModels?: string[]; next?: { name: string; address: string; model: string } | null };

/** One question to the network, shown as the site's router says it: which node took it, the words as they come in, what
 * that node was paid. */
export function useAsk() {
  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const t0 = useRef(0);
  const look = () => fetch('/api/try').then((r) => r.json()).then(setStatus);

  useEffect(() => {
    look().catch(() => setStatus({ online: false }));
  }, []);

  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setElapsed(Date.now() - t0.current), 100);
    return () => clearInterval(id);
  }, [busy]);

  async function ask(q: string, model: string | null = null) {
    if (!q.trim() || busy) return;
    setBusy(true);
    setError(null);
    setRun({ q: q.trim(), asking: null, node: null, text: '', paid: null });
    t0.current = Date.now();
    setElapsed(0);
    let settled = false;
    try {
      const r = await fetch('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: q, live: true, ...(model ? { model } : {}) }) });
      if (!r.ok || !r.body) {
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Something went wrong (${r.status}).`);
      }
      await eachLine(r.body, (line) => {
        const e = JSON.parse(line) as LiveEvent;
        if (e.t === 'asking') setRun((x) => x && { ...x, asking: { name: e.name, address: e.address, outside: e.outside }, node: null, text: '' });
        else if (e.t === 'node') setRun((x) => x && { ...x, node: { name: e.name, address: e.address, outside: e.outside, sealed: e.sealed, ms: e.ms }, text: '' });
        else if (e.t === 'text') setRun((x) => x && { ...x, text: x.text + e.d });
        else if (e.t === 'paid') {
          settled = true;
          setRun((x) => x && { ...x, paid: e });
          setStatus((s) => (s ? { ...s, spentToday: e.spentToday } : s));
        } else if (e.t === 'error') throw new Error(e.error);
      });
      if (!settled) throw new Error('The answer broke off. Press again.');
    } catch (e) {
      setError(e instanceof TypeError ? 'The request did not reach the site. Try again in a moment.' : (e as Error).message);
      setRun((x) => (x?.text ? x : null));
    } finally {
      setBusy(false);
    }
  }

  const clear = () => {
    setRun(null);
    setError(null);
    look().catch(() => undefined);
  };

  return { run, busy, error, status, elapsed, ask, clear };
}
