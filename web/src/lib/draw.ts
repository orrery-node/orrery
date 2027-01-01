// A picture drawn by a computer that isn't told who asked. What to draw is sealed in this browser, in the same box as any
// typed question, and the picture comes back sealed and is opened here. This site learns that somebody had one drawn.
import { eachLine, type LiveEvent } from './live.ts';
import type { SealTo } from './passon.ts';

/** How long a description may be, in characters. It fits the box in any alphabet. */
export const MOST_WORDS = 1_000;
export const SHAPES = [
  { k: 'wide', ratio: '16:9', css: '16 / 9' },
  { k: 'square', ratio: '1:1', css: '1 / 1' },
  { k: 'tall', ratio: '9:16', css: '9 / 16' },
] as const;
export type Shape = (typeof SHAPES)[number]['k'];
export type Drawn = { bytes: Uint8Array<ArrayBuffer>; type: string; /** Of the file. */ ext: string; by: string; address: string; outside: boolean; model: string; cost: string | null; ms: number };

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<Response>;

/** What kind of picture it is, by how it begins: what a server says of it can be wrong, and a page shows only these. */
export function typeOf(b: Uint8Array): { type: string; ext: string } | null {
  const starts = (...x: number[]) => x.every((v, i) => b[i] === v);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { type: 'image/png', ext: 'png' };
  if (starts(0xff, 0xd8, 0xff)) return { type: 'image/jpeg', ext: 'jpg' };
  if (starts(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { type: 'image/webp', ext: 'webp' };
  return null;
}

/** The picture in an opened frame, or null for a frame that has none. */
export function pictureIn(frame: string): Pick<Drawn, 'bytes' | 'type' | 'ext'> | null {
  const b64 = (JSON.parse(frame) as { data?: { b64_json?: unknown }[] }).data?.[0]?.b64_json;
  if (typeof b64 !== 'string' || !b64) return null;
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), is = typeOf(bytes);
  return is ? { bytes, ...is } : null;
}

/** Has one drawn, by the first computer that does. Throws what the visitor should read. */
export async function draw(words: string, shape: Shape, on: (e: { by: string; /** All that leaves for this site. */ box: string }) => void, get: Fetch, stop?: AbortSignal): Promise<Drawn> {
  const post = (body: unknown) => (stop?.throwIfAborted(), get('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...(stop ? { signal: stop } : {}) }));
  const said = async (r: Response) => ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Something went wrong (${r.status}).`;
  // What opens a wallet is sent to nobody, not as a picture either.
  (await import('./walletkey.ts')).holdWallet([words]);
  const { sealTo } = await import('./sealbox.ts'), t0 = Date.now();
  const listed = await post({ to: null, draw: true });
  if (!listed.ok) throw new Error(await said(listed));
  const nodes = ((await listed.json()) as { nodes: SealTo[] }).nodes;
  let failed = 'No computer that draws is up right now. Try again in a minute.';
  for (const [i, n] of nodes.entries()) {
    const seal = await sealTo(n, { model: n.model, prompt: words, n: 1, aspect_ratio: SHAPES.find((s) => s.k === shape)!.ratio, output_format: 'jpeg', response_format: 'b64_json' });
    on({ by: n.name, box: seal.box });
    const r = await post({ sealed: { to: n.address, model: n.model, epk: seal.epk, ...(seal.kem ? { kem: seal.kem } : {}), box: seal.box }, ...(i < nodes.length - 1 ? { more: true } : {}) });
    if (!r.ok || !r.body) throw new Error(await said(r));
    const it: { got: ReturnType<typeof pictureIn>; cost: string | null; broke: boolean } = { got: null, cost: null, broke: false };
    await eachLine(r.body, async (line) => {
      const e = JSON.parse(line) as LiveEvent;
      if (e.t === 'box') it.got ??= pictureIn(await seal.open(e.d));
      else if (e.t === 'paid') it.cost = e.cost;
      else if (e.t === 'error') { failed = e.error; it.broke = true; }
    });
    if (it.got) return { ...it.got, by: n.name, address: n.address, outside: n.outside, model: n.model, cost: it.cost, ms: Date.now() - t0 };
    if (!it.broke) failed = `${n.name} sent no picture back. Try again.`;
  }
  throw new Error(failed);
}
