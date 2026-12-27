// The router's side of an enclave a node sells and cannot read (tee/enclaved.ts decides whether it may be sealed to).
//
// On the router's map such an enclave is a seller of its own at the node's address: the node's channel, price tiers,
// reputation and connection, with the enclave's models and the enclave's papers. Everything that asks "is this private,
// which image, which key" then reads the enclave's answer, and everything about reaching and paying it reads the node's.
import { createHmac, randomBytes } from 'node:crypto';
import type { Manifest, ModelOffer } from '../manifest.ts';
import { boxInputTokens } from '../pricing.ts';
import { fetchNode } from '../proxy.ts';
import { padRequest } from '../seal.ts';
import { drop } from '../sse.ts';
import { sealBody, SealedAnswer, type SealedAsk } from '../tee/ehbp.ts';
import { sourceOf, type EnclavedVerdict, type Evidence } from '../tee/enclaved.ts';
import type { ProviderEntry } from './registry.ts';

export type Behind = { by: string; name: string; /** The release its image was built at. */ tag: string | null; repo: string };

const SNP = 2;
const PAPERS_BYTES = 262_144;
// A claim on chain runs out on its own day; these papers have no such day, and count for as long as they are read again.
const NO_END = 1n << 40n;

/** The enclaves a node's price list sells from that this version knows how to check, by name. */
export const sellsFrom = (m: Manifest | null): string[] => [...new Set((m?.sealedModels ?? []).map((o) => o.enclave?.by).filter((by): by is string => !!sourceOf(by)))];

// Its name says both: who is paid and reached, and whose enclave answers. What the node promises about its own model server
// (that it goes on from half an answer) is not a promise about the enclave's.
const only = (m: Manifest, by: string): Manifest => {
  const { sealedModels, tee: _tee, ...rest } = m;
  return { ...rest, resume: undefined, name: `${m.name} via ${sourceOf(by)!.name}`, models: (sealedModels ?? []).filter((o) => o.enclave?.by === by) };
};

/** The enclave behind a node, as a seller on the map. What it does not state itself is read from the node each time. */
export function behindEntry(node: ProviderEntry, v: EnclavedVerdict, at: number): ProviderEntry {
  const source = sourceOf(v.by)!, key = v.key ?? Buffer.alloc(32), image = Buffer.from(v.image ?? '00'.repeat(48), 'hex');
  const say = <T>(get: () => T) => ({ get, enumerable: true, configurable: true }), own = <T>(value: T) => ({ value, enumerable: true, configurable: true, writable: true });
  return Object.create(node, {
    account: say(() => ({ ...node.account, teeKind: SNP, teeMeasurement: image, teeKey: key, teeReportHash: Buffer.alloc(32), teeExpiresAt: NO_END })),
    manifest: say(() => (node.manifest ? only(node.manifest, v.by) : null)),
    listedManifest: say(() => (node.listedManifest ? only(node.listedManifest, v.by) : undefined)),
    upstream: say(() => node.enclaveUp),
    tee: own({ verified: v.ok, dev: v.standIn, reason: v.reason, enclaveKey: key, unchecked: v.unchecked }),
    teeAt: own(at), teeReport: own(undefined), behind: own(undefined),
    enclaved: own({ by: v.by, name: source.name, tag: v.build?.tag ?? null, repo: source.repo } satisfies Behind),
  }) as ProviderEntry;
}

/** Asks a node for the papers of the enclave behind it; `fresh` when the last key turned out to be gone. */
export async function readPapers(endpoint: string, by: string, fresh = false): Promise<Evidence> {
  const r = await fetchNode(`${endpoint.replace(/\/$/, '')}/v1/enclave?by=${by}${fresh ? '&fresh=1' : ''}`, { timeoutMs: fresh ? 15_000 : 6_000 });
  if (!r.ok) {
    drop(r);
    throw new Error(`the node did not pass on the enclave's papers (${r.status})`);
  }
  const raw = Buffer.from(await r.arrayBuffer());
  if (raw.length > PAPERS_BYTES) throw new Error("the enclave's papers are longer than papers are");
  const e = JSON.parse(raw.toString('utf8')) as Evidence;
  if (e?.by !== by) throw new Error('the node passed on the papers of another enclave');
  return e;
}

// What an enclave would run beside the model for a fee of its own. A node's price covers the model, so a question that
// asks for one is not sent to it, and the asker is told, instead of a part of the question going missing.
const PAID_EXTRAS = ['web_search_options', 'pii_check_options', 'prompt_injection_check_options'];
export function paidExtra(body: Record<string, unknown>): string | null {
  const named = PAID_EXTRAS.find((k) => body[k] !== undefined);
  if (named) return named;
  if (body.n !== undefined && body.n !== null && body.n !== 1) return 'several answers at once';
  const tools = Array.isArray(body.tools) ? (body.tools as { type?: unknown }[]) : [];
  const tool = tools.find((t) => t && typeof t === 'object' && t.type !== undefined && t.type !== 'function');
  return tool ? `the ${String(tool.type).slice(0, 40)} tool` : null;
}

/** The question asks for something this seller does not have, or the enclave would not take it. The next seller is asked and
 * nothing is counted against the node, which could read neither the question nor the refusal. */
export class NotSoldHere extends Error {}

export type Boxed = { ask: SealedAsk; outer: { by: string; enc: string; box: string; whole?: true }; inputTokens: number };

/** A question for the enclave behind a node: written for it, padded to its size class, and sealed to the key its papers
 * name. The node that carries it reads the model, the most tokens it pays for, and a length.
 *
 * It asks for the answer in one piece. An enclave that writes word by word seals each word by itself, and the lengths of
 * those pieces, in order, are enough to guess at a text nobody can open. `wordByWord` takes them all the same, sooner.
 *
 * Every router that asks through one node is one customer to the enclave, which answers a prompt that customer had it read
 * sooner. So the question names its asker by a hash under `secret`, which this router made when it started and nobody else
 * has: a guess at what another router asked is answered like any new prompt. A client that asks for many people keeps those
 * apart as well, by the word it puts in `apart`. */
export function sealQuestion(offer: ModelOffer, key: Buffer, body: Record<string, unknown>, wordByWord = false, secret: Buffer = randomBytes(32)): Boxed {
  const extra = paidExtra(body);
  if (extra) throw new NotSoldHere(`the question asks for ${extra}, which is not sold from the enclave behind a node`);
  const { apart, alike: _alike, cache_salt: _salt, ...asked } = body, whose = createHmac('sha256', secret).update(typeof apart === 'string' ? apart : '').digest('base64url');
  const question = { ...asked, [sourceOf(offer.enclave!.by)?.whose ?? 'user']: whose, model: offer.enclave!.model, stream: wordByWord, stream_options: wordByWord ? { include_usage: true } : undefined, n: 1 };
  const ask = sealBody(key, padRequest(Buffer.from(JSON.stringify(question))));
  return { ask, outer: { by: offer.enclave!.by, enc: ask.enc, box: ask.body.toString('base64'), ...(wordByWord ? {} : { whole: true as const }) }, inputTokens: boxInputTokens(ask.body.length, offer.context) };
}

type Usage = { prompt_tokens?: number; completion_tokens?: number };
type Whole = { id?: string; created?: number; usage?: Usage; error?: { message?: unknown } | string; choices?: { index?: number; message?: Record<string, unknown>; finish_reason?: unknown; logprobs?: unknown }[] };

/** An answer that came in one piece, as the chunks it would have come in: what it says, then what it calls, then how it
 * ended, then its count. */
function asChunks(w: Whole): Record<string, unknown>[] {
  const about = { ...(w.id ? { id: w.id } : {}), object: 'chat.completion.chunk', created: w.created ?? Math.floor(Date.now() / 1000) };
  const one = (index: number, delta: object, more: object = {}) => ({ ...about, choices: [{ index, delta, finish_reason: null, ...more }] });
  const said = (w.choices ?? []).flatMap((c, i) => {
    const { tool_calls: calls, ...words } = c.message ?? {}, at = c.index ?? i;
    return [
      one(at, words, c.logprobs ? { logprobs: c.logprobs } : {}),
      ...(Array.isArray(calls) && calls.length ? [one(at, { tool_calls: calls.map((t, n) => ({ index: n, ...(t as object) })) })] : []),
      one(at, {}, { finish_reason: c.finish_reason ?? 'stop' }),
    ];
  });
  return [...said, ...(w.usage ? [{ ...about, choices: [], usage: w.usage }] : [])];
}

/** Opens an answer as the node hands it over, piece by piece: what the enclave wrote comes out as the chunks of a chat
 * answer. Nothing comes out of a piece that was changed on the way, and an answer that stops before its own end is a
 * failure and not a short answer. */
export class EnclavedAnswer {
  private answer: SealedAnswer | null = null;
  private readonly text = new TextDecoder();
  private left = '';
  private done = false;
  /** The count of tokens the enclave wrote inside its answer, where the node cannot change it. */
  usage: { inputTokens: number; outputTokens: number } | null = null;

  constructor(private readonly ask: SealedAsk, private readonly model: string, private readonly whole = false) {}

  push(frame: string): string[] {
    const e = (JSON.parse(frame) as { enclaved?: { nonce?: unknown; data?: unknown } }).enclaved;
    if (!e) throw new Error('the node put words of its own into a sealed answer');
    if (typeof e.nonce === 'string') {
      if (this.answer) throw new Error('the node started a sealed answer twice');
      this.answer = new SealedAnswer(this.ask, e.nonce);
      return [];
    }
    if (!this.answer || typeof e.data !== 'string') throw new Error('the node sent a sealed answer out of order');
    return this.answer.push(Buffer.from(e.data, 'base64')).flatMap((p) => this.events(this.text.decode(p, { stream: true })));
  }

  private events(text: string): string[] {
    if (this.whole) {
      this.left += text;
      return [];
    }
    const parts = (this.left + text.replace(/\r\n?/g, '\n')).split('\n\n');
    this.left = parts.pop()!;
    return parts.flatMap((p) => {
      const data = p.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (!data || this.done) return [];
      if (data === '[DONE]') {
        this.done = true;
        return [];
      }
      const chunk = JSON.parse(data) as Record<string, unknown> & { usage?: Usage; error?: { message?: unknown }; choices?: unknown[] };
      if (chunk.error && !chunk.choices?.length) throw new Error(`the enclave stopped: ${String(chunk.error.message ?? 'no reason given').slice(0, 200)}`);
      this.counted(chunk.usage);
      return [JSON.stringify({ ...chunk, model: this.model })];
    });
  }

  private counted({ prompt_tokens: i, completion_tokens: o }: Usage = {}): void {
    if (Number.isSafeInteger(i) && Number.isSafeInteger(o)) this.usage = { inputTokens: i!, outputTokens: o! };
  }

  /** The node says the answer is over: the enclave has to have said so too. An answer in one piece is read here. */
  end(): string[] {
    if (!this.answer) throw new Error('the node sent no sealed answer');
    this.answer.end();
    if (!this.whole) {
      if (!this.done) throw new Error("the enclave's answer was cut short on the way");
      return [];
    }
    let w: Whole;
    try {
      w = JSON.parse(this.left + this.text.decode()) as Whole;
    } catch {
      throw new Error("the enclave's answer was cut short on the way");
    }
    if (!w.choices?.length) throw new Error(`the enclave stopped: ${String((typeof w.error === 'string' ? w.error : w.error?.message) ?? 'no reason given').slice(0, 200)}`);
    this.counted(w.usage);
    return asChunks(w).map((c) => JSON.stringify({ ...c, model: this.model }));
  }
}

/** The reason an enclave gave for refusing a question, which only whoever sealed the question can read. */
export function sealedReason(ask: SealedAsk, said: unknown): string | null {
  const s = said as { nonce?: unknown; data?: unknown } | undefined;
  if (typeof s?.nonce !== 'string' || typeof s.data !== 'string') return null;
  try {
    const a = new SealedAnswer(ask, s.nonce), text = Buffer.concat(a.push(Buffer.from(s.data, 'base64'))).toString('utf8');
    a.end();
    const j = JSON.parse(text) as { error?: { message?: unknown } | string; detail?: unknown };
    const said1 = typeof j.error === 'string' ? j.error : j.error?.message ?? j.detail;
    return typeof said1 === 'string' ? said1.replace(/[^\x20-\x7e]/g, ' ').slice(0, 300) : null;
  } catch {
    return null;
  }
}
