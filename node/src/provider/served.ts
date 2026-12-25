// What a model server says, through its own API beyond /models, about how it really serves each model: the context it
// reads (Ollama: /api/ps for a loaded model, the num_ctx of its Modelfile through /api/show for one that is not;
// llama.cpp: n_ctx in /props) and, for Ollama, which models cannot use tools and how much of a loaded one sits outside
// the GPU. vLLM and SGLang say their context in /models already (max_model_len). Every call goes to the operator's own
// model server, each at most a second and a half; a server that does not answer one is simply not read from it.

import { fetchWithTimeout } from '../sse.ts';
import { usesTools } from './tools.ts';

export type ServedFetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

const askServer: ServedFetch = (url, init) => fetchWithTimeout(url, { ...init, timeoutMs: 1_500 });

/** `contexts`: tokens of context per model id, as the server reads them. `offGpu`: the share (0–100, whole percent) of
 * a loaded model the server keeps outside GPU memory. `from`: where each context was read, for the messages. `noTools`:
 * the chat models the server says cannot use tools, when there are any. */
export type Served = { contexts: Record<string, number>; offGpu: Record<string, number>; from: Record<string, 'loaded' | 'modelfile' | 'server'>; noTools?: string[] };

const whole = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null);
const root = (baseUrl: string) => baseUrl.replace(/\/$/, '').replace(/\/v1$/, '');

/** The num_ctx line of an Ollama model's parameters (its Modelfile's PARAMETER num_ctx), or null. */
export function numCtx(parameters: unknown): number | null {
  if (typeof parameters !== 'string') return null;
  const m = /^\s*num_ctx\s+(\d+)\s*$/m.exec(parameters);
  return m ? whole(Number(m[1])) : null;
}

/** The share of a loaded model kept outside GPU memory, from Ollama's /api/ps size and size_vram; null when all of it
 * is on the GPU or the server does not say. */
export function offGpuShare(size: unknown, sizeVram: unknown): number | null {
  const all = whole(size);
  if (!all || typeof sizeVram !== 'number' || !Number.isFinite(sizeVram) || sizeVram < 0 || sizeVram >= all) return null;
  return Math.max(1, Math.round(((all - sizeVram) / all) * 100));
}

async function getJson(fetchFn: ServedFetch, url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<unknown> {
  try {
    const r = await fetchFn(url, init);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

/** Reads what the server at `baseUrl` says about `models` (ids as the server names them). `name` is the server as
 * provider init found it; for one it does not know ('your server', or a check that only has the address), Ollama's
 * and llama.cpp's own endpoints are both tried. */
export async function servedByServer(name: string, baseUrl: string, models: string[], fetchFn: ServedFetch = askServer, headers: Record<string, string> = {}): Promise<Served> {
  const out: Served = { contexts: {}, offGpu: {}, from: {} };
  const want = new Set(models);
  const base = root(baseUrl);
  if (name === 'Ollama' || name === 'your server' || name === 'any') {
    const ps = (await getJson(fetchFn, `${base}/api/ps`, { headers })) as { models?: { name?: unknown; model?: unknown; context_length?: unknown; size?: unknown; size_vram?: unknown }[] } | null;
    for (const m of Array.isArray(ps?.models) ? ps!.models : []) {
      const id = [m.name, m.model].find((n): n is string => typeof n === 'string' && want.has(n));
      if (!id) continue;
      const c = whole(m.context_length);
      if (c) { out.contexts[id] = c; out.from[id] = 'loaded'; }
      const off = offGpuShare(m.size, m.size_vram);
      if (off !== null) out.offGpu[id] = off;
    }
    // What each can do, asked for the first few. One that is not loaded says its context only if its Modelfile sets one.
    if (ps) {
      for (const id of models.slice(0, 12)) {
        const show = (await getJson(fetchFn, `${base}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ model: id }) })) as { parameters?: unknown; capabilities?: unknown } | null;
        if (usesTools(show) === false && (show!.capabilities as unknown[]).includes('completion')) out.noTools = [...(out.noTools ?? []), id];
        const c = out.contexts[id] === undefined ? numCtx(show?.parameters) : null;
        if (c) { out.contexts[id] = c; out.from[id] = 'modelfile'; }
      }
      return out;
    }
  }
  if (name === 'llama.cpp' || name === 'your server' || name === 'any') {
    // llama.cpp serves the one model it was started with; n_ctx is what each request may fill.
    const props = (await getJson(fetchFn, `${base}/props`, { headers })) as { default_generation_settings?: { n_ctx?: unknown } } | null;
    const c = whole(props?.default_generation_settings?.n_ctx);
    if (c && models.length === 1) { out.contexts[models[0]] = c; out.from[models[0]] = 'server'; }
  }
  return out;
}

const n = (x: number) => x.toLocaleString('en-US');

/** What provider init says about the contexts it read, one line, or null when it read none. */
export function servedInitNote(serverName: string, served: Served): string | null {
  const ids = Object.keys(served.contexts);
  if (!ids.length) return null;
  const say = (id: string) => `${id} ${served.from[id] === 'loaded' ? 'is loaded with' : served.from[id] === 'modelfile' ? 'has in its Modelfile' : 'is served with'} ${n(served.contexts[id])}`;
  return `read from ${serverName} itself: ${ids.slice(0, 4).map(say).join(', ')}${ids.length > 4 ? ` and ${ids.length - 4} more` : ''} tokens of context; provider.json lists ${ids.length === 1 ? 'that' : 'those'}, with "maxOutput" at a quarter, up to 4,096`;
}

/** A model the server keeps partly outside GPU memory, one line, or null. */
export function offGpuNote(served: Served): string | null {
  const ids = Object.keys(served.offGpu).sort((a, b) => served.offGpu[b] - served.offGpu[a]);
  if (!ids.length) return null;
  const what = ids.length === 1 ? `${served.offGpu[ids[0]]}% of ${ids[0]}` : `part of ${ids.slice(0, 3).map((id) => `${id} (${served.offGpu[id]}%)`).join(', ')}${ids.length > 3 ? ` and ${ids.length - 3} more` : ''}`;
  return `the model server keeps ${what} outside GPU memory, so ${ids.length === 1 ? 'it answers' : 'those answer'} slower than a model that fits: a smaller quantization, or a shorter context, fits on the GPU`;
}

/** Listings below what the server reads (room to list more), one line, or null. Only contexts the server's own API
 * gave are used here: a listing under max_model_len is often on purpose. */
export function roomToListNote(listed: { id: string; upstreamModel?: string; context: number }[], served: Served): string | null {
  const under = listed.flatMap((m) => { const c = served.contexts[m.upstreamModel ?? m.id]; return c && m.context < c ? [{ id: m.id, listed: m.context, served: c }] : []; });
  if (!under.length) return null;
  const u = under[0];
  return under.length === 1
    ? `the model server reads ${n(u.served)} tokens of context for ${u.id}, and provider.json lists ${n(u.listed)}: set "context" to ${n(u.served)} to take longer prompts (and "maxOutput" up to a quarter of it), then provider register`
    : `the model server reads more context than provider.json lists for ${under.slice(0, -1).map((x) => `${x.id} (${n(x.served)}, listed ${n(x.listed)})`).join(', ')} and ${under[under.length - 1].id} (${n(under[under.length - 1].served)}, listed ${n(under[under.length - 1].listed)}): raise each "context" to take longer prompts, then provider register`;
}

/** Listings above the context Ollama reads, one line, or null. Ollama does not refuse a longer prompt: it drops the
 * start of it without an error, so the answer misses what was dropped. (llama.cpp refuses one, which contextNote in
 * check.ts says.) */
export function droppedNote(listed: { id: string; upstreamModel?: string; context: number }[], served: Served): string | null {
  const over = listed.flatMap((m) => { const id = m.upstreamModel ?? m.id; const c = served.contexts[id]; return c && (served.from[id] === 'loaded' || served.from[id] === 'modelfile') && m.context > c ? [{ id: m.id, listed: m.context, served: c }] : []; });
  if (!over.length) return null;
  const o = over[0];
  return over.length === 1
    ? `provider.json lists ${n(o.listed)} tokens of context for ${o.id}, but Ollama reads ${n(o.served)} and drops the start of a longer prompt without an error, so the answer misses it: set "context" to ${n(o.served)} or less, or raise it in Ollama`
    : `provider.json lists more context than Ollama reads for ${over.map((x) => `${x.id} (${n(x.listed)}; it reads ${n(x.served)})`).join(', ')}. Ollama drops the start of a longer prompt without an error, so the answer misses it: set each "context" to what Ollama reads, or raise it in Ollama`;
}
