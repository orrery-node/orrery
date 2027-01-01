// A picture drawn by a computer that isn't told who asked. What to draw is sealed in this browser, in the same box as any
// typed question, and the picture comes back sealed and is opened here. This site learns that somebody had one drawn.
import { fingerprint } from './gallery.ts';
import type { PictureKey } from './keydraw.ts';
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

const ASKS_NICELY = /^(?:(?:hey|hi|ok(?:ay)?|please|can|could|would|will|you|i|i'd|i\u2019d|want|need|like|to|just|now)\b[\s,]*)+/i;
const KIND = '(?:picture|image|photo|photograph|drawing|painting|illustration|sketch|artwork|poster|wallpaper|portrait)s?';
/** "draw a conclusion" and "draw up a lease" are work for a box that writes words. */
const OF_WORDS = /^draw(?:\s+(?:me|us))?\s+(?:up|on|upon|from|out|down|attention|(?:a|an|the|some|any|your|my)?\s*(?:\w+\s+)?(?:conclusions?|lines?|distinctions?|comparisons?|parallels?|inferences?|lessons?|blood|salary|contract|table|diagram|flow ?chart|chart|graph|ascii))\b/i;
const DRAWS = new RegExp(`^(?:(?:draw|paint|sketch|illustrate)(?:\\s+(?:me|us))?|(?:make|create|generate|give|show|get)(?:\\s+(?:me|us))?\\s+(?:an?|the|some|one)?\\s*(?:[\\w-]+\\s+){0,2}?${KIND}\\s+(?:of|with|showing|where|that shows))\\s+`, 'i');
const A_KIND_OF = new RegExp(`^(?:an?|the|some)?\\s*${KIND}\\s+(?:of|with|showing)\\s+`, 'i');
/** What somebody wants drawn who typed it into a box that answers in words, or null when words are what they want. */
export function toDraw(typed: string): string | null {
  const t = typed.trim().replace(ASKS_NICELY, '');
  if (OF_WORDS.test(t) || !DRAWS.test(t)) return null;
  const what = t.replace(DRAWS, '').replace(A_KIND_OF, '').replace(/\s*[?.!]+$/, '').trim();
  return what.length > 2 ? what.slice(0, MOST_WORDS) : null;
}

let along = '';
/** Taken from one page to the other in this tab’s memory: an address would put it into the browser’s history. */
export const toTheDrawing = (words: string): void => { along = words; };
export const brought = (): string => { const w = along; along = ''; return w; };
export type Drawn = { bytes: Uint8Array<ArrayBuffer>; type: string; /** Of the file. */ ext: string; by: string; address: string; outside: boolean; model: string; cost: string | null; ms: number; /** The fingerprint of the sealed picture, by which its tile is found on the wall (lib/gallery). */ mark: string };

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

/** What the site said instead of a picture. 429: the free ones are drawn. */
export class NoPicture extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Has one drawn, by the first computer that does. Throws what the visitor should read. With `key` the picture is paid with
 * answers of a key, and not by the site. */
export async function draw(words: string, shape: Shape, on: (e: { by: string; /** All that leaves for this site. */ box: string }) => void, get: Fetch, stop?: AbortSignal, key?: PictureKey): Promise<Drawn> {
  const post = (body: unknown) => (stop?.throwIfAborted(), get('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...(stop ? { signal: stop } : {}) }));
  const said = async (r: Response) => ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Something went wrong (${r.status}).`;
  // What opens a wallet is sent to nobody, not as a picture either.
  (await import('./walletkey.ts')).holdWallet([words]);
  const { sealTo } = await import('./sealbox.ts'), t0 = Date.now();
  const listed = await post({ to: null, draw: true, ...(key ? { paid: true } : {}) });
  if (!listed.ok) throw new NoPicture(await said(listed), listed.status);
  const all = ((await listed.json()) as { nodes: SealTo[] }).nodes, nodes = key ? all.filter((n) => (n.answers ?? 1) <= key.most) : all;
  if (!nodes.length && all.length) throw new Error(`A picture takes ${Math.min(...all.map((n) => n.answers ?? 1))} answers of a key right now. Nothing was used. Look at this page again before you go on.`);
  let failed = 'No computer that draws is up right now. Try again in a minute.';
  for (const [i, n] of nodes.entries()) {
    const seal = await sealTo(n, { model: n.model, prompt: words, n: 1, aspect_ratio: SHAPES.find((s) => s.k === shape)!.ratio, output_format: 'jpeg', response_format: 'b64_json' });
    on({ by: n.name, box: seal.box });
    const asked = { sealed: { to: n.address, model: n.model, epk: seal.epk, ...(seal.kem ? { kem: seal.kem } : {}), box: seal.box }, ...(i < nodes.length - 1 ? { more: true } : {}) };
    const it: { got: ReturnType<typeof pictureIn>; line: string; cost: string | null; paid: boolean; broke: boolean } = { got: null, line: '', cost: null, paid: false, broke: false };
    try {
      const r = key ? await key.send(n.answers ?? 1, asked, post) : await post(asked);
      if (!r.ok || !r.body) throw new NoPicture(await said(r), r.status);
      await eachLine(r.body, async (line) => {
        const e = JSON.parse(line) as LiveEvent;
        if (e.t === 'box') { if (!it.got && (it.got = pictureIn(await seal.open(e.d)))) it.line = e.d; }
        else if (e.t === 'paid') { it.cost = e.cost; it.paid = true; }
        else if (e.t === 'error') { failed = e.error; it.broke = true; }
      });
    } finally {
      key?.over(it.paid);
    }
    if (it.got) return { ...it.got, by: n.name, address: n.address, outside: n.outside, model: n.model, cost: it.cost, ms: Date.now() - t0, mark: await fingerprint(it.line) };
    if (!it.broke) failed = `${n.name} sent no picture back. Try again.`;
  }
  throw new Error(failed);
}
