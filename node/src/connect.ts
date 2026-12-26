// `orrery connect <client>`: the settings a client needs to send its requests through your router. The router has no
// API key (the wallet is the account), so clients that insist on one can be given any value.
import { CLI } from './brand.ts';

export const CLIENTS = ['codex', 'claude', 'opencode', 'aider', 'openai', 'anthropic', 'mcp', 'cursor'] as const;
/** The model the settings name when none is asked for. */
export const USUAL_MODEL = 'gpt-oss-120b';
export type Client = (typeof CLIENTS)[number];

/** --private: the model name a client is given so that every request it sends goes sealed to an enclave the router
 * verified, or is refused: the model with :private at the end, once. */
export const privateModel = (model: string) => (/:private$/i.test(model) ? model : `${model}:private`);

/** The line under a client's settings when they name a :private model. */
export const privateLine = (model: string) => `private: every request for ${model} goes sealed to an enclave your router verified, or is refused; nothing goes in the clear`;

/** The line under an MCP client's command when it starts orrery mcp --private. */
export const MCP_PRIVATE_LINE = 'private: every call this MCP server makes goes sealed to an enclave your router verified, or is refused; a model that names another route (:cheap, :fast) is refused';

/** A Codex CLI profile file ($CODEX_HOME/orrery.config.toml, used with `codex --profile orrery`). It sits beside the
 * user's config.toml and leaves it untouched. */
export function codexProfile(router: string, model: string, contextWindow?: number, agent: string | null = null): string {
  return [
    `model = "${model}"`,
    'model_provider = "orrery"',
    ...(contextWindow && contextWindow > 0 ? [`model_context_window = ${Math.floor(contextWindow)}`] : []),
    '',
    '[model_providers.orrery]',
    'name = "Orrery"',
    `base_url = "${router.replace(/\/$/, '')}/v1"`,
    'wire_api = "responses"',
    ...(agent ? [`http_headers = { "x-orrery-agent" = "${agent}" }`] : []),
    '',
  ].join('\n');
}

/** An opencode config (opencode.jsonc) with the router as an OpenAI-compatible provider named orrery, and the model as
 * the one it starts on. With an agent, every request carries the agent header. No key: the router has none. */
export function opencodeConfig(router: string, model: string, agent: string | null = null): string {
  return JSON.stringify({
    model: `orrery/${model}`,
    providers: {
      orrery: {
        name: 'Orrery',
        package: '@opencode/ai/providers/openai-compatible',
        settings: { baseURL: `${router.replace(/\/$/, '')}/v1` },
        ...(agent ? { headers: { 'x-orrery-agent': agent } } : {}),
        models: { [model]: { name: `${model} on Orrery` } },
      },
    },
  }, null, 2);
}

/** The clients that ask through `orrery mcp`: any MCP client, and Cursor, whose own chat goes through its servers. */
const asTool = (client: Client) => client === 'mcp' || client === 'cursor';

/** What Cursor keeps in ~/.cursor/mcp.json, with the network as one of its agent's tools. */
export function cursorConfig(args: string[]): string {
  return `{\n  "mcpServers": {\n    "orrery": {\n      "command": "npx",\n      "args": ${JSON.stringify(['-y', 'orrery-node', 'mcp', ...args]).replace(/","/g, '", "')}\n    }\n  }\n}`;
}

/** What to set for a client, as text to print. With an agent, every request the client sends is made as that agent,
 * held to the limit the router gives it with --agent-cap: a header where the client can send one, else the key
 * agent/<name>, which the router reads the same way. */
export function instructions(client: Client, router: string, model: string, codexProfilePath: string, agent: string | null = null): string {
  const base = router.replace(/\/$/, '');
  const key = agent ? `agent/${agent}` : 'orrery';
  const keyNote = agent ? `# every request goes as agent ${agent}, held to the router's --agent-cap for it` : '# any value; the router has no key';
  const mcpAgent = agent ? ` --agent ${agent}` : '';
  const priv = /:private$/i.test(model) ? `\n${asTool(client) ? MCP_PRIVATE_LINE : privateLine(model)}` : '';
  return said(client, base, model, codexProfilePath, agent, key, keyNote, mcpAgent) + priv;
}

/** The settings for one client, as printed. */
function said(client: Client, base: string, model: string, codexProfilePath: string, agent: string | null, key: string, keyNote: string, mcpAgent: string): string {
  switch (client) {
    case 'codex':
      return `Save as ${codexProfilePath} (or run ${CLI} connect codex --write${mcpAgent}):\n\n${codexProfile(base, model, undefined, agent)}\nThen: codex --profile orrery`;
    case 'claude':
      return `ANTHROPIC_BASE_URL=${base} ANTHROPIC_API_KEY=${key} claude\nRun the router with --alias 'claude-*=${model}' so Claude Code's model names are answered by ${model} on the network.${agent ? `\nEvery request goes as agent ${agent}, held to the router's --agent-cap for it.` : (/:private$/i.test(model) ? `\nOr start it as one private job with a budget and a bill at the end: ${CLI} run claude --private --budget 0.25` : `\nOr let ${CLI} start it as one job with a budget and a bill at the end: ${CLI} run claude --budget 0.25`)}`;
    case 'opencode':
      return `Save as opencode.jsonc in your project, or add its "orrery" provider to the config you have:\n\n${opencodeConfig(base, model, agent)}\n\nThen: opencode   (it starts on orrery/${model}; /models lists it)${agent ? `\nEvery request goes as agent ${agent}, held to the router's --agent-cap for it.` : ''}`;
    case 'aider':
      return `OPENAI_API_BASE=${base}/v1 OPENAI_API_KEY=${key} aider --model openai/${model}\n${keyNote}`;
    case 'openai':
      return `OPENAI_BASE_URL=${base}/v1\nOPENAI_API_KEY=${key}   ${keyNote}\nmodel: ${model}   (Chat Completions and Responses both work)`;
    case 'anthropic':
      return `ANTHROPIC_BASE_URL=${base}\nANTHROPIC_API_KEY=${key}   ${keyNote}\nmodel: ${model}   (or run the router with --alias 'claude-*=${model}')`;
    case 'mcp':
      return `Command for an MCP client: npx -y orrery-node mcp --router ${base}${mcpAgent}${/:private$/i.test(model) ? ' --private' : ''}\nClaude Code: claude mcp add orrery -- npx -y orrery-node mcp --router ${base}${mcpAgent}${/:private$/i.test(model) ? ' --private' : ''}`;
    case 'cursor':
      return `Cursor sends its chat through its own servers, and those cannot reach a router on this computer. Its agent can have the network as a tool. Save as ~/.cursor/mcp.json, or add "orrery" to the servers you have there:\n\n${cursorConfig(['--router', base, ...(agent ? ['--agent', agent] : []), ...(/:private$/i.test(model) ? ['--private'] : [])])}`;
  }
}

/** How to start a router, for someone who has none running: with a wallet it is one command, without one the wallet
 * comes first. */
export const startRouter = (hasWallet: boolean, cli = CLI) => (hasWallet ? `${cli} router` : `${cli} wallet new   (makes the wallet that pays; send it SOL and USDC), then ${cli} router`);

/** The other way for somebody with no wallet: a site that pays. It carries what fits in one box, which a coding agent's
 * requests do not. */
const withNoWallet = (client: Client, cli: string) => (asTool(client) ? '. Or with no wallet and no router, name a site that pays in place of --router: --paid-by orrerynode.com'
  : client === 'openai' || client === 'anthropic' ? `. Or with no wallet, let a site pay for short requests: ${cli} router --paid-by orrerynode.com --model auto` : '');

/** What `orrery connect` adds when the router it points at would not serve the settings it just printed: nothing
 * answers there, the router has found no node, or the model is not listed. Null when the settings work as printed.
 * `models` is what the router lists (null when nothing answers); `asked` is whether the model came from --model. */
export function routerNote(o: { client: Client; router: string; models: { id?: string; private_providers?: number }[] | null; model: string; asked: boolean; hasWallet: boolean }, cli = CLI): string | null {
  const base = o.router.replace(/\/$/, '');
  const tool = asTool(o.client), priv = !tool && /:private$/i.test(o.model);
  const model = priv ? o.model.replace(/:private$/i, '') : o.model;
  if (!o.models) return `note: no router answers at ${base} yet, so nothing will connect with these settings. Start one first: ${startRouter(o.hasWallet, cli)}${o.hasWallet ? '' : withNoWallet(o.client, cli)}`;
  const listed = o.models.map((m) => m.id).filter((id): id is string => typeof id === 'string' && id.length > 0);
  if (!listed.length) return `note: your router answers at ${base} but lists no model yet: it has found no node that answers. ${cli} doctor shows what it sees.`;
  if (tool) return /:private$/i.test(o.model) && !o.models.some((m) => (m.private_providers ?? 0) > 0) ? 'note: no node on your router runs in an enclave it verified yet, so every call this MCP server makes would be refused and nothing sent' : null; // an MCP client picks its model per request, from the router's own list
  if (!listed.includes(model)) return `note: your router does not list ${model} right now, so requests for it will not be answered. It lists: ${listed.slice(0, 6).join(', ')}${listed.length > 6 ? ` and ${listed.length - 6} more` : ''}`;
  if (priv && !(o.models.find((m) => m.id === model)?.private_providers ?? 0)) {
    const served = o.models.filter((m) => typeof m.id === 'string' && (m.private_providers ?? 0) > 0).map((m) => `${m.id} (${m.private_providers})`);
    return served.length
      ? `note: no node serving ${model} runs in an enclave your router verified yet, so a request with these settings would be refused and nothing sent. Private nodes serve ${served.slice(0, 6).join(', ')}`
      : `note: no node on your router runs in an enclave it verified yet, so a request with these settings would be refused and nothing sent`;
  }
  if (!o.asked && model !== USUAL_MODEL) return priv && listed.includes(USUAL_MODEL) ? `note: no node serving ${USUAL_MODEL} runs in an enclave your router verified yet, so these settings name ${model}, which one serves.` : `note: ${USUAL_MODEL} is not on the network right now, so these settings name ${model}, which your router lists.`;
  return null;
}

type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/** The model's context length as the running router lists it (from the providers' manifests), if the router is up. */
export async function contextFromRouter(router: string, model: string, fetchFn: Fetch = fetch as unknown as Fetch): Promise<number | undefined> {
  try {
    const r = await fetchFn(`${router.replace(/\/$/, '')}/v1/models`, { signal: AbortSignal.timeout(1_500) });
    if (!r.ok) return undefined;
    const j = (await r.json()) as { data?: { id?: string; context_length?: number }[] };
    const m = (j.data ?? []).find((x) => x.id === model);
    return typeof m?.context_length === 'number' && m.context_length > 0 ? m.context_length : undefined;
  } catch {
    return undefined;
  }
}
