// How the router picks a provider. Every route returns an ordered list, so a slow or failing provider falls
// through to the next one without the caller noticing.
import { holdersWindowUntil, IMAGE_TOKENS, modelFirstNow, outCap, utcMinute, type ModelOffer } from '../manifest.ts';
import { discounted } from '../holder.ts';
import { costOf, usd } from '../pricing.ts';
import type { ProviderEntry } from './registry.ts';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const ROUTES = ['auto', 'price', 'speed', 'reputation', 'privacy', 'burn', 'near'] as const;
export type Route = (typeof ROUTES)[number];

const SUFFIX: Record<string, Route> = { cheap: 'price', floor: 'price', fast: 'speed', trusted: 'reputation', private: 'privacy' };

/** A route named the way a model suffix names it (`private`, `cheap`) or by its own name (`privacy`, `price`); null for
 * any other word. */
export function routeNamed(word: string): Route | null {
  const w = word.trim().toLowerCase();
  if (Object.hasOwn(SUFFIX, w)) return SUFFIX[w];
  return (ROUTES as readonly string[]).includes(w) ? (w as Route) : null;
}

/** `qwen3-32b:private` → model qwen3-32b on the privacy route. */
export function parseModel(raw: string, fallback: Route): { model: string; route: Route } {
  const at = raw.lastIndexOf(':');
  if (at > 0) {
    const s = raw.slice(at + 1).toLowerCase();
    if (SUFFIX[s]) return { model: raw.slice(0, at), route: SUFFIX[s] };
    if ((ROUTES as readonly string[]).includes(s)) return { model: raw.slice(0, at), route: s as Route };
  }
  return { model: raw, route: fallback };
}

/** `llama-3.3-70b:lan` keeps that one request on this network, the same as x-orrery-lan-only: for clients that can only
 * set a model name. It may stand last or just before a route (`:lan:cheap`); the name without it is read as before. */
/** `gemma-3-27b:holder` → gemma-3-27b, asked only at nodes that give this wallet its holder price, for a client that
 * can set only the model name. It may sit among the other suffixes (`:holder:cheap`, `:lan:holder`); a name whose parts
 * after `holder` are not suffixes is a model's own name and is left alone. */
export function stripHolder(raw: string): { raw: string; holder: boolean } {
  const parts = raw.split(':');
  const at = parts.findIndex((p, i) => i > 0 && p.toLowerCase() === 'holder');
  if (at < 0) return { raw, holder: false };
  const rest = parts.slice(at + 1);
  const known = (p: string) => p.toLowerCase() === 'lan' || !!SUFFIX[p.toLowerCase()] || (ROUTES as readonly string[]).includes(p.toLowerCase());
  if (!rest.every(known)) return { raw, holder: false };
  return { raw: [...parts.slice(0, at), ...rest].join(':'), holder: true };
}

/** `llama-3.3-70b:open` is asked only at the nodes whose price list states where the model's weights come from;
 * `:original` only at the ones that state the original weights, not a build derived from another model. It may sit
 * among the other suffixes (`:open:cheap`, `:original:holder`); a name whose parts after it are not suffixes is a
 * model's own name and is left alone. */
export type WeightsAsk = 'open' | 'original';

export function stripWeights(raw: string): { raw: string; weights: WeightsAsk | null } {
  const parts = raw.split(':');
  const at = parts.findIndex((p, i) => i > 0 && (p.toLowerCase() === 'open' || p.toLowerCase() === 'original'));
  if (at < 0) return { raw, weights: null };
  const rest = parts.slice(at + 1);
  const known = (p: string) => p.toLowerCase() === 'lan' || p.toLowerCase() === 'holder' || !!SUFFIX[p.toLowerCase()] || (ROUTES as readonly string[]).includes(p.toLowerCase());
  if (!rest.every(known)) return { raw, weights: null };
  return { raw: [...parts.slice(0, at), ...rest].join(':'), weights: parts[at].toLowerCase() as WeightsAsk };
}

/** Whether a listing is one :open asks (it states where its weights come from) or :original asks (it states the
 * original weights). */
export const weightsFit = (offer: { weights?: { derivedFrom?: string } }, ask: WeightsAsk): boolean => !!offer.weights && (ask === 'open' || !offer.weights.derivedFrom);

/** Why :open or :original found no node serving the model, from what each node serving it states. */
export function weightsRefusal(model: string, ask: WeightsAsk, offers: { weights?: { derivedFrom?: string } }[]): string {
  const n = offers.length;
  const stated = offers.filter((o) => o.weights);
  const lead = n === 1 ? `the one node serving ${model} does not state` : `none of the ${n} nodes serving ${model} states`;
  const rest = n === 1 ? 'it' : 'any of them';
  if (ask === 'open' || !stated.length) return `${lead} where its weights come from, so :${ask} has no node to ask; without :${ask} the request goes to ${rest}`;
  const from = [...new Set(stated.map((o) => o.weights!.derivedFrom!))];
  const nothing = n - stated.length;
  const said = [`${stated.length} ${stated.length === 1 ? 'states a build' : 'state builds'} derived from ${from.join(' or ')}`, ...(nothing ? [`${nothing} ${nothing === 1 ? 'states' : 'state'} nothing`] : [])];
  return `${lead} the original weights (${said.join(', ')}), so :original has no node to ask; :open asks the ${stated.length === 1 ? 'one that states' : `${stated.length} that state`} its weights, and without a suffix the request goes to ${rest}`;
}

/** `gpt-oss-120b:root-1db62946` is asked only at the nodes whose price list states a files root starting with those
 * hex digits (8 to 64, as orrery provider weights prints the root): the very weight files, not only the build. It may
 * sit among the other suffixes (`:root-1db62946:cheap`, `:original:root-…`); a name whose parts after it are not
 * suffixes is a model's own name and is left alone. */
export function stripRoot(raw: string): { raw: string; root: string | null } {
  const parts = raw.split(':');
  const at = parts.findIndex((p, i) => i > 0 && /^root-[0-9a-f]{8,64}$/i.test(p));
  if (at < 0) return { raw, root: null };
  const rest = parts.slice(at + 1);
  const known = (p: string) => ['lan', 'holder', 'open', 'original'].includes(p.toLowerCase()) || !!SUFFIX[p.toLowerCase()] || (ROUTES as readonly string[]).includes(p.toLowerCase());
  if (!rest.every(known)) return { raw, root: null };
  return { raw: [...parts.slice(0, at), ...rest].join(':'), root: parts[at].slice(5).toLowerCase() };
}

/** Whether a listing states a files root starting with the digits :root-… asks for. */
export const rootFits = (offer: { weights?: { root?: string } }, prefix: string): boolean => !!offer.weights?.root?.startsWith(prefix);

/** Why :root-… found no node serving the model, from the files roots the nodes serving it state. */
export function rootRefusal(model: string, prefix: string, offers: { weights?: { root?: string } }[]): string {
  const n = offers.length;
  const roots = new Map<string, number>();
  for (const o of offers) if (o.weights?.root) roots.set(o.weights.root, (roots.get(o.weights.root) ?? 0) + 1);
  const stated = [...roots].map(([r, c]) => `${r.slice(0, 8)}\u2026${r.slice(-4)}${n > 1 ? ` at ${c} node${c === 1 ? '' : 's'}` : ''}`).join(', ');
  const rest = n === 1 ? 'it' : 'any of them';
  const lead = !roots.size
    ? (n === 1 ? `the one node serving ${model} states no files root` : `none of the ${n} nodes serving ${model} states a files root`)
    : (n === 1 ? `the one node serving ${model} states the files root ${stated}, not one starting ${prefix}` : `none of the ${n} nodes serving ${model} states a files root starting ${prefix} (they state ${stated})`);
  return `${lead}, so :root-${prefix} has no node to ask; without it the request goes to ${rest}`;
}

/** Why a :private request held to :root-… has no node: the enclaves this router verified that serve the model state
 * other weight files, or none, and the nodes that state the files asked for run in no enclave it verified. */
export function privateRootRefusal(model: string, prefix: string, enclaves: { name: string; root?: string }[], stating: { name: string }[]): string {
  const short = (r: string) => `${r.slice(0, 8)}\u2026${r.slice(-4)}`;
  const list = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const says = (e: { name: string; root?: string }) => (e.root ? `${e.name} states the files root ${short(e.root)}` : `${e.name} states no files root`);
  const inside = enclaves.length === 1 ? `the one enclave serving it, ${enclaves[0].name}, ${says(enclaves[0]).slice(enclaves[0].name.length + 1)}` : `the ${enclaves.length} enclaves serving it state other files: ${list(enclaves.map(says))}`;
  const n = stating.length;
  const outside = n === 1 ? `the one node that states ${prefix}\u2026, ${stating[0].name}, runs in no enclave this router verified` : `the ${n} nodes that state ${prefix}\u2026, ${list(stating.map((s) => s.name))}, run in no enclave this router verified`;
  return `no enclave this router verified serves ${model} with a files root starting ${prefix}: ${inside}, and ${outside}, so nothing was sent. Without :root-${prefix}, :private goes sealed to ${list(enclaves.map((e) => e.name))}`;
}

/** Under a quote with :root-…, how many of the nodes serving the model it prices. */
export function rootQuoteLine(prefix: string, nodes: number, of: number): string {
  return nodes === of ? `:root-${prefix}: all ${of} node${of === 1 ? '' : 's'} serving it state${of === 1 ? 's' : ''} a files root starting ${prefix}` : `:root-${prefix}: priced at the ${nodes} of ${of} nodes serving it that state a files root starting ${prefix}`;
}

/** Under a quote with :open or :original, how many of the nodes serving the model it prices. */
export function weightsQuoteLine(ask: WeightsAsk, nodes: number, of: number): string {
  const what = ask === 'open' ? 'where its weights come from' : 'the original weights';
  return nodes === of ? `:${ask}: all ${of} node${of === 1 ? '' : 's'} serving it state${of === 1 ? 's' : ''} ${what}` : `:${ask}: priced at the ${nodes} of ${of} nodes serving it that state ${what}, as each node states it`;
}

export function stripLan(raw: string): { raw: string; lan: boolean } {
  if (raw.length > 4 && raw.toLowerCase().endsWith(':lan')) return { raw: raw.slice(0, -4), lan: true };
  const at = raw.lastIndexOf(':');
  const tail = at > 0 ? raw.slice(at + 1).toLowerCase() : '';
  const head = at > 0 ? raw.slice(0, at) : '';
  if ((SUFFIX[tail] || (ROUTES as readonly string[]).includes(tail)) && head.length > 4 && head.toLowerCase().endsWith(':lan')) return { raw: `${head.slice(0, -4)}${raw.slice(at)}`, lan: true };
  return { raw, lan: false };
}

/** Model aliases: `from=to` pairs, comma separated. A `from` ending in * matches any name with that prefix, so a
 * client that only knows its own model names (claude-*, gpt-*) can be pointed at a network model. */
export type Alias = { from: string; prefix: boolean; to: string };

export function parseAliases(spec: string | undefined): Alias[] {
  return (spec ?? '').split(',').map((p) => p.trim()).filter(Boolean).map((p) => {
    const i = p.indexOf('=');
    if (i <= 0 || i === p.length - 1) throw new Error(`alias "${p}" should look like from=to`);
    const from = p.slice(0, i).trim();
    return { from: from.endsWith('*') ? from.slice(0, -1) : from, prefix: from.endsWith('*'), to: p.slice(i + 1).trim() };
  });
}

export function applyAlias(model: string, aliases: Alias[] | undefined): string {
  for (const a of aliases ?? []) if (a.prefix ? model.startsWith(a.from) : model === a.from) return a.to;
  return model;
}

/** `ok`: requests the node answered. `fail`: what counts against it with this router, which is the requests it left
 * unanswered plus `broke`, the ones it answered against its own listing. */
export type Observed = { ttftMs: number | null; ok: number; fail: number; cooldownUntil: number; broke?: number };

/** A node this router has not seen for this long is let go of when the count is read back. */
const KEEP_MS = 30 * 86_400_000;

/** This router's own count of each node. With a path it is kept in the router's home, written a moment after it
 * changes (not on every request) and read back on start, so a restart does not forget a node that failed it.
 * Cooldowns are not kept: they are for the moment. */
export class Stats {
  private m = new Map<string, Observed>();
  private at = new Map<string, number>();
  private off = new Map<string, { n: number; until: number }>();
  /** Failures one after another, with no answer in between. Like the cooldown they decide, they are for the moment. */
  private row = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;
  constructor(private path?: string, private delayMs = 2_000) {
    if (!path || !existsSync(path)) return;
    try {
      const j = JSON.parse(readFileSync(path, 'utf8')) as Record<string, { ttftMs?: unknown; ok?: unknown; fail?: unknown; broke?: unknown; at?: unknown }>;
      const count = (n: unknown) => (Number.isSafeInteger(n) && (n as number) >= 0 ? (n as number) : null);
      for (const [address, o] of Object.entries(j)) {
        const ok = count(o?.ok), fail = count(o?.fail), at = typeof o?.at === 'number' ? o.at : 0;
        if (ok === null || fail === null || Date.now() - at > KEEP_MS) continue;
        const ttftMs = typeof o.ttftMs === 'number' && o.ttftMs >= 0 ? o.ttftMs : null, broke = count(o.broke);
        this.m.set(address, { ttftMs, ok, fail, cooldownUntil: 0, ...(broke ? { broke } : {}) });
        this.at.set(address, at);
      }
    } catch {
      // a broken file is read as no record
    }
  }
  private changed(address: string) {
    this.at.set(address, Date.now());
    if (!this.path || this.timer) return;
    this.timer = setTimeout(() => this.flush(), this.delayMs);
    this.timer.unref?.();
  }
  /** Writes the count now, whole, through a temporary file. A count that cannot be written is not worth stopping a
   * router for. */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.path) return;
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      const out = Object.fromEntries([...this.m].map(([a, o]) => [a, { ttftMs: o.ttftMs, ok: o.ok, fail: o.fail, ...(o.broke ? { broke: o.broke } : {}), at: this.at.get(a) ?? Date.now() }]));
      writeFileSync(`${this.path}.tmp`, JSON.stringify(out));
      renameSync(`${this.path}.tmp`, this.path);
    } catch {
      // kept in memory only
    }
  }
  get(address: string): Observed {
    return this.m.get(address) ?? { ttftMs: null, ok: 0, fail: 0, cooldownUntil: 0 };
  }
  /** `ttftMs` is null for an answer that came in one piece: how long that took says how long it was, not how fast the node is. */
  ok(address: string, ttftMs: number | null, model?: string) {
    const o = this.get(address);
    // It answers, so there is nothing to wait for any more, and the next failure is a first one again.
    this.row.delete(address);
    o.cooldownUntil = 0;
    if (model !== undefined) this.off.delete(`${address} ${model}`);
    if (ttftMs !== null) o.ttftMs = o.ttftMs === null ? ttftMs : Math.round(o.ttftMs * 0.7 + ttftMs * 0.3);
    o.ok += 1;
    this.m.set(address, o);
    this.changed(address);
  }
  /** Counts against this router's success rate without a cooldown: the provider answered, but not as it promised. */
  penalize(address: string) {
    const o = this.get(address);
    o.fail += 1;
    o.broke = (o.broke ?? 0) + 1;
    this.m.set(address, o);
    this.changed(address);
  }
  /** With `model`, its model server turned that one away: it counts, and only that model is rested. */
  fail(address: string, model?: string) {
    const o = this.get(address);
    o.fail += 1;
    if (model === undefined) {
      const n = (this.row.get(address) ?? 0) + 1;
      this.row.set(address, n);
      o.cooldownUntil = Date.now() + restMs(n);
    } else this.turned(address, model);
    this.m.set(address, o);
    this.changed(address);
  }
  /** A node may list two models and have a model server that answers with one of them. The one it turned away is asked
   * last for a while; the node goes on answering with the other. */
  turned(address: string, model: string) {
    const key = `${address} ${model}`, n = (this.off.get(key)?.n ?? 0) + 1;
    this.off.set(key, { n, until: Date.now() + restMs(n) });
  }
  turnedUntil(address: string, model: string): number {
    return this.off.get(`${address} ${model}`)?.until ?? 0;
  }
  all() {
    return this.m;
  }
}

/** Fifteen seconds after the first failure, twice as long after each one more in a row, four minutes at the most. */
const restMs = (fails: number) => 15_000 * 2 ** Math.min(4, fails - 1);

const log01 = (x: number, cap: number) => Math.min(1, Math.log10(1 + Math.max(0, x)) / Math.log10(1 + cap));

/** 0..1 from what the chain proves (money actually settled, how often, for how long, what is bonded) and what this
 * router saw itself. Settled volume is weighted most because it is the only input that cost someone real USDC. */
/** `prior`: for a node this router has not asked yet, what its peers saw it answer (answered / sent), used in place of
 * the 0.6 a never-asked node otherwise gets, and only until this router has a record of its own (--trust-peers).
 * `now`: the clock of one ranking, so two nodes registered the same second stand the same within it. */
export function reputation(e: ProviderEntry, o: Observed, maxBond: bigint, prior: number | null = null, now = Date.now()): number {
  const a = e.account;
  const settled = log01(Number(a.settled) / 1e6, 1_000);
  const redeems = log01(Number(a.redeems), 1_000);
  const days = (now / 1000 - Number(a.registeredAt)) / 86_400;
  const age = Math.min(1, Math.max(0, days) / 90);
  const bond = maxBond > 0n ? Math.sqrt(Number((a.bonded * 1_000_000n) / maxBond) / 1_000_000) : 0;
  const seen = o.ok + o.fail;
  const local = seen === 0 ? (prior ?? 0.6) : o.ok / seen;
  return Math.min(1, 0.35 * settled + 0.15 * redeems + 0.15 * age + 0.1 * bond + 0.25 * local + 0.1 * burnScore(e));
}

/** 0..1 for a burn pledge this router verified on chain: how much of the pledge was kept, times the square root of the
 * pledged share, so a kept 25% counts for half of a kept 100%. An unverified or unkept pledge counts for nothing. */
export function burnScore(e: ProviderEntry): number {
  if (!e.manifest?.burn || !e.burn) return 0;
  return e.burn.kept * Math.sqrt(Math.min(10_000, e.burn.share) / 10_000);
}

/** A node counts as burning once this router has verified it kept at least 90% of what its pledge owes. */
export const burning = (e: ProviderEntry) => !!e.manifest?.burn && !!e.burn && e.burn.kept >= 0.9;

export type Candidate = { entry: ProviderEntry; offer: ModelOffer; expected: bigint; ttftMs: number | null; reputation: number; sealed: boolean; off: number; cached: number; /** Which of this router's channels to the node pays for it (doors.ts); its first when unset. */ door?: string };

/** The listings this router's wallet may use: a holder-first listing (holdersOnly) only where the wallet gets that
 * node's holder price. `closed` counts the ones left out, so a refusal can say why. */
/** When a node that marks a model for $OREY holders only opens it to every wallet: the end of its holders-first window
 * or of today's holder hours, when that is the only reason (the node's own list does not keep that model for holders).
 * Null when the node keeps it for holders for good. Read from the list the router already holds, so nothing is asked
 * again. */
export function nodeOpensToAllAt(e: Pick<ProviderEntry, 'listedManifest'>, model: string, now = Date.now()): string | null {
  const listed = e.listedManifest;
  const until = listed ? holdersWindowUntil(listed, now) ?? listed.holdersFirstUntil ?? null : null;
  if (!until) return null;
  return listed!.models.some((m) => m.id === model && !m.holdersOnly) ? until : null;
}

/** When a model a node keeps for $OREY holders opens to every wallet: the later of the node's own window (its holders-
 * first window or today's holder hours, nodeOpensToAllAt) and the model's own holders-first window, when that is all
 * that keeps it. Null when the node keeps it for holders for good. */
export function opensToAllAt(e: Pick<ProviderEntry, 'listedManifest'>, model: string, now = Date.now()): string | null {
  const node = nodeOpensToAllAt(e, model, now);
  const own = e.listedManifest?.models.find((m) => m.id === model);
  const mine = own && modelFirstNow(own, now) ? own.holdersFirstUntil! : null;
  if (!mine) return node;
  return node && Date.parse(node) > Date.parse(mine) ? node : mine;
}

/** The earliest of these times, or null when there is none. */
export const earliestAt = (times: (string | null | undefined)[]): string | null =>
  times.reduce<string | null>((a, t) => (t && (a === null || Date.parse(t) < Date.parse(a)) ? t : a), null);

/** What a router says when every node serving a model keeps it for $OREY holders and its wallet gets the holder price at
 * none of them, and when the first of them opens to every wallet, if a holders-first window is what keeps it. */
export function keptForHoldersRefusal(model: string, ticker: string, closed: number, opensAt: string | null): string {
  const opens = opensAt ? `; ${closed === 1 ? 'it opens' : 'the first of them opens'} to every wallet at ${utcMinute(opensAt)}` : '';
  return `${model} is open to $${ticker} holders only at ${closed === 1 ? 'the node that serves it' : `all ${closed} nodes that serve it`}, and this router's wallet does not get a holder price there yet${opens}`;
}

/** Whether a request asks the node to keep this wallet's place for its next step: it says `x-orrery-keep-place: 1`, or
 * the router was started with --keep-place and the request does not say `x-orrery-keep-place: 0`. */
export function asksKeepPlace(header: unknown, routerWide: boolean): boolean {
  const said = String(header ?? '').trim();
  return said === '1' || (routerWide && said !== '0');
}

export function openTo<T extends { entry: ProviderEntry; offer: ModelOffer }>(offers: T[], offOf: (e: ProviderEntry) => number): { open: T[]; closed: number } {
  const open = offers.filter((o) => !o.offer.holdersOnly || offOf(o.entry) > 0);
  return { open, closed: offers.length - open.length };
}

/** `offOf` is the holder discount this router's wallet earns at each provider (basis points), 0 when none. `cachedOf` is
 * how much of this prompt a provider likely still has in its prompt cache (see affinity.ts), priced at its cached rate. */
/** A quote asked with :holder (holder_only on the quote tool in orrery mcp): the nodes a holder-only request would ask,
 * and what this one request costs at each at this wallet's holder price instead of the list price. */
export function holderOnlyQuoteLine(model: string, ticker: string, kept: { name: string; off: number; full: bigint; paid: bigint }[], atList: number): string {
  const rest = (n: number) => `${n === 1 ? 'the node' : `the ${n} nodes`} serving it at the list price ${n === 1 ? 'is' : 'are'} not asked`;
  if (!kept.length) return `with :holder: no node serving ${model} gives this wallet its $${ticker} holder price, so a holder-only request is refused; ${rest(atList)}`;
  const each = kept.map((r) => `${r.name} \u2212${r.off / 100}%, $${usd(r.paid)} instead of $${usd(r.full)}`).join('; ');
  return `with :holder: only the ${kept.length === 1 ? 'node' : `${kept.length} nodes`} giving this wallet its $${ticker} holder price ${kept.length === 1 ? 'is' : 'are'} asked: ${each}${atList ? `; ${rest(atList)}` : ''}`;
}

/** x-orrery-holder-only (`:holder` on the model, holder_only on the ask tool in orrery mcp), when no node serving the model gives this router's
 * wallet its holder price: the request is refused instead of going out at the list price, naming the models of the same
 * kind it does get its holder price on, so an agent can switch at once. With --holder-only (routerWide) it says the
 * router asks so for every request, and how to send one past it. */
/** What changed in this wallet's $OREY holder prices on the map: a node that now gives one, or now takes more off
 * than it did. `before` holds what each node's holder price took off (basis points) when the router last looked;
 * `now` what it takes off now, with the node's name and models, and the models it keeps for holders only, which a
 * holder price is what lets this wallet into. A node seen for the first time counts as having given none. Nothing for a
 * node that gives less or none: its row shows that. */
export function holderPriceNews(before: Map<string, number>, now: Map<string, { off: number; name: string; models: string[]; holdersOnly?: string[] }>, ticker: string): string[] {
  const out: { name: string; line: string }[] = [];
  for (const [address, n] of now) {
    const was = before.get(address) ?? 0;
    if (n.off <= was) continue;
    const named = n.models.slice(0, 3);
    const more = n.models.length - named.length;
    const said = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]);
    const models = !named.length ? 'its models' : more > 0 ? `${named.join(', ')} and ${more} more` : said(named);
    const into = was > 0 || !n.holdersOnly?.length ? '' : `; with it, this wallet gets into ${said(n.holdersOnly)}, which it keeps for $${ticker} holders only`;
    const pct = (o: number) => `\u2212${o / 100}%`;
    out.push({ name: n.name, line: was > 0 ? `${n.name} now takes ${pct(n.off)} off for this wallet's $${ticker}, up from ${pct(was)}, on ${models}` : `${n.name} now gives this wallet its $${ticker} holder price: ${pct(n.off)} on ${models}${into}` });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name)).map((o) => o.line);
}

export function holderOnlyRefusal(model: string, ticker: string, atList: number, others: string[] = [], routerWide = false): string {
  const named = others.slice(0, 5);
  const more = others.length - named.length;
  const list = more > 0 ? `${named.join(', ')} and ${more} more` : named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named.join('');
  return `no node serving ${model} gives this router's wallet its $${ticker} holder price, and a holder-only request asks only nodes that do: the ${atList === 1 ? 'node' : `${atList} nodes`} serving it at the list price ${atList === 1 ? 'was' : 'were'} not asked${list ? `; this wallet gets its holder price on ${list}` : ''}${routerWide ? '; this router asks only those nodes for every request (--holder-only), and x-orrery-holder-only: 0 sends one past it' : ''}`;
}

/** --lan-only, when no node reached on this network serves the model: what the client is told. The nodes elsewhere are
 * not asked, so nothing of the request leaves this network. */
export function lanOnlyRefusal(model: string, elsewhere: number): string {
  return `no node reached on this network serves ${model}: --lan-only keeps every request on this network${elsewhere ? `, so the ${elsewhere === 1 ? 'node' : `${elsewhere} nodes`} serving it elsewhere ${elsewhere === 1 ? 'is' : 'are'} not asked` : ''}`;
}

/** A request that asked to stay on this network (x-orrery-lan-only) at a router that does not listen on it: no node
 * here is known, so it goes nowhere. */
export const LAN_ONLY_NOT_LISTENING = 'x-orrery-lan-only keeps this request on this network, but this router does not listen on it (start it with --lan-listen), so no node here is known and the request goes nowhere else';

/** A quote kept to this network (:lan, or lan=1): what it priced, under the prices. */
/** A model name ending in :near (the near route), read for a quote: the name without it, and whether it was there. */
export function stripNear(raw: string): { raw: string; near: boolean } {
  return raw.length > 5 && raw.toLowerCase().endsWith(':near') ? { raw: raw.slice(0, -5), near: true } : { raw, near: false };
}

/** Under a quote for <model>:near: the nodes on this network it asks first, by name, or that none here lists the model. */
/** The quote's line under a node that keeps the model for $OREY holders: whether this router's wallet gets in there, and
 * what the router does when it does not. */
export function holderQuoteLine(model: string, name: string, youGetIn: boolean): string {
  return `${name} keeps ${model} for $OREY holders: ${youGetIn ? 'your wallet gets in' : 'your wallet does not get its holder price, so the router does not send this model there'}`;
}

/** A quote's line, asked without :holder, on what this wallet's $OREY does for the model: at each node that gives it its
 * holder price, that price beside the list price, cheapest first; when none does, the smallest share of the supply that
 * gets one at a node serving the model. Empty when no node serving it lists holder prices. */
export function holderPriceQuoteLine(model: string, ticker: string, got: { name: string; off: number; full: bigint; paid: bigint }[], offered: { name: string; share: number; off: number }[]): string {
  if (got.length) return `at your $${ticker} holder price: ${[...got].sort((a, b) => (a.paid < b.paid ? -1 : a.paid > b.paid ? 1 : 0)).map((r) => `${r.name} \u2212${r.off / 100}%, $${usd(r.paid)} instead of $${usd(r.full)}`).join('; ')}`;
  const first = [...offered].sort((a, b) => a.share - b.share || b.off - a.off)[0];
  return first ? `no $${ticker} holder price for this wallet on ${model} yet: ${first.name} takes \u2212${first.off / 100}% from ${first.share / 100}% of the supply` : '';
}

/** The quote's line on a node that keeps slots for $OREY holders, and whether this wallet can take them there. */
export function holderSlotsQuoteLine(name: string, slots: { kept: number; of: number }, youGetIn: boolean): string {
  return `${name} keeps ${slots.kept} of ${slots.of} slots for $OREY holders: ${youGetIn ? 'your wallet can take them when the rest are busy' : 'not open to your wallet yet'}`;
}

export function nearQuoteLine(model: string, here: (string | { name: string; off: number })[]): string {
  if (!here.length) return `:near: no node reached on this network lists ${model}, so the rest answer it as usual`;
  const named = here.map((h) => (typeof h === 'string' ? h : h.off > 0 ? `${h.name} (your holder price, \u2212${h.off / 100}%)` : h.name));
  return `:near asks ${named.join(', ')} first, on this network; the rest still answer if ${here.length === 1 ? 'it does' : 'they do'} not`;
}

export function lanQuoteLine(priced: number, listening: boolean): string {
  if (!listening) return 'on this network only: this router does not listen on it (start it with --lan-listen), so no node here is known and nothing is priced';
  if (!priced) return 'on this network only: no node reached here lists this model, so a request kept here would be refused (503 lan_only)';
  return `on this network only: ${priced === 1 ? 'the node' : `the ${priced} nodes`} reached here, priced; a request kept here asks no node elsewhere`;
}

/** --lan-models: a `<model>:lan` row in /v1/models for each model a node on this network serves, counting only those
 * nodes; a client that picks from the list can then keep a request in the building. */
export function lanModelRows<T extends { id: string; providers: number; lan_providers: number; private_providers?: number }>(data: T[]): (Omit<T, 'private_providers'> & { lan_only: true })[] {
  return data.filter((m) => m.lan_providers > 0).map((m) => {
    const { private_providers: _, ...rest } = m;
    return { ...rest, id: `${m.id}:lan`, providers: m.lan_providers, lan_only: true as const };
  });
}

/** --holder-only: /v1/models lists only the models this wallet gets its holder price on, each counting only the nodes
 * that give it and priced at the lowest of those prices, since every request through the router asks only those nodes:
 * a client that picks from the list never picks a model it would be refused. An image or speech model keeps its price
 * per image or per million characters, worked out from the holder price the way the list works it out. */
export function holderOnlyModelRows<T extends { id: string; providers: number; kind?: string; pricing: Record<string, number>; holder_price?: { nodes: number; best_off: number }; private_providers?: number; lan_providers?: number; lan_names?: string[] }>(data: T[], lowest: Map<string, { input: number; output: number }>) {
  const rows = data.filter((m) => (m.holder_price?.nodes ?? 0) > 0 && (m.holder_price?.best_off ?? 0) > 0 && lowest.has(m.id)).map((m) => {
    const { private_providers: _p, lan_providers: _l, lan_names: _n, ...rest } = m;
    const low = lowest.get(m.id)!;
    return { ...rest, providers: m.holder_price!.nodes, pricing: { prompt_per_million: low.input / 1e6, completion_per_million: low.output / 1e6, ...(m.kind === 'image' ? { per_image: (low.output * IMAGE_TOKENS) / 1e12 } : {}), ...(m.kind === 'speech' ? { per_million_characters: low.input / 4 / 1e6 } : {}) } };
  });
  return { rows, of: data.length };
}

/** --holder-models: /v1/models also lists `<model>:holder` for each chat model where this wallet gets its holder price
 * at some node, counting only those nodes and priced at the lowest of those prices, for clients that pick from the list. */
export function holderModelRows<T extends { id: string; providers: number; kind?: string; pricing: Record<string, number>; holder_price?: { nodes: number; best_off: number }; private_providers?: number; lan_providers?: number; lan_names?: string[] }>(data: T[], lowest: Map<string, { input: number; output: number }>): (Omit<T, 'private_providers' | 'lan_providers' | 'lan_names'> & { holder_only: true })[] {
  return data.filter((m) => !m.kind && (m.holder_price?.nodes ?? 0) > 0 && (m.holder_price?.best_off ?? 0) > 0 && lowest.has(m.id)).map((m) => {
    const { private_providers: _p, lan_providers: _l, lan_names: _n, ...rest } = m;
    const low = lowest.get(m.id)!;
    return { ...rest, id: `${m.id}:holder`, providers: m.holder_price!.nodes, pricing: { prompt_per_million: low.input / 1e6, completion_per_million: low.output / 1e6 }, holder_only: true as const };
  });
}

/** The nodes serving each model in an enclave this router verified: how many, the lowest of their prices and the
 * longest context among them. */
export type PrivateFitAt = Map<string, { nodes: number; input: number; output: number; context: number }>;

/** For --private-models: counts, from the lists the router holds, the nodes serving each model in an enclave it verified. */
export function privateFitAt(entries: Iterable<{ tee?: { verified?: boolean } | null; manifest?: { models: { id: string; price: { input: number; output: number }; context: number }[] } | null }>): PrivateFitAt {
  const at: PrivateFitAt = new Map();
  for (const e of entries) {
    if (!e.tee?.verified || !e.manifest) continue;
    for (const m of e.manifest.models) {
      const f = at.get(m.id);
      const cheaper = !f || m.price.input + m.price.output < f.input + f.output;
      at.set(m.id, { nodes: (f?.nodes ?? 0) + 1, input: cheaper ? m.price.input : f!.input, output: cheaper ? m.price.output : f!.output, context: Math.max(f?.context ?? 0, m.context) });
    }
  }
  return at;
}

/** --private-models: /v1/models also lists `<model>:private` for each chat model a node in an enclave this router
 * verified serves, counting only those nodes and priced at the lowest of their prices, so a client that picks a model
 * from the list (an editor's model menu, a chat app) can pick one whose every request goes sealed to an enclave. */
export function privateModelRows<T extends { id: string; kind?: string }>(data: T[], fitAt: PrivateFitAt) {
  return data.filter((m) => (!m.kind || m.kind === 'chat') && (fitAt.get(m.id)?.nodes ?? 0) > 0).map((m) => {
    const f = fitAt.get(m.id)!;
    return { id: `${m.id}:private`, object: 'model' as const, owned_by: 'network', providers: f.nodes, context_length: f.context, pricing: { prompt_per_million: f.input / 1e6, completion_per_million: f.output / 1e6 }, private_only: true as const };
  });
}

/** --private-only: /v1/models lists only the models a node in an enclave this router verified serves, each counting only
 * those nodes, priced at the lowest of their prices and with the longest context among them, since every request through
 * the router goes sealed to one of them: a client that picks from the list (an editor's model menu, a chat app) never
 * picks a model it would be refused. An image or speech model keeps its price per image or per million characters,
 * worked out from that price the way the list works it out. */
export function privateOnlyModelRows<T extends { id: string; providers: number; kind?: string; context_length?: number; pricing: Record<string, number>; private_providers?: number; lan_providers?: number; lan_names?: string[] }>(data: T[], fitAt: PrivateFitAt) {
  const rows = data.filter((m) => (fitAt.get(m.id)?.nodes ?? 0) > 0).map((m) => {
    const { private_providers: _p, lan_providers: _l, lan_names: _n, ...rest } = m;
    const f = fitAt.get(m.id)!;
    return { ...rest, providers: f.nodes, context_length: f.context, pricing: { prompt_per_million: f.input / 1e6, completion_per_million: f.output / 1e6, ...(m.kind === 'image' ? { per_image: (f.output * IMAGE_TOKENS) / 1e12 } : {}), ...(m.kind === 'speech' ? { per_million_characters: f.input / 4 / 1e6 } : {}) }, sealed: true as const };
  });
  return { rows, of: data.length };
}

/** The nodes serving a model whose price lists state its weights, counted for a `:original` or `:open` row: how many,
 * and the lowest of their prices. */
export type WeightsFitAt = Map<string, Partial<Record<WeightsAsk, { nodes: number; input: number; output: number }>>>;

/** --weights-models: /v1/models also lists `<model>:original` for each chat model some node states the original weights
 * of, and `<model>:open` where a node states a build derived from them as well (where every node stating weights states
 * the original, `:open` asks the same nodes and is not listed twice). Each row counts only those nodes, is priced at the
 * lowest of their prices and carries only their statements, for clients that pick from the list. */
export function weightsModelRows<T extends { id: string; providers: number; kind?: string; pricing: Record<string, number>; weights?: { stated: number; original: number; derived: number; sources: { derivedFrom?: string; nodes: number }[]; of: number }; private_providers?: number; lan_providers?: number; lan_names?: string[] }>(data: T[], fitAt: WeightsFitAt) {
  const rows: (Omit<T, 'private_providers' | 'lan_providers' | 'lan_names' | 'weights'> & { weights_ask: WeightsAsk; weights: { stated: number; original: number; derived: number; sources: { derivedFrom?: string; nodes: number }[]; of: number } })[] = [];
  for (const m of data) {
    if (m.kind || !m.weights) continue;
    const at = fitAt.get(m.id);
    const { private_providers: _p, lan_providers: _l, lan_names: _n, weights: _w, ...rest } = m;
    const row = (ask: WeightsAsk, fit: { nodes: number; input: number; output: number }, sources: { derivedFrom?: string; nodes: number }[]) => {
      const original = sources.filter((s) => !s.derivedFrom).reduce((a, s) => a + s.nodes, 0);
      const derived = sources.filter((s) => s.derivedFrom).reduce((a, s) => a + s.nodes, 0);
      rows.push({ ...rest, id: `${m.id}:${ask}`, providers: fit.nodes, pricing: { prompt_per_million: fit.input / 1e6, completion_per_million: fit.output / 1e6 }, weights: { stated: fit.nodes, original, derived, sources, of: fit.nodes }, weights_ask: ask });
    };
    if (at?.original && at.original.nodes > 0) row('original', at.original, m.weights.sources.filter((s) => !s.derivedFrom));
    if (at?.open && at.open.nodes > (at.original?.nodes ?? 0)) row('open', at.open, m.weights.sources);
  }
  return rows;
}

/** The nodes serving a model that state a files root for it, by root: how many, and the lowest of their prices. */
export type RootFitAt = Map<string, Map<string, { nodes: number; input: number; output: number }>>;

/** --weights-models: /v1/models also lists `<model>:root-<hex>` for each files root that two or more nodes serving a
 * chat model state, the very same weight files at more than one node. The hex is the first 8 of the root, longer only
 * where another root stated for the model starts the same, so the name asks exactly the nodes the row counts. Each row
 * counts only those nodes and is priced at the lowest of their prices. */
export function rootModelRows<T extends { id: string; providers: number; kind?: string; pricing: Record<string, number>; weights?: unknown; private_providers?: number; lan_providers?: number; lan_names?: string[] }>(data: T[], rootAt: RootFitAt) {
  const rows: (Omit<T, 'private_providers' | 'lan_providers' | 'lan_names' | 'weights'> & { files_root: string })[] = [];
  for (const m of data) {
    const at = m.kind ? undefined : rootAt.get(m.id);
    if (!at) continue;
    const { private_providers: _p, lan_providers: _l, lan_names: _n, weights: _w, ...rest } = m;
    const roots = [...at.keys()];
    for (const [files, fit] of at) {
      if (fit.nodes < 2) continue;
      let len = 8;
      while (len < files.length && roots.some((r) => r !== files && r.startsWith(files.slice(0, len)))) len += 1;
      rows.push({ ...rest, id: `${m.id}:root-${files.slice(0, len)}`, providers: fit.nodes, pricing: { prompt_per_million: fit.input / 1e6, completion_per_million: fit.output / 1e6 }, files_root: files });
    }
  }
  return rows;
}

/** A request kept to this network refused in the first beacon interval after the router started listening there: the
 * nodes on the network may not have said where they are yet. What is added to the refusal, and how long to wait. */
export function lanJustListening(elapsedMs: number, everyMs: number): { note: string; retryAfter: number } | null {
  if (elapsedMs >= everyMs) return null;
  const s = Math.max(0, Math.round(elapsedMs / 1000));
  return { note: `; this router started listening on its network ${s} s ago and nodes there say where they are every ${Math.round(everyMs / 1000)} s, so try again in a moment`, retryAfter: Math.max(1, Math.ceil((everyMs - elapsedMs) / 1000)) };
}

/** A request kept to this network whose node there stopped answering at that address mid-request: it is not sent to
 * the node's listed address, which would take it off this network. */
export function lanOnlyGone(model: string): string {
  return `the node on this network serving ${model} stopped answering there; a request kept on this network is not sent to its listed address`;
}

/** --lan-first: the nodes reached on this router's own network go first, each group keeping the route's order. A route
 * that filters (privacy, burn) has already left out the nodes that do not qualify, so this never adds one back. */
export function nearFirst<T extends { entry: { lan?: unknown } }>(c: T[]): T[] {
  return [...c.filter((x) => x.entry.lan), ...c.filter((x) => !x.entry.lan)];
}

/** Two nodes a route cannot tell apart for this request: the same expected cost, first tokens within a tenth of each
 * other (or neither measured yet), and standing within 0.05. */
export function tiedOnRoute(a: Candidate, b: Candidate): boolean {
  if (a.expected !== b.expected || Math.abs(a.reputation - b.reputation) > 0.05) return false;
  if (a.ttftMs === null || b.ttftMs === null) return a.ttftMs === b.ttftMs;
  return Math.abs(a.ttftMs - b.ttftMs) <= 0.1 * Math.max(a.ttftMs, b.ttftMs);
}

/** The routes where a tie at the top goes to the node whose operator holds $OREY. */
export const TIEBREAK_ROUTES: Route[] = ['auto', 'price', 'speed', 'privacy'];

/** The nodes tied with the first one on the route, the first one included: the only ones whose operator's holding matters. */
export function tiedAtTop<T extends Candidate>(c: T[]): T[] {
  let n = 1;
  while (n < c.length && tiedOnRoute(c[0], c[n])) n++;
  return n < 2 ? [] : c.slice(0, n);
}

/** Among the nodes tied at the top of a route, the ones whose operator holds $OREY go first, each group keeping the
 * route's order; everything after the tie stays where it was. `won` is the node moved ahead of the one the route put
 * first, when the tie changed who is asked first. */
export function operatorFirst<T extends Candidate>(c: T[], holds: (x: T) => boolean): { order: T[]; won?: { node: T; past: T } } {
  const head = tiedAtTop(c);
  if (!head.length) return { order: c };
  const yes = head.filter(holds);
  if (!yes.length || yes.length === head.length) return { order: c };
  const order = [...yes, ...head.filter((x) => !yes.includes(x)), ...c.slice(head.length)];
  return order[0] === c[0] ? { order } : { order, won: { node: order[0], past: c[0] } };
}

export function rank(offers: { entry: ProviderEntry; offer: ModelOffer }[], route: Route, estIn: number, estOut: number, stats: Stats, minReputation = 0, offOf: (e: ProviderEntry) => number = () => 0, cachedOf: (e: ProviderEntry) => number = () => 0, priorOf: (e: ProviderEntry) => number | null = () => null): Candidate[] {
  const now = Date.now();
  const maxBond = offers.reduce((m, o) => (o.entry.account.bonded > m ? o.entry.account.bonded : m), 0n);
  // A cooldown sends requests to the other nodes of a model. When every one of them is cooling down there is no
  // other, and refusing would turn one hiccup at the only node into minutes of refusals: they are asked again.
  const awake = offers.filter((o) => stats.get(o.entry.address).cooldownUntil <= now && stats.turnedUntil(o.entry.address, o.offer.id) <= now);
  let c: Candidate[] = (awake.length ? awake : offers)
    .map(({ entry, offer }) => {
      const o = stats.get(entry.address);
      const off = offOf(entry);
      const cached = offer.price.cachedInput === undefined ? 0 : cachedOf(entry);
      return {
        entry,
        offer,
        off,
        cached,
        expected: costOf(discounted(offer.price, off), estIn, Math.min(estOut, outCap(offer, off)), cached),
        ttftMs: o.ttftMs,
        reputation: reputation(entry, o, maxBond, priorOf(entry), now),
        // An enclave behind a node is asked sealed to its own key or not at all, whatever the route.
        sealed: route === 'privacy' || !!entry.enclaved,
      };
    });
  c = c.filter((x) => (route !== 'privacy' && !x.entry.enclaved) || x.entry.tee?.verified);
  if (route === 'burn') c = c.filter((x) => burning(x.entry));
  const byCost = (a: Candidate, b: Candidate) => (a.expected === b.expected ? b.reputation - a.reputation : a.expected < b.expected ? -1 : 1);
  const ttft = (x: Candidate) => x.ttftMs ?? 1_500;
  switch (route) {
    case 'price':
    case 'privacy':
      return c.sort(byCost);
    case 'speed':
      return c.sort((a, b) => ttft(a) - ttft(b) || byCost(a, b));
    case 'burn':
      return c.sort((a, b) => (b.entry.burn?.share ?? 0) - (a.entry.burn?.share ?? 0) || byCost(a, b));
    case 'reputation':
      return c.sort((a, b) => b.reputation - a.reputation || byCost(a, b));
    // The nearest node: one reached at its address on this router's own network first, then the fastest and cheapest;
    // a model no node there serves is still answered by the rest, unlike a request kept on this network.
    case 'near':
      // Among the nodes on this network, and among the rest, the one giving this wallet the larger holder price comes first.
      return nearFirst(c.sort((a, b) => b.off - a.off || ttft(a) - ttft(b) || byCost(a, b)));
    case 'auto': {
      const trusted = c.filter((x) => x.reputation >= minReputation);
      const pool = trusted.length ? trusted : c;
      const minCost = pool.reduce((m, x) => (x.expected < m ? x.expected : m), pool[0]?.expected ?? 0n);
      const minT = Math.min(...pool.map(ttft));
      const score = (x: Candidate) => 0.6 * (minCost > 0n ? Number(x.expected) / Number(minCost) : 1) + 0.25 * (ttft(x) / Math.max(1, minT)) + 0.15 * (1 - x.reputation) * 3;
      return pool.sort((a, b) => score(a) - score(b));
    }
  }
}

/** A price ceiling in USDC base units per million tokens, input and output. */
export type Ceiling = { input: number; output: number };

/** "0.50/1.50" (dollars per million tokens, input/output) as a ceiling; undefined when not given. */
export function parseCeiling(s: string | undefined): Ceiling | undefined {
  if (s === undefined || s === '') return undefined;
  const m = /^\s*\$?(\d+(?:\.\d+)?)\s*\/\s*\$?(\d+(?:\.\d+)?)\s*$/.exec(s);
  if (!m) throw new Error(`a price ceiling looks like 0.50/1.50 (dollars per million tokens, input/output), not ${s}`);
  return { input: Math.round(Number(m[1]) * 1e6), output: Math.round(Number(m[2]) * 1e6) };
}

export function underCeiling(p: { input: number; output: number }, c: Ceiling | undefined): boolean {
  return !c || (p.input <= c.input && p.output <= c.output);
}
