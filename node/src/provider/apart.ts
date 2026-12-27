// What one asker's request may say about another's. A model server keeps the start of the prompts it has just read, so that
// the next one that starts the same way is answered sooner, and it reports how many tokens it had already read. Asked by
// somebody who only guesses what another person sent, the count and the first word's haste would both confirm the guess.
// So a server that can keep prompts apart is told to (cache_salt). Where it cannot, nobody is told the count, and the
// first word of a prompt the server knows from somebody else comes when it would have come had nobody sent it.
import { createHmac, randomBytes } from 'node:crypto';
import { privateAddress } from '../address.ts';

export type Usage = { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null; completion_tokens_details?: { reasoning_tokens?: number } | null };

/** Whether the server behind this /models list takes cache_salt on a request: vLLM and SGLang do, and say who they are. */
export const takesSalt = (list: unknown): boolean => {
  const data = (list as { data?: unknown } | null)?.data;
  return Array.isArray(data) && data.length > 0 && data.every((m) => /^(vllm|sglang)$/i.test(String((m as { owned_by?: unknown } | null)?.owned_by ?? '')));
};

/** Whether the model server is this operator's own, on this computer or its network, and not a service elsewhere. */
export const ownServer = (baseUrl: string): boolean => privateAddress(baseUrl) || /:11434(\/|$)/.test(baseUrl);

/** Who is asking, as far as a node can tell: the wallet that pays, over whichever channel, and under it the word a client
 * puts beside its question when one wallet asks for many people, as a website's does. */
export const askerOf = (payer: string, body: { apart?: unknown }): string =>
  typeof body.apart === 'string' && body.apart ? `${payer}/${body.apart.slice(0, 64)}` : payer;

/** How many messages at the start of a prompt, and the tools before them, are the app's own words, the same for everybody
 * who asks through it: `alike` beside `apart`. Nothing without `apart`, where nobody is told from anybody. */
export const alikeOf = (body: { apart?: unknown; alike?: unknown }): number =>
  typeof body.apart === 'string' && body.apart && typeof body.alike === 'number' && Number.isInteger(body.alike) && body.alike > 0 ? body.alike : 0;

/** The start of a prompt is remembered message by message, a long one in pieces of this many characters. */
export const PIECE = 1_024;
const KEEP = 50_000;

/** One message of a prompt. An answer the model gave is the asker's own wherever what it answered is. What an app says to
 * everybody is remembered for all who ask through it. */
export type Part = { text: string; answer?: boolean; app?: boolean };

/** Which starts of prompts each asker has sent here, as keyed hashes under a secret made at each start: nothing here can
 * be turned back into a prompt or a wallet, and it is never written down. */
export class Apart {
  private readonly secret = randomBytes(32);
  private readonly seen = new Set<string>();

  /** How much of this prompt (0 to 1) the asker had sent here before as the start of another. `keep` remembers this one:
   * called once its answer has begun, so that a prompt sent and taken back is not one the asker has sent. */
  look(asker: string, model: string, parts: Part[], channel = asker): { share: number; keep: () => void } {
    const links: string[] = [];
    let app = !!parts[0]?.app, link = app ? `${channel}|the app's own|${model}` : `${asker}|${model}`, own = 0, whole = 0, unbroken = true, said = false;
    for (const { text, answer, app: common } of parts) {
      // From the first message that is not the app's on, a start is one asker's again, whatever came before it.
      if (app && !common) {
        app = false;
        link = createHmac('sha256', this.secret).update(`${link}|${asker}`).digest('base64url');
      }
      const follows: boolean = !!answer && unbroken && said;
      for (let at = 0; at < text.length; at += PIECE) {
        const piece = text.slice(at, at + PIECE);
        whole += piece.length;
        link = createHmac('sha256', this.secret).update(`${link}|${piece.length}|`).update(piece).digest('base64url');
        unbroken &&= follows || this.seen.has(link);
        if (unbroken) own = whole;
        links.push(link);
      }
      said ||= !app && unbroken && text.length > 0;
    }
    return { share: whole ? own / whole : 0, keep: () => this.keep(links) };
  }

  private keep(links: string[]): void {
    for (const l of links) {
      this.seen.delete(l);
      this.seen.add(l);
    }
    for (const old of this.seen) {
      if (this.seen.size <= KEEP) break;
      this.seen.delete(old);
    }
  }

  get size(): number {
    return this.seen.size;
  }
}

/** The prompt in the order a model server reads it: the tools, then each message. */
export const partsOf = (body: { tools?: unknown; messages?: unknown; apart?: unknown; alike?: unknown }): Part[] => {
  const alike = alikeOf(body);
  return [
    ...(body.tools === undefined ? [] : [{ text: JSON.stringify(body.tools), ...(alike ? { app: true } : {}) }]),
    ...(Array.isArray(body.messages) ? body.messages : []).map((m, i) => ({ text: JSON.stringify(m) ?? '', ...((m as { role?: unknown } | null)?.role === 'assistant' ? { answer: true } : {}), ...(i < alike ? { app: true } : {}) })),
  ];
};

/** The tokens already read that this asker may be told of, and is billed the cached price for: the server's own count
 * where it kept askers apart, and otherwise only where the node lists a price for them, as far as this asker had sent
 * them here itself. */
export const ownCached = (u: Usage | null, o: { salted: boolean; share: number | null }): number => {
  const read = count(u?.prompt_tokens_details?.cached_tokens);
  return o.salted ? read : o.share === null ? 0 : Math.min(read, Math.floor(count(u?.prompt_tokens) * o.share));
};

/** What a model server counted, in the fields every client reads. Anything else it adds stays here: a time or a cost that
 * differs when the prompt had been read before would say the same thing in another way. */
export const plainUsage = (u: Usage, cached: number): Usage => ({
  prompt_tokens: u.prompt_tokens,
  completion_tokens: u.completion_tokens,
  total_tokens: u.total_tokens ?? count(u.prompt_tokens) + count(u.completion_tokens),
  ...(cached ? { prompt_tokens_details: { cached_tokens: cached } } : {}),
  ...(u.completion_tokens_details?.reasoning_tokens !== undefined ? { completion_tokens_details: { reasoning_tokens: u.completion_tokens_details.reasoning_tokens } } : {}),
});

type Read = { tokens: number; ms: number; alone: boolean };

/** How long the model server takes to read a prompt nobody had sent before, from the ones it has just read. */
export class ReadingTime {
  private readonly by = new Map<string, Read[]>();

  /** One prompt read: how many tokens were new to the server, how long its first word took, and whether the server had
   * nothing else to do meanwhile. */
  note(model: string, tokens: number, ms: number, alone = true): void {
    if (!(tokens >= 16) || !(ms > 0)) return;
    const l = this.by.get(model) ?? [];
    l.push({ tokens, ms, alone });
    if (l.length > 80) l.shift();
    this.by.set(model, l);
  }

  /** The milliseconds a prompt with this many new tokens takes to its first word here. Where prompts of about its length
   * have been read, on the slow side of those, so that most new prompts come no later; where none have, the fastest that
   * the nearest ones allow, and never far past what was seen. 0 until three have been read. */
  for(model: string, tokens: number): number {
    const all = this.by.get(model) ?? [], quiet = all.filter((r) => r.alone), l = quiet.length >= 3 ? quiet : all;
    if (l.length < 3 || !(tokens > 0)) return 0;
    const each = (r: Read) => r.ms / r.tokens, near = l.filter((r) => r.tokens <= tokens * 2 && r.tokens >= tokens / 2);
    if (near.length >= 3) return near.map(each).sort((a, b) => a - b)[Math.floor(near.length * 0.8)] * tokens;
    const far = (r: Read) => Math.abs(Math.log(r.tokens / tokens)), three = [...l].sort((a, b) => far(a) - far(b)).slice(0, 3);
    return Math.min(...three.map(each)) * Math.min(tokens, 4 * Math.max(...three.map((r) => r.tokens)));
  }
}

/** A model server that keeps one store of prompts for everybody, asked so that no asker can tell from it what another had
 * it read. */
export class OneStore {
  private readonly apart = new Apart();
  private readonly times = new ReadingTime();
  private open = 0;
  private asked = 0;

  /** One question about to be asked. The first word waits up to `mostMs`, as long as a prompt nobody had sent takes. */
  turn(channel: string, model: string, body: { tools?: unknown; messages?: unknown; apart?: unknown; alike?: unknown }, tokens: number, mostMs: number) {
    const { share, keep } = this.apart.look(askerOf(channel, body), model, partsOf(body), channel);
    const nth = ++this.asked, quiet = this.open === 0, t0 = performance.now(), dueMs = Math.min(mostMs, this.times.for(model, tokens * (1 - share)));
    let tookMs = 0, alone = false, over = false;
    this.open += 1;
    return {
      share,
      /** The server has begun to answer. False when whoever asked left before the word was theirs to see. */
      firstWord: async (gone: () => boolean): Promise<boolean> => {
        tookMs = performance.now() - t0;
        alone = quiet && this.asked === nth;
        if (dueMs > tookMs) await new Promise((go) => setTimeout(go, dueMs - tookMs));
        if (gone()) return false;
        keep();
        return true;
      },
      /** What the server counted, once the answer is whole: how long so many new tokens took it to read. */
      read: (u: Usage | null): void => {
        const sent = count(u?.prompt_tokens), had = u?.prompt_tokens_details?.cached_tokens;
        this.times.note(model, tokens * (1 - (sent && had !== undefined ? Math.min(1, count(had) / sent) : share)), tookMs, alone);
      },
      close: (): void => {
        if (!over) this.open -= 1;
        over = true;
      },
    };
  }
}

/** The rest of a stream whose first piece has been read already. */
export async function* after<T>(first: IteratorResult<T> | null, rest: AsyncIterator<T>): AsyncGenerator<T> {
  for (let n = first ?? await rest.next(); !n.done; n = await rest.next()) yield n.value;
}

const count = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
