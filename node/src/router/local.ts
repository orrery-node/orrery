// The model server on this computer (orrery router --local): a chat request for a model it lists is answered there,
// with no channel, no payment and no seal, since the request never leaves the computer. Every other model goes to the
// network as before. Its list of models is read at start and again on every refresh, from the server itself; nothing
// here reads the chain.
import { fetchWithTimeout } from '../sse.ts';
import { estimateInputTokens } from '../pricing.ts';
import type { Receipt } from '../privacy.ts';

export type LocalFetch = (url: string, init?: RequestInit & { timeoutMs?: number }) => Promise<Response>;

/** What a local answer's receipt says: nothing was sealed, sent or paid, because nothing left the computer. */
export const LOCAL_RECEIPT: Receipt = { seal: 'none', payment: 'none', sent: 0, withheld: [], path: 'local', paced: 0 };

/** The address as given, without a trailing slash, with /v1 added when it has no path: Ollama, LM Studio and llama.cpp
 * serve the OpenAI API under /v1, so http://127.0.0.1:11434 means http://127.0.0.1:11434/v1. */
export function localBase(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`--local is the address of the model server on this computer, like http://127.0.0.1:11434/v1 (got ${url})`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`--local is an http or https address, like http://127.0.0.1:11434/v1 (got ${url})`);
  const path = u.pathname.replace(/\/+$/, '');
  return `${u.origin}${path || '/v1'}`;
}

/** --local-up-to as given (a number, or the text of the flag), as a whole number of tokens above 0; undefined when not set. */
export function localUpToFrom(v: number | string | undefined): number | undefined {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`--local-up-to is a number of tokens above 0, like 4096: a request past it goes to the network (got ${v})`);
  return n;
}

/** How big a chat request is for --local-up-to: its prompt, counted as routers count it before a request runs, and the
 * tokens it asks to get back (max_completion_tokens or max_tokens; none when it asks for no limit). */
export function localSize(body: Record<string, unknown>): number {
  const out = Number(body.max_completion_tokens ?? body.max_tokens ?? 0);
  return estimateInputTokens(body) + (Number.isFinite(out) && out > 0 ? Math.floor(out) : 0);
}

export class LocalServer {
  readonly base: string;
  /** --local-up-to: a request bigger than this many tokens goes to the network when a node serves its model. */
  readonly upTo: number | undefined;
  /** The models the server listed when it last answered /models (kept when it does not answer). */
  models: string[] = [];
  /** Whether it answered the last read of /models. */
  answering = false;
  /** Answers it gave through this router since the router started. */
  answered = 0;

  constructor(url: string, private fetchFn: LocalFetch = fetchWithTimeout, upTo?: number | string) {
    this.base = localBase(url);
    this.upTo = localUpToFrom(upTo);
  }

  /** Whether a request is small enough for the model server here: always without --local-up-to. */
  fits(body: Record<string, unknown>): boolean {
    return this.upTo === undefined || localSize(body) <= this.upTo;
  }

  async refresh(): Promise<void> {
    try {
      const r = await this.fetchFn(`${this.base}/models`, { timeoutMs: 3_000 });
      const j = (r.ok ? await r.json() : null) as { data?: { id?: unknown }[] } | null;
      if (!Array.isArray(j?.data)) throw new Error(`answered ${r.status}`);
      this.models = j.data.map((m) => m.id).filter((id): id is string => typeof id === 'string' && id.length > 0);
      this.answering = true;
    } catch {
      this.answering = false;
    }
  }

  has(model: string): boolean {
    return this.models.includes(model);
  }

  /** Sends one request to the server, as it came; the answer streams back as the server writes it. */
  ask(path: string, body: Record<string, unknown>): Promise<Response> {
    return this.fetchFn(`${this.base}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), timeoutMs: 120_000 });
  }

  /** What the router says about it when it starts. */
  startLine(): string {
    if (!this.answering) return `local: the model server at ${this.base} did not answer /models; it is asked again on every refresh, and until it answers every request goes to the network`;
    const shown = this.models.slice(0, 4).join(', ') + (this.models.length > 4 ? ` and ${this.models.length - 4} more` : '');
    return `local: ${this.models.length ? `${shown} ${this.models.length === 1 ? 'is' : 'are'} answered` : 'nothing is listed yet; a model it lists is answered'} by the model server on this computer (${this.base}), with no channel, payment or seal, since nothing leaves it; every other model goes to the network${this.upTo !== undefined ? `, and so does a request past ${this.upTo.toLocaleString('en-US')} tokens (prompt and max_tokens) when a node serves its model` : ''}`;
  }
}
