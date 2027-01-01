// `orrery draw "<words>"`: a picture, drawn by a computer that is not told who asked. Through your own router it is one more
// request, paid from your wallet. With --paid-by it needs no router, no wallet and no account: the words are sealed here to
// the node that draws, the site named there carries the box and pays, and the picture comes back sealed and is opened here.
import { existsSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { askSealed, BOX_BYTES, costOfBill, count, keyFor, namesDrawers, SiteSaid, type Through } from './ask.ts';
import { holdWallet } from './walletkey.ts';

/** How long a description may be, in characters: it fits the smallest box in any alphabet. */
export const MOST_WORDS = 1_000;
/** How long a site may stay silent while a picture is drawn: nothing of it comes before all of it does. */
const DRAWING_MS = 150_000;
export const RATIOS = { wide: '16:9', square: '1:1', tall: '9:16' } as const;
export type Shape = keyof typeof RATIOS;

/** What the option or the tool says of the shape: one of three names, or a ratio. */
export function ratioOf(shape: string | undefined): string {
  if (shape === undefined) return RATIOS.wide;
  if (Object.hasOwn(RATIOS, shape)) return RATIOS[shape as Shape];
  if (/^[1-9]\d?:[1-9]\d?$/.test(shape)) return shape;
  throw new Error(`the shape is wide, square or tall, or a ratio such as 3:2, and not ${shape.slice(0, 40)}`);
}

/** The ratio of a size as OpenAI's libraries send it, 1536x1024 for one, or null for `auto` and the like. */
export function ratioOfSize(size: unknown): string | null {
  const m = typeof size === 'string' ? /^(\d{2,5})x(\d{2,5})$/.exec(size) : null;
  if (!m) return null;
  const is = Number(m[1]) / Number(m[2]), all = ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'];
  const off = (r: string) => { const [w, h] = r.split(':').map(Number); return Math.abs(Math.log(w / h / is)); };
  return all.sort((a, b) => off(a) - off(b))[0];
}

export type Kind = { type: string; ext: 'png' | 'jpg' | 'webp' };
/** What kind of picture it is, by how it begins: what a server says of it can be wrong. */
export function kindOfPicture(b: Uint8Array): Kind | null {
  const starts = (...x: number[]) => x.every((v, i) => b[i] === v);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { type: 'image/png', ext: 'png' };
  if (starts(0xff, 0xd8, 0xff)) return { type: 'image/jpeg', ext: 'jpg' };
  if (starts(0x52, 0x49, 0x46, 0x46) && Buffer.from(b.subarray(8, 12)).toString('latin1') === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  return null;
}

export type Picture = Kind & { bytes: Buffer };
/** The picture in an answer, or null for one that has none. */
export function pictureIn(answer: unknown): Picture | null {
  const b64 = (answer as { data?: { b64_json?: unknown }[] } | null)?.data?.[0]?.b64_json;
  if (typeof b64 !== 'string' || !b64) return null;
  const bytes = Buffer.from(b64, 'base64'), is = kindOfPicture(bytes);
  return is && { bytes, ...is };
}

/** What a node is asked for, as it goes into the box. */
export const drawingOf = (model: string, words: string, ratio: string, ext: Kind['ext'] = 'jpg') => ({ model, prompt: words, n: 1, aspect_ratio: ratio, output_format: ext === 'jpg' ? 'jpeg' : ext, response_format: 'b64_json' });

/** Words somebody may have drawn, or in an error why not. */
export function wordsToDraw(words: string): string {
  const w = words.trim();
  if (!w) throw new Error('say what it should show');
  if ([...w].length > MOST_WORDS) throw new Error(`that is ${count([...w].length)} characters, and a description has ${count(MOST_WORDS)} at the most`);
  // What opens a wallet is sent to nobody, not as a picture either.
  holdWallet([w], ' Take it out and ask again.');
  return w;
}

/** Which kind a file name asks for, or null for a name that is not one of a picture. */
export const extOf = (name: string): Kind['ext'] | null => { const e = extname(name).toLowerCase(); return e === '.jpg' || e === '.jpeg' ? 'jpg' : e === '.png' ? 'png' : e === '.webp' ? 'webp' : null; };

export type Drawn = { picture: Picture; model: string; node: { name: string; address: string }; outside: boolean; onChain: boolean; cost: string | null; /** How many answers of a key it took. */ ofKey: number };
type SiteDraw = Omit<Through, 'pay'> & { words: string; ratio: string; ext?: Kind['ext']; /** The site's free ones go first, and the key after them. */ freeFirst?: boolean; on?: (e: { name: string; model: string; onChain: boolean; /** Of a key, when one pays. */ answers?: number }) => void };

/** Has one drawn through a site that pays, or paid with the answers of a key that was bought there. When a computer does not
 * draw it, the next one is asked. Throws what the person should read when none did. */
export async function drawSite(o: SiteDraw): Promise<Drawn> {
  const words = wordsToDraw(o.words), { pass, ...free } = o;
  if (!pass) return through(free, words, false);
  if (!o.freeFirst) return through(o, words, true);
  try { return await through(free, words, false); } catch (e) {
    if (!(e instanceof SiteSaid) || e.status !== 429) throw e;
    return through(o, words, true);
  }
}

async function through(o: SiteDraw, words: string, paid: boolean): Promise<Drawn> {
  const host = o.site.host, targets = await namesDrawers(o, paid);
  let failed = `no computer that draws is up for ${host} right now. Try again in a minute`;
  for (const [i, n] of targets.entries()) {
    // A desk that sells keys has no free ones, and says so by what a picture takes.
    if (n.answers && !paid) throw new SiteSaid(`a picture at ${host} takes ${n.answers} answer${n.answers === 1 ? '' : 's'} of a key. orrery key buy 50 --at ${host} --pay <keypair.json> makes one, and --key draws with it`, 402);
    const to = await keyFor(o, n);
    if (typeof to === 'string') { failed = to; continue; }
    const text = Buffer.from(JSON.stringify(drawingOf(n.model, words, o.ratio, o.ext)));
    if (text.length > BOX_BYTES) throw new Error(`that is ${count(text.length - BOX_BYTES)} bytes more than the box holds. Say it in fewer words`);
    const answers = paid ? n.answers ?? 1 : 0;
    o.on?.({ name: n.name, model: n.model, onChain: to.onChain, ...(answers ? { answers } : {}) });
    let picture: Picture | null = null;
    const { paid: bill, broke } = await askSealed({ ...o, silentMs: o.silentMs ?? DRAWING_MS }, n, to, Buffer.concat([text, Buffer.alloc(BOX_BYTES - text.length, 0x20)]), (opened) => { picture ??= pictureIn(JSON.parse(opened)); }, i < targets.length - 1, answers || 1);
    if (picture) return { picture, model: n.model, node: { name: n.name, address: n.address }, outside: n.outside, onChain: to.onChain, cost: bill && costOfBill(bill), ofKey: bill ? answers : 0 };
    failed = broke || `${n.name} sent no picture back`;
  }
  throw new SiteSaid(failed, 502);
}

/** A name for the file out of the first words of what it shows, for a picture nobody named. */
export function nameFor(words: string, ext: string): string {
  const w = words.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter((x) => !/^(?:an?|the|of|in|on|at|with|and|by|to)$/.test(x));
  let name = '';
  for (const x of w) { if (name && [...name].length + [...x].length > 40) break; name += (name ? '-' : '') + [...x].slice(0, 40).join(''); }
  return `${name || 'picture'}.${ext}`;
}

/** Writes it into a folder under a name nothing there has, and says which one that was. */
export function keepIn(folder: string, name: string, bytes: Uint8Array): string {
  const ext = extname(name), stem = basename(name, ext);
  for (let i = 1; i < 1_000; i++) {
    const as = i === 1 ? name : `${stem}-${i}${ext}`;
    try {
      writeFileSync(join(folder, as), bytes, { flag: 'wx' });
      return as;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw new Error(`${as} could not be written in ${existsSync(folder) ? 'that folder' : `${folder}, which is not there`}`);
    }
  }
  throw new Error(`there are a thousand files called ${stem} in that folder already`);
}
