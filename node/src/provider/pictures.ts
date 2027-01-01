// Most computers at home that can draw do it with ComfyUI or with Stable Diffusion WebUI, and neither speaks the image API a
// node asks its model server in. This is the part between: a request for a picture goes in as the network sends it, and
// comes out as whichever of the two is running on this computer wants it. With ComfyUI the owner can hand over a workflow
// of their own, and whatever it draws with is for sale.
import { existsSync, readFileSync } from 'node:fs';
import { imageCount } from '../manifest.ts';
import { fetchWithTimeout } from '../sse.ts';
import type { RefusalKind } from './refusal.ts';

export type PictureApp = { app: 'comfyui' | 'webui'; url: string };
/** How a model draws, where the owner knows better: steps, how closely it follows the words, and which sampler. `side`: the
 * side of a square picture in pixels. `avoid`: what every picture leaves out. */
export type DrawnWith = { steps?: number; cfg?: number; sampler?: string; scheduler?: string; side?: number; avoid?: string };
export type PictureOffer = { id: string; kind?: string; upstreamModel?: string; drawnWith?: DrawnWith; workflow?: string; readFirstBy?: unknown };
type Json = Record<string, unknown>;
type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<Response>;
/** Both listen on this computer, so no proxy is in between. */
const HERE: Fetch = (url, init) => fetchWithTimeout(url, init);

export const APP_NAME = { comfyui: 'ComfyUI', webui: 'Stable Diffusion WebUI' } as const;
/** Where the two listen unless told otherwise; ComfyUI's desktop app has a port of its own. */
export const PICTURE_APPS: PictureApp[] = [
  { app: 'comfyui', url: 'http://127.0.0.1:8188' },
  { app: 'comfyui', url: 'http://127.0.0.1:8000' },
  { app: 'webui', url: 'http://127.0.0.1:7860' },
];

/** The models that are listed by themselves: each may be sold by its license, and how it draws best is known. Every other
 * file is its owner's to add by hand, who knows what it was trained on. */
export const KNOWN_PAINTERS: { id: string; is: RegExp; with: Required<Omit<DrawnWith, 'avoid'>>; apps: PictureApp['app'][] }[] = [
  { id: 'flux.1-schnell', is: /^flux[._-]?1?[._-]?schnell/i, with: { steps: 4, cfg: 1, sampler: 'euler', scheduler: 'simple', side: 1_024 }, apps: ['comfyui'] },
  { id: 'sdxl-1.0', is: /^sd_?-?xl_base_1\.0/i, with: { steps: 28, cfg: 6.5, sampler: 'dpmpp_2m', scheduler: 'karras', side: 1_024 }, apps: ['comfyui', 'webui'] },
];
const USUAL: Required<Omit<DrawnWith, 'avoid'>> = { steps: 25, cfg: 6, sampler: 'euler', scheduler: 'normal', side: 1_024 };
const bare = (file: string) => file.split(/[\\/]/).pop()!.replace(/\.(safetensors|ckpt|sft|gguf)$/i, '');
export const painterOf = (file: string, app: PictureApp['app']) => KNOWN_PAINTERS.find((k) => k.apps.includes(app) && k.is.test(bare(file)));
/** The two programs have names of their own for the same samplers. */
const WEBUI_NAMES: Record<string, string> = { euler: 'Euler', euler_ancestral: 'Euler a', dpmpp_2m: 'DPM++ 2M', dpmpp_sde: 'DPM++ SDE', dpmpp_2m_sde: 'DPM++ 2M SDE', ddim: 'DDIM', karras: 'Karras', simple: 'Simple', normal: 'Automatic', exponential: 'Exponential', sgm_uniform: 'SGM Uniform' };

/** Why there is no picture. `kind` is how the node counts it; the message is for its owner and names nothing of a request. */
export class NotDrawn extends Error {
  constructor(readonly kind: RefusalKind, message: string) { super(message); }
}

/** The width and height for a shape, at the number of pixels the model draws best: "16:9", "1024x1536", or a square. */
export function sizeFor(body: { size?: unknown; aspect_ratio?: unknown }, side = 1_024): { width: number; height: number } {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:x]\s*(\d+(?:\.\d+)?)\s*$/i.exec(String(body.aspect_ratio ?? body.size ?? '')), asked = m && Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : 1;
  const ratio = Math.min(3, Math.max(1 / 3, asked || 1)), by64 = (n: number) => Math.max(64, Math.round(n / 64) * 64);
  return { width: by64(side * Math.sqrt(ratio)), height: by64(side / Math.sqrt(ratio)) };
}

/** What the words may not do on somebody else's computer: call up an extra model file by name, which both programs read out
 * of the text itself. */
export const onlyWords = (prompt: string): string => prompt.replace(/<\s*[a-z]+\s*:[^<>]*>/gi, ' ').replace(/\bembedding\s*:/gi, 'embedding ').trim();

/** ComfyUI's steps for a model that is one file: load it, read the words, draw, and hand the picture over without keeping it
 * in the folder its owner's own pictures go to. */
const steps = (o: { file: string; words: string; avoid: string; width: number; height: number; n: number; seed: number; how: Required<Omit<DrawnWith, 'avoid'>> }): Json => ({
  1: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: o.file } },
  2: { class_type: 'CLIPTextEncode', inputs: { text: o.words, clip: ['1', 1] } },
  3: { class_type: 'CLIPTextEncode', inputs: { text: o.avoid, clip: ['1', 1] } },
  4: { class_type: 'EmptyLatentImage', inputs: { width: o.width, height: o.height, batch_size: o.n } },
  5: { class_type: 'KSampler', inputs: { model: ['1', 0], seed: o.seed, steps: o.how.steps, cfg: o.how.cfg, sampler_name: o.how.sampler, scheduler: o.how.scheduler, positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0], denoise: 1 } },
  6: { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
  7: { class_type: 'PreviewImage', inputs: { images: ['6', 0] } },
});

const PLACE = /%(prompt|width|height|seed|count)%/g;
/** What is wrong with a workflow, or null. */
export function workflowProblem(w: unknown): string | null {
  if (!w || typeof w !== 'object' || Array.isArray(w)) return 'it is not a workflow';
  if (Array.isArray((w as Json).nodes)) return 'it was saved for the editor. In ComfyUI choose Export (API), and name that file';
  const parts = Object.values(w as Json);
  if (!parts.length || !parts.every((p) => typeof (p as Json | null)?.class_type === 'string')) return 'it is not a workflow. In ComfyUI choose Export (API), and name that file';
  if (!JSON.stringify(w).includes('%prompt%')) return 'write %prompt% in it where the words go. %width%, %height%, %seed% and %count% are filled in as well';
  return parts.some((p) => /^(SaveImage|PreviewImage)$/.test((p as { class_type: string }).class_type)) ? null : 'nothing in it saves a picture: it needs a Save Image or a Preview Image';
}

/** A workflow with the request in it. A place that is a whole value becomes a number where a number goes, and what somebody
 * wrote is put in once and not read again, so a place named in their words stays as they wrote it. */
export function fillWorkflow(w: Json, v: { prompt: string; width: number; height: number; seed: number; count: number }): Json {
  const fill = (x: unknown): unknown => {
    if (typeof x === 'string') {
      const whole = /^%(width|height|seed|count)%$/.exec(x);
      return whole ? v[whole[1] as 'width'] : x.replace(PLACE, (_, k: keyof typeof v) => String(v[k]));
    }
    if (Array.isArray(x)) return x.map(fill);
    return x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, fill(y)])) : x;
  };
  const out = fill(w) as Record<string, { class_type: string; inputs?: Json }>;
  for (const [k, p] of Object.entries(out)) if (p.class_type === 'SaveImage') out[k] = { class_type: 'PreviewImage', inputs: { images: p.inputs?.images } };
  return out;
}

/** A PNG without what was written beside the picture. Both programs put the whole request in there, and whoever posts their
 * picture would post that too. Anything that is not a PNG comes back as it is. */
export function plainPng(b: Buffer): Buffer {
  const SIGN = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!b.subarray(0, 8).equals(SIGN)) return b;
  const kept: Buffer[] = [SIGN];
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 12 + b.readUInt32BE(at), name = b.toString('latin1', at + 4, at + 8);
    if (end > b.length) return b;
    if (!/^(tEXt|zTXt|iTXt|eXIf|tIME)$/.test(name)) kept.push(b.subarray(at, end));
    at = end;
    if (name === 'IEND') break;
  }
  return Buffer.concat(kept);
}

/** The chat model that reads each request first: a gpt-oss when there is one, else the largest by the size in its name. Null
 * when none of them is large enough to judge. */
export function readerAmong(models: string[]): string | null {
  const size = (id: string) => Number(/(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)b(?![a-z0-9])/i.exec(id)?.[1] ?? 0), chat = models.filter((m) => size(m) >= 3 && !/embed|rerank|tts|whisper|coder|-base\b/i.test(m));
  return chat.sort((a, b) => Number(/gpt-oss/i.test(b)) - Number(/gpt-oss/i.test(a)) || size(b) - size(a))[0] ?? null;
}

/** The checkpoints of a program, or null when it is not there. */
async function filesOf(p: PictureApp, get: Fetch): Promise<string[] | null> {
  const ask = async (path: string) => { const r = await get(`${p.url}${path}`, { signal: AbortSignal.timeout(3_000) }); return r.ok ? r.json() as Promise<unknown> : null; };
  try {
    if (p.app === 'webui') {
      const l = await ask('/sdapi/v1/sd-models');
      return Array.isArray(l) ? l.flatMap((m: { title?: unknown; filename?: unknown }) => (typeof m?.title === 'string' ? [m.title.replace(/ \[[0-9a-f]+\]$/i, '')] : [])) : null;
    }
    const j = (await ask('/object_info/CheckpointLoaderSimple')) as { CheckpointLoaderSimple?: { input?: { required?: { ckpt_name?: unknown[] } } } } | null, of = j?.CheckpointLoaderSimple?.input?.required?.ckpt_name;
    if (!of) return null;
    // A list of names, or since 2025 the word COMBO with the names beside it.
    const names = Array.isArray(of[0]) ? of[0] : (of[1] as { options?: unknown[] } | undefined)?.options;
    return Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string') : [];
  } catch {
    return null;
  }
}

export type FoundApp = PictureApp & { files: string[] };
/** The program that draws on this computer: at the address given, as either of the two, or where the two listen. */
export async function findPictureApp(given?: string, get: Fetch = HERE): Promise<FoundApp | null> {
  const at = given?.replace(/\/+$/, ''), tries: PictureApp[] = at ? [{ app: 'comfyui', url: at }, { app: 'webui', url: at }] : PICTURE_APPS;
  const all = await Promise.all(tries.map(async (p) => ({ p, files: await filesOf(p, get) })));
  const on = all.find((x) => x.files !== null);
  return on ? { ...on.p, files: on.files! } : null;
}

/** What is wrong with the part of a node's settings that is about pictures, or null. */
export function picturesProblem(cfg: { pictures?: unknown; models: PictureOffer[] }): string | null {
  const p = cfg.pictures as Partial<PictureApp> | undefined, mine = cfg.models.find((m) => m.drawnWith !== undefined || m.workflow !== undefined);
  if (p === undefined) return mine ? `"${mine.workflow === undefined ? 'drawnWith' : 'workflow'}" for ${mine.id} needs "pictures", the program on this computer that draws: { "app": "comfyui", "url": "http://127.0.0.1:8188" }` : null;
  if (!p || (p.app !== 'comfyui' && p.app !== 'webui') || typeof p.url !== 'string' || !/^https?:\/\/[^\s/]+/.test(p.url)) return '"pictures" names the program that draws and where it listens: { "app": "comfyui", "url": "http://127.0.0.1:8188" }, or "webui" for Stable Diffusion WebUI';
  for (const m of cfg.models) {
    if (m.kind !== 'image') {
      if (m.drawnWith !== undefined || m.workflow !== undefined) return `"${m.workflow === undefined ? 'drawnWith' : 'workflow'}" for ${m.id} is for a model with "kind": "image"`;
      continue;
    }
    if (!m.readFirstBy) return `${m.id} would draw whatever a stranger writes. Name a chat model of your model server as its "readFirstBy": it reads each request before anything is drawn`;
    if (m.workflow !== undefined && (p.app !== 'comfyui' || typeof m.workflow !== 'string')) return `"workflow" for ${m.id} is a file exported from ComfyUI with Export (API), and "pictures" has to name ComfyUI`;
    const h = m.drawnWith;
    if (h === undefined) continue;
    const whole = (n: unknown, most: number) => n === undefined || (Number.isInteger(n) && Number(n) > 0 && Number(n) <= most), word = (s: unknown) => s === undefined || typeof s === 'string';
    if (!h || typeof h !== 'object' || !whole(h.steps, 200) || !whole(h.side, 4_096) || !(h.cfg === undefined || (typeof h.cfg === 'number' && h.cfg >= 0 && h.cfg <= 50)) || !word(h.sampler) || !word(h.scheduler) || !word(h.avoid)) return `"drawnWith" for ${m.id} holds "steps", "cfg", "sampler", "scheduler", "side" and "avoid", each of them if you like`;
  }
  return null;
}

/** The image models to list for a program that draws, each read first by `reader`. */
export const painterOffers = (found: FoundApp, reader: string) => found.files.flatMap((file) => { const k = painterOf(file, found.app); return k ? [{ id: k.id, upstreamModel: file, context: 512, maxOutput: 10_000, price: { input: 100_000, output: 3_000_000 }, kind: 'image' as const, readFirstBy: reader }] : []; }).filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);

type Drafted = { pictures?: PictureApp; models: PictureOffer[] };
/** Puts the program that draws into a node's settings, with each model of it that is listed by itself, or says what is
 * missing. Everything that was in there stays. */
export async function addPictures(cfg: Drafted, server: { name: string; models: string[] }, o: { at?: string; pull?: boolean } = {}, get: Fetch = HERE): Promise<FoundApp> {
  const found = await findPictureApp(o.at, get);
  if (!found) throw new Error(o.at ? `neither ComfyUI nor Stable Diffusion WebUI answers at ${o.at}. WebUI answers once it is started with --api` : 'no program that draws answers on this computer (looked for ComfyUI at :8188 and :8000, and for Stable Diffusion WebUI at :7860, which answers once it is started with --api). Start yours and run this again, or give its address: --pictures http://127.0.0.1:8188');
  const reader = readerAmong(server.models), name = APP_NAME[found.app];
  if (!reader) throw new Error(`${name} is here, and nobody to read what it is asked for. A chat model on ${server.name} turns down what must not be drawn before anything is. Get one${o.pull ? ' (ollama pull llama3.1:8b)' : ' of 3 billion parameters or more'} and run this again`);
  const offers = painterOffers(found, reader), sells = KNOWN_PAINTERS.filter((k) => k.apps.includes(found.app)).map((k) => k.id).join(' and ');
  if (!offers.length) throw new Error(`${name} has ${found.files.length ? `${found.files.slice(0, 3).join(', ')}${found.files.length > 3 ? ` and ${found.files.length - 3} more` : ''}, which ${found.files.length === 1 ? 'is' : 'are'} not listed by ${found.files.length === 1 ? 'itself' : 'themselves'}` : 'no model yet'}. ${sells} ${sells.includes(' and ') ? 'are' : 'is'}, as the license lets you sell what ${sells.includes(' and ') ? 'they draw' : 'it draws'}. Any other model is yours to add to "models" in provider.json, by its file name`);
  cfg.pictures = { app: found.app, url: found.url };
  cfg.models = [...cfg.models.filter((m) => !offers.some((d) => d.id === m.id)), ...offers];
  return found;
}

/** What is said once it is in. */
export function picturesAdded(cfg: Drafted): string {
  const mine = cfg.models.filter((m) => m.kind === 'image'), by = mine.find((m) => m.readFirstBy)?.readFirstBy;
  return `${APP_NAME[cfg.pictures!.app]} at ${cfg.pictures!.url} draws for the network with ${mine.map((m) => m.id).join(' and ')}, at $0.003 a picture to start. ${by} reads each request first and turns down sexual pictures, real people, papers made to look real, and cruelty`;
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((go, no) => {
  const stop = () => { clearTimeout(t); no(signal.reason); }, t = setTimeout(() => { signal.removeEventListener('abort', stop); go(); }, ms);
  if (signal.aborted) return stop();
  signal.addEventListener('abort', stop, { once: true });
});

/** The program that draws on this computer, asked the way it wants to be. */
export class Painter {
  private readonly flows = new Map<string, Json>();
  constructor(readonly at: PictureApp, offers: PictureOffer[], open: (path: string) => string = (p) => p, private readonly get: Fetch = HERE, private readonly everyMs = 400) {
    for (const m of offers) {
      if (m.kind !== 'image' || m.workflow === undefined) continue;
      const path = open(m.workflow);
      if (!existsSync(path)) throw new Error(`"workflow" for ${m.id}: there is no ${m.workflow}`);
      let w: unknown;
      try { w = JSON.parse(readFileSync(path, 'utf8')); } catch { throw new Error(`"workflow" for ${m.id}: ${m.workflow} is not valid JSON`); }
      const wrong = workflowProblem(w);
      if (wrong) throw new Error(`"workflow" for ${m.id}: ${m.workflow}: ${wrong}`);
      this.flows.set(m.id, w as Json);
    }
  }

  get name() { return APP_NAME[this.at.app]; }

  /** What it has, or null when it is closed. */
  files(): Promise<string[] | null> { return filesOf(this.at, this.get); }

  private async ask(path: string, signal: AbortSignal, body?: unknown): Promise<Response> {
    try {
      return await this.get(`${this.at.url.replace(/\/+$/, '')}${path}`, { signal, ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    } catch (e) {
      if (signal.aborted) throw signal.reason;
      throw new NotDrawn('busy', `${this.name} does not answer at ${this.at.url}. Start it again${this.at.app === 'webui' ? ', with --api' : ''}`);
    }
  }

  /** Draws what a request asks for, and answers as OpenAI's image API does. */
  async draw(offer: PictureOffer, body: Json, signal: AbortSignal): Promise<{ created: number; data: { b64_json: string }[] }> {
    const file = offer.upstreamModel ?? offer.id, how = { ...USUAL, ...painterOf(file, this.at.app)?.with, ...offer.drawnWith }, n = imageCount(body), words = onlyWords(String(body.prompt ?? ''));
    const o = { file, words, avoid: offer.drawnWith?.avoid ?? '', ...sizeFor(body, how.side), n, seed: Math.floor(Math.random() * 2 ** 48), how };
    const pictures = this.at.app === 'webui' ? await this.webui(offer, o, signal) : await this.comfy(offer, o, String(body.output_format ?? 'jpeg'), signal);
    if (!pictures.length) throw new NotDrawn('other', `${this.name} finished and handed over no picture for ${offer.id}`);
    return { created: Math.floor(Date.now() / 1_000), data: pictures.slice(0, n).map((b) => ({ b64_json: plainPng(b).toString('base64') })) };
  }

  private async webui(offer: PictureOffer, o: Parameters<typeof steps>[0], signal: AbortSignal): Promise<Buffer[]> {
    const r = await this.ask('/sdapi/v1/txt2img', signal, {
      prompt: o.words, negative_prompt: o.avoid, width: o.width, height: o.height, steps: o.how.steps, cfg_scale: o.how.cfg, seed: -1, batch_size: o.n,
      sampler_name: WEBUI_NAMES[o.how.sampler] ?? o.how.sampler, scheduler: WEBUI_NAMES[o.how.scheduler] ?? o.how.scheduler,
      send_images: true, save_images: false, do_not_save_samples: true, do_not_save_grid: true,
      // Left on the model it drew with: changing back after each picture would load both every time.
      override_settings: { sd_model_checkpoint: o.file }, override_settings_restore_afterwards: false,
    });
    if (!r.ok) throw new NotDrawn(r.status === 404 ? 'busy' : 'other', r.status === 404 ? `${this.name} has its API off: start it with --api` : `${this.name} answered ${r.status} to a ${offer.id} request`);
    const j = (await r.json()) as { images?: unknown[]; info?: unknown };
    // With more than one, a sheet of all of them can go first.
    const first = (() => { try { return Number((JSON.parse(String(j.info)) as { index_of_first_image?: unknown }).index_of_first_image) || 0; } catch { return 0; } })();
    return (j.images ?? []).slice(first).flatMap((i) => (typeof i === 'string' ? [Buffer.from(i.replace(/^data:[^,]*,/, ''), 'base64')] : []));
  }

  private async comfy(offer: PictureOffer, o: Parameters<typeof steps>[0], format: string, signal: AbortSignal): Promise<Buffer[]> {
    const own = this.flows.get(offer.id), prompt = own ? fillWorkflow(own, { prompt: o.words, width: o.width, height: o.height, seed: o.seed, count: o.n }) : steps(o);
    const r = await this.ask('/prompt', signal, { prompt, client_id: 'orrery' }), j = (await r.json().catch(() => null)) as { prompt_id?: unknown; node_errors?: Record<string, { class_type?: string }> } | null;
    if (!r.ok || typeof j?.prompt_id !== 'string') {
      const where = Object.values(j?.node_errors ?? {}).map((e) => e?.class_type).filter((c) => typeof c === 'string');
      if (!own && where.includes('CheckpointLoaderSimple')) throw new NotDrawn('unknown_model', `${this.name} has no ${o.file}: check "upstreamModel" for ${offer.id} in provider.json`);
      throw new NotDrawn('other', `${this.name} took no ${offer.id} request (${r.status})${where.length ? `: it stopped at ${[...new Set(where)].slice(0, 3).join(', ')}` : ''}`);
    }
    const id = j.prompt_id, forget = (path: string) => this.ask(path, AbortSignal.timeout(3_000), { delete: [id] }).then(() => undefined, () => undefined);
    try {
      for (;;) {
        await wait(this.everyMs, signal);
        const h = ((await this.ask(`/history/${encodeURIComponent(id)}`, signal).then((x) => (x.ok ? x.json() : null))) as Record<string, { status?: { status_str?: string }; outputs?: Record<string, { images?: { filename?: unknown; subfolder?: unknown; type?: unknown }[] }> }> | null)?.[id];
        if (!h) continue;
        if (h.status?.status_str === 'error') throw new NotDrawn('other', `${this.name} stopped before a ${offer.id} picture was done. Its own window says why`);
        const all = Object.values(h.outputs ?? {}).flatMap((x) => x.images ?? []).slice(-o.n);
        // Saved once more on its way out, which also leaves the request out of the file.
        const as = format === 'png' ? '' : `&preview=${encodeURIComponent(`${format === 'webp' ? 'webp' : 'jpeg'};92`)}`;
        return await Promise.all(all.map(async (i) => {
          const f = await this.ask(`/view?${new URLSearchParams({ filename: String(i.filename ?? ''), subfolder: String(i.subfolder ?? ''), type: String(i.type ?? 'temp') })}${as}`, signal);
          if (!f.ok) throw new NotDrawn('other', `${this.name} drew a ${offer.id} picture and did not hand it over (${f.status})`);
          return Buffer.from(await f.arrayBuffer());
        }));
      }
    } finally {
      // Out of its list: a request still waiting when nobody waits for it, and the words of one that is done.
      await Promise.all([forget('/queue'), forget('/history')]);
    }
  }
}
