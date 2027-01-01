// `orrery agent "<job>"`: hand the network a job. A model on the network breaks it into steps; each step goes to a
// small or a big model as the plan says, through your router, under one task and its budget; every step comes back
// with its receipt (the node that answered, the model, the weights it states, what it paid, and the node it took over
// from when one dropped mid-answer). The last step's answer is the job's answer.
import { CLI } from './brand.ts';
import { parseWeightsHeader } from './manifest.ts';
import { readReceipt, type StreamReceipt } from './router/streamreceipt.ts';
import { holdWallet } from './walletkey.ts';

export type Size = 'small' | 'big';
export type Step = { n: number; size: Size; what: string };
export type Listed = { id?: string; context_length?: number; kind?: string; private_providers?: number; pricing?: { prompt_per_million?: number; completion_per_million?: number }; holders_only?: { open_to_you?: number } };
export type Done = { step: Step | null; model: string; text: string; receipt: StreamReceipt | null; finish: string | null; /** The router answered it holding the job private (x-orrery-task-private). */ held?: true };
export type AgentReport = { task: string; job: string; models: Record<Size, string>; private?: boolean; /** The enclave images the job was pinned to (lowercase hex), when it was. */ images?: string[]; /** The key of the one enclave the job was held to (lowercase hex), the one that answered its plan, when it was. */ key?: string; plan: Done; steps: Done[]; stopped: string | null };
export type AgentEvent = { kind: 'planned'; plan: Done; steps: Step[] } | { kind: 'step'; done: Done; of: number } | { kind: 'delta'; step: number; text: string };

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; body: ReadableStream<Uint8Array> | null; text(): Promise<string>; headers?: { get(name: string): string | null } }>;

export const PLAN_SYSTEM = [
  'You plan a job for an agent that buys every step from a model on a peer-to-peer network.',
  'Break the job into 2 to 5 steps, in order. Write one line per step and nothing else, in this form:',
  '1. [small] what to do',
  'Mark a step [small] when it is short and simple (listing, extracting, checking, formatting) and [big] when it needs reasoning or careful writing.',
].join('\n');

export const STEP_SYSTEM = 'You are one step of a job an agent is doing. Do only the step you are given, using the work already done. Answer with the result of the step, nothing about the process.';

export const MAX_STEPS = 6;

/** The plan as the model wrote it, one step a line; a reply with no such line is a plan of one big step: the job. */
export function parsePlan(text: string, job: string): Step[] {
  const steps: Step[] = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(?:\d+)\s*[.)]\s*\[(small|big)\]\s*(.+?)\s*$/i.exec(line);
    if (m) steps.push({ n: steps.length + 1, size: m[1].toLowerCase() as Size, what: m[2] });
    if (steps.length === MAX_STEPS) break;
  }
  return steps.length ? steps : [{ n: 1, size: 'big', what: job }];
}

// A model that charges nothing per output token writes no answer: an embedding model listed without its kind looks
// like a chat model priced at nothing, and would be the cheapest pick for every small step.
const chatModels = (models: Listed[]) => models.filter((m): m is Listed & { id: string } => typeof m.id === 'string' && m.id.length > 0 && !m.id.includes(':') && (!m.kind || m.kind === 'chat') && (m.pricing?.completion_per_million ?? 0) > 0 && !(m.holders_only && !m.holders_only.open_to_you));
const outPrice = (m: Listed) => m.pricing?.completion_per_million ?? Number.POSITIVE_INFINITY;

/** Which model answers a big step and which a small one, from the chat models the router lists by their own names (a
 * suffixed name such as `:root-…` or `:lan` is yours to ask for with --small or --big) at a price per output token. Big: gpt-oss-120b if listed, else
 * the longest context. Small: the chat model with the lowest price per output token, if it is cheaper than the big one;
 * else the big one. With private, only models a private node serves. */
export function pickSizes(models: Listed[], asked: Partial<Record<Size, string>> = {}, opts: { private?: boolean } = {}): Record<Size, string> | null {
  const chat = chatModels(models).filter((m) => !opts.private || (m.private_providers ?? 0) > 0);
  if (!chat.length && !(asked.big && asked.small)) return null;
  const big = asked.big ?? (chat.some((m) => m.id === 'gpt-oss-120b') ? 'gpt-oss-120b' : [...chat].sort((a, b) => (b.context_length ?? 0) - (a.context_length ?? 0))[0].id);
  const bigListed = chat.find((m) => m.id === big);
  const cheapest = [...chat].sort((a, b) => outPrice(a) - outPrice(b) || (a.context_length ?? 0) - (b.context_length ?? 0))[0];
  const small = asked.small ?? (cheapest && (!bigListed || outPrice(cheapest) < outPrice(bigListed)) ? cheapest.id : big);
  return { small, big };
}

/** Before a private job, from the router's model list: how many nodes in an enclave the router verified serve each
 * model the job will ask (a suffixed name counts as its model), and, when one has none, why the job is refused before
 * anything is paid. */
export function privateNodes(models: Listed[], sizes: Record<Size, string>): { line: string; counts: Record<string, number>; refusal: string | null } {
  const base = (id: string) => id.split(':')[0];
  const count = (id: string) => models.find((m) => m.id === base(id))?.private_providers ?? 0;
  const counts = Object.fromEntries([...new Set([base(sizes.big), base(sizes.small)])].map((id) => [id, count(id)]));
  const missing = (['small', 'big'] as Size[]).filter((s) => count(sizes[s]) === 0);
  const served = chatModels(models).filter((m) => (m.private_providers ?? 0) > 0).map((m) => `${m.id} (${m.private_providers})`);
  const refusal = missing.length
    ? `${missing.map((s) => `--${s} ${sizes[s]}`).join(' and ')} ${missing.length === 1 && sizes.small !== sizes.big ? 'has' : 'have'} no node in an enclave this router verified, so a private job could not ask ${missing.length === 1 && sizes.small !== sizes.big ? 'it' : 'them'}; ${served.length ? `private nodes serve ${served.join(', ')}` : 'no model on this router has a private node yet'}`
    : null;
  const part = (s: Size | 'both') => {
    const id = base(s === 'small' ? sizes.small : sizes.big), n = counts[id];
    return `${id} (${s === 'both' ? 'small and big' : s}) has ${n} node${n === 1 ? '' : 's'}`;
  };
  const line = base(sizes.small) === base(sizes.big) ? `private: ${part('both')} in an enclave this router verified` : `private: ${part('big')}, ${part('small')}, in an enclave this router verified`;
  return { line, counts, refusal };
}

export function planMessages(job: string) {
  return [{ role: 'system', content: PLAN_SYSTEM }, { role: 'user', content: job }];
}

/** A step sees the job, the whole plan, and what the steps before it returned. */
export function stepMessages(job: string, steps: Step[], done: Done[], step: Step) {
  const before = done.map((d) => `Step ${d.step!.n} (${d.step!.what}):\n${d.text.trim()}`).join('\n\n');
  const user = [`Job: ${job}`, `Plan:\n${steps.map((s) => `${s.n}. ${s.what}`).join('\n')}`, ...(before ? [`Done so far:\n\n${before}`] : []), `Now do step ${step.n}: ${step.what}`].join('\n\n');
  return [{ role: 'system', content: STEP_SYSTEM }, { role: 'user', content: user }];
}

/** Reads an OpenAI-shaped chat stream line by line: the text, the finish reason, and the router's receipt line. */
export async function readStream(body: ReadableStream<Uint8Array>, onText?: (t: string) => void): Promise<{ text: string; receipt: StreamReceipt | null; finish: string | null; /** It ended the way answers end. A router that lost the node in the middle of one just stops. */ whole: boolean; signed?: unknown }> {
  const decoder = new TextDecoder();
  let buf = '', text = '', broke = '', whole = false, finish: string | null = null, receipt: StreamReceipt | null = null, signed: unknown;
  const line = (l: string) => {
    if (l.startsWith(':')) { receipt = readReceipt(l) ?? receipt; return; }
    if (!l.startsWith('data:')) return;
    const data = l.slice(5).trim();
    if (data === '[DONE]') whole = true;
    if (!data || data === '[DONE]') return;
    try {
      const j = JSON.parse(data) as { error?: { message?: unknown }; choices?: { delta?: { content?: unknown }; finish_reason?: unknown }[]; signed?: unknown }, c = j.choices?.[0];
      signed ??= j.signed;
      if (j.error) broke = typeof j.error.message === 'string' ? j.error.message : 'the answer broke off';
      if (typeof c?.delta?.content === 'string' && c.delta.content) { text += c.delta.content; onText?.(c.delta.content); }
      if (typeof c?.finish_reason === 'string') finish = c.finish_reason;
    } catch {}
  };
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) { line(buf.slice(0, nl).replace(/\r$/, '')); buf = buf.slice(nl + 1); }
  }
  if (buf) line(buf.replace(/\r$/, ''));
  if (broke) throw new Error(broke);
  return { text, receipt, finish, whole, ...(signed === undefined ? {} : { signed }) };
}

/** What the router said instead of an answer, with the status it gave. */
export class Refused extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** One question to the router on this computer, read as it streams. What the router says when it refuses is thrown. */
export async function askRouter(router: string, model: string, messages: { role: string; content: string }[], onText: (t: string) => void, headers: Record<string, string> = {}, more: Record<string, unknown> = {}): ReturnType<typeof readStream> {
  holdWallet(messages.map((m) => m.content), ' Take it out and ask again, or add --keep-names, and [key 1] goes in its place.');
  const r = await fetch(`${router.replace(/\/$/, '')}/v1/chat/completions`, {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json', 'x-orrery-receipt': '1' }, body: JSON.stringify({ model, stream: true, ...more, messages }),
  });
  if (!r.ok || !r.body) throw new Refused(r.status, ((await r.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? `the router answered with status ${r.status}`);
  return readStream(r.body, onText);
}

/** One picture from the router on this computer. `body` is what OpenAI's picture API takes. */
export async function pictureFromRouter(router: string, body: Record<string, unknown>): Promise<{ answer: unknown; node: string | null; cost: string | null }> {
  const r = await fetch(`${router.replace(/\/$/, '')}/v1/images/generations`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer orrery' }, body: JSON.stringify(body) });
  const answer = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
  if (!r.ok) throw new Refused(r.status, answer?.error?.message ?? `the router answered with status ${r.status}`);
  return { answer, node: r.headers.get('x-orrery-provider-name'), cost: r.headers.get('x-orrery-cost') };
}

async function ask(o: { router: string; task: string; budget: string; model: string; messages: unknown; maxTokens: number; fetchFn: Fetch; headers?: Record<string, string>; priv?: boolean; images?: string[]; key?: string; onText?: (t: string) => void }) {
  const r = await o.fetchFn(`${o.router.replace(/\/$/, '')}/v1/chat/completions`, {
    method: 'POST',
    headers: { ...o.headers, 'content-type': 'application/json', 'x-orrery-receipt': '1', 'x-orrery-task': o.task, 'x-orrery-task-budget': o.budget, ...(o.priv ? { 'x-orrery-task-private': '1' } : {}), ...(o.images?.length ? { 'x-orrery-task-images': o.images.join(',') } : {}), ...(o.key ? { 'x-orrery-enclave-key': o.key } : {}) },
    body: JSON.stringify({ model: o.model, stream: true, max_tokens: o.maxTokens, messages: o.messages }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!r.ok || !r.body) {
    let why = `HTTP ${r.status}`;
    try { why = ((JSON.parse(await r.text()) as { error?: { message?: string } }).error?.message) ?? why; } catch {}
    throw new Refused(r.status, why);
  }
  const held = r.headers?.get('x-orrery-task-private') === '1';
  return { ...(await readStream(r.body, o.onText)), held };
}

/** Plans the job, then runs its steps in order. A step the router refuses (the budget spent, no node for its model) ends
 * the job there, and the report says why; the steps done so far and their receipts are kept. Private: every request is
 * asked as `<model>:private` and marks the job private on the router (x-orrery-task-private), so the router holds every
 * step to an enclave it verified too; an answer whose receipt names no enclave ends the job. Pinned to enclave images
 * (images): every request carries them (x-orrery-task-images), so the router sends the job only to enclaves that booted
 * one, and an answer whose receipt names another image ends the job; a pinned job is private. Held to one enclave
 * (oneEnclave): every step carries the key of the enclave that answered the plan (x-orrery-enclave-key), so the router
 * sends the steps to that enclave alone and refuses them once it holds another key; an answer whose receipt names
 * another key ends the job, and a job held to one enclave is private. Headers go with every request (the agent's name,
 * from orrery mcp --agent). */
export async function runAgent(o: { router: string; job: string; task: string; budget: string; models: Record<Size, string>; private?: boolean; images?: string[]; oneEnclave?: boolean; headers?: Record<string, string>; fetchFn?: Fetch; onEvent?: (e: AgentEvent) => void }): Promise<AgentReport> {
  const fetchFn = o.fetchFn ?? (fetch as unknown as Fetch);
  const images = o.images?.length ? [...new Set(o.images.map((h) => h.toLowerCase()))].sort() : undefined;
  const priv = !!o.private || !!images || !!o.oneEnclave;
  let key: string | undefined;
  const base = { router: o.router, task: o.task, budget: o.budget, fetchFn, headers: o.headers, priv, images };
  const asked = (m: string) => (priv && !m.endsWith(':private') ? `${m}:private` : m);
  const unsealed = (r: StreamReceipt | null) => priv && !r?.enclave;
  const elsewhere = (r: StreamReceipt | null) => (images && r?.enclave && !pinnedImage(r.enclave.image, images) ? r.enclave.image : null);
  const report = (plan: Done, steps: Done[], stopped: string | null): AgentReport => ({ task: o.task, job: o.job, models: o.models, private: priv, ...(images ? { images } : {}), ...(key ? { key } : {}), plan, steps, stopped });
  const p = await ask({ ...base, model: asked(o.models.big), messages: planMessages(o.job), maxTokens: 400 });
  const plan: Done = { step: null, model: o.models.big, text: p.text, receipt: p.receipt, finish: p.finish, ...(p.held ? { held: true as const } : {}) };
  if (unsealed(p.receipt)) return report(plan, [], 'the plan came back with no enclave on its receipt, so no step was asked');
  if (elsewhere(p.receipt)) return report(plan, [], `the plan came back from an enclave that booted ${elsewhere(p.receipt)}, not an image the job is pinned to, so no step was asked`);
  if (o.oneEnclave) {
    const held = String(p.receipt?.enclave?.key ?? '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(held)) return report(plan, [], 'the plan came back with no enclave key on its receipt, so no step was asked');
    key = held;
  }
  const steps = parsePlan(p.text, o.job);
  o.onEvent?.({ kind: 'planned', plan, steps });
  const done: Done[] = [];
  let stopped: string | null = null;
  for (const step of steps) {
    const model = o.models[step.size];
    try {
      const r = await ask({ ...base, key, model: asked(model), messages: stepMessages(o.job, steps, done, step), maxTokens: step.size === 'big' ? 1500 : 500, onText: (t) => o.onEvent?.({ kind: 'delta', step: step.n, text: t }) });
      const d: Done = { step, model, text: r.text, receipt: r.receipt, finish: r.finish, ...(r.held ? { held: true as const } : {}) };
      done.push(d);
      o.onEvent?.({ kind: 'step', done: d, of: steps.length });
      if (unsealed(r.receipt)) { stopped = `step ${step.n} of ${steps.length} came back with no enclave on its receipt, so the job stops there`; break; }
      if (elsewhere(r.receipt)) { stopped = `step ${step.n} of ${steps.length} came back from an enclave that booted ${elsewhere(r.receipt)}, not an image the job is pinned to, so the job stops there`; break; }
      if (key && String(r.receipt?.enclave?.key ?? '').toLowerCase() !== key) { stopped = `step ${step.n} of ${steps.length} came back from an enclave holding another key${r.receipt?.enclave?.key ? ` (${r.receipt.enclave.key.slice(0, 16)})` : ''}, not the one that answered the plan (${key.slice(0, 16)}), so the job stops there`; break; }
    } catch (e) {
      stopped = `step ${step.n} of ${steps.length} was not answered: ${(e as Error).message}`;
      break;
    }
  }
  return report(plan, done, stopped);
}

/** Whether an enclave image, as a receipt or x-orrery-enclave-image gives it (its first 32 characters), is one of the
 * images a job is pinned to, given whole or as their first characters. */
export function pinnedImage(image: string, images: string[]): boolean {
  const booted = image.toLowerCase();
  return images.some((h) => booted.startsWith(h) || h.startsWith(booted));
}

const usd = (s: string | undefined) => (s ? `$${s}` : '—');
const rootOf = (h: string | undefined) => { const r = (parseWeightsHeader(h) as { root?: string } | null)?.root; return r ? `root ${r.slice(0, 8)}` : ''; };

/** One line per paid answer: the plan and each step, with the node, the model, the weights it states and the price;
 * a step a node dropped mid-answer says which node dropped it and after how much. */
/** Each answer whose node read the channel and the voucher from headers, where anything in front of it can see which
 * channel (and so which wallet) paid, and the router flag that keeps every request off such nodes. Nothing when every
 * answer was paid inside the seal, or when the receipts do not say (a router from before receipts carried it). */
export function paidInHeadersLines(rows: readonly (readonly [string, StreamReceipt | null | undefined])[]): string[] {
  const out = rows.filter(([, r]) => r?.payment === 'headers').map(([k, r]) => `  ${k}: ${r!.node ?? 'its node'} read the payment from headers, where anything in front of it can see which channel paid`);
  return out.length ? [...out, `  ${CLI} router --payment-inside sends every request only to nodes that read the payment inside the seal`] : [];
}

export function renderReceipts(r: AgentReport): string {
  const rows = [['plan', r.plan] as const, ...r.steps.map((d) => [`${d.step!.n} ${d.step!.size}`, d] as const)];
  const cell = (d: Done) => [d.receipt?.node ?? d.receipt?.provider.slice(0, 8) ?? 'no receipt', d.receipt?.model ?? d.model, rootOf(d.receipt?.weights), usd(d.receipt?.cost)];
  const table = rows.map(([k, d]) => [k, ...cell(d)]);
  const w = [0, 1, 2, 3].map((i) => Math.max(...table.map((t) => t[i].length)));
  const out = table.map((t) => `  ${t[0].padEnd(w[0])}  ${t[1].padEnd(w[1])}  ${t[2].padEnd(w[2])}  ${t[3].padEnd(w[3])}${w[3] ? '  ' : ''}${t[4]}`.replace(/\s+$/, ''));
  // The enclave each answer ran in, in a column of its own, only when some answer was sealed to one.
  if (rows.some(([, d]) => d.receipt?.enclave)) {
    const wide = Math.max(...out.map((l) => l.length));
    rows.forEach(([, d], i) => { if (d.receipt?.enclave) out[i] = `${out[i].padEnd(wide)}  ${d.receipt.enclave.kind}`; });
  }
  for (const [k, d] of rows) for (const x of d.receipt?.resumed ?? []) out.push(`  ${k}: ${x.from} dropped it after ${x.chars} characters; ${d.receipt?.node ?? 'the next node'} picked it up there`);
  out.push(...paidInHeadersLines(rows.map(([k, d]) => [k, d.receipt] as const)));
  const total = rows.reduce((s, [, d]) => s + Number(d.receipt?.cost ?? 0), 0);
  const answered = new Set(rows.map(([, d]) => d.receipt?.provider).filter(Boolean)).size;
  if (r.private && rows.every(([, d]) => d.receipt?.enclave)) out.push('  every answer was sealed to an enclave your router checked before the prompt left it');
  if (r.private && rows.every(([, d]) => d.held)) out.push('  your router held the job private too: a step no enclave it verified could answer is refused, and nothing is sent');
  if (r.images?.length && rows.every(([, d]) => d.receipt?.enclave && pinnedImage(d.receipt.enclave.image, r.images!))) out.push(`  every answer came from an enclave that booted ${r.images.length === 1 ? 'the image' : 'one of the images'} you pinned the job to: ${r.images.map((h) => (h.length > 16 ? `${h.slice(0, 8)}…${h.slice(-4)}` : h)).join(', ')}`);
  if (r.key && rows.every(([, d]) => String(d.receipt?.enclave?.key ?? '').toLowerCase() === r.key)) out.push(`  every answer came from the one enclave holding key ${r.key.slice(0, 16)}, the one that answered the plan`);
  out.push(`  ${rows.length} paid ${rows.length === 1 ? 'answer' : 'answers'} from ${answered} ${answered === 1 ? 'node' : 'nodes'} · $${total.toFixed(6)} · each paid from your wallet to the node that served it`);
  return [`${CLI} agent · ${r.task} · receipts`, ...out].join('\n');
}
