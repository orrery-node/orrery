// Agent wallets: one router wallet, many agents, each with its own spending limit per UTC day. A request names its
// agent with x-orrery-agent (or, for tools that only take a key, the key agent/<name>); the router keeps what each
// agent spent today and refuses the next request once that agent's limit would be passed. Limits are set when the
// router starts (--agent-cap researcher=0.50,coder=2). Today's spend is read back from the router's own log of
// answers, so a restart does not reset it.
import { existsSync } from 'node:fs';
import { usd } from '../pricing.ts';
import { readTrips } from '../spend.ts';
import { routeNamed, weightsFit, type Route, type WeightsAsk } from './policy.ts';
import type { ProviderEntry } from './registry.ts';

const NAME = /^[A-Za-z0-9._:\-]{1,64}$/;
const day = (at: number) => new Date(at).toISOString().slice(0, 10);
const units = (usd: string) => {
  const [w, f = ''] = usd.split('.');
  return BigInt(w) * 1_000_000n + BigInt((f + '000000').slice(0, 6));
};

/** An agent named in the API key, for tools that cannot add headers: `agent/<name>`. */
export function agentFromKey(key: string | null | undefined): string | null {
  const m = /^agent\/([A-Za-z0-9._:\-]{1,64})$/.exec((key ?? '').trim());
  return m ? m[1] : null;
}

/** "researcher=0.50,coder=2" as limits in USDC base units; throws on anything else, so a typo stops the router at start. */
export function parseAgentCaps(s: string | undefined): Map<string, bigint> {
  const caps = new Map<string, bigint>();
  if (!s?.trim()) return caps;
  for (const part of s.split(',')) {
    const m = /^\s*([A-Za-z0-9._:\-]{1,64})\s*=\s*\$?(\d+(?:\.\d{1,6})?)\s*$/.exec(part);
    if (!m || Number(m[2]) <= 0) throw new Error(`--agent-cap takes name=dollars a day, comma-separated (researcher=0.50,coder=2), not "${part.trim()}"`);
    caps.set(m[1], units(m[2]));
  }
  return caps;
}

/** "researcher=deepseek-v3|llama-3.3-70b,coder=qwen3-coder-30b": the models each named agent may use; throws on
 * anything else, so a typo stops the router at start. An agent not named here may use any model. */
export function parseAgentModels(s: string | undefined): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  if (!s?.trim()) return out;
  for (const part of s.split(',')) {
    const m = /^\s*([A-Za-z0-9._:\-]{1,64})\s*=\s*([a-z0-9][a-z0-9._\-/]{0,95}(?:\|[a-z0-9][a-z0-9._\-/]{0,95})*)\s*$/.exec(part);
    if (!m) throw new Error(`--agent-models takes name=model|model, comma-separated (researcher=deepseek-v3|llama-3.3-70b,coder=qwen3-coder-30b), not "${part.trim()}"`);
    out.set(m[1], new Set(m[2].split('|')));
  }
  return out;
}

/** "inbox=private,coder=cheap": the route each named agent's requests go by, whatever the request asks; throws on
 * anything else, so a typo stops the router at start. A route is a model suffix or a route's own name. */
export function parseAgentRoutes(s: string | undefined): Map<string, Route> {
  const out = new Map<string, Route>();
  if (!s?.trim()) return out;
  for (const part of s.split(',')) {
    const m = /^\s*([A-Za-z0-9._:\-]{1,64})\s*=\s*([A-Za-z]+)\s*$/.exec(part);
    const route = m ? routeNamed(m[2]) : null;
    if (!m || !route) throw new Error(`--agent-route takes name=route, comma-separated (inbox=private,coder=cheap), where a route is private, cheap, fast, trusted, floor, auto, price, speed, reputation, privacy, burn or near, not "${part.trim()}"`);
    out.set(m[1], route);
  }
  return out;
}

/** "auditor=original,scout=open": the builds each named agent may be answered by; throws on anything else, so a typo
 * stops the router at start. */
export function parseAgentWeights(s: string | undefined): Map<string, WeightsAsk> {
  const out = new Map<string, WeightsAsk>();
  if (!s?.trim()) return out;
  for (const part of s.split(',')) {
    const m = /^\s*([A-Za-z0-9._:\-]{1,64})\s*=\s*(original|open)\s*$/i.exec(part);
    if (!m) throw new Error(`--agent-weights takes name=original or name=open, comma-separated (auditor=original,scout=open), not "${part.trim()}"`);
    out.set(m[1], m[2].toLowerCase() as WeightsAsk);
  }
  return out;
}

/** The ask a request goes with when it and its agent each may ask for weights: the stricter one, original over open. */
export function strictestWeights(asked: WeightsAsk | null, agent: WeightsAsk | null | undefined): WeightsAsk | null {
  return asked === 'original' || agent === 'original' ? 'original' : asked ?? agent ?? null;
}

/** What an agent's weights setting means for its requests, beside its day. */
export function agentWeightsText(w: string): string {
  return w === 'original' ? 'only nodes that state the original weights' : 'only nodes that state where their weights come from';
}

/** The models on an agent's list that its own settings keep it from: no node serves the model, none serving it states the
 * builds the agent is held to, or, on the privacy route, none serving it has an enclave this router verified. Read from the
 * nodes the router already holds; nothing is asked. */
export function agentBlocked(models: Iterable<string>, nodes: ProviderEntry[], weights?: WeightsAsk, route?: Route): { model: string; why: string }[] {
  const out: { model: string; why: string }[] = [];
  const builds = weights === 'original' ? 'the original weights' : 'where its weights come from';
  for (const model of models) {
    const serving = nodes.filter((e) => e.manifest?.models.some((m) => m.id === model));
    if (!serving.length) { out.push({ model, why: 'no node serves it' }); continue; }
    const stating = weights ? serving.filter((e) => e.manifest!.models.some((m) => m.id === model && weightsFit(m, weights))) : serving;
    if (!stating.length) { out.push({ model, why: `no node serving it states ${builds}` }); continue; }
    if (route === 'privacy' && !stating.some((e) => e.tee?.verified))
      out.push({ model, why: weights ? `no node serving it both states ${builds} and has an enclave this router verified` : 'no node serving it has an enclave this router verified' });
  }
  return out;
}

/** The models an agent cannot reach, beside its day. */
export function agentBlockedText(blocked: { model: string; why: string }[]): string {
  return `cannot reach ${blocked.map((b) => `${b.model} (${b.why})`).join(', ')}`;
}

/** What a quote asked as an agent says of it: the builds and route it is held to, and how many such requests what is
 * left of its day buys at the cheapest node it may use. */
export function agentQuoteLine(a: { name: string; model: string; weights?: WeightsAsk; route?: Route; sealed?: { nodes: number; of: number }; day?: { cap: bigint; left: bigint } | null; cheapest?: bigint | null }): string {
  const parts: string[] = [];
  if (a.weights) parts.push(agentWeightsText(a.weights));
  if (a.route === 'privacy' && a.sealed && a.sealed.of > 0)
    parts.push(a.sealed.nodes ? `sealed to an enclave this router verified, ${a.sealed.nodes} of ${a.sealed.of} ${a.sealed.of === 1 ? 'node' : 'nodes'} serving ${a.model}`
      : `sealed to an enclave this router verified, and none of the ${a.sealed.of === 1 ? 'node' : `${a.sealed.of} nodes`} serving ${a.model} has one, so a request from it is refused before anything is sent`);
  else if (a.route) parts.push(agentRouteText(a.route));
  if (a.day) {
    const buys = a.cheapest === null || a.cheapest === undefined ? '' : a.cheapest <= 0n ? ', and the cheapest is free' : a.day.left < a.cheapest ? `, not enough for one of these at the cheapest ($${usd(a.cheapest)})` : `, about ${(a.day.left / a.cheapest).toLocaleString('en-US')} of these at the cheapest`;
    parts.push(a.day.left > 0n ? `$${usd(a.day.left)} of $${usd(a.day.cap)} left today (UTC)${buys}` : `its $${usd(a.day.cap)} for today (UTC) is spent; it can spend again from 00:00 UTC`);
  }
  return parts.length ? `As agent ${a.name}: ${parts.join('; ')}.` : `As agent ${a.name}: no limit or setting of its own, so priced as any request.`;
}

/** What an agent's route means for its requests, beside its day: the privacy route says it is sealed or refused. */
export function agentRouteText(route: string): string {
  return route === 'privacy' ? 'every request sealed to an enclave this router verified, or refused' : `every request by the ${route} route`;
}

/** "15 answers today (UTC) across 7 agents: writer 4, researcher 3, …": the agents that got an answer today, busiest
 * first; null when none did or the router gives no count. */
export function agentAnswersLine(agents: { name: string; answers?: number }[]): string | null {
  const got = agents.filter((a) => (a.answers ?? 0) > 0).sort((x, y) => y.answers! - x.answers! || x.name.localeCompare(y.name));
  if (!got.length) return null;
  const total = got.reduce((n, a) => n + a.answers!, 0);
  return `${total} answer${total === 1 ? '' : 's'} today (UTC) across ${got.length} agent${got.length === 1 ? '' : 's'}: ${got.map((a) => `${a.name} ${a.answers}`).join(', ')}`;
}

export class AgentBook {
  private today = '';
  private spent = new Map<string, bigint>();
  private answers = new Map<string, number>();

  constructor(readonly caps: Map<string, bigint>, private log: string | null = null) {}

  static valid(name: string) {
    return NAME.test(name);
  }

  /** The day's spend per agent, from the log of answers when the UTC day changes (and at the first request). */
  private roll(now: number) {
    const d = day(now);
    if (d === this.today) return;
    this.today = d;
    this.spent = new Map();
    this.answers = new Map();
    if (!this.log || !existsSync(this.log)) return;
    for (const t of readTrips(this.log) as { at: number; cost: string; agent?: string }[]) {
      if (!t.agent || day(t.at) !== d) continue;
      this.spent.set(t.agent, (this.spent.get(t.agent) ?? 0n) + units(t.cost));
      this.answers.set(t.agent, (this.answers.get(t.agent) ?? 0) + 1);
    }
  }

  /** What this agent may still spend today; null when it has no limit. */
  left(name: string, now = Date.now()): { cap: bigint; spent: bigint; left: bigint } | null {
    this.roll(now);
    const cap = this.caps.get(name);
    if (cap === undefined) return null;
    const spent = this.spent.get(name) ?? 0n;
    return { cap, spent, left: cap > spent ? cap - spent : 0n };
  }

  spend(name: string, amount: bigint, now = Date.now()) {
    this.roll(now);
    this.spent.set(name, (this.spent.get(name) ?? 0n) + amount);
    this.answers.set(name, (this.answers.get(name) ?? 0) + 1);
  }

  /** Every agent with a limit, every agent that spent today without one, and the agents named in `also` (the ones
   * the router keeps to a list of models or a route). */
  list(now = Date.now(), also: Iterable<string> = []): { name: string; cap: bigint | null; spent: bigint; answers: number }[] {
    this.roll(now);
    const names = new Set([...this.caps.keys(), ...this.spent.keys(), ...also]);
    return [...names].sort().map((name) => ({ name, cap: this.caps.get(name) ?? null, spent: this.spent.get(name) ?? 0n, answers: this.answers.get(name) ?? 0 }));
  }
}
