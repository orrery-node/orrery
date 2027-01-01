// Passing on a question the desk cannot read. Whoever asks seals it to the key of the node that will answer; what arrives
// here is a box of one of three sizes, which goes to that node with this wallet's payment channel beside it, and the answer comes
// back in boxes too. The desk learns what it pays for: which node, which model, how many tokens. It never holds a key that
// opens a question or an answer.
import { ANSWER_TOKENS, BOXES, BOX_BYTES, roomIn, USUAL, type Longest } from '../ask.ts';
import { IMAGE_TOKENS } from '../manifest.ts';
import { costOf, usd } from '../pricing.ts';
import { fetchNode } from '../proxy.ts';
import { firstWordMs, whileItReads } from '../reading.ts';
import { PayerProblem, type Channels, type ChannelState } from '../router/channels.ts';
import type { ProviderEntry, Registry } from '../router/registry.ts';
import type { Router, Trip } from '../router/server.ts';
import { isKem, padRequest, sealToNode } from '../seal.ts';
import { drop } from '../sse.ts';
import type { UsageRecord } from '../usage.ts';

export type Till = {
  router: Pick<Router, 'inLane' | 'stats' | 'trips'> & Partial<Pick<Router, 'atOnce'>>;
  channels: Pick<Channels, 'ensure' | 'forget' | 'settle' | 'adopt' | 'todaySpent' | 'remaining' | 'list'>;
  registry: Pick<Registry, 'usable' | 'entries' | 'noteRequest' | 'refreshWire'>;
  /** Whether the desk's owner runs this node too; whoever asks is told. */
  own(e: ProviderEntry): boolean;
  /** The most one answer and one day (UTC) may cost, in units of USDC. */
  perAnswer: bigint;
  perDay: bigint;
  /** The longest question it carries and the longest answer it pays for: the usual unless the owner says otherwise. */
  longest?: Longest;
  /** The models it has pictures drawn with, for the answers of a key. None unless the owner says so. */
  pictures?: readonly string[];
  log(line: string): void;
};
/** A sealed question: the node it is for, the model, and what is in its envelope. */
export type Sealed = { to: string; model: string; epk: string; box: string; kem?: string };
/** A node a question can be sealed to: its key, the signature its node key put on it, and that node key. All in hex.
 * `mlkem`: its second key in base64, with a signature of its own, which old clients pass over.
 * `tools: false`: its model cannot use tools there. Whoever asks picks another node when it brings some, and the desk is
 * not told that it does. */
export type SealTo = { address: string; name: string; model: string; outside: boolean; key: string; sig: string; mlkem?: string; mlkemSig?: string; node: string; context: number | null; tools?: false; /** What one picture takes, in answers of a key. */ answers?: number };
/** What the desk says while an answer is on its way, one JSON object a line. `box` opens only where the question was sealed. */
export type DeskEvent =
  | { t: 'reading' }
  | { t: 'node'; name: string; address: string; outside: boolean; ms: number }
  | { t: 'box'; d: string }
  | { t: 'paid'; model: string; provider: { address: string; name: string }; outside: boolean; inputTokens: number; outputTokens: number; cost: string | null; ttftMs: number; totalMs: number }
  | { t: 'error'; error: string };
/** `refused`: the node turned it away, which says nothing about the node, since only it saw what was in the box. `over`: an
 * answer longer than anybody asks for from here, so somebody sealed a request of their own. */
export type Carried = 'answered' | 'missed' | 'refused' | 'over';

/** The length of a box of so many bytes in base64: 12 bytes of nonce and 16 of tag around it. */
export const charsOf = (bytes: number): number => Math.ceil((bytes + 28) / 3) * 4;
export const BOX_CHARS = charsOf(BOX_BYTES);
/** Every node a desk asks takes a channel with a deposit in it. Past this many, those it has one with are asked first, so
 * a small wallet is not spread over the whole network. */
const SPREAD = 3;
/** The answers under way, by router: what they may still cost, so several at once do not go past the most for a day, and
 * how many each node has, since a node answers one at a time on one channel. `drew`: what a picture may come to whose bill
 * could not be read, by node: it is signed for before the next question there, which may be worth less. */
const underWay = new WeakMap<object, { units: bigint; at: Map<string, number>; drew: Map<string, bigint> }>();
const goingOn = (router: object) => {
  const now = underWay.get(router) ?? { units: 0n, at: new Map<string, number>(), drew: new Map<string, bigint>() };
  underWay.set(router, now);
  return now;
};
/** How long an answer may stay silent once it has begun. */
const SILENT_MS = 30_000;
/** And how long a picture may take. Nothing of it comes before all of it does. */
const DRAW_MS = 120_000;

type Offer = NonNullable<ProviderEntry['manifest']>['models'][number];
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const at = (e: ProviderEntry, path: string) => `${e.account.endpoint.replace(/\/$/, '')}${path}`;
export const nameOf = (e: ProviderEntry) => e.manifest?.name || `${e.address.slice(0, 4)}\u2026`;
const firstLine = (e: unknown) => String((e as Error).message ?? e).split('\n')[0].slice(0, 120);

/** Whether the desk can pay for this model: chat, open to every wallet, and the longest answer to the longest question within
 * the cap, at four bytes to a token. */
export const pays = (m: Offer, perAnswer: bigint, longest: Longest = USUAL): boolean => !m.kind && !m.holdersOnly && Number(m.price.output) > 0 && costOf(m.price, longest.question / 4, Math.min(longest.answer, m.maxOutput || Infinity)) <= perAnswer;

/** The models that draw, of the ones looked at: whoever serves them has each request read first (readFirstBy in provider/node.ts). */
export const PAINTERS: readonly string[] = ['krea-2-turbo', 'flux.1-schnell', 'sdxl-1.0'];
/** A picture that takes more answers of a key than this is not drawn here. */
export const MOST_FOR_ONE = 5;
/** How many answers of a key a picture by this model takes: as many as pay for it at the most this desk pays for one. Null
 * for a model this desk has nothing drawn with. A node lists one price for a picture, whatever its size. */
export function answersFor(m: Offer, t: Pick<Till, 'pictures' | 'perAnswer'>): number | null {
  if (m.kind !== 'image' || m.holdersOnly || !t.pictures?.includes(m.id) || Number(m.price.output) <= 0) return null;
  const n = Number((costOf(m.price, BOX_BYTES / 4, IMAGE_TOKENS) + t.perAnswer - 1n) / t.perAnswer);
  return n <= MOST_FOR_ONE ? Math.max(1, n) : null;
}

type Key = { key: string; sig: string; mlkem?: string; mlkemSig?: string } | null;
/** The keys nodes gave in the last ten seconds, so asking again and again asks a node once. */
export type Keys = Map<string, { at: number; key: Promise<Key> }>;
const keyOf = async (e: ProviderEntry): Promise<Key> => {
  try {
    const r = await fetchNode(at(e, '/v1/wire'), { timeoutMs: 4_000 }), w = (await r.json()) as { key?: unknown; sig?: unknown; mlkem?: unknown; mlkemSig?: unknown };
    const second = typeof w.mlkem === 'string' && typeof w.mlkemSig === 'string' ? { mlkem: w.mlkem, mlkemSig: w.mlkemSig } : {};
    return r.ok && typeof w.key === 'string' && typeof w.sig === 'string' ? { key: w.key, sig: w.sig, ...second } : null;
  } catch {
    return null;
  }
};

/** Three nodes are named. When the first three cannot use tools and a later one can, it takes the third place, so an agent
 * finds it on every list without asking for it. */
export function oneForTools<T>(picks: readonly T[], can: (p: T) => boolean): readonly T[] {
  const i = picks.findIndex(can);
  return i > 2 ? [...picks.slice(0, 2), picks[i], ...picks.slice(2).filter((_, j) => j !== i - 2)] : picks;
}

/** The nodes a question can be sealed to: a free one before a busy one, then the one this desk has asked least, out of a
 * few it keeps to. Each is asked for its key now, so a node that is off is left out before anything is sealed to it.
 * `only`: that node or none, for a follow-up. `not`: none of those, for somebody who wants another computer's answer to the
 * same question. `bytes`: the size of a longer question, which goes first to a model with room for all of it. */
export async function sealable(t: Till, o: { model: string | null; models: readonly string[]; only?: string; not?: readonly unknown[]; keys?: Keys; nowMs?: number; bytes?: number; /** Those that draw, the one that takes the fewest answers of a key first. */ draw?: boolean }): Promise<SealTo[]> {
  const now = o.nowMs ?? Date.now(), asked = new Map<string, number>();
  for (const trip of t.router.trips) asked.set(trip.provider, (asked.get(trip.provider) ?? 0) + 1);
  const wanted = o.model !== null ? [o.model] : o.models, given: Keys = o.keys ?? new Map();
  const picks = t.registry.usable().flatMap((e) => {
    if (!e.wire || e.unansweredAt || e.upstream === 'down' || t.router.stats.get(e.address).cooldownUntil > now || (o.only && e.address !== o.only) || o.not?.includes(e.address)) return [];
    const offers = (e.manifest?.models ?? []).filter((m) => (o.draw ? answersFor(m, t) !== null : pays(m, t.perAnswer, t.longest) && (!wanted.length || wanted.includes(m.id))));
    const rank = (m: Offer) => (o.draw ? answersFor(m, t)! : wanted.length ? wanted.indexOf(m.id) : Number(m.price.output)), tight = (m: Offer) => (o.bytes && roomIn(m.context) < o.bytes ? 1 : 0);
    // What was in a question is not known here, so one that was turned away takes nothing off the list: it goes to the end.
    const off = (m: Offer) => (t.router.stats.turnedUntil(e.address, m.id) > now ? 1 : 0);
    const m = offers.sort((x, y) => off(x) - off(y) || tight(x) - tight(y) || rank(x) - rank(y))[0];
    return m ? [{ e, m, off: off(m), tight: tight(m), rank: o.draw || wanted.length ? rank(m) : 0 }] : [];
  });
  const known = new Set(t.channels.list().map((c) => c.provider)).size >= SPREAD, going = goingOn(t.router).at, waits = (e: ProviderEntry) => Math.max(0, (going.get(e.address) ?? 0) - (t.router.atOnce?.(e.address) ?? 1) + 1), stray = (e: ProviderEntry) => (known && t.channels.remaining(e.address) < t.perAnswer ? 1 : 0);
  picks.sort((x, y) => x.off - y.off || x.tight - y.tight || x.rank - y.rank || stray(x.e) - stray(y.e) || waits(x.e) - waits(y.e) || (asked.get(x.e.address) ?? 0) - (asked.get(y.e.address) ?? 0) || (x.e.address < y.e.address ? -1 : 1));
  const keys = await Promise.all(oneForTools(picks, ({ e, m }) => !e.noTools?.includes(m.id)).slice(0, 4).map(async ({ e, m }) => {
    let had = given.get(e.address);
    if (!had || now - had.at >= 10_000) given.set(e.address, (had = { at: now, key: keyOf(e) }));
    const w = await had.key;
    return w ? { address: e.address, name: nameOf(e), model: m.id, outside: !t.own(e), ...w, node: hex(e.account.nodeKey.toBytes()), context: m.context || null, ...(e.noTools?.includes(m.id) ? { tools: false as const } : {}), ...(o.draw ? { answers: answersFor(m, t)! } : {}) } : null;
  }));
  return keys.filter((k) => k !== null).slice(0, 3);
}

/** The fields of a sealed question, or null for anything else. A box comes in the three sizes and no other, so its
 * length says nothing more about what is in it, and nothing longer than `most` bytes is carried. */
export function readSealed(v: unknown, most: number = BOX_BYTES): Sealed | null {
  const s = v as Partial<Sealed> | null;
  const ok = !!s && typeof s.to === 'string' && typeof s.model === 'string' && typeof s.epk === 'string' && typeof s.box === 'string'
    && /^[A-Za-z0-9+/]{43}=$/.test(s.epk) && sizeOf(s.box) <= most && /^[A-Za-z0-9+/]+=*$/.test(s.box) && (s.kem === undefined || isKem(s.kem));
  return ok ? { to: s.to!, model: s.model!, epk: s.epk!, box: s.box!, ...(s.kem ? { kem: s.kem } : {}) } : null;
}

/** The size of a box, and Infinity for one that has none of the three. */
const sizeOf = (box: string): number => BOXES.find((b) => charsOf(b) === box.length) ?? Infinity;

/** How long a node has to begin on a typed question while whoever asked has another one to go to. */
const ELSEWHERE_MS = 25_000;
/** The longest wait for the first word, where it is not the one a question of this size gets. `more`: whoever asked could
 * seal it to another node. A file takes minutes to read wherever it goes, so it gets its time all the same. */
export const waitFor = (s: Pick<Sealed, 'box'>, more: unknown): { mostMs?: number } => (more === true && sizeOf(s.box) === BOX_BYTES ? { mostMs: ELSEWHERE_MS } : {});

/** Reads a node's event stream frame by frame, and gives up on one that has gone silent. */
async function* frames(body: ReadableStream<Uint8Array>, silentMs: number): AsyncGenerator<{ event: string; data: string }> {
  const reader = body.getReader(), utf8 = new TextDecoder();
  let rest = '';
  for (;;) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { done, value } = await Promise.race([reader.read(), new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('it went silent')), silentMs)))]).finally(() => clearTimeout(timer));
    rest += done ? utf8.decode() : utf8.decode(value, { stream: true });
    for (let cut = rest.indexOf('\n\n'); cut >= 0; cut = rest.indexOf('\n\n')) {
      const lines = rest.slice(0, cut).split('\n');
      rest = rest.slice(cut + 2);
      const data = lines.filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      if (data) yield { event: lines.find((l) => l.startsWith('event:'))?.slice(6).trim() ?? '', data };
    }
    if (done) return;
  }
}

type Unpaid = UsageRecord & { owedAfter: bigint };

/** Sends one sealed question to its node, hands the boxes of the answer on as they arrive, and pays for it. Somebody who
 * leaves halfway changes nothing: the node did the work, so the answer is read to its end and paid. */
export async function carry(t: Till, s: Sealed, say: (e: DeskEvent) => void, silentMs = SILENT_MS, looks: { firstMs?: number; everyMs?: number; mostMs?: number } = {}): Promise<Carried> {
  const e = t.registry.entries.get(s.to), offer = e?.manifest?.models.find((m) => m.id === s.model), size = Math.min(sizeOf(s.box), BOXES.at(-1)!), takes = offer ? answersFor(offer, t) : null, drawn = takes !== null;
  if (e?.wire && offer && !offer.kind && !offer.holdersOnly && !pays(offer, t.perAnswer, t.longest)) return say({ t: 'error', error: 'A long answer of this model costs more than is paid for one here. Pick another model.' }), 'refused';
  if (!e || !offer || !e.wire || !(drawn ? size === BOX_BYTES : pays(offer, t.perAnswer, t.longest))) return say({ t: 'error', error: 'That node is not on the list any more. Ask again.' }), 'refused';
  // What is inside cannot be checked, so what it can cost is worked out from the longest answer the node gives anyone, and
  // two bytes to a token.
  const cap = t.perAnswer * BigInt(takes ?? 1), dearest = offer.maxOutput ? costOf(offer.price, size / 2, offer.maxOutput) : cap, most = dearest < cap ? dearest : cap;
  const outside = !t.own(e), name = nameOf(e), going = goingOn(t.router);
  going.at.set(e.address, (going.at.get(e.address) ?? 0) + 1);
  return t.router.inLane(e.address, async (door = e.address) => {
    const t0 = Date.now();
    let started = false;
    const missed = (why: string): 'missed' => {
      t.router.stats.fail(e.address);
      t.registry.noteRequest(e.address, false);
      t.log(`${name} did not answer (${why})`);
      say({ t: 'error', error: started ? 'The answer broke off.' : `${name} did not answer.` });
      return 'missed';
    };
    if (t.channels.todaySpent() + going.units + most > t.perDay) return say({ t: 'error', error: 'This site has paid for as many answers as it does in a day. Try again tomorrow.' }), 'refused';
    let ch: ChannelState;
    going.units += most;
    const done = () => void (going.units -= most);
    try {
      ch = await t.channels.ensure(door, most);
    } catch (err) {
      done();
      if (!(err instanceof PayerProblem)) return missed(firstLine(err));
      t.log(`this desk cannot pay: ${err.message}`);
      return say({ t: 'error', error: 'This site cannot pay for answers right now.' }), 'refused';
    }
    const paying = () => ({ 'content-type': 'application/json', 'x-orrery-channel': ch.channel, ...(ch.voucher ? { 'x-orrery-voucher': ch.voucher } : {}) });
    const hand = (voucher: string) => void fetchNode(at(e, '/orrery/voucher'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel: ch.channel, voucher }), timeoutMs: 5_000 }).then((r) => r.body?.cancel(), () => undefined);
    const work = at(e, drawn ? '/v1/images/generations' : '/v1/chat/completions');
    /** What the node says is not signed for yet, in its own words, asked with a sealed request that carries no question. */
    const unpaid = async (again = true): Promise<Unpaid[]> => {
      const stands = await fetchNode(`${at(e, '/orrery/channel')}?address=${ch.channel}`, { timeoutMs: 5_000 });
      const { owed, voucher } = (await stands.json()) as { owed?: string; voucher?: string | null };
      if (!stands.ok || owed === undefined) throw new Error(`status ${stands.status}`);
      // Another desk with this wallet signed for more than this one knows, as when a new one takes over: go on from there.
      t.channels.adopt(door, voucher);
      if (BigInt(owed) <= ch.cumulative) return [];
      const now = t.registry.entries.get(e.address), node = now?.wire ? now : e;
      const r = await fetchNode(work, { method: 'POST', headers: paying(), timeoutMs: 10_000, body: sealToNode(node, padRequest(Buffer.from(JSON.stringify(drawn ? { model: s.model, prompt: '', n: 1 } : { model: s.model, stream: true, max_tokens: 1, messages: [{ role: 'user', content: '.' }] })))).body });
      const j = (await r.json().catch(() => null)) as { error?: { code?: string; unpaid?: (Omit<UsageRecord, 'cost'> & { cost: string; owedAfter: string })[] } } | null;
      // The node started again with a new key since the list was read: read the key and ask once more.
      if (j?.error?.code === 'wire_key' && again) return t.registry.refreshWire(e.address).then(() => unpaid(false));
      return r.status === 402 && j?.error?.code === 'payment_required' ? (j.error.unpaid ?? []).map((u) => ({ ...u, cost: BigInt(u.cost), owedAfter: BigInt(u.owedAfter) })) : [];
    };
    // For one question a node is signed at most two answers: this one, and one that was not signed for before.
    const before = going.drew.get(e.address) ?? most;
    let room = most + before;
    /** Signs for what is owed: at the node's listed prices, no more than is still open, and never past the cap. */
    const settle = async (): Promise<UsageRecord | null> => {
      let last: UsageRecord | null = null;
      for (const u of await unpaid()) {
        const listed = costOf(t.registry.entries.get(e.address)?.manifest?.models.find((m) => m.id === u.model)?.price ?? offer.price, u.inputTokens, u.outputTokens);
        const cost = [u.cost, listed, u.model === s.model ? most : before, room, u.owedAfter - ch.cumulative].reduce((a, b) => (b < a ? b : a));
        if (cost <= 0n) continue;
        const bill = { requestId: u.requestId, model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, cost };
        hand(t.channels.settle(door, bill));
        room -= cost;
        last = bill;
      }
      going.drew.delete(e.address);
      return last;
    };
    // The answer comes back in evenly timed frames of one size, so its rhythm does not spell out its words here either.
    // What is in the box cannot be counted, so the wait goes by its size. Whoever asked is told now and then that it is read.
    const there = () => (say({ t: 'reading' }), fetchNode(at(e, '/health'), { timeoutMs: 5_000 }).then((h) => (drop(h), h.ok)));
    const post = () => whileItReads((signal) => fetchNode(work, { method: 'POST', headers: { ...paying(), 'x-orrery-frame-ms': '100' }, body: JSON.stringify({ wire: 1, epk: s.epk, ...(s.kem ? { kem: s.kem } : {}), box: s.box }), signal }), { there, ...looks, mostMs: drawn ? DRAW_MS : Math.min(firstWordMs(Math.ceil(size / 3.5)), looks.mostMs ?? Infinity) });
    const codeOf = async (r: Response): Promise<string> => {
      if (r.ok && r.body) return '';
      const code = ((await r.json().catch(() => null)) as { error?: { code?: unknown } } | null)?.error?.code;
      return typeof code === 'string' && /^[a-z_]{1,40}$/.test(code) ? code : `status ${r.status}`;
    };
    try {
      let r = await post(), code = await codeOf(r);
      for (let go = 0; go < 2 && code; go++) {
        if (code === 'payment_required') {
          if (!(await settle())) break;
        } else if (code === 'unknown_channel' || code === 'channel_closing') {
          t.channels.forget(door);
          ch = await t.channels.ensure(door, most);
        } else break;
        r = await post();
        code = await codeOf(r);
      }
      if (code) {
        t.log(`${name} turned a question away (${code})`);
        if (code === 'upstream_error') t.router.stats.turned(e.address, s.model);
        if (code === 'picture_refused') return say({ t: 'error', error: `${name} does not draw that. It turns down sexual pictures, real people, papers made to look real, and cruelty.` }), 'refused';
        if (code === 'tools_not_supported') e.noTools = [...new Set([...(e.noTools ?? []), s.model])];
        return say({ t: 'error', error: code === 'tools_not_supported' ? `${s.model} cannot use tools on ${name}.` : code === 'busy' ? `${name} is too busy for ${s.model} right now.` : `${name} did not ${drawn ? 'draw it' : 'take the question'}.` }), 'refused';
      }
      say({ t: 'node', name, address: e.address, outside, ms: Date.now() - t0 });
      let ttftMs = 0, whole = false;
      for await (const f of frames(r.body!, silentMs)) {
        if (f.data === '[DONE]') { whole = true; continue; }
        if (!/^[A-Za-z0-9+/]+=*$/.test(f.data)) return missed('it answered in the clear');
        ttftMs ||= Date.now() - t0;
        started = true;
        if (f.event !== 'orrery') say({ t: 'box', d: f.data });
      }
      if (!whole) return missed('the stream ended early');
      // The answer is whole and shown. When the bill cannot be read now, it is signed for before the next question.
      const bill = await settle().catch(() => settle()).catch((err: Error) => (t.log(`${name} could not say what it is owed (${firstLine(err)}); signed for before its next answer`), undefined));
      if (bill === undefined && drawn) going.drew.set(e.address, most);
      const cost = bill ? usd(bill.cost) : null, totalMs = Date.now() - t0, tokens = { inputTokens: bill?.inputTokens ?? 0, outputTokens: bill?.outputTokens ?? 0 };
      t.router.stats.ok(e.address, ttftMs, s.model);
      t.registry.noteRequest(e.address, true);
      t.router.trips.push({ at: Date.now(), model: s.model, route: 'auto', provider: e.address, providerName: name, ...tokens, cost: cost ?? '0.000000', ttftMs, totalMs, sealed: false, wire: true, off: 0, fellThrough: 0, ...(drawn ? { kind: 'image' as const } : {}) } satisfies Trip);
      if (t.router.trips.length > 500) t.router.trips.splice(0, t.router.trips.length - 500);
      t.log(`${name} answered with ${s.model}: ${tokens.inputTokens}+${tokens.outputTokens} tokens, ${cost ? `$${cost}` : 'paid with the next one'}, first word in ${ttftMs} ms`);
      say({ t: 'paid', model: s.model, provider: { address: e.address, name }, outside, ...tokens, cost, ttftMs, totalMs });
      return tokens.outputTokens > (drawn ? IMAGE_TOKENS : (t.longest?.answer ?? ANSWER_TOKENS)) + 50 ? 'over' : 'answered';
    } catch (err) {
      return missed((err as Error).name === 'AbortError' || (err as Error).name === 'TimeoutError' ? 'nothing in time' : firstLine(err));
    } finally {
      done();
    }
  }).finally(() => {
    const left = (going.at.get(e.address) ?? 1) - 1;
    if (left) going.at.set(e.address, left); else going.at.delete(e.address);
  });
}
