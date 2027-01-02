// The /try page asks a node in its first week on the network first. A node that has just joined has nobody who knows
// it yet; the demo's questions are paid answers from its first day, spread across the new nodes that serve the model a
// visitor picks. A new node that does not answer at once is passed over, and the question goes to the rest of the
// network as before. The models only new nodes serve are on the page's list for that week, so a Mac with a small model
// is asked too, and once a round the demo asks every new node a question of its own.

export const NEWCOMER_DAYS = 7;

/** The most one of the demo's answers from a new node may cost, in base units of USDC ($0.001). A node sets its own
 * prices, so without this the first one asked could take the demo's whole day in a few answers. */
export const ANSWER_CAP_UNITS = 1_000;
/** What an answer on /try can come to: the site's facts, a visitor's 400 characters, and the 600 tokens it may write. */
const ANSWER_IN = 700;
const ANSWER_OUT = 600;
/** The demo's own question to a node is one line, and the answer it asks for is short: at the same cap it reaches nodes
 * with prices several times what a visitor's question can pay. */
const OWN_IN = 50;
export const OWN_OUT = 200;
/** How often the demo goes round with that question, and how long an answer counts for: a node that answered is asked
 * again at the round six hours on, one that has just listed or did not answer at the next round. */
export const ROUND_MS = 60 * 60_000;
export const HEARD_FOR_MS = 5.5 * 60 * 60_000;
/** The highest price, in dollars per million tokens in and out alike, at which a node still gets the demo's own question. */
export const OWN_PRICE_UNDER = ANSWER_CAP_UNITS / (OWN_IN + OWN_OUT);
/** How many models that only other people's nodes serve the page lists beside its own. */
export const NEW_MODELS_SHOWN = 12;

type Price = { input: number | bigint; output: number | bigint };
type Model = { id: string; price: Price; kind?: string; holdersOnly?: boolean };
type Node = { address: string; account: { registeredAt: bigint | number }; unansweredAt?: number; upstream?: 'up' | 'down' };
type Offered = { entry: Node; offer: Omit<Model, 'id'> };
type Listed = Node & { manifest: { models: readonly Model[] } | null };
type Asked = { provider: string; model?: string; ttftMs?: number | null; /** The site's one word to a model that was put away (lib/wake). It takes nobody's turn. */ woke?: boolean };

/** Between these two a node's usual wait for its first word decides how often it is asked. */
const SOON_MS = 1_000;
const LATE_MS = 20_000;
/** A model that usually takes this long to begin is not a node's first choice while it has another one. */
const LONG_MS = 5_000;

/** The middle one of the waits given, the sooner of the two when there is none in the middle. */
const usually = (waits: readonly number[]): number | null => (waits.length ? [...waits].sort((x, y) => x - y)[Math.floor((waits.length - 1) / 2)] : null);

/** How long each model usually takes to begin, in milliseconds: the middle one of its last nine answers here, whoever
 * gave them. One not asked since this server started has none, and the page then says nothing about it. */
export function waitsOf(trips: readonly (Asked & { model: string })[], models: readonly string[]): Record<string, number> {
  return Object.fromEntries(models.flatMap((m) => {
    const ms = usually(trips.filter((t) => t.model === m && !t.woke && t.ttftMs && t.ttftMs > 0).slice(-9).map((t) => t.ttftMs!));
    return ms === null ? [] : [[m, ms]];
  }));
}

/** A wait in words: "0.8 s", "14 s". */
export const inSeconds = (ms: number): string => `${ms < 9_950 ? (Math.max(ms, 100) / 1000).toFixed(1) : Math.round(ms / 1000)} s`;

/** Whose turn it is. Every question a node was asked counts as long as that node usually takes to begin (the middle one
 * of its last nine), and the node with the least so far goes next. One that begins in a second is asked ten times as
 * often as one that needs ten, nobody is left out, and a node not asked yet goes before all the others. One whose model
 * was only woken has shown how long that takes, and stands where one question would have put it: after a restart nobody
 * has been asked, and the first visitor would get the slowest of them. */
export function turnsOf(trips: readonly Asked[]): (address: string) => number {
  const asked = new Map<string, number>(), waits = new Map<string, number[]>(), woken = new Map<string, number[]>();
  for (const t of trips) {
    if (!t.woke) asked.set(t.provider, (asked.get(t.provider) ?? 0) + 1);
    const its = t.woke ? woken : waits;
    if (t.ttftMs && t.ttftMs > 0) its.set(t.provider, [...(its.get(t.provider) ?? []), t.ttftMs].slice(-9));
  }
  return (address) => {
    const times = asked.get(address) ?? (woken.has(address) ? 1 : 0), ms = usually(waits.get(address) ?? []) ?? (asked.has(address) ? null : usually(woken.get(address) ?? []));
    return times * Math.min(LATE_MS, Math.max(SOON_MS, ms ?? SOON_MS));
  };
}

/** Whether a node listed at registeredAt (unix seconds, as the chain keeps it) is still in its first week at nowMs. The
 * chain's clock can run a little ahead of this server's, so a listing seconds "in the future" is new too. */
export function isNewcomer(registeredAt: bigint | number, nowMs: number, days = NEWCOMER_DAYS): boolean {
  const at = Number(registeredAt) * 1000;
  return at > 0 && nowMs - at < days * 86_400_000;
}

/** Whether the demo can ask for this model: a chat model open to every wallet, whose longest answer to a visitor (or to
 * the question size given) stays under the cap. One with no output price is an embedding or a rerank model listed without its kind. */
export function askable(m: Omit<Model, 'id'>, inTokens = ANSWER_IN, outTokens = ANSWER_OUT, cap = ANSWER_CAP_UNITS): boolean {
  if ((m.kind && m.kind !== 'chat') || m.holdersOnly || !(Number(m.price.output) > 0)) return false;
  return Math.ceil((inTokens * Number(m.price.input) + outTokens * Number(m.price.output)) / 1_000_000) <= cap;
}

/** Answering the router's health checks with its model server up. */
const up = (e: Node) => !e.unansweredAt && e.upstream !== 'down';
/** A node to ask: in its first week, up, and not cooling down. */
const fresh = (e: Node, nowMs: number, coolingUntil: (address: string) => number) => isNewcomer(e.account.registeredAt, nowMs) && up(e) && coolingUntil(e.address) <= nowMs;

/** The node the demo asks first for a model: of the nodes in their first week that serve it within the cap, answer the
 * router's health checks with their model server up and are not cooling down in it, the one whose turn it is, then the newest. Null when
 * no such node serves it, and the router picks as it always does. */
export function pickNewcomer(offers: readonly Offered[], trips: readonly Asked[], nowMs: number, coolingUntil: (address: string) => number = () => 0): string | null {
  const nodes = [...new Map(offers.filter((o) => askable(o.offer) && fresh(o.entry, nowMs, coolingUntil)).map((o) => [o.entry.address, o.entry])).values()];
  if (!nodes.length) return null;
  const turn = turnsOf(trips);
  nodes.sort((x, y) => turn(x.address) - turn(y.address) || Number(y.account.registeredAt) - Number(x.account.registeredAt) || (x.address < y.address ? -1 : 1));
  return nodes[0].address;
}

/** The models new nodes serve that the page does not already list, the ones most of them serve first. `theirs` adds nodes
 * past their first week: a program that names somebody's model goes on getting it for as long as the node has it. */
export function newcomerModels(nodes: readonly Listed[], known: readonly string[], nowMs: number, shown = NEW_MODELS_SHOWN, theirs: (address: string) => boolean = () => false): string[] {
  const by = new Map<string, number>();
  for (const e of nodes) {
    if (!fresh(e, nowMs, () => 0) && !(up(e) && theirs(e.address))) continue;
    for (const id of new Set((e.manifest?.models ?? []).filter((m) => askable(m, PRESS_IN, PRESS_OUT, PRESS_CAP_UNITS)).map((m) => m.id))) if (!known.includes(id)) by.set(id, (by.get(id) ?? 0) + 1);
  }
  return [...by].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, shown).map(([id]) => id);
}

/** The demo's own question to each new node: the nodes this router has not had an answer from since `sinceMs`, each
 * with the cheapest model it can be asked for. `also` adds nodes past their first week: in Genesis week, every node
 * outside the team, so one that listed earlier has the same way into the pool. */
export function newcomersToAsk(nodes: readonly Listed[], trips: readonly { provider: string; at: number; woke?: boolean }[], nowMs: number, sinceMs: number, also: (address: string) => boolean = () => false): { address: string; model: string }[] {
  const heard = new Set(trips.filter((t) => t.at >= sinceMs && !t.woke).map((t) => t.provider));
  return nodes.flatMap((e) => {
    if (!(fresh(e, nowMs, () => 0) || (up(e) && also(e.address))) || heard.has(e.address)) return [];
    const [m] = (e.manifest?.models ?? []).filter((o) => askable(o, OWN_IN, OWN_OUT)).sort((x, y) => Number(unfiltered(x.id)) - Number(unfiltered(y.id)) || Number(x.price.output) - Number(y.price.output) || Number(x.price.input) - Number(y.price.input));
    return m ? [{ address: e.address, model: m.id }] : [];
  });
}

/** Whether a node is waiting for its first question: due one, and no round of this server's has asked it yet. Looked at
 * once a minute, so a node just read from Solana does not wait for the next round. */
export function someoneNew(due: readonly { address: string }[], met: ReadonlySet<string>): boolean {
  return due.some((n) => !met.has(n.address));
}

/** Forgets that a node was asked once it is gone, so one that comes back is asked within the minute and not at the next
 * round. `here`: the nodes the router can use. */
export function forgetGone(met: Set<string>, here: readonly Node[]): void {
  const there = new Set(here.filter(up).map((e) => e.address));
  for (const a of met) if (!there.has(a)) met.delete(a);
}

/** What one press on /try may cost ($0.005), and the size it is worked out from: the site's facts, the question, a
 * node's own instructions to its model, and the 1,000 tokens the answer may take. A model that thinks first spends some
 * of those on it: at 400, one answer in eight was cut off, and now and then one that was all thinking said nothing. */
export const PRESS_CAP_UNITS = 5_000;
export const PRESS_IN = 900;
export const PRESS_OUT = 1_000;
/** The longest answer to a photo: every word on a page, thinking included. */
export const PHOTO_OUT = 4_000;
/** The same for what somebody said in 24 seconds, written down in any language. */
export const SOUND_OUT = 700;
/** Models that think at length unless they are told not to. An answer here has room for so many words, and thinking takes them. */
export const thinksLong = (model: string): boolean => /^(glm-5|kimi-k3|minimax-m|deepseek-v4|qwen4)/.test(model);
/** The later Qwen 3s have a switch where those have a dial: told to think briefly they think at full length, and one spent
 * all 1,000 tokens of an answer on it and said nothing. */
const SWITCHED = /^qwen3\.[5-9]/;
/** What goes along with a question to a model that thinks, and nothing for one that doesn't. */
export const thinking = (model: string): { reasoning_effort?: 'low' | 'none' } => (SWITCHED.test(model) ? { reasoning_effort: 'none' } : thinksLong(model) ? { reasoning_effort: 'low' } : {});

/** A model with fewer parameters than this, in billions, is asked by whoever picks it, and not for a question that names
 * none: that one is often the first somebody asks here, and its answer is what they take the network for. */
export const ENOUGH_B = 7;
/** Whether a model says in its name that it is smaller than that. One that says nothing about its size is not. */
export function small(model: string): boolean {
  const b = /(?:^|[^a-z0-9.])e?(\d+(?:\.\d+)?)b(?![a-z0-9])/i.exec(model);
  return b ? Number(b[1]) < ENOUGH_B : /(?:^|[^a-z0-9])\d+m(?![a-z0-9])/i.test(model);
}

/** Whether a model says in its name that its refusals were taken out. Whoever wants one picks it by name: a question that
 * names none goes to the model as its makers left it. */
export const unfiltered = (model: string): boolean => /abliterat|uncensor|unfilter|derestrict|heretic|jailb|nsfw/i.test(model);

/** How many billions of parameters a model says it has, or null. */
export const billions = (model: string): number | null => { const b = /(?:^|[^a-z0-9.])e?(\d+(?:\.\d+)?)b(?![a-z0-9])/i.exec(model); return b ? Number(b[1]) : null; };

type Named = Omit<Listed, 'manifest'> & { manifest: { name?: string; models: readonly Model[] } | null };
export type Outside = { address: string; name: string; model: string };

/** The node one press on /try asks first: of the nodes other people run (`team` names ours) that are up, not cooling down
 * and priced within the press, the one whose turn it is (turnsOf), then the newest, with the cheapest model it can be
 * asked for that is neither a small one nor one without its refusals, nor one that keeps people waiting for its first
 * word while the node has another. Null when there is none, and the rest of the network answers. */
export function pickOutside(nodes: readonly Named[], trips: readonly Asked[], nowMs: number, team: readonly string[], coolingUntil: (address: string) => number = () => 0): Outside | null {
  const turn = turnsOf(trips);
  const long = (address: string, model: string) => Number((waitsOf(trips.filter((t): t is Asked & { model: string } => t.provider === address && !!t.model), [model])[model] ?? 0) >= LONG_MS);
  const ready = nodes.flatMap((e) => {
    if (team.includes(e.address) || !up(e) || coolingUntil(e.address) > nowMs) return [];
    const [m] = (e.manifest?.models ?? []).filter((o) => askable(o, PRESS_IN, PRESS_OUT, PRESS_CAP_UNITS) && !small(o.id) && !unfiltered(o.id)).sort((x, y) => long(e.address, x.id) - long(e.address, y.id) || Number(x.price.output) - Number(y.price.output) || Number(x.price.input) - Number(y.price.input));
    return m ? [{ address: e.address, name: e.manifest?.name || e.address.slice(0, 6), model: m.id, at: Number(e.account.registeredAt) }] : [];
  });
  ready.sort((x, y) => turn(x.address) - turn(y.address) || y.at - x.at || (x.address < y.address ? -1 : 1));
  return ready.length ? { address: ready[0].address, name: ready[0].name, model: ready[0].model } : null;
}

/** The router's own headers for that press: this node only, no waiting for it, within the press's cap. */
export const pressHeaders = (address: string): Record<string, string> => ({ 'x-orrery-provider': address, 'x-orrery-patience': '0', 'x-orrery-max-cost': (PRESS_CAP_UNITS / 1_000_000).toString() });

/** The router's own headers that hold a request to a cap: a press's, unless told another. */
export const cappedHeaders = (units = PRESS_CAP_UNITS): Record<string, string> => ({ 'x-orrery-max-cost': (units / 1_000_000).toString() });

/** The router's own headers that keep one request to that node, within the cap, with no waiting for it. */
export function newcomerHeaders(address: string | null): Record<string, string> {
  return address ? { 'x-orrery-provider': address, 'x-orrery-patience': '0', ...cappedHeaders(ANSWER_CAP_UNITS) } : {};
}

/** Asks the new node first and, when it does not answer, the rest of the network with the request's usual headers. */
export async function askNewcomerFirst(ask: (headers: Record<string, string>) => Promise<Response>, first: string | null): Promise<{ r: Response; first: string | null; fellBack: boolean }> {
  if (!first) return { r: await ask({}), first: null, fellBack: false };
  const r = await ask(newcomerHeaders(first)).catch(() => null);
  if (r?.ok) return { r, first, fellBack: false };
  await r?.body?.cancel().catch(() => {});
  return { r: await ask({}), first, fellBack: true };
}
