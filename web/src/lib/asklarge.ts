// Something a browser can't read by itself, a photo or a recording, sent to the first computer that can: sealed here, in a box
// that is as long for every one of them. What the computer writes comes back in boxes too.
import { eachLine, type LiveEvent } from './live.ts';
import type { SealTo } from './passon.ts';

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<Response>;
export type Said = { words: string; model: string; outside: boolean; /** It had more to write than there was room for. */ cut: boolean };

/** Asks one computer after another until one has answered. Throws what the visitor should read. Once `stop` is pressed
 * nothing more is sealed and nothing more leaves. `had` is filled with the computers that got it, whatever comes of it. */
export async function askLarge(o: { request(model: string): unknown; /** What to say when there is none. */ nobody: string; /** It goes to this computer and to no other. */ only?: { address: string; model: string }; sound?: true }, on: (e: { name: string; text: string }) => void, get: Fetch, stop?: AbortSignal, had: string[] = []): Promise<Said> {
  const post = (body: unknown) => (stop?.throwIfAborted(), get('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...(stop ? { signal: stop } : {}) }));
  const said = async (r: Response) => ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Something went wrong (${r.status}).`;
  const [{ sealTo, PHOTO_BYTES }, { cutOff, wordsOf }] = await Promise.all([import('./sealbox.ts'), import('./asksealed.ts')]);
  const listed = await post({ to: o.only?.model ?? null, ...(o.only ? { node: o.only.address } : {}), bytes: PHOTO_BYTES, ...(o.sound ? { sound: true } : {}) });
  if (!listed.ok) throw new Error(await said(listed));
  const nodes = ((await listed.json()) as { nodes: SealTo[] }).nodes;
  let failed = o.nobody;
  for (const [i, n] of nodes.entries()) {
    stop?.throwIfAborted();
    let seal: Awaited<ReturnType<typeof sealTo>>;
    try { seal = await sealTo(n, o.request(n.model), PHOTO_BYTES); } catch (e) { failed = (e as Error).message; continue; }
    stop?.throwIfAborted();
    on({ name: n.name, text: '' });
    let words = '', paid = false, cut = false, got = true;
    try {
      const r = await post({ sealed: { to: n.address, model: n.model, epk: seal.epk, ...(seal.kem ? { kem: seal.kem } : {}), box: seal.box }, ...(i < nodes.length - 1 ? { more: true } : {}) });
      if (!r.ok || !r.body) { got = false; throw new Error(await said(r)); }
      await eachLine(r.body, async (line) => {
        const e = JSON.parse(line) as LiveEvent;
        if (e.t === 'box') { const frame = await seal.open(e.d); words += wordsOf(frame); cut ||= cutOff(frame); on({ name: n.name, text: words }); } else if (e.t === 'paid') paid = true;
        else if (e.t === 'error') { failed = e.error; got = !!e.went; }
      });
    } finally {
      // It had the box, whatever came of it after that, and also when somebody stopped it halfway.
      if (got && !had.includes(n.name)) had.push(n.name);
    }
    if (paid) return { words, model: n.model, outside: n.outside, cut };
  }
  throw new Error(failed);
}
