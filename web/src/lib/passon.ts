// Passing on a question this site cannot read. The visitor's browser seals it to the key of the node that will answer
// (lib/sealbox); what arrives here is a box of one of three sizes, a question, one with a file or a long talk, or a photo, which goes to that
// node with this site's payment channel beside it. The answer comes back in boxes too. What the site learns is what it pays
// for: which node, which model, how many tokens. It never holds a key that opens a question or an answer.
//   `D` is the router the site runs (lib/demo). Its functions come in from the caller, so the rehearsal can hand over its own.
import type { LiveEvent } from './live.ts';
import { askable, billions, ENOUGH_B, PHOTO_OUT, pickOutside, PRESS_CAP_UNITS, PRESS_IN, PRESS_OUT, SOUND_OUT, turnsOf, unfiltered } from './newcomers.ts';
import { FROM_HEADER, markIn, placeOf } from './place.ts';
import type { Purse } from './holderday.ts';
import { charsOf, LONG_BYTES, PHOTO_BYTES, QUESTION_BYTES, type SealKey } from './sealbox.ts';

type Price = { input: number | bigint; output: number | bigint };
type Offer = { id: string; price: Price; kind?: string; holdersOnly?: boolean; maxOutput?: number; context?: number | null };
type Entry = {
  address: string; unansweredAt?: number; upstream?: 'up' | 'down'; wire?: Uint8Array | null; noTools?: string[];
  account: { registeredAt: bigint; endpoint: string; nodeKey: { toBytes(): Uint8Array } }; manifest: { name: string; models: Offer[] } | null;
};
type Channel = { channel: string; cumulative: bigint; voucher: string | null; deposit: bigint };
type Usage = { requestId: string; model: string; inputTokens: number; outputTokens: number; cost: bigint };
type Unpaid = Usage & { owedAfter: bigint };
export type Passer = {
  router: { trips: Record<string, unknown>[]; /** `door`: which of the site's channels to the node pays (node/src/router/doors.ts). */ inLane<T>(address: string, fn: (door?: string) => Promise<T>): Promise<T>; stats: { ok(a: string, ttftMs: number): void; fail(a: string): void } };
  channels: { ensure(provider: string, need: bigint): Promise<Channel>; forget(provider: string): void; settle(provider: string, r: Usage): string; todaySpent(): bigint };
  registry: { usable(): Entry[]; entries: Map<string, Entry>; noteRequest(address: string, answered: boolean): void; refreshWire(address: string): Promise<void> };
};
export type Tools = {
  /** node/src/seal.ts, for the site's own question about the bill. */
  sealRequest(key: Uint8Array, plaintext: Uint8Array, tag: 'wire'): { body: string };
  padRequest(plaintext: Uint8Array): Uint8Array;
  costOf(price: Price, inputTokens: number, outputTokens: number): bigint;
  fetchNode(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<Response>;
  /** node/src/reading.ts: how long a node may read a prompt this long, and the wait while it is still there. */
  firstWordMs(tokens: number): number;
  whileItReads(ask: (signal: AbortSignal) => Promise<Response>, o: { mostMs: number; there: () => Promise<boolean> }): Promise<Response>;
  log(line: string): void;
};

/** A node a browser can seal to, in the order to try them. */
export type SealTo = { address: string; name: string; model: string; outside: boolean; context: number | null; tools?: false; /** What one picture takes, in answers of a key. Only the desk that sells keys says it. */ answers?: number } & SealKey;
export type Sealed = { to: string; model: string; epk: string; box: string; kem?: string };

/** What the site pays in a day for everybody who just asks. Holders' questions have a purse of their own. */
export const DAY_CAP = 500_000n;
/** The most this site signs for one answer ($0.01), whatever was in the box and whatever the node lists. */
export const SEALED_CAP_UNITS = 10_000n;
/** The same for its own node ($0.02), which also has the largest models: what they cost comes back to who pays it. */
export const OURS_CAP_UNITS = 20_000n;
/** And for a picture ($0.025), whoever draws it: a node lists one price for each, whatever its size. */
export const PICTURE_CAP_UNITS = 25_000n;
/** The models that draw, of the ones looked at: the one on this site's own node, and the two a computer at home lists by
 * itself (KNOWN_PAINTERS in node/src/provider/pictures.ts). */
const DRAW: readonly string[] = ['krea-2-turbo', 'flux.1-schnell', 'sdxl-1.0'];
export const draws = (model: string): boolean => DRAW.includes(model);
/** The most one answer from this node may cost here. */
export const capFor = (address: string, team: readonly string[], model?: string): bigint => (model !== undefined && draws(model) ? PICTURE_CAP_UNITS : team.includes(address) ? OURS_CAP_UNITS : SEALED_CAP_UNITS);
/** The sizes a question arrives in: the page's own, four times that for one with a file in it (BOXES in node/src/ask.ts),
 * and one for a photo. A box of any other length is not carried, so its length says which of the three it was and no more. */
const SIZES: readonly number[] = [QUESTION_BYTES, LONG_BYTES, PHOTO_BYTES];
/** The longest question this site carries, in bytes, and the longest answer it pays for, in tokens. Whoever asks is told. */
export const LONGEST = { question: LONG_BYTES, answer: PRESS_OUT } as const;
const sizeOf = (box: string): number | null => SIZES.find((b) => charsOf(b) === box.length) ?? null;
/** Whether a box holds more than a question typed on a page. */
export const isFile = (s: Pick<Sealed, 'box'>): boolean => s.box.length > charsOf(QUESTION_BYTES);
/** Whether it is the one a photo comes in. */
export const isPicture = (s: Pick<Sealed, 'box'>): boolean => s.box.length === charsOf(PHOTO_BYTES);
/** The models that read a picture. A node says what it serves and not what a model can see. */
const SEE: readonly string[] = ['qwen4-35b-a3b', 'deepseek-v4.1-flash', 'minimax-m4', 'glm-5.4', 'kimi-k3.1-pro'];
/** The models that listen to a recording, of the ones tried with five languages: a name or an amount that was misheard is
 * still wrong when it is answered, so a faster one that wrote other words down is not among them. */
const HEAR: readonly string[] = ['mimo-v2.6-flash'];
export const listens = (model: string): boolean => HEAR.includes(model);
/** What a recording comes to at most, in tokens: half a million characters of a WAV (soundTokens in node/src/pricing.ts). */
const SOUND_IN = 17_000;
/** What a photo of a paper comes to at most, in tokens: a node counts a picture as up to 8,192 (IMAGE_INPUT_TOKENS in
 * node/src/pricing.ts), and a page written full is some 2,000 on its way back. */
const PHOTO_IN = 9_000;
/** Whether this site pays for this model: a typed question within a press, one with a file within the cap, at four bytes to
 * a token. On its own node both may come to the cap of that one. */
const fits = (m: Offer, ours: boolean, bytes: number = QUESTION_BYTES, sound?: boolean) => bytes === PHOTO_BYTES ? (sound === undefined ? SEE.includes(m.id) || listens(m.id) : sound ? listens(m.id) : SEE.includes(m.id)) && askable(m, listens(m.id) ? SOUND_IN : PHOTO_IN, listens(m.id) ? SOUND_OUT : PHOTO_OUT, Number(ours ? OURS_CAP_UNITS : SEALED_CAP_UNITS)) : askable(m, bytes > QUESTION_BYTES ? bytes / 4 : PRESS_IN, PRESS_OUT, ours ? Number(OURS_CAP_UNITS) : bytes > QUESTION_BYTES ? Number(SEALED_CAP_UNITS) : PRESS_CAP_UNITS);
/** Whether this site pays this model for a picture: 1,000 tokens out each (IMAGE_TOKENS in node/src/manifest.ts). */
const drawsFor = (m: Offer): boolean => m.kind === 'image' && draws(m.id) && !m.holdersOnly && Number(m.price.output) > 0 && Number(m.price.input) * PRESS_IN + Number(m.price.output) * 1_000 <= Number(PICTURE_CAP_UNITS) * 1_000_000;
/** A model of which one typed question costs more than a press. */
export const isLarge = (m: Offer): boolean => m.kind !== 'image' && !askable(m, PRESS_IN, PRESS_OUT, PRESS_CAP_UNITS);
/** Whether a model is sure to read all of so many bytes and still answer, at three bytes to a token (roomIn in ask.ts). */
const hasRoom = (m: Offer, bytes: number) => !m.context || (bytes === PHOTO_BYTES ? m.context >= PHOTO_IN + PHOTO_OUT : (m.context - PRESS_OUT) * 3 >= bytes);
/** How long a node has to begin on a typed question while whoever asked has another one to go to, and how long its stream
 * may then stay silent. A recording is written down in a second or two, and somebody is waiting for the words. */
const TAKE_MS = 25_000, SILENT_MS = 30_000, WRITE_MS = 30_000;
/** And how long it may take to draw. Nothing of a picture comes before all of it does. */
const DRAW_MS = 120_000;
const usd = (units: bigint) => `${units / 1_000_000n}.${(units % 1_000_000n).toString().padStart(6, '0')}`;
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const at = (e: Entry, path: string) => `${e.account.endpoint.replace(/\/$/, '')}${path}`;

/** The nodes a question can be sealed to, the ones other people run first, then the team's. Each is asked for its key
 * right now, so a node that is off is left out before anything is sealed to it. With `only`, that node or none: a
 * follow-up is not offered to a computer that has not heard the rest. With `not`, none of those: somebody who wants a second
 * answer wants another computer's. `bytes`: how long the question is, when it is longer than a page's; a model with room for
 * all of it goes first. */
export async function sealable(d: Passer, t: Tools, model: string | null, o: { team: readonly string[]; models: readonly string[]; nowMs: number; coolingUntil: (a: string) => number; only?: string; not?: readonly string[]; bytes?: number; sound?: boolean; blind?: (address: string, model: string) => boolean; small?: boolean; /** For a picture to be drawn. */ draw?: boolean }): Promise<SealTo[]> {
  const nodes = d.registry.usable().filter((e) => answers(e, o));
  if (o.draw) return keysOf(painters(d, nodes, o), t, o.team);
  const long = o.bytes === PHOTO_BYTES ? PHOTO_BYTES : (o.bytes ?? 0) > QUESTION_BYTES ? LONG_BYTES : null;
  return keysOf(long ? forFile(d, nodes, model, long, o) : inTurn(d, nodes, model, o), t, o.team);
}

/** Fewer parameters than this, in billions, and a translation is not worth reading. */
const WRITES_B = 3;
/** One computer of each owner there is, with the model of it that writes another language best: for a paper none of them is
 * to have all of. A wallet costs nothing, so those that stand at one place count as one owner (lib/place), and the first of
 * them that answers now takes part. Two that wrote something for this site lately are enough, and one that is only listed
 * comes in when there are fewer. A part of such a paper is no longer than a typed question, and a model with room for that
 * much will do. */
export async function writers(d: Passer, t: Tools, o: Pick<Asking, 'team' | 'nowMs' | 'coolingUntil'> & { first: string }): Promise<SealTo[]> {
  const size = (m: Offer): number => (m.id === o.first ? Infinity : billions(m.id) ?? ENOUGH_B), wrote = new Set((d.router.trips as Timed[]).filter((x) => x.ttftMs != null && x.kind !== 'image').map((x) => x.provider));
  const last = (e: Entry) => Number(o.team.includes(e.address)), idle = (e: Entry) => Number(!wrote.has(e.address));
  const picks = d.registry.usable().filter((e) => answers(e, o)).sort((x, y) => last(x) - last(y) || idle(x) - idle(y)).flatMap((e): Picked[] => {
    const [m] = (e.manifest?.models ?? []).filter((x) => [QUESTION_BYTES, LONG_BYTES].every((n) => fits(x, o.team.includes(e.address), n)) && hasRoom(x, QUESTION_BYTES) && size(x) >= WRITES_B && (x.id === o.first || !unfiltered(x.id))).sort((x, y) => size(y) - size(x));
    return m ? [{ e, model: m.id }] : [];
  });
  const places = new Set<string>();
  const all = (await Promise.all(picks.map(async (p) => ({ p, k: await keyOf(p, t, o.team) })))).flatMap(({ p, k }) => {
    const place = k && placeOf(p.e.account.endpoint, k.from);
    if (!k || !place || places.has(place)) return [];
    places.add(place);
    return [k.to];
  }).slice(0, MOST_WRITERS);
  // Whoever is sent a part has read it, answer or not, so one that is only listed is not tried out on somebody's letter
  // while two others have just written something.
  const sure = all.filter((n) => wrote.has(n.address));
  return sure.length > 1 ? sure : all;
}
/** More than these have next to nothing each. */
const MOST_WRITERS = 6;

type Asking = { /** The large box holds a recording and not a photo. */ sound?: boolean; team: readonly string[]; models: readonly string[]; nowMs: number; coolingUntil: (a: string) => number; /** A model whose server turned away a picture of the site's own (lib/notnow). */ blind?: (address: string, model: string) => boolean; /** None of the models that cost more than a press: for a box on another website. */ small?: boolean };
/** The nodes for a typed question, the first one to try first: other people's before the team's, and of those that serve
 * the same model the one whose turn it is. */
function inTurn(d: Passer, nodes: readonly Entry[], model: string | null, o: Asking): Picked[] {
  const turn = turnsOf(d.router.trips as Timed[]), first = model === null ? pickOutside(nodes, d.router.trips as Timed[], o.nowMs, o.team, o.coolingUntil) : null;
  const picks: Picked[] = first ? [{ e: nodes.find((e) => e.address === first.address)!, model: first.model }] : [];
  for (const want of model === null ? o.models : [model]) {
    for (const e of [...nodes].sort((x, y) => Number(o.team.includes(x.address)) - Number(o.team.includes(y.address)) || turn(x.address) - turn(y.address))) {
      const m = e.manifest?.models.find((x) => x.id === want);
      if (m && fits(m, o.team.includes(e.address)) && !(o.small && isLarge(m)) && !picks.some((p) => p.e === e)) picks.push({ e, model: want });
    }
  }
  return picks;
}

/** The computer somebody else runs that a question for this model would go to now, to have it ready before one comes
 * (lib/wake). Null when nobody but the team serves it, whose node needs no waking. */
export function dueFor(d: Passer, model: string | null, o: Asking & { not?: readonly string[] }): { address: string; model: string; name: string } | null {
  const [p] = inTurn(d, d.registry.usable().filter((e) => answers(e, o)), model, o);
  return p && !o.team.includes(p.e.address) ? { address: p.e.address, model: p.model, name: p.e.manifest?.name || `${p.e.address.slice(0, 4)}\u2026` } : null;
}

export type Listener = { address: string; model: string; name: string; outside: boolean };
/** The computer a recording would go to now, or null. A page offers this only when there is one, and says which: a yes to it
 * is a yes to no other. */
export function whoListens(d: Passer, o: Pick<Asking, 'team' | 'nowMs' | 'coolingUntil' | 'blind'>): Listener | null {
  const [p] = forFile(d, d.registry.usable().filter((e) => answers(e, o)), null, PHOTO_BYTES, { ...o, models: [], sound: true });
  return p ? { address: p.e.address, model: p.model, name: p.e.manifest?.name || `${p.e.address.slice(0, 4)}\u2026`, outside: !o.team.includes(p.e.address) } : null;
}

/** The nodes that draw: other people's before the team's, then the one whose turn it is. */
function painters(d: Passer, nodes: readonly Entry[], { team }: Pick<Asking, 'team'>): Picked[] {
  const turn = turnsOf(d.router.trips as Timed[]);
  return nodes.flatMap((e) => (e.manifest?.models ?? []).filter(drawsFor).slice(0, 1).map((m) => ({ e, model: m.id })))
    .sort((x, y) => Number(team.includes(x.e.address)) - Number(team.includes(y.e.address)) || turn(x.e.address) - turn(y.e.address));
}
/** The computer a picture would be asked of now, or null. The page offers to draw only when there is one. */
export function whoDraws(d: Passer, o: Pick<Asking, 'team' | 'nowMs' | 'coolingUntil'>): Listener | null {
  const [p] = painters(d, d.registry.usable().filter((e) => answers(e, o)), o);
  return p ? { address: p.e.address, model: p.model, name: p.e.manifest?.name || `${p.e.address.slice(0, 4)}\u2026`, outside: !o.team.includes(p.e.address) } : null;
}

const answers = (e: Entry, o: { nowMs: number; coolingUntil: (a: string) => number; only?: string; not?: readonly string[] }) => !!e.wire && !e.unansweredAt && e.upstream !== 'down' && o.coolingUntil(e.address) <= o.nowMs && (!o.only || e.address === o.only) && !o.not?.includes(e.address);

type Picked = { e: Entry; model: string };
type Timed = { provider: string; ttftMs?: number; kind?: string };
/** The nodes for a question with a file in it: a model that has room for all of it first, other people's before the
 * team's, then the one whose turn it is. Few models read a photo, so a node that has two of them is named with both. */
function forFile(d: Passer, nodes: readonly Entry[], model: string | null, bytes: number, { team, blind, small, sound = false }: Asking): Picked[] {
  const turn = turnsOf(d.router.trips as Timed[]), tight = (m: Offer) => Number(!hasRoom(m, bytes)), photo = bytes === PHOTO_BYTES;
  const picks = nodes.flatMap((e) => (e.manifest?.models ?? [])
    .filter((x) => (model === null ? !unfiltered(x.id) : x.id === model) && fits(x, team.includes(e.address), bytes, sound) && !(small && isLarge(x)) && !(photo && blind?.(e.address, x.id)))
    .sort((x, y) => tight(x) - tight(y) || Number(x.price.output) - Number(y.price.output)).slice(0, photo ? 2 : 1)
    .map((m) => ({ e, model: m.id, tight: tight(m) })));
  return picks.sort((x, y) => x.tight - y.tight || Number(team.includes(x.e.address)) - Number(team.includes(y.e.address)) || turn(x.e.address) - turn(y.e.address));
}

/** Three nodes are named. When the first three cannot use tools and a later one can, it takes the third place, so an agent
 * finds it on every list, and does not have to say that it is one. */
export function oneForTools<T>(picks: readonly T[], can: (p: T) => boolean): readonly T[] {
  const i = picks.findIndex(can);
  return i > 2 ? [...picks.slice(0, 2), picks[i], ...picks.slice(2).filter((_, j) => j !== i - 2)] : picks;
}

/** The key a node is sealed to, asked of it right now: null for one that does not answer. `from`: what its carrier says of
 * where it dialed in from (lib/place). */
async function keyOf({ e, model: m }: Picked, t: Tools, team: readonly string[]): Promise<{ to: SealTo; from?: string } | null> {
  try {
    const r = await t.fetchNode(at(e, '/v1/wire'), { timeoutMs: 4_000 });
    const w = (await r.json()) as { key?: unknown; sig?: unknown; mlkem?: unknown; mlkemSig?: unknown };
    if (!r.ok || typeof w.key !== 'string' || typeof w.sig !== 'string') return null;
    return { from: markIn(r.headers.get(FROM_HEADER)), to: { address: e.address, name: e.manifest?.name || `${e.address.slice(0, 4)}\u2026`, model: m, outside: !team.includes(e.address), context: e.manifest?.models.find((x) => x.id === m)?.context || null, ...(e.noTools?.includes(m) ? { tools: false as const } : {}), key: w.key, sig: w.sig, ...(typeof w.mlkem === 'string' && typeof w.mlkemSig === 'string' ? { mlkem: w.mlkem, mlkemSig: w.mlkemSig } : {}), node: hex(e.account.nodeKey.toBytes()) } };
  } catch {
    return null;
  }
}
/** The key of one node somebody's own channel pays, whatever this site itself would pay for the model. */
export const keyOfNode = async (e: Entry, model: string, fetchNode: Tools['fetchNode'], team: readonly string[]): Promise<SealTo | null> => (e.wire ? (await keyOf({ e, model }, { fetchNode } as Tools, team))?.to ?? null : null);
async function keysOf(picks: readonly Picked[], t: Tools, team: readonly string[], most = 3): Promise<SealTo[]> {
  const asked = await Promise.all(oneForTools(picks, ({ e, model: m }) => !e.noTools?.includes(m)).slice(0, most + 1).map((p) => keyOf(p, t, team)));
  return asked.flatMap((x) => (x ? [x.to] : [])).slice(0, most);
}

/** The fields of a sealed question, or null for anything else. The box has one of three sizes, and nothing longer is
 * carried. */
export function readSealed(v: unknown): Sealed | null {
  const s = v as Partial<Sealed> | null;
  const ok = !!s && typeof s.to === 'string' && typeof s.model === 'string' && typeof s.epk === 'string' && typeof s.box === 'string'
    && /^[A-Za-z0-9+/]{43}=$/.test(s.epk) && sizeOf(s.box) !== null && /^[A-Za-z0-9+/]+=*$/.test(s.box)
    && (s.kem === undefined || (typeof s.kem === 'string' && /^[A-Za-z0-9+/]{1451}=$/.test(s.kem)));
  return ok ? { to: s.to!, model: s.model!, epk: s.epk!, box: s.box!, ...(s.kem ? { kem: s.kem } : {}) } : null;
}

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

/** Sends one sealed question to its node, hands the boxes of the answer on as they arrive, and pays for it. A visitor who
 * leaves halfway changes nothing: the node did the work, so the answer is read to its end and paid. `refused` is a node
 * that answered with a refusal, which says nothing about the node, since only it saw what was in the box. `over` is an
 * answer longer than the page ever asks for, or a photo that was a book: somebody sealed a request of their own, and the caller stops taking theirs.
 * `long` is a recording that was written down and paid as more than one can hold.
 * `more`: there is another node to seal it to, so one that is slow to begin on a typed question is not waited for as long. */
export async function passOn(d: Passer, t: Tools, s: Sealed, say: (e: LiveEvent) => void, o: { team: readonly string[]; silentMs?: number; from?: 'browser' | 'terminal'; purse?: Purse; more?: boolean; /** Its model server turned the question away. */ turnedAway?: (address: string, model: string) => void }): Promise<'answered' | 'long' | 'missed' | 'refused' | 'over'> {
  const e = d.registry.entries.get(s.to), offer = e?.manifest?.models.find((m) => m.id === s.model), size = sizeOf(s.box) ?? QUESTION_BYTES, photo = size === PHOTO_BYTES, spoken = photo && listens(s.model), drawn = draws(s.model);
  if (!e || !offer || !e.wire || !(drawn ? size === QUESTION_BYTES && drawsFor(offer) : fits(offer, o.team.includes(s.to), size))) return say({ t: 'error', error: 'That node is not on the list any more. Ask again.' }), 'refused';
  // What is inside cannot be checked, so what it can cost is worked out from the longest answer the node gives anyone, and
  // two bytes to a token. That holds for a box with a photo too: somebody can seal half a megabyte of words in one.
  const longest = t.costOf(offer.price, size / 2, offer.maxOutput ?? PRESS_OUT), cap = capFor(e.address, o.team, s.model), most = longest < cap ? longest : cap;
  const outside = !o.team.includes(e.address), name = e.manifest?.name || e.address.slice(0, 6);
  return d.router.inLane(e.address, async (door = e.address) => {
    const t0 = Date.now();
    let started = false, went = false;
    const failed = (error: string) => say({ t: 'error', error, ...(went ? { went: true as const } : {}) });
    const missed = (why: string): 'missed' => {
      d.router.stats.fail(e.address);
      d.registry.noteRequest(e.address, false);
      t.log(`${name} did not answer a sealed question (${why})`);
      failed(started ? 'The answer broke off.' : `${name} did not answer.`);
      return 'missed';
    };
    const purse = o.purse ?? { spent: () => d.channels.todaySpent(), cap: DAY_CAP, over: 'The demo has spent its $0.50 for today. Run your own router with npx -y orrery-node router.', paid: () => undefined };
    if (purse.spent() + most > purse.cap) return say({ t: 'error', error: purse.over }), 'refused';
    let ch: Channel;
    try { ch = await d.channels.ensure(door, most); } catch (err) { return missed((err as Error).message.split('\n')[0].slice(0, 120)); }
    const paying = () => ({ 'content-type': 'application/json', 'x-orrery-channel': ch.channel, ...(ch.voucher ? { 'x-orrery-voucher': ch.voucher } : {}) });
    const hand = (voucher: string) => void t.fetchNode(at(e, '/orrery/voucher'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel: ch.channel, voucher }), timeoutMs: 5_000 }).then((r) => r.body?.cancel(), () => undefined);
    const wireNow = () => (d.registry.entries.get(e.address)?.wire ?? e.wire)!;
    const work = at(e, drawn ? '/v1/images/generations' : '/v1/chat/completions');
    /** What the node says is not signed for yet, in its own words, asked with a sealed request that carries no question. */
    const unpaid = async (again = true): Promise<Unpaid[]> => {
      const at0 = await t.fetchNode(`${at(e, '/orrery/channel')}?address=${ch.channel}`, { timeoutMs: 5_000 });
      const { owed } = (await at0.json()) as { owed?: string };
      if (!at0.ok || owed === undefined) throw new Error(`status ${at0.status}`);
      if (BigInt(owed) <= ch.cumulative) return [];
      const r = await t.fetchNode(work, { method: 'POST', headers: paying(), timeoutMs: 10_000, body: t.sealRequest(wireNow(), t.padRequest(new TextEncoder().encode(JSON.stringify(drawn ? { model: s.model, prompt: '', n: 1 } : { model: s.model, stream: true, max_tokens: 1, messages: [] }))), 'wire').body });
      const j = (await r.json().catch(() => null)) as { error?: { code?: string; unpaid?: (Omit<Usage, 'cost'> & { cost: string; owedAfter: string })[] } } | null;
      // The node started again with a new key since the list was read: read the key and ask once more.
      if (j?.error?.code === 'wire_key' && again) return d.registry.refreshWire(e.address).then(() => unpaid(false));
      return r.status === 402 && j?.error?.code === 'payment_required' ? (j.error.unpaid ?? []).map((u) => ({ ...u, cost: BigInt(u.cost), owedAfter: BigInt(u.owedAfter) })) : [];
    };
    /** An earlier answer's bill, read only now: what was written down for that answer without it is filled in. */
    const late = (u: Usage) => {
      const trip = d.router.trips.findLast((x) => x.provider === e.address && x.model === u.model && !x.outputTokens);
      if (trip) Object.assign(trip, { inputTokens: u.inputTokens, outputTokens: u.outputTokens, cost: usd(u.cost), billed: usd(u.cost) });
    };
    /** Signs for what is owed: at the node's listed prices, no more than is still open, and never past the cap. With
     * `earlier`, before a question goes out, all of it is for answers before it; after one, the last bill is its own. */
    const settle = async (earlier = false): Promise<Usage | null> => {
      let last: Usage | null = null;
      const open = await unpaid();
      for (const [i, u] of open.entries()) {
        const listed = t.costOf(d.registry.entries.get(e.address)?.manifest?.models.find((m) => m.id === u.model)?.price ?? offer.price, u.inputTokens, u.outputTokens);
        const cost = [u.cost, listed, most, u.owedAfter - ch.cumulative].reduce((a, b) => (b < a ? b : a));
        if (cost <= 0n) continue;
        const bill = { requestId: u.requestId, model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, cost };
        hand(d.channels.settle(door, bill));
        if (earlier || i < open.length - 1) late(bill);
        last = bill;
      }
      return last;
    };
    // The answer comes back in evenly timed frames of one size, so its rhythm does not spell out its words here either.
    // A file, or a talk that has gone on for a while, takes a computer at home a while to read. What is in the box cannot be
    // counted, so the wait goes by its size, and whoever asked is told now and then.
    const there = () => (say({ t: 'reading' }), t.fetchNode(at(e, '/health'), { timeoutMs: 5_000 }).then((h) => (void h.body?.cancel().catch(() => undefined), h.ok)));
    const post = () => {
      went = true;
      const init = { method: 'POST', headers: { ...paying(), 'x-orrery-frame-ms': '100' }, body: JSON.stringify({ wire: 1, epk: s.epk, ...(s.kem ? { kem: s.kem } : {}), box: s.box }) };
      return t.whileItReads((signal) => t.fetchNode(work, { ...init, signal }), { there, mostMs: drawn ? DRAW_MS : spoken ? WRITE_MS : o.more && !isFile(s) ? TAKE_MS : t.firstWordMs(photo ? PHOTO_IN : Math.ceil(size / 3.5)) });
    };
    let need = 0n, asked = false;
    const codeOf = async (r: Response): Promise<string> => {
      if (r.ok && r.body) return '';
      const error = ((await r.json().catch(() => null)) as { error?: { code?: unknown; need?: unknown } } | null)?.error, code = error?.code;
      need = typeof error?.need === 'string' && /^\d{1,15}$/.test(error.need) ? BigInt(error.need) : 0n;
      return typeof code === 'string' && /^[a-z_]{1,40}$/.test(code) ? code : `status ${r.status}`;
    };
    try {
      let r = await post(), code = await codeOf(r);
      for (let go = 0; go < 2 && code; go++) {
        if (code === 'payment_required') {
          if (!(await settle(true))) break;
        } else if (code === 'unknown_channel' || code === 'channel_closing') {
          d.channels.forget(door);
          ch = await d.channels.ensure(door, most);
        } else if (code === 'channel_exhausted' && spoken && !asked && need <= cap * 3n) {
          // It counts a recording as more than this site does, and wants to see that much behind it before it starts. Nobody
          // else gets the recording, so there is no other node to go to.
          asked = true;
          ch = await d.channels.ensure(door, need || cap * 3n);
        } else break;
        r = await post();
        code = await codeOf(r);
      }
      if (code) {
        t.log(`${name} turned a sealed question away (${code})`);
        if (code === 'tools_not_supported') e.noTools = [...new Set([...(e.noTools ?? []), s.model])];
        if (code === 'picture_refused') return failed(`${name} does not draw that. It turns down sexual pictures, real people, papers made to look real, and cruelty.`), 'refused';
        if (!drawn && (code === 'upstream_error' || code === 'context_length_exceeded')) o.turnedAway?.(e.address, s.model);
        return failed(code === 'tools_not_supported' ? `${s.model} cannot use tools on ${name}.` : code === 'busy' ? `${name} is too busy for ${s.model} right now.` : `${name} did not ${drawn ? 'draw it' : `take the ${spoken ? 'recording' : photo ? 'photo' : 'question'}`}.`), 'refused';
      }
      say({ t: 'node', name, address: e.address, outside, sealed: 'browser', ms: Date.now() - t0 });
      let ttftMs = 0, whole = false;
      for await (const f of frames(r.body!, o.silentMs ?? SILENT_MS)) {
        if (f.data === '[DONE]') { whole = true; continue; }
        if (!/^[A-Za-z0-9+/]+=*$/.test(f.data)) return missed('it answered in the clear');
        ttftMs ||= Date.now() - t0;
        started = true;
        if (f.event !== 'orrery') say({ t: 'box', d: f.data });
      }
      if (!whole) return missed('the stream ended early');
      // The answer is whole and shown. When the bill cannot be read now, it is signed for before the next question.
      const bill = await settle().catch(() => settle()).catch((err: Error) => (t.log(`${name} could not say what it is owed (${err.message.split('\n')[0].slice(0, 80)}); signed for before its next answer`), undefined));
      const cost = bill?.cost ?? 0n, totalMs = Date.now() - t0;
      purse.paid(cost);
      d.router.stats.ok(e.address, ttftMs);
      d.registry.noteRequest(e.address, true);
      d.router.trips.push({ at: Date.now(), model: s.model, route: 'auto', provider: e.address, providerName: name, inputTokens: bill?.inputTokens ?? 0, outputTokens: bill?.outputTokens ?? 0, cost: usd(cost), billed: usd(bill?.cost ?? 0n), ttftMs, totalMs, sealed: false, wire: true, off: 0, ...(drawn ? { kind: 'image' } : {}) });
      t.log(`sealed in a ${o.from ?? 'browser'}: ${s.model} \u2192 ${name}  ${bill?.inputTokens ?? 0}+${bill?.outputTokens ?? 0} tok  $${usd(cost)}  first word ${ttftMs} ms`);
      const now = d.registry.entries.get(e.address) ? { address: ch.channel, deposit: usd(ch.deposit), signed: usd(ch.cumulative) } : null;
      say({ t: 'paid', model: s.model, provider: { address: e.address, name }, outside, inputTokens: bill?.inputTokens ?? 0, outputTokens: bill?.outputTokens ?? 0, cost: bill === undefined ? null : usd(cost), ttftMs, totalMs, sealed: 'browser', holderOff: 0, channel: now, spentToday: usd(d.channels.todaySpent()), card: null });
      const wrote = bill?.outputTokens ?? 0, read = bill?.inputTokens ?? 0;
      if (wrote > (spoken ? SOUND_OUT : photo ? PHOTO_OUT : PRESS_OUT) + 50 || (photo && !spoken && read > PHOTO_IN)) return 'over';
      // A node from before 1.24.0 counts a recording as text, so this may be nobody's doing. It is still as much as many of them.
      return spoken && read > SOUND_IN ? 'long' : 'answered';
    } catch (err) {
      return missed((err as Error).name === 'AbortError' || (err as Error).name === 'TimeoutError' ? 'nothing in time' : (err as Error).message.split('\n')[0].slice(0, 120));
    }
  });
}
