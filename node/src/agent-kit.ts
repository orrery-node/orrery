// Orrery for Solana Agent Kit: a plugin that lets an agent built on Solana Agent Kit ask models on the Orrery network
// through the router running beside it (`orrery router`). The router picks a node listed on Solana and pays it for each
// answer from its own payment channel, so the plugin holds no key and signs nothing. It asks the router where `orrery
// router` listens, or at ORRERY_ROUTER_URL when that is set, the same as `orrery mcp`. Pass your own zod as `z`: the
// plugin builds the action schemas with it and adds no dependency to this package.
//
//   import { SolanaAgentKit } from 'solana-agent-kit';
//   import { z } from 'zod';
//   import { orreryPlugin } from 'orrery-node/dist/agent-kit.js';
//   const agent = new SolanaAgentKit(wallet, rpcUrl, {}).use(orreryPlugin({ z }));
import { ROUTER_PORT } from './brand.ts';
import { holderAnswerText, holderCouldText } from './mcp.ts';

/** The part of zod the plugin uses, so any zod 3 or 4 a project already has will do. */
export type Zod = {
  object(shape: Record<string, unknown>): unknown;
  string(): { describe(d: string): unknown; optional(): { describe(d: string): unknown } };
  number(): { int(): { positive(): { optional(): { describe(d: string): unknown } } } };
  boolean(): { optional(): { describe(d: string): unknown } };
};

type Headers = { get(name: string): string | null };
type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; headers: Headers; json(): Promise<unknown> }>;
type Input = Record<string, unknown>;

export type AgentKitAction = {
  name: string;
  similes: string[];
  description: string;
  examples: { input: Input; output: Input; explanation: string }[][];
  schema: unknown;
  handler: (agent: unknown, input: Input) => Promise<Input>;
};

export type AgentKitPlugin = { name: string; methods: Record<string, (agent: unknown, input?: Input) => Promise<Input>>; actions: AgentKitAction[]; initialize(agent: unknown): void };

export const ORRERY_ROUTER = `http://127.0.0.1:${ROUTER_PORT}`;

/** The router the plugin asks: ORRERY_ROUTER_URL when set, as for `orrery mcp`, or where `orrery router` listens. */
export const routerUrl = (): string => (process.env.ORRERY_ROUTER_URL || ORRERY_ROUTER).replace(/\/+$/, '');

/** The name of the node that answered, from the router's headers. */
function nodeName(h: Headers): string | null {
  const raw = h.get('x-orrery-provider-name');
  if (raw) {
    try { return decodeURIComponent(raw); } catch { return raw; }
  }
  return h.get('x-orrery-provider');
}

/** One answer from the Orrery network: what the model said, which node answered, what the router paid it in USDC, and
 * what the wallet's $OREY did for it, or why the router could not answer. */
export async function orreryAsk(input: Input, router = routerUrl(), fetchFn: Fetch = fetch as unknown as Fetch): Promise<Input> {
  if (typeof input.model !== 'string' || !input.model || typeof input.prompt !== 'string' || !input.prompt) return { status: 'error', message: 'ORRERY_ASK needs a model and a prompt' };
  const messages = [...(typeof input.system === 'string' && input.system ? [{ role: 'system', content: input.system }] : []), { role: 'user', content: input.prompt }];
  const maxTokens = Number.isInteger(input.maxTokens) && (input.maxTokens as number) > 0 ? (input.maxTokens as number) : 1024;
  const headers = { 'content-type': 'application/json', 'x-orrery-agent': 'solana-agent-kit', ...(input.holderOnly === true ? { 'x-orrery-holder-only': '1' } : {}) };
  const r = await fetchFn(`${router}/v1/chat/completions`, { method: 'POST', headers, body: JSON.stringify({ model: input.model, messages, max_tokens: maxTokens }) })
    .catch((e: Error) => ({ ok: false, status: 0, headers: { get: () => null }, json: async () => ({ error: { message: `no Orrery router at ${router}: start one with \`orrery router\` (${e.message})` } }) }));
  const j = (await r.json().catch(() => ({}))) as { model?: string; choices?: { message?: { content?: string }; finish_reason?: string }[]; error?: { code?: string; message?: string } };
  if (!r.ok) return { status: 'error', message: j.error?.message ?? `the router answered ${r.status}`, ...(j.error?.code ? { code: j.error.code } : {}) };
  const off = Number(r.headers.get('x-orrery-holder-off') ?? 0);
  const holder = (holderAnswerText(r.headers) || holderCouldText(r.headers)).trim();
  return {
    status: 'success',
    answer: j.choices?.[0]?.message?.content ?? '',
    model: j.model ?? input.model,
    node: nodeName(r.headers),
    paidUsd: r.headers.get('x-orrery-cost'),
    holderOffPercent: off > 0 ? off / 100 : 0,
    ...(holder ? { holder } : {}),
    ...(j.choices?.[0]?.finish_reason === 'length' ? { cutOff: true } : {}),
  };
}

/** The models the router can reach on the Orrery network, with how many nodes serve each. */
export async function orreryModels(router = routerUrl(), fetchFn: Fetch = fetch as unknown as Fetch): Promise<Input> {
  const r = await fetchFn(`${router}/v1/models`).catch(() => null);
  if (!r || !r.ok) return { status: 'error', message: `no Orrery router at ${router}: start one with \`orrery router\`` };
  const j = (await r.json().catch(() => ({}))) as { data?: { id: string; providers?: number; holders_only?: unknown; holder_price?: unknown }[] };
  const models = (j.data ?? []).map((m) => ({ id: m.id, ...(typeof m.providers === 'number' ? { nodes: m.providers } : {}), ...(m.holders_only ? { holdersOnly: true } : {}) }));
  return { status: 'success', models };
}

/** The Solana Agent Kit plugin: ORRERY_ASK and ORRERY_MODELS, against the router at `router` (default ORRERY_ROUTER_URL,
 * or the one `orrery router` starts on this computer). */
export function orreryPlugin(opts: { z: Zod; router?: string; fetch?: Fetch }): AgentKitPlugin {
  const { z } = opts;
  const router = (opts.router ?? routerUrl()).replace(/\/+$/, '');
  const fetchFn = opts.fetch ?? (fetch as unknown as Fetch);
  const ask: AgentKitAction = {
    name: 'ORRERY_ASK',
    similes: ['ask a model on orrery', 'run inference on the orrery network', 'buy an ai answer with usdc', 'ask a decentralized gpu node'],
    description: 'Ask a model on the Orrery network: GPU nodes listed on Solana, paid in USDC for each answer by the local Orrery router from its payment channel. Returns the answer, the node that gave it, what it cost, and the $OREY holder price this wallet got, if any.',
    examples: [[{
      input: { model: 'llama-3.3-70b', prompt: 'Summarize this proposal in two sentences.' },
      output: { status: 'success', answer: 'The proposal…', model: 'llama-3.3-70b', node: 'Orrery Seed', paidUsd: '0.000412', holderOffPercent: 0 },
      explanation: 'One answer from a node on the network, paid by the router.',
    }]],
    schema: z.object({
      model: z.string().describe('a model on the network, e.g. llama-3.3-70b; add :cheap, :fast or :private to pick the route'),
      prompt: z.string().describe('what to ask'),
      system: z.string().optional().describe('an optional system prompt'),
      maxTokens: z.number().int().positive().optional().describe('cap on the answer length (default 1024)'),
      holderOnly: z.boolean().optional().describe('send it only to nodes that give this wallet its $OREY holder price'),
    }),
    handler: async (_agent, input) => orreryAsk(input, router, fetchFn),
  };
  const models: AgentKitAction = {
    name: 'ORRERY_MODELS',
    similes: ['list orrery models', 'what models can i ask on orrery'],
    description: 'List the models the local Orrery router can reach on the network, with how many nodes serve each.',
    examples: [[{ input: {}, output: { status: 'success', models: [{ id: 'llama-3.3-70b', nodes: 2 }] }, explanation: 'The models on the network right now.' }]],
    schema: z.object({}),
    handler: async () => orreryModels(router, fetchFn),
  };
  return {
    name: 'orrery',
    methods: { orreryAsk: async (_agent, input) => orreryAsk(input ?? {}, router, fetchFn), orreryModels: async () => orreryModels(router, fetchFn) },
    actions: [ask, models],
    initialize: () => {},
  };
}
