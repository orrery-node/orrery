'use client';

import { useEffect, useRef, useState } from 'react';
import { askSealed, type Past } from '@/lib/asksealed';
import { PassBook, type Kept } from '@/lib/holderpass';
import type { Paid, Sealing } from '@/lib/live';

type Node = { name: string; address: string; outside: boolean };
export type Run = { before: Past['turns']; q: string; asking: Node | null; node: (Node & { sealed: Sealing; ms: number }) | null; text: string; paid: Paid | null };
export type Status = { online: boolean; providers?: number; spentToday?: string; cap?: string; newModels?: string[]; next?: { name: string; address: string; model: string } | null };

/** One question to the network, sealed in this browser to the node that answers it, and shown as it happens: which node
 * took it, the words as they are opened here, what that node was paid. `follow` goes on from there, with the same node. */
export function useAsk() {
  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const t0 = useRef(0);
  const [pass, setPass] = useState<Kept | null>(null);
  const book = useRef<PassBook | null>(null);
  const look = () => fetch('/api/try').then((r) => r.json()).then(setStatus);

  useEffect(() => {
    look().catch(() => setStatus({ online: false }));
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* a browser that stores nothing */ }
    book.current = new PassBook(store);
    setPass(book.current.held());
  }, []);

  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setElapsed(Date.now() - t0.current), 100);
    return () => clearInterval(id);
  }, [busy]);

  const ask = (q: string, model: string | null = null) => send(q, model, null);
  const follow = (q: string) => (run?.paid ? send(q, run.paid.model, run) : Promise.resolve(false));

  /** Whether it was answered. A follow-up that was not leaves the conversation as it stood. */
  async function send(q: string, model: string | null, from: Run | null): Promise<boolean> {
    if (!q.trim() || busy) return false;
    const past = from?.paid ? { node: from.paid.provider.address, turns: [...from.before, { q: from.q, a: from.text }] } : undefined;
    setBusy(true);
    setError(null);
    setRun({ before: past?.turns ?? [], q: q.trim(), asking: null, node: null, text: '', paid: null });
    t0.current = Date.now();
    setElapsed(0);
    let settled = false;
    try {
      await askSealed(q.trim(), model, (e) => {
        if (e.t === 'asking') setRun((x) => x && { ...x, asking: { name: e.name, address: e.address, outside: e.outside }, node: null, text: '' });
        else if (e.t === 'node') setRun((x) => x && { ...x, node: { name: e.name, address: e.address, outside: e.outside, sealed: e.sealed, ms: e.ms }, text: '' });
        else if (e.t === 'text') setRun((x) => x && { ...x, text: x.text + e.d });
        else if (e.t === 'paid') {
          settled = true;
          book.current?.answered();
          setRun((x) => x && { ...x, paid: e });
          setStatus((s) => (s ? { ...s, spentToday: e.spentToday } : s));
        }
      }, book.current!.through((url, init) => fetch(url, init)), past);
      if (!settled) throw new Error('The answer broke off. Ask again.');
      return true;
    } catch (e) {
      setError(e instanceof TypeError ? 'The request did not reach the site. Try again in a moment.' : (e as Error).message);
      setRun((x) => from ?? (x?.text ? x : null));
      return false;
    } finally {
      setPass(book.current?.held() ?? null);
      setBusy(false);
    }
  }

  const clear = () => {
    setRun(null);
    setError(null);
    look().catch(() => undefined);
  };

  /** Puts today's passes in the book. */
  const hold = (k: Kept) => {
    book.current?.keep(k);
    setPass(book.current?.held() ?? null);
  };

  return { run, busy, error, status, elapsed, ask, follow, clear, pass, hold };
}
