// A provider's price list. The node serves it at /v1/manifest; the sha256 of its canonical bytes is on chain, so a
// router can tell whether the list it fetched is the one the provider's wallet signed for.
import { createHash } from 'node:crypto';
import { checkTiers, type HolderTier } from './holder.ts';
import type { Price } from './pricing.ts';

export type ModelOffer = {
  id: string;
  context: number;
  maxOutput: number;
  price: Price;
  family?: string;
  /** Open only to wallets that get this node's holder price (a holder-first model); needs holder tiers. */
  holdersOnly?: true;
  /** Until this time (ISO 8601, UTC) this model answers only wallets that get this node's holder price: a new model
   * opened to $OREY holders first, while the rest of the node stays open to all. After it, the model is open to every
   * wallet. Pinned on chain with the rest of the list; needs holder tiers. */
  holdersFirstUntil?: string;
  /** Longer answers for wallets that get this node's holder price: up to this many tokens out instead of maxOutput.
   * Above maxOutput; needs holder tiers. */
  holderMaxOutput?: number;
  /** Longer prompts for wallets that get this node's holder price: up to this many tokens in instead of context.
   * Above context; needs holder tiers. */
  holderContext?: number;
  /** What the model is for, when it is not chat: routers send it only requests of that kind, and the node refuses any
   * other before anything is owed. Left out, the model takes any request, as every listing did before. */
  kind?: ModelKind;
  /** Where the model's weights come from, as the node states it (Weights). Pinned on chain with the rest of the list. */
  weights?: Weights;
  /** Answered inside an enclave somebody else runs, which this node carries sealed questions to and cannot read: whose
   * enclave (tee/enclaved.ts knows it by this name) and what that enclave calls the model. */
  enclave?: { by: string; model: string };
};

/** Where a model's weights come from, as the node states it: where they are published (`source`, like
 * huggingface.co/meta-llama/Llama-3.3-70B-Instruct), the revision served, the sha256 of the weights file, the license,
 * and, for a quantization or a fine-tune, the model they were made from (`derivedFrom`). `root` is the root of all the
 * files the model is served from, as orrery provider weights <folder> prints it (weights-root.ts). */
export type Weights = { source: string; revision?: string; sha256?: string; license?: string; derivedFrom?: string; root?: string };

/** What the nodes serving one model state about its weights: how many state anything, how many say the original and
 * how many something derived, and the most common statements (up to three), each with how many nodes make it. */
export type WeightsSeen = { stated: number; original: number; derived: number; sources: (Weights & { nodes: number })[] };

const WEIGHTS_PLACE = /^[\x21-\x7e]{3,200}$/;
const WEIGHTS_REVISION = /^[A-Za-z0-9._-]{1,64}$/;
const WEIGHTS_SHA256 = /^[0-9a-f]{64}$/;
const WEIGHTS_LICENSE = /^[\x21-\x7e][\x20-\x7e]{0,63}$/;
const WEIGHTS_FIELDS = ['source', 'revision', 'sha256', 'license', 'derivedFrom', 'root'];

/** What is wrong with a model's "weights", or null when it is fine or left out. */
export function weightsProblem(w: unknown): string | null {
  if (w === undefined) return null;
  if (!w || typeof w !== 'object' || Array.isArray(w)) return 'it is an object with at least "source"';
  const x = w as Record<string, unknown>;
  const extra = Object.keys(x).filter((k) => !WEIGHTS_FIELDS.includes(k));
  if (extra.length) return `it takes ${WEIGHTS_FIELDS.join(', ')}, not ${extra.join(', ')}`;
  if (typeof x.source !== 'string' || !WEIGHTS_PLACE.test(x.source)) return '"source" is where the weights are published, like huggingface.co/meta-llama/Llama-3.3-70B-Instruct';
  if (x.revision !== undefined && (typeof x.revision !== 'string' || !WEIGHTS_REVISION.test(x.revision))) return '"revision" is the revision served, a commit or a tag of up to 64 letters, digits, dots, dashes and underscores';
  if (x.sha256 !== undefined && (typeof x.sha256 !== 'string' || !WEIGHTS_SHA256.test(x.sha256))) return '"sha256" is the sha256 of the weights file, 64 lowercase hex digits';
  if (x.license !== undefined && (typeof x.license !== 'string' || !WEIGHTS_LICENSE.test(x.license))) return '"license" is the name of the license, up to 64 characters';
  if (x.derivedFrom !== undefined && (typeof x.derivedFrom !== 'string' || !WEIGHTS_PLACE.test(x.derivedFrom) || x.derivedFrom === x.source)) return '"derivedFrom" is the model these weights were made from, like huggingface.co/meta-llama/Llama-3.3-70B-Instruct, other than "source"';
  if (x.root !== undefined && (typeof x.root !== 'string' || !WEIGHTS_SHA256.test(x.root))) return '"root" is the root of the weight files as orrery provider weights <folder> prints it, 64 lowercase hex digits';
  return null;
}

/** One statement of weights in words: original or derived (from what), the revision, the start of the sha256 and of the
 * files root, the license. */
export function weightsSay(w: Weights): string {
  return [
    `${w.derivedFrom ? `derived from ${w.derivedFrom}: ${w.source}` : `original: ${w.source}`}${w.revision ? ` at ${w.revision}` : ''}`,
    ...(w.sha256 ? [`sha256 ${w.sha256.slice(0, 8)}…${w.sha256.slice(-4)}`] : []),
    ...(w.root ? [`files root ${w.root.slice(0, 8)}…${w.root.slice(-4)}`] : []),
    ...(w.license ? [`${w.license} license`] : []),
  ].join(', ');
}

/** What a node's own models state of their weights, in the words provider check, provider status and the node's console
 * all use: each statement, which asks reach it, and that every answer carries it. Null when the node lists no model. */
export function weightsStatedLine(models: { id: string; weights?: unknown }[]): { stated: number; none: number; line: string } | null {
  if (!models.length) return null;
  const stated = models.filter((m) => !!m.weights && !weightsProblem(m.weights)) as { id: string; weights: Weights }[];
  const none = models.filter((m) => !stated.some((s) => s.id === m.id)).map((m) => m.id);
  const list = (ids: string[]) => `${ids.slice(0, 3).join(', ')}${ids.length > 3 ? ` and ${ids.length - 3} more` : ''}`;
  if (!stated.length) return { stated: 0, none: none.length, line: `no model here states its weights (${list(none)}), so :open and :original asks never reach this node. Add "weights" to a model in provider.json ("source" at least; orrery provider weights <folder> gives its files root), then provider register` };
  const each = stated.map((m) => `${m.id}, ${weightsSay(m.weights)} — ${m.weights.derivedFrom ? ':open asks reach it, :original ones go to nodes that state the original' : ':open and :original asks reach it'}`).join('; ');
  const skipped = none.length ? `. ${list(none)} state${none.length === 1 ? 's' : ''} none, so those asks skip ${none.length === 1 ? 'it' : 'them'}` : '';
  return { stated: stated.length, none: none.length, line: `${each}. Every answer from ${stated.length === 1 ? 'it' : 'these'} carries this in x-orrery-weights${skipped}` };
}

/** The weights the answering node states for the model that answered, as the router carries them on the answer
 * (x-orrery-weights): `source=…; revision=…; sha256=…; root=…; license=…; derivedFrom=…`, the fields it states, with
 * a ';' or '%' in a value written %3B or %25 so a license that holds one still reads back. Null when it states nothing
 * readable. */
export function weightsHeader(w: Weights | null | undefined): string | null {
  if (!w || weightsProblem(w)) return null;
  const x = w as Record<string, unknown>;
  return WEIGHTS_FIELDS.filter((k) => typeof x[k] === 'string').map((k) => `${k}=${(x[k] as string).replace(/[%;]/g, (c) => (c === '%' ? '%25' : '%3B'))}`).join('; ');
}

/** The statement back out of x-orrery-weights, or null when the header is missing or says something a price list could
 * not (an unknown field, one field twice, no source). */
export function parseWeightsHeader(h: string | null | undefined): Weights | null {
  if (!h) return null;
  const out: Record<string, string> = {};
  for (const part of h.split('; ')) {
    const at = part.indexOf('=');
    const k = at > 0 ? part.slice(0, at) : '';
    if (!WEIGHTS_FIELDS.includes(k) || k in out) return null;
    out[k] = part.slice(at + 1).replace(/%(25|3B)/gi, (_m, c: string) => (c === '25' ? '%' : ';'));
  }
  return weightsProblem(out) ? null : (out as Weights);
}

/** What the nodes serving a model state about its weights, in one line, or null when none states anything. */
export function weightsLine(seen: WeightsSeen | null | undefined, providers: number): string | null {
  if (!seen?.stated) return null;
  const shown = seen.sources.reduce((a, s) => a + s.nodes, 0);
  const nodes = (n: number) => `${n} node${n === 1 ? '' : 's'}`;
  return `weights: ${[...seen.sources.map((s) => `${weightsSay(s)} (${nodes(s.nodes)})`), ...(seen.stated > shown ? [`${seen.stated - shown} more node${seen.stated - shown === 1 ? ' states' : 's state'} other weights`] : []), ...(providers > seen.stated ? [`not stated at ${nodes(providers - seen.stated)}`] : [])].join(' · ')}; as each node states it`;
}

/** The most tokens out a model gives a request: its holderMaxOutput for a wallet that gets the node's holder price,
 * its maxOutput for everyone else. The node caps answers with it, and the router sizes what it may owe with it. */
export function outCap(o: { maxOutput: number; holderMaxOutput?: number }, off: number): number {
  return off > 0 && o.holderMaxOutput && o.holderMaxOutput > o.maxOutput ? o.holderMaxOutput : o.maxOutput;
}

/** The most tokens in a model takes from a request: its holderContext for a wallet that gets the node's holder price,
 * its context for everyone else. The node refuses a prompt clearly past it, and the router sends a prompt where it fits. */
export function inCap(o: { context: number; holderContext?: number }, off: number): number {
  return off > 0 && o.holderContext && o.holderContext > o.context ? o.holderContext : o.context;
}

/** What a refusal for length adds when $OREY holders could send more: up to how many tokens, and where. */
export function holderContextNote(upTo: number, where: string, ticker: string): string {
  return ` A wallet that gets the $${ticker} holder price can send up to ${upTo.toLocaleString('en-US')} tokens to this model ${where}.`;
}

/** A node's refusal of a prompt clearly longer than the context it gives this wallet, in the words OpenAI clients act
 * on, with what holders get when the model takes longer prompts from them; null when the prompt fits. Only a model
 * that lists holderContext is measured: for the rest the model server decides, as before. */
export function holderContextRefusal(o: { context: number; holderContext?: number }, off: number, floor: number, ticker: string): string | null {
  if (!o.holderContext || o.holderContext <= o.context) return null;
  const cap = inCap(o, off);
  if (floor <= cap) return null;
  return `This model's maximum context length is ${cap} tokens. However, your messages resulted in at least ${floor} tokens. Please reduce the length of the messages.`
    + (off > 0 ? '' : holderContextNote(o.holderContext, 'at this node', ticker));
}

export const MODEL_KINDS = ['embeddings', 'rerank', 'speech', 'image'] as const;
export type ModelKind = (typeof MODEL_KINDS)[number];

/** Where each kind of request goes, under /v1/ on a router and on a node: speech at /v1/audio/speech, as OpenAI serves it. */
export const kindPath = (k: 'chat' | ModelKind): string => (k === 'chat' ? 'chat/completions' : k === 'speech' ? 'audio/speech' : k === 'image' ? 'images/generations' : k);

/** Text to speech has no token count from the model server: it is billed on the text, one input token per 4 characters. */
export const speechTokens = (input: unknown): number => Math.max(1, Math.ceil(String(input ?? '').length / 4));

/** An image is billed as 1,000 output tokens, whatever its size: a node lists its price for an image as its output price
 * per million tokens, so $3 per million is $0.003 an image. Its prompt is billed on input, one token per 4 characters. */
export const IMAGE_TOKENS = 1_000;

/** How many images a request asks for: n, from 1 to 10, else 1. */
export const imageCount = (body: { n?: unknown }): number => {
  const n = Number(body.n ?? 1);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : 1;
};

/** The kind of request a model takes, from its listing: what it says, or chat. */
export const kindOf = (o: { kind?: string }): 'chat' | ModelKind => ((MODEL_KINDS as readonly string[]).includes(o.kind ?? '') ? (o.kind as ModelKind) : 'chat');

export type Manifest = {
  v: 1;
  name: string;
  authority: string;
  nodeKey: string;
  region?: string;
  models: ModelOffer[];
  /** What this node sells from an enclave behind it (ModelOffer.enclave), in a list of its own: a router that does not
   * know such a model yet would send it questions in the clear, and it reads only the list above. */
  sealedModels?: ModelOffer[];
  tee?: { kind: number; enclaveKey: string };
  holder?: { tiers: HolderTier[] };
  /** A pledge to spend this share (basis points) of every USDC the node redeems on buying the network token and
   * burning it. It is part of the list the provider's wallet pinned on chain, and routers check it against the burns. */
  burn?: { share: number };
  /** The node's upstream continues a partial answer handed to it as a final assistant message, so a router can resume a
   * stream another provider dropped. */
  resume?: boolean;
  /** The node reads the channel and the voucher from inside the seal. Listed here, it is pinned on chain with the rest of
   * the list, so nothing in front of the node can take it away from a router that meets the node for the first time. */
  inside?: boolean;
  /** Until this time (ISO 8601, UTC) every model on the node answers only wallets that get its holder price: a new node
   * opening to $OREY holders first. Pinned on chain with the rest of the list; after it, the models are open to all. */
  holdersFirstUntil?: string;
  /** The most requests the node takes from one wallet a minute, and the higher number it takes from a wallet that gets
   * its holder price when it lists one. Routers count their own answers from the node and ask it after the others once
   * they have reached it, rather than be turned away as busy. */
  perWallet?: { perMinute: number; holders?: number };
  /** Hours of every day, UTC ("HH:MM" to "HH:MM"), when every model on the node answers only wallets that get its
   * holder price: holder hours. Pinned on chain with the rest of the list. A "to" before "from" runs past midnight. */
  holderHours?: { from: string; to: string };
};

/** The requests a minute a node's list says it takes from a wallet: its holder number for a wallet that gets its holder
 * price, its number for everyone else; null for a node that lists none. */
export function walletCapFor(m: { perWallet?: { perMinute: number; holders?: number } } | null | undefined, off: number): number | null {
  const w = m?.perWallet;
  if (!w) return null;
  return off > 0 && w.holders && w.holders > w.perMinute ? w.holders : w.perMinute;
}

/** Whether a node's list still keeps every model for $OREY holders first at `now`. */
export const holdersFirstNow = (m: { holdersFirstUntil?: string }, now = Date.now()): boolean => !!m.holdersFirstUntil && Date.parse(m.holdersFirstUntil) > now;

/** Whether a model's own holders-first window is open at `now` (one the node does not keep for holders for good). */
export const modelFirstNow = (o: { holdersOnly?: true; holdersFirstUntil?: string }, now = Date.now()): boolean =>
  !o.holdersOnly && !!o.holdersFirstUntil && Date.parse(o.holdersFirstUntil) > now;

/** A model's "holdersFirstUntil" from provider.json: a time, holder prices to know who a holder is, and not on a model
 * kept for holders for good. */
export function checkModelFirstUntil(o: { id: string; holdersOnly?: true; holdersFirstUntil?: unknown }, holderPrices: boolean): void {
  if (o.holdersFirstUntil === undefined) return;
  if (typeof o.holdersFirstUntil !== 'string' || !Number.isFinite(Date.parse(o.holdersFirstUntil))) throw new Error(`"holdersFirstUntil" for ${o.id} is a time, like "2026-12-12T00:00:00Z"`);
  if (!holderPrices) throw new Error(`${o.id} is set "holdersFirstUntil", which opens it to wallets that get your holder price first: set "holder" tiers too`);
  if (o.holdersOnly) throw new Error(`${o.id} is set "holdersOnly", which keeps it for holders for good: leave out "holdersFirstUntil" on it`);
}

/** A node's "holdersFirstUntil" from provider.json: a time, and holder prices to know who a holder is. */
export function checkHoldersFirstUntil(t: unknown, holderPrices: boolean): string | undefined {
  if (t === undefined) return undefined;
  if (typeof t !== 'string' || !Number.isFinite(Date.parse(t))) throw new Error('"holdersFirstUntil" is a time, like "2026-12-12T00:00:00Z"');
  if (!holderPrices) throw new Error('"holdersFirstUntil" opens the node to wallets that get your holder price first: set "holder" tiers too');
  return t;
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minuteOfDay = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hoursShape = (h: unknown): h is { from: string; to: string } => {
  const x = h as { from?: unknown; to?: unknown } | null;
  return !!x && typeof x === 'object' && typeof x.from === 'string' && typeof x.to === 'string' && HHMM.test(x.from) && HHMM.test(x.to) && x.from !== x.to;
};

/** A node's "holderHours" from provider.json: a "from" and a "to" of the day in UTC, and holder prices to know who a
 * holder is. */
export function checkHolderHours(h: unknown, holderPrices: boolean): { from: string; to: string } | undefined {
  if (h === undefined) return undefined;
  if (!hoursShape(h)) throw new Error('"holderHours" is a "from" and a "to" of the day in UTC, like { "from": "14:00", "to": "16:00" }');
  if (!holderPrices) throw new Error('"holderHours" keeps the node for wallets that get your holder price at those hours: set "holder" tiers too');
  return { from: h.from, to: h.to };
}

/** When the holder hours a node lists end (ISO 8601, UTC) if `now` is inside them, or null. */
export function holderHoursEnd(h: { from: string; to: string } | undefined, now = Date.now()): string | null {
  if (!h) return null;
  const from = minuteOfDay(h.from), to = minuteOfDay(h.to);
  const d = new Date(now);
  const at = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (!(from < to ? at >= from && at < to : at >= from || at < to)) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + to * 60_000 + (at >= to ? 86_400_000 : 0)).toISOString();
}

/** When the holder hours a node lists last ended, at or before `now` (ISO 8601, UTC). */
export function holderHoursLastEnd(h: { from: string; to: string }, now = Date.now()): string {
  const d = new Date(now);
  const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + minuteOfDay(h.to) * 60_000;
  return new Date(end > now ? end - 86_400_000 : end).toISOString();
}

/** When the window a node's list keeps every model for $OREY holders in ends, if `now` is inside one: its
 * holders-first window, or its holder hours of the day. Null outside both. */
export function holdersWindowUntil(m: { holdersFirstUntil?: string; holderHours?: { from: string; to: string } }, now = Date.now()): string | null {
  return holdersFirstNow(m, now) ? m.holdersFirstUntil! : holderHoursEnd(m.holderHours, now);
}

/** "from 14:00 to 16:00 UTC every day". */
export const holderHoursText = (h: { from: string; to: string }): string => `from ${h.from} to ${h.to} UTC every day`;

/** What a node tells a wallet without its holder price in its holder hours, before anything is owed. */
export function holderHoursRefusal(h: { from: string; to: string }, firstShare: number, until: string, ticker: string): string {
  return `this node keeps every model for $${ticker} holders ${holderHoursText(h)}, from ${firstShare / 100}% of the supply; every wallet can ask again at ${utcMinute(until)}`;
}

/** The list as a router uses it at `now`: while the node keeps itself for holders first, or in its holder hours,
 * every model is marked for holders only, so routers without the holder price look elsewhere and every holder view
 * counts it. */
export function holdersFirstView(m: Manifest, now = Date.now()): Manifest {
  const all = !!holdersWindowUntil(m, now), lists = [m.models, ...(m.sealedModels ? [m.sealedModels] : [])];
  if (!all && !lists.some((l) => l.some((o) => modelFirstNow(o, now)))) return m;
  const [models, sealedModels] = lists.map((l) => l.map((o) => (all || modelFirstNow(o, now) ? { ...o, holdersOnly: true as const } : o)));
  return { ...m, models, ...(sealedModels ? { sealedModels } : {}) };
}

/** Whether a node's list still has a model in its own holders-first window at `now`. */
export const modelsFirstPending = (m: Manifest, now = Date.now()): boolean => [...m.models, ...(m.sealedModels ?? [])].some((o) => modelFirstNow(o, now));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A time to the minute, the way people read it: "12 Dec 00:00 UTC". */
export const utcMinute = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
};

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v as object).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]));
  }
  return v;
}

export function canonical(m: Manifest): Buffer {
  return Buffer.from(JSON.stringify(sortKeys(m)), 'utf8');
}

export function manifestHash(m: Manifest | Buffer): Buffer {
  return createHash('sha256').update(Buffer.isBuffer(m) ? m : canonical(m)).digest();
}

const MODEL_ID = /^[a-z0-9][a-z0-9._\-/]{0,95}$/;

export function checkManifest(m: unknown): Manifest {
  const x = m as Manifest;
  if (!x || x.v !== 1 || typeof x.name !== 'string' || !Array.isArray(x.models)) throw new Error('manifest: bad shape');
  if (x.sealedModels !== undefined && !Array.isArray(x.sealedModels)) throw new Error('manifest: sealedModels, when listed, is a list');
  const sealed = x.sealedModels ?? [];
  if (x.models.length + sealed.length > 512) throw new Error('manifest: too many models');
  for (const o of x.models) if (o.enclave !== undefined) throw new Error(`manifest: ${o.id} is answered in an enclave behind the node, so it goes under sealedModels`);
  for (const o of sealed) {
    if (typeof o.enclave?.by !== 'string' || !/^[a-z0-9-]{1,32}$/.test(o.enclave.by) || typeof o.enclave.model !== 'string' || !/^[\x21-\x7e]{1,96}$/.test(o.enclave.model)) throw new Error(`manifest: enclave for ${o.id} names whose enclave it is and the model there`);
    if (o.kind !== undefined) throw new Error(`manifest: ${o.id} is a chat model; an enclave behind a node answers only chat`);
    if (x.models.some((m) => m.id === o.id) || sealed.filter((m) => m.id === o.id).length > 1) throw new Error(`manifest: ${o.id} is listed twice`);
  }
  for (const o of [...x.models, ...sealed]) {
    if (!MODEL_ID.test(o.id)) throw new Error(`manifest: bad model id ${o.id}`);
    if (!Number.isSafeInteger(o.price?.input) || !Number.isSafeInteger(o.price?.output) || o.price.input < 0 || o.price.output < 0) throw new Error(`manifest: bad price for ${o.id}`);
    if (o.price.cachedInput !== undefined && (!Number.isSafeInteger(o.price.cachedInput) || o.price.cachedInput < 0 || o.price.cachedInput > o.price.input)) throw new Error(`manifest: cachedInput for ${o.id} must be between 0 and the input price`);
    if (!Number.isSafeInteger(o.context) || !Number.isSafeInteger(o.maxOutput) || o.maxOutput <= 0) throw new Error(`manifest: bad limits for ${o.id}`);
    if (o.holdersOnly !== undefined && o.holdersOnly !== true) throw new Error(`manifest: holdersOnly for ${o.id}, when listed, is true`);
    if (o.holdersOnly && !x.holder?.tiers?.length) throw new Error(`manifest: ${o.id} is listed for holders only, which needs holder tiers`);
    if (o.holdersFirstUntil !== undefined && (typeof o.holdersFirstUntil !== 'string' || !Number.isFinite(Date.parse(o.holdersFirstUntil)))) throw new Error(`manifest: holdersFirstUntil for ${o.id}, when listed, is a time`);
    if (o.holdersFirstUntil !== undefined && !x.holder?.tiers?.length) throw new Error(`manifest: ${o.id} opens to holders first, which needs holder tiers`);
    if (o.holdersFirstUntil !== undefined && o.holdersOnly) throw new Error(`manifest: ${o.id} is listed for holders only and for holders first; it is one or the other`);
    if (o.holderMaxOutput !== undefined && (!Number.isSafeInteger(o.holderMaxOutput) || o.holderMaxOutput <= o.maxOutput)) throw new Error(`manifest: holderMaxOutput for ${o.id}, when listed, is a whole number above its maxOutput`);
    if (o.holderMaxOutput !== undefined && !x.holder?.tiers?.length) throw new Error(`manifest: ${o.id} lists longer answers for holders, which needs holder tiers`);
    if (o.holderContext !== undefined && (!Number.isSafeInteger(o.holderContext) || o.holderContext <= o.context)) throw new Error(`manifest: holderContext for ${o.id}, when listed, is a whole number above its context`);
    if (o.holderContext !== undefined && !x.holder?.tiers?.length) throw new Error(`manifest: ${o.id} lists longer prompts for holders, which needs holder tiers`);
    const weightsWrong = weightsProblem(o.weights);
    if (weightsWrong) throw new Error(`manifest: weights for ${o.id}: ${weightsWrong}`);
    if (o.kind !== undefined && !(MODEL_KINDS as readonly string[]).includes(o.kind)) throw new Error(`manifest: kind for ${o.id}, when listed, is ${MODEL_KINDS.slice(0, -1).join(', ')} or ${MODEL_KINDS.at(-1)}`);
  }
  if (x.holder !== undefined) checkTiers(x.holder?.tiers);
  if (x.holdersFirstUntil !== undefined && (typeof x.holdersFirstUntil !== 'string' || !Number.isFinite(Date.parse(x.holdersFirstUntil)))) throw new Error('manifest: holdersFirstUntil, when listed, is a time');
  if (x.holdersFirstUntil !== undefined && !x.holder?.tiers?.length) throw new Error('manifest: holders first needs holder tiers');
  if (x.holderHours !== undefined && !hoursShape(x.holderHours)) throw new Error('manifest: holderHours, when listed, is a from and a to of the day in UTC');
  if (x.holderHours !== undefined && !x.holder?.tiers?.length) throw new Error('manifest: holder hours need holder tiers');
  if (x.perWallet !== undefined && (!Number.isSafeInteger(x.perWallet?.perMinute) || x.perWallet.perMinute < 1 || x.perWallet.perMinute > 100_000)) throw new Error('manifest: perWallet.perMinute must be a whole number from 1 to 100000');
  if (x.perWallet?.holders !== undefined && (!Number.isSafeInteger(x.perWallet.holders) || x.perWallet.holders <= x.perWallet.perMinute || x.perWallet.holders > 100_000)) throw new Error('manifest: perWallet.holders, when listed, is a whole number above perWallet.perMinute and at most 100000');
  if (x.perWallet?.holders !== undefined && !x.holder?.tiers?.length) throw new Error('manifest: perWallet.holders needs holder tiers');
  if (x.burn !== undefined && (!Number.isSafeInteger(x.burn?.share) || x.burn.share < 1 || x.burn.share > 10_000)) throw new Error('manifest: burn.share must be 1 to 10000 basis points');
  if (x.resume !== undefined && typeof x.resume !== 'boolean') throw new Error('manifest: resume must be true or false');
  if (x.inside !== undefined && x.inside !== true) throw new Error('manifest: inside, when listed, is true');
  return x;
}
