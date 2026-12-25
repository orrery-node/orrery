// Ollama puts a model out of memory after five minutes without a question and reads it from the disk again for the
// next one. A router waits 20 seconds for a node's first word, so a node at home that had been quiet lost the question
// that ended the quiet. And Ollama stops reading a model in once the request that asked for it is gone: one that takes
// longer to read than anybody waits never got into memory at all. While the node runs it asks Ollama to keep the model
// it sells in memory. Only Ollama's own calls are used (/api/ps, /api/generate with no prompt, which loads a model and
// answers nothing, and /api/show, which says whether a model can use tools), and a model is kept for ten minutes at a
// time: once the node stops, it leaves by itself.

import { usesTools } from './tools.ts';

/** How often the node looks at what is in memory. */
export const LOADED_LOOK_MS = 60_000;
/** A model with less than this left is asked to stay, for STAY_MS more. */
export const LEAVES_SOON_MS = 150_000;
export const STAY_MS = 600_000;
/** A model that left with more than this to go was put out: by its owner, or for another model. */
const EARLY_MS = 30_000;
/** Ollama gives up on a load after five minutes; so does the node, and it tries again ten minutes later. */
const LOAD_MS = 290_000;
const AFTER_FAILED_MS = 600_000;
/** How long a question waits for a model that is being read, before its router is told to ask another node: well inside
 * the 20 seconds a router waits for the first word. */
export const LOAD_WAIT_MS = 12_000;

export type OllamaFetch = (url: string, init: { method?: string; headers?: Record<string, string>; body?: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** A model without a tag is Ollama's ":latest". */
const tagged = (name: string) => (/:[^/:]+$/.test(name) ? name : `${name}:latest`).toLowerCase();
const plain = (s: unknown) => (typeof s === 'string' ? s.replace(/[^\x20-\x7e]+/g, ' ').trim().slice(0, 200) : '');

export class KeepLoaded {
  private readonly root: string;
  private readonly stopped = new AbortController();
  private readonly ask: OllamaFetch;
  private readonly now: () => number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private looking = false;
  /** The server at this address is not Ollama: nothing more is asked of it. */
  private notOllama = false;
  /** This node's models that were in memory at the last look, and when each was to leave. */
  private seen = new Map<string, number>();
  /** Put out of memory before its time: it stays out until a question brings it back. */
  private putOut = false;
  private last: string | null = null;
  private load: { model: string; done: Promise<void> } | null = null;
  private notBefore = 0;
  private said = false;
  private failed = '';
  /** What each model can do is asked once; a server that was away in between may have come back with others. */
  private askedWhat = false;

  /** `models`: the chat models this node sells, as the server names them, in the order of its price list. */
  constructor(private readonly o: { baseUrl: string; models: string[]; headers?: Record<string, string>; log: (line: string) => void; canUseTools?: (model: string, can: boolean) => void; fetchFn?: OllamaFetch; now?: () => number }) {
    this.root = o.baseUrl.replace(/\/$/, '').replace(/\/v1$/, '');
    this.ask = o.fetchFn ?? fetch;
    this.now = o.now ?? Date.now;
  }

  start(): void {
    void this.look();
    this.timer = setInterval(() => void this.look(), LOADED_LOOK_MS);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.stopped.abort();
  }

  /** A question for this model came in: it is the one to bring back when none is in memory. */
  asked(model: string): void {
    if (this.o.models.includes(model)) this.last = model;
  }

  /** False when this model is being read into memory and is not there within `ms`: its question is better off elsewhere. */
  async ready(model: string, ms = LOAD_WAIT_MS): Promise<boolean> {
    if (this.load?.model !== model) return true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([this.load.done.then(() => true), new Promise<boolean>((r) => (timer = setTimeout(r, ms, false)))]);
    } finally {
      clearTimeout(timer);
    }
  }

  async look(): Promise<void> {
    if (this.looking || this.notOllama || !this.o.models.length || this.stopped.signal.aborted) return;
    this.looking = true;
    try {
      await this.lookOnce();
    } finally {
      this.looking = false;
    }
  }

  private async lookOnce(): Promise<void> {
    const r = await this.call('/api/ps', 3_000);
    if (!r) {
      // The model server is not up. Whatever it held is gone, and nobody put it out.
      this.seen.clear();
      this.askedWhat = false;
      return;
    }
    const ps = (r.ok ? await r.json().catch(() => null) : null) as { models?: unknown } | null;
    if (!ps || !('models' in ps)) {
      this.notOllama = r.ok || r.status < 500;
      return;
    }
    if (!this.askedWhat && this.o.canUseTools) {
      this.askedWhat = true;
      for (const model of this.o.models.slice(0, 40)) {
        const show = await this.call('/api/show', 3_000, { model }), can = usesTools(show?.ok ? await show.json().catch(() => null) : null);
        if (can !== null) this.o.canUseTools(model, can);
      }
    }
    const held = (Array.isArray(ps.models) ? ps.models : []) as { name?: unknown; model?: unknown; expires_at?: unknown }[];
    const now = this.now();
    const ours = new Map<string, number>();
    for (const m of held) {
      const names = [m.name, m.model].filter((n): n is string => typeof n === 'string').map(tagged);
      const id = this.o.models.find((x) => names.includes(tagged(x)));
      // One that says no time of its own is left alone.
      if (id) ours.set(id, Date.parse(String(m.expires_at)) || Infinity);
    }
    if (ours.size) {
      this.putOut = false;
      for (const [id, leaves] of ours) if (leaves - now < LEAVES_SOON_MS && (await this.stay(id))) ours.set(id, this.now() + STAY_MS);
      this.seen = ours;
      this.sayKept([...ours.keys()][0]);
      return;
    }
    const early = [...this.seen].find(([, leaves]) => leaves - now > EARLY_MS)?.[0];
    this.seen.clear();
    // Its owner is using another model: that one is not pushed out for ours.
    if (held.length) return;
    if (early) {
      this.putOut = true;
      this.o.log(`${early} left memory before its time (ollama stop, or a short OLLAMA_KEEP_ALIVE), so it stays out until a question brings it back`);
    }
    if (this.putOut || now < this.notBefore) return;
    await this.bringIn(this.last ?? this.o.models[0]);
  }

  private async bringIn(model: string): Promise<void> {
    const from = this.now();
    let done = () => {};
    this.load = { model, done: new Promise<void>((r) => (done = r)) };
    try {
      if (!(await this.stay(model))) {
        this.notBefore = this.now() + AFTER_FAILED_MS;
        return;
      }
      this.seen.set(model, this.now() + STAY_MS);
      this.sayKept(model, (this.now() - from) / 1_000);
    } finally {
      this.load = null;
      done();
    }
  }

  /** Asks Ollama to keep this model for ten more minutes, reading it in when it is not there. */
  private async stay(model: string): Promise<boolean> {
    const r = await this.call('/api/generate', LOAD_MS, { model, keep_alive: `${STAY_MS / 60_000}m`, stream: false });
    if (this.stopped.signal.aborted) return false;
    if (r?.ok) {
      await r.json().catch(() => null);
      this.failed = '';
      return true;
    }
    // What it says is about this empty request, never about a question.
    const why = r ? plain(((await r.json().catch(() => null)) as { error?: unknown } | null)?.error) || `it answered ${r.status}` : 'it did not answer in time';
    if (this.failed !== why) this.o.log(`Ollama could not keep ${model} in memory: ${why}`);
    this.failed = why;
    return false;
  }

  private sayKept(model: string, tookSecs = 0): void {
    const took = tookSecs >= 1 ? ` (read from the disk in ${Math.round(tookSecs)} s)` : '';
    if (!this.said) this.o.log(`keeping ${model} in memory while the node runs${took}, so a question after a quiet hour is answered at once ("keepLoaded": false in provider.json turns that off)`);
    else if (tookSecs) this.o.log(`${model} is back in memory${took}`);
    this.said = true;
  }

  private async call(path: string, ms: number, body?: Record<string, unknown>) {
    const ctl = new AbortController();
    const end = () => ctl.abort();
    const timer = setTimeout(end, ms);
    this.stopped.signal.addEventListener('abort', end, { once: true });
    try {
      return await this.ask(`${this.root}${path}`, { signal: ctl.signal, headers: { ...(this.o.headers ?? {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      this.stopped.signal.removeEventListener('abort', end);
    }
  }
}
