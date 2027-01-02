// POST /api/try — one question, answered by a provider on Solana mainnet and paid per answer by the site's router.
//   {"live": true} answers as it happens instead, one JSON object a line (lib/live): the node, the words, what was paid.
//   One press on the page leaves the model out: the question goes to a node other people run, when one is up.
//   {"to": model or null} lists the nodes a browser can seal a question to, each with its signed key, and {"sealed": ...}
//   carries a question sealed that way (lib/passon). The site cannot open it, and pays for the answer. The pages use this.
//   `orrery ask --paid-by` asks the same way from a terminal. With a "pass" beside it, it is one of a holder's questions
//   for the day (lib/holderday): paid from the holders' purse, and not one of the five.
//   `bytes` beside it says how long the question is when it has a file in it: up to 16 KB, for a terminal, a program or an
//   agent. The list says the longest question this site carries and the longest answer it pays for.
//   A program whose free questions are used up is told a price instead (402, x402), and asks on by paying it (lib/paiddesk).
//   With a "pass" that says it was paid for in advance (/api/key), a question goes to the same desk, and is not one of the five.
//   A picture takes several of them: the others come as `and`, and `to: null, draw, paid` says how many.
//   An app on another website asks that way too (public/app.js), and only that way.
//   `draw` lists the computers that draw: what is to be drawn goes in the box of a typed question
//   `sound` beside the longest `bytes` lists the computers that listen: a question said out loud, to be written down
//   (lib/hear). That is no question yet, so it is not one of the five; it has a count of its own.
//   {"to": model, "node": address} lists that node alone, or nothing: a follow-up goes to the computer that heard the rest.
//   {"to": model, "not": [addresses]} lists the others: the same question goes to a computer that has not answered it.
//   `set` beside a sealed question is a word the page made up for one question to several models: they count as two (lib/sets).
//   Of the day's dollars programs get a part between them, so a page always has the rest (lib/free). A 429 says in its
//   Retry-After how many seconds to wait.
// GET  /api/try — whether the demo router is up, how many providers it sees, what it has spent today, and the limits it
//   keeps to. A page asks this when it opens, and the model that answers next is made ready then (lib/wake).
import { askableModels, offered, theirModels } from '@/lib/askable';
import { parsed, readUpTo } from '@/lib/body';
import { DEMO_MODELS, DEMO_PORT, demo, demoWalletKey, sweepIfDue, warm, type Demo } from '@/lib/demo';
import { countedAs, UsedAnswers } from '@/lib/appdoor';
import { fromElsewhere, maySend, notFromThere, readable } from '@/lib/elsewhere';
import { ASKS, Largest, limitsAt, nextDay, OnPages, Pictures, PICTURES_EACH, Programs, Spoken, SPOKEN_CAP, SPOKEN_EACH, waitSeconds } from '@/lib/free';
import { holders } from '@/lib/holderpool';
import { TEAM_NODES } from '@/lib/genesis-rows';
import { ORRERY_FACTS } from '@/lib/facts';
import { eachLine, wordsIn, type LiveEvent } from '@/lib/live';
import { BOX_HEADER, inTheBox } from '@/lib/onpage';
import { goingBy, Wall } from '@/lib/gallery';
import { newcomerHeaders, pickOutside, PRESS_OUT, pressHeaders, thinksLong, waitsOf } from '@/lib/newcomers';
import { signCard } from '@/lib/card';
import { capFor, DAY_CAP, draws, dueFor, isFile, isLarge, isPicture, listens, LONGEST, OURS_CAP_UNITS, passOn, readSealed, sealable, whoDraws, whoListens, writers, type Passer, type Tools } from '@/lib/passon';
import { WRITES_WELL } from '@/lib/translated';
import { charsOf, PHOTO_BYTES, QUESTION_BYTES } from '@/lib/sealbox';
import { askNewcomerFirst, cappedHeaders, pickNewcomer } from '@/lib/newcomers';
import { MOST, Sets } from '@/lib/sets';
import { forgetting, letGo } from '@/lib/forget';
import { shortestLine, Turns, type Away } from '@/lib/turns';
import { visitorOf } from '@/lib/visitor';
import { drawnWithKeys, forSale, handOver, inAdvance, paidDesk, paymentIn, priceFor } from '@/lib/paiddesk';
import { SITE_URL } from '@/brand';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PER_IP = ASKS.questions;
const WINDOW_MS = ASKS.minutes * 60_000;
const PER_DAY = 2000;
const DAY_MS = 86_400_000;
/** As long as a request can be: the box for a photo, the second key and a holder's pass around it. */
const MOST_BODY = charsOf(PHOTO_BYTES) + 16_384;
const MAX_PROMPT = 400;

const hits = new Map<string, number[]>();
let day = { key: '', n: 0 };
let queue: Promise<unknown> = Promise.resolve();

const usd = (units: bigint) => `${units / 1_000_000n}.${(units % 1_000_000n).toString().padStart(6, '0')}`;
const json = (status: number, body: unknown, more: Record<string, string> = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...more } });
/** Turned away for now, and how many seconds "now" is, for a program that waits and asks again. */
const later = (error: string, seconds: number) => json(429, { error }, { 'retry-after': String(seconds) });
const tillTomorrow = () => Math.ceil((nextDay(Date.now()) - Date.now()) / 1000);
/** What programs have used up of today. */
const programs = new Programs(), largest = new Largest(), onPages = new OnPages(), spoken = new Spoken(), pictures = new Pictures();
/** Whether a model is one whose answers cost more than a press, at what this node asks, or the site's own when none is
 * named. What somebody else asks for a model of the same name changes nothing about ours. */
const large = (d: Demo | null, model: string, address?: string) => !!d && (address ? [address] : TEAM_NODES).some((a) => d.registry.entries.get(a)?.manifest?.models.some((m) => m.id === model && isLarge(m)));

/** Whether the day still has room for one more, whoever asks. */
function full(): string | null {
  const today = new Date().toISOString().slice(0, 10);
  if (day.key !== today) day = { key: today, n: 0 };
  return day.n >= PER_DAY ? 'The demo has answered its share for today. Run your own router with npx -y orrery-node router.' : null;
}

function allow(ip: string, cost = 1): string | null {
  const now = Date.now(), over = full();
  if (over) return over;
  const mine = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (mine.length >= PER_IP) return 'Five questions per ten minutes from one address. Your own router has no such limit.';
  if (mine.length + cost > PER_IP) return 'Several at once count as two questions, and this address has one left for now. Ask one model, or wait ten minutes.';
  for (let i = 0; i < cost; i++) mine.push(now);
  hits.set(ip, mine);
  day.n += cost > 1 ? MOST : 1;
  return null;
}

/** A question that `allow` counted and nobody was asked. */
const uncount = (ip: string) => { hits.get(ip)?.pop(); day.n = Math.max(0, day.n - 1); };

/** When each address last had something written down that it said. That is no question yet, so it is not one of the five. */
const said = new Map<string, number[]>();
function allowSaid(ip: string): string | null {
  const over = full(), mine = (said.get(ip) ?? []).filter((t) => Date.now() - t < WINDOW_MS);
  if (over) return over;
  if (spoken.of(ip) >= SPOKEN_EACH) return 'This address has had its part of today\u2019s writing down. It starts again at 00:00 UTC. You can still type.';
  if (mine.length >= ASKS.said) return 'That is as often as this site writes down what somebody says. Type it, or try again in ten minutes.';
  said.set(ip, [...mine, Date.now()]);
  day.n += 1;
  return null;
}
const unsaid = (ip: string) => { said.get(ip)?.pop(); day.n = Math.max(0, day.n - 1); };

/** How long whoever `allow` turned away has to wait. */
const waitOf = (ip: string, times = hits): number => (day.n >= PER_DAY ? tillTomorrow() : waitSeconds(times.get(ip) ?? [], Date.now()));

/** One question to several models at once. */
const sets = new Sets();

/** Sealed questions that brought no answer, by address. One of those is not one of the five, and ten of them are enough. */
const misses = new Map<string, number[]>();
/** Addresses that sealed a request of their own making, asking for more than the page does. They wait a day. */
const past = new Map<string, number>();

const toolsFor = async (): Promise<Tools> => {
  const [seal, pricing, proxy, reading] = await Promise.all([import('orrery-node/dist/seal.js'), import('orrery-node/dist/pricing.js'), import('orrery-node/dist/proxy.js'), import('orrery-node/dist/reading.js')]);
  return {
    sealRequest: (key, text, tag) => seal.sealRequest(Buffer.from(key), Buffer.from(text), tag),
    padRequest: (text) => seal.padRequest(Buffer.from(text)),
    costOf: pricing.costOf as unknown as Tools['costOf'],
    fetchNode: proxy.fetchNode as unknown as Tools['fetchNode'],
    firstWordMs: (tokens) => reading.firstWordMs(tokens),
    whileItReads: reading.whileItReads,
    log: (l) => console.log(`[demo] ${l}`),
  };
};

/** The list below, kept ten seconds, so pressing again and again asks the nodes for their keys once. */
const listed = new Map<string, { at: number; nodes: ReturnType<typeof sealable> }>();

/** The nodes a question can be sealed to right now, the first one to try first. */
async function sealTargets(model: string | null, only: string | null, bytes: number, answered: unknown, small: boolean, sound: boolean, draw = false): Promise<Response> {
  const d = await demo();
  if (!d) return json(503, { error: 'The demo router is offline right now. Your own router works: npx -y orrery-node router.' });
  sweepIfDue();
  const now = Date.now(), known = askableModels(d, now);
  if (only !== null && !d.registry.usable().find((n) => n.address === only)?.manifest?.models.some((m) => m.id === model)) return json(200, { nodes: [], longest: LONGEST });
  if (only === null && model !== null && !known.includes(model)) return json(400, { error: 'Nobody serves that model right now. Pick another one.' });
  const file = bytes > QUESTION_BYTES, takesIt = (long: boolean) => offered(d, long).some((n) => n.manifest?.models.some((m) => m.id === model));
  if (only === null && model !== null && file && takesIt(false) && !takesIt(true)) return json(400, { error: 'Nobody who serves that model takes a question this long right now. Pick another one.' });
  // Only addresses that are listed count, so what a request names cannot grow the list kept here.
  const not = Array.isArray(answered) ? d.registry.usable().map((n) => n.address).filter((a) => answered.includes(a)).sort() : [];
  const photo = bytes === PHOTO_BYTES, key = [only, model, photo ? (sound ? 'sound' : 'photo') : file ? 'file' : '', small ? 'small' : '', draw ? 'draw' : '', ...not].join(' ');
  for (const [k, v] of listed) if (now - v.at > 10_000) listed.delete(k);
  let l = listed.get(key);
  if (!l) listed.set(key, (l = { at: now, nodes: sealable({ ...d, registry: { usable: () => offered(d, file && !photo) } } as unknown as Passer, await toolsFor(), model, { team: TEAM_NODES, models: DEMO_MODELS, nowMs: now, coolingUntil: only || draw ? cooling(d) : notThereYet(d, model), ...(only ? { only } : {}), not, ...(file ? { bytes: photo ? PHOTO_BYTES : LONGEST.question } : {}), blind: (a, m) => (sound ? d.notNow.deaf(a, m) : d.notNow.blind(a, m)), sound, small, draw }) }));
  // A named computer that did not give its key was busy for a moment as often as it is gone, and nobody else can take its place.
  if (only !== null && !(await l.nodes).length) l.at = Date.now() - 7_000;
  return json(200, { nodes: shortestLine(await l.nodes, (a) => turns.ahead(a)), longest: LONGEST, ...(draw ? { draws: true } : {}) });
}

/** One computer of each owner, for a paper that is cut up between them (lib/translated). */
async function eachOwner(): Promise<Response> {
  const d = await demo();
  if (!d) return json(503, { error: 'The demo router is offline right now. Your own router works: npx -y orrery-node router.' });
  sweepIfDue();
  const now = Date.now(), key = 'one of each';
  let l = listed.get(key);
  if (!l || now - l.at > 10_000) listed.set(key, (l = { at: now, nodes: writers({ ...d, registry: { usable: () => offered(d, true) } } as unknown as Passer, await toolsFor(), { team: TEAM_NODES, nowMs: now, coolingUntil: notThereYet(d, null), first: WRITES_WELL }) }));
  return json(200, { nodes: await l.nodes });
}

/** Questions with a file in them that are out right now. A computer at home may read one for minutes, so two at once leave
 * room for everybody who typed theirs. */
let files = 0;
const FILES_AT_ONCE = 2;
/** Recordings that are being written down right now. One takes a few seconds. */
/** Whose recordings are being written down. Somebody who stopped one and began again has two of them. */
const tapes: string[] = [];
const TAPES_AT_ONCE = 4;
/** The fingerprints of the last pictures that came through, for the page that had them drawn (lib/gallery). */
const wall = new Wall();
/** Pictures that are being drawn right now. */
let drawing = 0;
const PICTURES_AT_ONCE = 3;
/** One picture of this address's for today, or why not. */
const allowDrawn = (ip: string): string | null => full() ?? (pictures.take(ip) ? null : `${PICTURES_EACH} pictures a day for one address, and this one has had them. It starts again at 00:00 UTC. Your own router draws whenever you like: npx -y orrery-node router.`);

/** Carries one sealed question to its node and the boxes of its answer back. */
async function sealed(req: Request, given: unknown, pass: unknown, more: unknown, set: unknown, visitor: string = visitorOf(req.headers), and?: unknown): Promise<Response> {
  const s = readSealed(given);
  if (!s) return json(400, { error: 'That is not a sealed question.' });
  if (inAdvance(pass)) {
    const at = paidDesk();
    return (at && await handOver(at, given, { payment: null, visitor, at: ASKED_AT, pass, and, more: more === true })) ?? json(503, { error: 'Keys are not taken here right now. None of its answers was used.' });
  }
  // Nobody pays for a picture here, so the paid desk has none to hand over.
  const drawn = draws(s.model), desk = page(req) || drawn ? null : paidDesk(), payment = desk && paymentIn(req.headers), who = { visitor: visitorOf(req.headers), at: ASKED_AT };
  if (desk && payment) return (await handOver(desk, given, { ...who, payment })) ?? json(503, { error: 'Payments are not taken here right now. Nothing was charged.' });
  // A program has a router of its own for pictures, which any OpenAI library hands them to.
  const voice = isPicture(s) && listens(s.model);
  if (isPicture(s) && !page(req)) return json(400, { error: voice ? 'Recordings are written down on orrerynode.com/try. A program sends them through its own router: npx -y orrery-node router.' : 'Photos are read on orrerynode.com/try. A program sends them through its own router: npx -y orrery-node router.' });
  // Nothing on a box or with a pass records anything, so whoever sends that made it up.
  const box = req.headers.has(BOX_HEADER);
  if (voice && (box || pass !== undefined)) return json(400, { error: 'Recordings are written down on orrerynode.com/try.' });
  if (drawn && (box || pass !== undefined)) return json(400, { error: 'Pictures are drawn on orrerynode.com/draw, and with npx -y orrery-node draw.' });
  if (drawn && drawing >= PICTURES_AT_ONCE) return json(503, { error: 'Other people\u2019s pictures are being drawn right now. Try again in half a minute.' });
  const file = isFile(s) && !voice;
  if (voice && tapes.filter((x) => x === who.visitor).length >= 2) return json(503, { error: 'What you said before is still being written down. Try again in a few seconds, or type it.' });
  if (voice && tapes.length >= TAPES_AT_ONCE) return json(503, { error: 'Other people are speaking right now. Try again in a few seconds, or type it.' });
  if (file && files >= FILES_AT_ONCE) return json(503, { error: 'Other people\u2019s files are being read right now. Try again in a minute.' });
  // A question from a box on another website. The list it was given has none of the largest models on it.
  if (box && large(await demo().catch(() => null), s.model, s.to)) return json(400, { error: 'That model answers on orrerynode.com/try.' });
  // What goes wrong with somebody's recordings is held against their recordings, and they can still type.
  const ip = who.visitor, held = voice ? `${ip} said` : drawn ? `${ip} drew` : ip, cost = pass !== undefined || voice || drawn ? 0 : page(req) && !box ? sets.cost(ip, set, s.model) : 1, missed = (misses.get(held) ?? []).filter((t) => Date.now() - t < WINDOW_MS);
  const barred = (past.get(held) ?? 0) + DAY_MS - Date.now(), refused = barred > 0 ? voice ? 'This address asked for more than the page does. You can still type.' : 'This address asked for more than the page does. Your own router has no such limit.'
    : missed.length >= 2 * PER_IP ? voice ? 'Too many recordings from one address went unanswered. Try again in ten minutes, or type it.' : 'Too many questions from one address went unanswered. Try again in ten minutes.' : voice ? allowSaid(ip) : drawn ? allowDrawn(ip) : !cost ? null : allow(ip, cost);
  if (refused) return (desk && await handOver(desk, given, { ...who, payment: null, first: refused.split('. ')[0] + '.' })) ?? later(box ? inTheBox(refused) : refused, barred > 0 ? Math.ceil(barred / 1000) : missed.length >= 2 * PER_IP ? waitSeconds(missed, Date.now()) : drawn ? tillTomorrow() : waitOf(ip, voice ? said : hits));
  const together = pass === undefined && !voice && !drawn && cost !== 1;
  if (together) sets.take(ip, set, s.model);
  if (file) files += 1;
  if (voice) tapes.push(ip);
  if (drawn) drawing += 1;
  const leave = () => { if (file) files -= 1; if (voice) tapes.splice(tapes.indexOf(ip), 1); if (drawn) drawing -= 1; };
  const back = (status: number, error: string) => {
    leave();
    return json(status, { error });
  };
  const d = await demo().catch(() => null), tools = d && await toolsFor().catch(() => null);
  if (!d || !tools) return back(503, 'The demo router is offline right now. Your own router works: npx -y orrery-node router.');
  const club = holders(demoWalletKey());
  if (pass !== undefined) {
    const took = club?.take(pass) ?? 'not today\u2019s';
    if (took !== 'taken') return back(409, took === 'used' ? 'That pass was used already.' : 'That pass is not one of today\u2019s.');
  }
  const everybody = { spent: () => d.channels.todaySpent() - (club?.spent() ?? 0n), cap: DAY_CAP, over: 'The demo has spent its $0.50 for today. Run your own router with npx -y orrery-node router.', paid: () => undefined }, all = box ? onPages.purse(programs.purse(everybody)) : drawn ? pictures.purse(everybody) : voice ? spoken.purse(everybody, ip) : page(req) ? everybody : programs.purse(everybody), purse = !drawn && large(d, s.model, s.to) ? largest.purse(all) : all;
  if ((!page(req) || box) && pass === undefined && purse.spent() + capFor(s.to, TEAM_NODES) > purse.cap) {
    const price = desk && await handOver(desk, given, { ...who, payment: null, first: 'This site has paid for its share of today.' });
    uncount(ip);
    leave();
    return price ?? later(purse.over, tillTomorrow());
  }
  const left = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    async start(out) {
      const utf8 = new TextEncoder(), say = (e: LiveEvent) => { try { out.enqueue(utf8.encode(`${JSON.stringify(e)}\n`)); } catch { /* the visitor has gone; a node that was asked is still paid */ } };
      const place = await turns.take(s.to, { atOnce: d.router.atOnce?.(s.to), left: left.signal, tick: () => say({ t: 'reading' }), ...(more === true || voice ? { mostMs: IN_LINE_MS } : {}) });
      let how: Away | Awaited<ReturnType<typeof passOn>> = typeof place === 'string' ? place : 'missed';
      try {
        if (how !== 'left' && typeof place === 'string') say({ t: 'error', error: how === 'busy' ? `${nameOf(d, s.to, '')} has other questions to answer first.` : `${nameOf(d, s.to, '')} did not answer.` });
        const by = drawn ? goingBy(say) : null;
        if (typeof place !== 'string') how = await passOn(d as unknown as Passer, tools, s, by?.say ?? say, { team: TEAM_NODES, turnedAway: (address, m) => d.notNow.turnedAway(address, m, file, isPicture(s) && !voice, voice), from: page(req) ? 'browser' : 'terminal', more: more === true, purse: pass === undefined ? purse : club!.purse() });
        if (by && how === 'answered') { const mark = await by.mark(); if (mark) wall.hang(mark); }
        // It cost as much as ten, so it is counted as ten.
        if (how === 'long') { said.set(ip, Array.from({ length: ASKS.said }, () => Date.now())); how = 'answered'; }
        const again = together ? sets.done(ip, set, s.model, how === 'answered' || how === 'over') : 1;
        // "Ask another computer" stands under the answer now, and that one may have put its model away.
        if (how === 'answered' && !together && page(req)) ready(d, due(d, null, [s.to]));
        if (how === 'over') past.set(held, Date.now());
        else if (how !== 'answered') {
          if (voice) unsaid(ip);
          else if (drawn) pictures.back(ip);
          else if (pass === undefined) for (let i = 0; i < again; i++) hits.get(ip)?.pop();
          else club?.back(pass);
          // Waiting behind others in vain is no fault of whoever asked.
          if (typeof place !== 'string' || how === 'left') misses.set(held, [...missed, Date.now()]);
        }
      } finally {
        if (typeof place !== 'string') place(how === 'missed');
        leave();
        try { out.close(); } catch { /* the visitor has gone */ }
      }
    },
    // Whoever leaves while still in line is not asked for at all.
    cancel() {
      left.abort();
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
}

/** A page has nothing to pay with, so only a program is told a price. */
const page = (req: Request) => /mozilla/i.test(req.headers.get('user-agent') ?? '');
const ASKED_AT = new URL('/api/try', SITE_URL).href;

/** The nodes that answer now, with the models they answer with: one whose server turned the site's own question away is
 * left out until it has answered one (lib/notnow). */
const cooling = (d: Demo) => (a: string) => d.router.stats.all().get(a)?.cooldownUntil ?? 0;
/** The same for a question that names no model: while a node's model is still being started (lib/wake), it goes to a computer
 * that has one ready. */
const notThereYet = (d: Demo, model: string | null) => (a: string) => (model === null && d.coming.of(a) ? Infinity : cooling(d)(a));

/** The computer that a question for this model would go to now, or for any model when none is named. */
const due = (d: Demo, model: string | null, not: readonly string[] = []) => dueFor({ ...d, registry: { usable: () => offered(d) } } as unknown as Passer, model, { team: TEAM_NODES, models: DEMO_MODELS, nowMs: Date.now(), coolingUntil: notThereYet(d, model), not });
/** Has it ready (lib/wake), unless it is answering somebody and so awake. */
const ready = (d: Demo, n: ReturnType<typeof due>) => { if (n && !turns.ahead(n.address)) void d.wake.look(n); };

/** Several visitors at once, some of them with four answers coming in; past this many a question waits its turn. */
const AT_ONCE = 16;
const turns = new Turns(AT_ONCE);
/** How long a question stands behind others at one node while there is another node to take it to. */
const IN_LINE_MS = 8_000;
/** Answers already shown to a visitor, so two at once from the same node are not given the same payment. */
const shown = new WeakSet<object>();

/** One question answered as it happens. With no model named, a node outside the team is asked first; when it does not
 * answer, or a model is named, the network is asked as the page always has. */
function live(d: Demo, prompt: string, wanted: string | null): Response {
  const own = wanted !== null && (DEMO_MODELS as readonly string[]).includes(wanted);
  const abort = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    async start(out) {
      const utf8 = new TextEncoder();
      const say = (e: LiveEvent) => { try { out.enqueue(utf8.encode(`${JSON.stringify(e)}\n`)); } catch { abort.abort(); } };
      const done = await turns.take(undefined, { left: abort.signal });
      if (typeof done === 'string') return;
      const t0 = Date.now();
      try {
        const outside = wanted === null ? pickOutside(offered(d), d.router.trips, Date.now(), TEAM_NODES, notThereYet(d, null)) : null;
        const model = wanted ?? DEMO_MODELS[0];
        const fresh = wanted === null ? null : pickNewcomer(d.registry.offers(model), d.router.trips, Date.now(), cooling(d));
        const last = { model, first: own || wanted === null ? {} : cappedHeaders(), waitMs: 60_000, words: 600 };
        const plan: { model: string; first: Record<string, string>; waitMs: number; words: number }[] = [
          ...(outside ? [{ model: outside.model, first: pressHeaders(outside.address), waitMs: 25_000, words: PRESS_OUT }] : []),
          ...(fresh ? [{ model, first: newcomerHeaders(fresh), waitMs: 25_000, words: 600 }] : []),
          last,
        ];
        if (outside) say({ t: 'asking', name: outside.name, address: outside.address, model: outside.model, outside: true });
        let failed = '', warmed = false;
        for (const p of plan) {
          // The wait is for the first word: once a node has started, the answer takes the time it takes.
          const first = new AbortController(), wait = setTimeout(() => first.abort(), p.waitMs);
          let answer = '';
          try {
            const r = await fetch(`http://127.0.0.1:${DEMO_PORT}/v1/chat/completions`, {
              method: 'POST',
              headers: { 'content-type': 'application/json', 'x-orrery-patience': '30', ...p.first },
              body: JSON.stringify({ model: p.model, stream: true, max_tokens: p.words, ...(thinksLong(p.model) ? { reasoning_effort: 'low' } : {}), apart: crypto.randomUUID().slice(0, 13), alike: 1, messages: [{ role: 'system', content: ORRERY_FACTS }, { role: 'user', content: prompt }] }),
              signal: AbortSignal.any([abort.signal, first.signal]),
            });
            if (!r.ok || !r.body) {
              const j = (await r.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
              failed = j.error?.code === 'budget' ? 'The demo has spent its $0.50 for today. Run your own router with npx -y orrery-node router.' : `The network could not answer: ${j.error?.message ?? r.status}`;
              if (p === last && !warmed && /simulation failed|blockhash|cooling down|all providers failed/i.test(failed)) {
                warmed = true;
                await warm(d);
                plan.push(last);
              }
              continue;
            }
            clearTimeout(wait);
            const address = r.headers.get('x-orrery-provider') ?? '', raw = r.headers.get('x-orrery-provider-name') ?? '';
            const name = nameOf(d, address, raw), sealed = r.headers.get('x-orrery-sealed') === '1' ? 'enclave' as const : r.headers.get('x-orrery-wire') === '1' ? 'node' as const : null;
            say({ t: 'node', name, address, outside: !TEAM_NODES.includes(address), sealed, ms: Date.now() - t0 });
            await eachLine(r.body, (l) => {
              const words = wordsIn(l);
              if (!words) return;
              answer += words;
              say({ t: 'text', d: words });
            });
            const trip = [...d.router.trips].reverse().find((t) => t.at >= t0 && t.model === p.model && !shown.has(t));
            if (!answer.trim() || !trip) {
              failed = 'The model spent its whole budget thinking and never answered. Ask again, or pick another model.';
              continue;
            }
            shown.add(trip);
            const ch = d.channels.list().find((c) => c.provider === trip.provider && (c.door ?? 1) === (trip.door ?? 1));
            say({
              t: 'paid', model: trip.model, provider: { address: trip.provider, name: trip.providerName }, outside: !TEAM_NODES.includes(trip.provider), inputTokens: trip.inputTokens, outputTokens: trip.outputTokens,
              cost: trip.cost ?? null, ttftMs: trip.ttftMs ?? null, totalMs: Date.now() - t0, sealed, holderOff: trip.off ?? 0,
              channel: ch ? { address: ch.channel, deposit: usd(ch.deposit), signed: usd(ch.cumulative) } : null, spentToday: usd(d.channels.todaySpent()), card: cardOf(d, prompt, answer, trip, ch?.channel),
            });
            return;
          } catch (e) {
            if (abort.signal.aborted) return;
            failed = `The network could not answer: ${(e as Error).name === 'AbortError' ? 'nobody started in time' : (e as Error).message}`;
            // Words already on the page came from a node that stopped: the next one starts over.
            if (answer) say({ t: 'asking', name: 'the rest of the network', address: '', model, outside: false });
          } finally {
            clearTimeout(wait);
          }
        }
        say({ t: 'error', error: failed });
      } finally {
        done();
        try { out.close(); } catch { /* the visitor has gone */ }
      }
    },
    cancel() {
      abort.abort();
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
}

const nameOf = (d: Demo, address: string, raw: string): string => d.registry.usable().find((n) => n.address === address)?.manifest?.name || raw || `${address.slice(0, 4)}\u2026`;

/** The answer's card: carried whole in its own link and signed by the demo wallet that paid for it, so whoever asked can
 * share it and the page needs nothing stored. */
function cardOf(d: Demo, prompt: string, answer: string, trip: Demo['router']['trips'][number], channel?: string): string | null {
  const key = demoWalletKey();
  if (!key) return null;
  try {
    return signCard({ q: prompt, a: answer, model: trip.model, gpu: trip.providerName || `${trip.provider.slice(0, 4)}\u2026${trip.provider.slice(-4)}`, paid: trip.billed ?? trip.cost, off: trip.off ?? 0, at: Math.floor(Date.now() / 1000), payer: d.wallet, node: trip.provider, ...(channel ? { ch: channel } : {}) }, key);
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.has('hung')) return json(200, { hung: wall.hung });
  const d = await demo();
  if (!d) return json(200, { online: false });
  sweepIfDue();
  // An answer whose bill is still to be read, or that cost nothing, has no numbers to show yet.
  const trips = d.router.trips.filter((t) => !t.woke), recent = trips.filter((t) => t.outputTokens > 0).slice(-12).reverse().map((t) => ({ at: t.at, model: t.model, provider: t.providerName, inputTokens: t.inputTokens, outputTokens: t.outputTokens, cost: t.cost, ttftMs: t.ttftMs, sealed: t.sealed || !!t.wire }));
  const newModels = theirModels(d);
  const next = pickOutside(offered(d).filter((e) => e.wire), d.router.trips, Date.now(), TEAM_NODES, notThereYet(d, null));
  // Whoever opened the page is about to ask, and a model that was put away takes seconds to come back. A page about one
  // model, or about several at once, says which. One that was only left open wakes nobody's computer.
  const asked = new URL(req.url).searchParams;
  if (page(req) && !asked.has('still')) {
    const about = asked.get('about')?.split(',').slice(0, MOST), known = about ? askableModels(d, Date.now()) : [];
    for (const n of about ? about.filter((m) => known.includes(m)).map((m) => due(d, m)) : [next]) ready(d, n);
  }
  const desk = paidDesk(), { charge, keys, picture } = desk ? await forSale(desk) : { charge: null, keys: [], picture: null };
  const hears = spoken.spent() + OURS_CAP_UNITS > SPOKEN_CAP ? null : whoListens({ ...d, registry: { usable: () => offered(d) } } as unknown as Passer, { team: TEAM_NODES, nowMs: Date.now(), coolingUntil: cooling(d), blind: (a, m) => d.notNow.deaf(a, m) });
  const artist = whoDraws({ ...d, registry: { usable: () => offered(d) } } as unknown as Passer, { team: TEAM_NODES, nowMs: Date.now(), coolingUntil: cooling(d) }), each = artist && d.registry.entries.get(artist.address)?.manifest?.models.find((m) => m.id === artist.model)?.price.output;
  const artists = artist && each ? { ...artist, price: usd(BigInt(each) / 1_000n), left: pictures.left(BigInt(each) / 1_000n, { spent: () => d.channels.todaySpent(), cap: DAY_CAP, over: '', paid: () => undefined }), each: PICTURES_EACH, ...(picture ? { takes: picture } : {}) } : null;
  return json(200, { online: true, next, ...(hears ? { hears } : {}), ...(artists ? { draws: artists } : {}), providers: d.registry.usable().length, newModels, models: [...DEMO_MODELS, ...newModels], waits: waitsOf(d.router.trips, [...DEMO_MODELS, ...newModels]), wallet: d.wallet, spentToday: usd(d.channels.todaySpent()), cap: '0.500000', limits: limitsAt(Date.now(), programs.spent()), recent, ...(charge ? { charge } : {}), ...(keys.length ? { keys } : {}) });
}

/** An app on another website (/apps). It is told who can answer, and a question goes on when it brings along an answer that
 * was paid for. It never uses one of the visitor's five, nor anything this site pays for. */
async function fromAnApp(req: Request): Promise<Response> {
  const words = await readUpTo(req, MOST_BODY), body = (words === null ? null : parsed(words)) as { to?: unknown; bytes?: unknown; node?: unknown; not?: unknown; sealed?: unknown; pass?: unknown; more?: unknown } | null;
  if (body && 'to' in body) return sealTargets(typeof body.to === 'string' ? body.to : null, typeof body.node === 'string' ? body.node : null, typeof body.bytes === 'number' ? body.bytes : 0, body.not, false, false);
  if (!body || !('sealed' in body) || !inAdvance(body.pass)) return notFromThere();
  const visitor = visitorOf(req.headers);
  if (used.over(visitor)) return later('Too many used answers from this address. Try again in an hour.', 3_600);
  const r = await sealed(req, body.sealed, body.pass, body.more, undefined, countedAs(visitor, req.headers.get('origin')));
  if (r.status === 409) used.add(visitor);
  return r;
}
const used = new UsedAnswers();
// No address stays longer than it is counted for.
forgetting((now) => {
  for (const times of [hits, said, misses]) letGo(times, WINDOW_MS, now);
  for (const [who, at] of past) if (now - at >= DAY_MS) past.delete(who);
  for (const list of [sets, used, spoken, pictures]) list.sweep(now);
});
export const OPTIONS = maySend;

export async function POST(req: Request) {
  if (fromElsewhere(req)) return readable(await fromAnApp(req));
  const words = await readUpTo(req, MOST_BODY);
  if (words === null) return json(413, { error: 'That is more than one question holds.' });
  const body = parsed(words) as { prompt?: unknown; model?: unknown; live?: unknown; to?: unknown; node?: unknown; not?: unknown; bytes?: unknown; each?: unknown; sound?: unknown; draw?: unknown; paid?: unknown; sealed?: unknown; pass?: unknown; and?: unknown; more?: unknown; set?: unknown } | null;
  if (body && 'to' in body && body.each === true) return eachOwner();
  if (body && 'to' in body && body.draw === true && body.paid === true) { const at = paidDesk(); return (at && await drawnWithKeys(at)) ?? json(503, { error: 'Pictures are not drawn for keys here right now. None of its answers was used.' }); }
  if (body && 'to' in body) return sealTargets(typeof body.to === 'string' ? body.to : null, typeof body.node === 'string' ? body.node : null, typeof body.bytes === 'number' ? body.bytes : 0, body.not, req.headers.has(BOX_HEADER), body.sound === true, body.draw === true);
  if (body && 'sealed' in body) return sealed(req, body.sealed, body.pass, body.more, body.set, undefined, body.and);
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) return (await priceFor(paidDesk(), body, { payment: paymentIn(req.headers), visitor: visitorOf(req.headers), at: ASKED_AT })) ?? json(400, { error: 'Ask something first.' });
  if (prompt.length > MAX_PROMPT) return json(400, { error: `Keep it under ${MAX_PROMPT} characters.` });
  const ip = visitorOf(req.headers);
  const refused = allow(ip);
  if (refused) return later(refused, waitOf(ip));
  const d = await demo();
  if (!d) return json(503, { error: 'The demo router is offline right now.' });
  sweepIfDue();
  // The page's own models, and the ones only other people's nodes serve, held to what one press may cost.
  const wanted = typeof body?.model === 'string' ? body.model : DEMO_MODELS[0];
  const own = (DEMO_MODELS as readonly string[]).includes(wanted);
  if (!own && !theirModels(d).includes(wanted)) return json(400, { error: 'Nobody serves that model right now. Pick another one.' });
  if (own && large(d, wanted)) return json(400, { error: `${wanted} answers sealed questions. Ask it on orrerynode.com/try, or with npx -y orrery-node ask.` });
  if (body?.live === true) return live(d, prompt, typeof body.model === 'string' ? wanted : null);
  const model = wanted;

  const ask = (first: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${DEMO_PORT}/v1/chat/completions`, {
      method: 'POST',
      // A node that restarts (the seed does on each deploy, for about 40 s) is away, not gone: a visitor's question
      // waits for it, up to the 30 s a request may ask for, instead of coming back as an error.
      headers: { 'content-type': 'application/json', 'x-orrery-patience': '30', ...(own ? {} : cappedHeaders()), ...first },
      body: JSON.stringify({
        model,
        // Room for a reasoning model to think and still answer: at 220 one question in six came back empty.
        max_tokens: 600,
        ...(thinksLong(model) ? { reasoning_effort: 'low' } : {}),
        apart: crypto.randomUUID().slice(0, 13), alike: 1,
        messages: [
          { role: 'system', content: ORRERY_FACTS },
          { role: 'user', content: prompt },
        ],
      }),
      // A new node asked first gets less time than the network: a visitor is still waiting for whoever answers after it.
      signal: AbortSignal.timeout('x-orrery-provider' in first ? 30_000 : 60_000),
    });
  const run = async () => {
    const t0 = Date.now();
    // A node in its first week that serves this model is asked first (lib/newcomers), then the rest of the network.
    const fresh = pickNewcomer(d.registry.offers(model), d.router.trips, Date.now(), (a) => d.router.stats.all().get(a)?.cooldownUntil ?? 0);
    let { r } = await askNewcomerFirst(ask, fresh);
    let j = (await r.json().catch(() => ({}))) as { choices?: { message?: { content?: string } }[]; error?: { code?: string; message?: string } };
    if (!r.ok && /simulation failed|blockhash|cooling down|all providers failed/i.test(j.error?.message ?? '')) {
      await warm(d);
      r = await ask();
      j = (await r.json().catch(() => ({}))) as typeof j;
    }
    if (!r.ok) {
      const budget = j.error?.code === 'budget';
      return json(budget ? 429 : 502, { error: budget ? 'The demo has spent its $0.50 for today. Run your own router with npx -y orrery-node router.' : `The network could not answer: ${j.error?.message ?? r.status}` });
    }
    // A reasoning model can still spend its whole budget thinking and say nothing. Ask once more before a visitor is
    // shown a blank answer; if that is empty too, say so in words.
    let answer = j.choices?.[0]?.message?.content ?? '';
    if (!answer.trim()) {
      const again = await ask();
      const ja = (await again.json().catch(() => ({}))) as typeof j;
      if (again.ok) answer = ja.choices?.[0]?.message?.content ?? '';
    }
    if (!answer.trim()) return json(502, { error: 'The model spent its whole budget thinking and never answered. Ask again, or pick another model.' });
    const trip = d.router.trips[d.router.trips.length - 1];
    const ch = d.channels.list().find((c) => c.provider === trip?.provider && (c.door ?? 1) === (trip?.door ?? 1));
    const card = trip ? cardOf(d, prompt, answer, trip, ch?.channel) : null;
    return json(200, {
      answer,
      model: trip?.model ?? model,
      route: trip?.route ?? 'auto',
      provider: { address: trip?.provider, name: trip?.providerName },
      inputTokens: trip?.inputTokens ?? 0,
      outputTokens: trip?.outputTokens ?? 0,
      cost: trip?.cost ?? null,
      ttftMs: trip?.ttftMs ?? null,
      totalMs: Date.now() - t0,
      holderOff: trip?.off ?? 0,
      channel: ch ? { address: ch.channel, deposit: usd(ch.deposit), signed: usd(ch.cumulative) } : null,
      payer: d.wallet,
      spentToday: usd(d.channels.todaySpent()),
      card,
    });
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  try {
    return await result;
  } catch (e) {
    return json(502, { error: `The network could not answer: ${(e as Error).message}` });
  }
}
