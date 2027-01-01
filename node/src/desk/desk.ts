// `orrery desk`: private AI for the people who visit a website. The site's owner runs a desk with a wallet of their own and
// puts two lines of HTML on a page. A visitor's browser seals each question to the key of the node that will answer, the
// desk carries the box there and pays for the answer. Visitors need no wallet and no account, and the owner is never handed
// a question to keep. It speaks what orrerynode.com/try speaks, so `orrery ask --paid-by <site>` works with any desk too.
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { Keypair, PublicKey } from '@solana/web3.js';
import { ANSWER_TOKENS, BOXES, BOX_BYTES, BUSY, USUAL, type Longest } from '../ask.ts';
import { USDC_MAINNET } from '../brand.ts';
import { rpcConnection } from '../chain/connect.ts';
import { symbolOf } from '../chain/tokenname.ts';
import { HolderBook } from '../holder.ts';
import { loadKeypair, loadOrCreateKeypair, sessionOf } from '../keys.ts';
import { Channels } from '../router/channels.ts';
import { Registry } from '../router/registry.ts';
import { KEEP_NONE_LINE } from '../router/kept.ts';
import { atOnceFrom } from '../router/doors.ts';
import { Router } from '../router/server.ts';
import { answersFor, carry, charsOf, MOST_FOR_ONE, PAINTERS, pays, readSealed, sealable, waitFor, type Carried, type DeskEvent, type Keys, type Till } from './carry.ts';
import { HolderDay, secretOf, tiersFrom, USUAL_TIERS, type Tier } from './holders.ts';
import { memberBy, membersFrom } from './invites.ts';
import { Payout, purseOf, type PayoutState, type Purse } from './payout.ts';
import { BurnShare, marketOf, networkToken, partOf, shareOf, type Market, type ShareState } from './share.ts';
import { PACKS, type KeysSaid } from './key.ts';
import { Prepaid } from './prepaid.ts';
import { Charge, NO_SOL, PAYMENT_HEADER, PRICE_HEADER, RECEIPT_HEADER, toHeader, USDC_DECIMALS, usdOf, type Payment } from '../x402.ts';

export const DESK_PORT = 7400;
/** Questions one visitor may ask in an hour, unless the owner says otherwise. */
export const PER_VISITOR = 10;
/** The same for somebody who pays for each of them. */
export const PER_PAYER = 600;
const HOUR = 3_600_000;
/** What a sealed question may have around its box: the node, the model and the key it was sealed with. Nothing longer than
 * that and the largest box this desk carries is read. */
const AROUND = 2_692;
/** Answers on their way at once, and how many questions may wait for one of those places. */
const AT_ONCE = 4, WAITING = 32;
/** The same places where whoever asks pays. */
const AT_ONCE_PAID = 16;
/** A payment on Solana is good for about a minute, and it is sent once the answer has begun. An answer that has not begun
 * by then is let go of, and nothing is charged. */
const PAID_FIRST_MS = 40_000;
/** What one visitor may cost the desk in an hour without paying: payments that failed after a node had answered, and
 * questions that came to nothing. */
const BOUNCED = 2, NOTHING = 40;
/** Numbers from one visitor in an hour that turned out to be used or made up. A key that was used elsewhere tries at most
 * twenty before it gives up, and to look at one costs this desk some work. */
const STRANGE = 200;
/** Signatures one visitor may show in an hour to get the day's questions as a holder, and how long the pass that comes with
 * each question is. */
const SHOWN = 24, PASS_CHARS = 200;
/** Keys one visitor may ask for in an hour, bought or fetched again. */
const SOLD = 30;

export type DeskRules = {
  /** Websites whose pages may ask here, https://example.com for one. The desk's own page and terminals always may. */
  origins: readonly string[];
  /** The models to answer with, the first one first. Any chat model within the price of one answer when left empty. */
  models: readonly string[];
  /** Questions one visitor may ask in an hour. */
  perVisitor: number;
  /** Whose invite a request carries. With it only they may ask, each counted by name; without it anybody may. */
  member?: (invite: string | null) => string | null;
  /** What an answer costs whoever asks, paid in USDC on Solana with x402. Without it the desk's owner pays for all. */
  charge?: Charge;
  /** The part of each payment that buys $OREY and burns it. */
  share?: BurnShare;
  /** The part of each payment that goes to the holders of a token, in USDC. */
  payout?: Payout;
  /** The day's questions for the people who hold a token. With it nobody else asks for free. */
  holders?: HolderDay;
  /** Answers sold in advance, as a key. */
  prepaid?: Prepaid;
};
export type Desk = {
  handle(req: Request, from: string): Promise<Response>;
  /** What it can answer with right now: the models, and how many nodes serve one of them. */
  offers(): { models: string[]; nodes: number };
  /** The most characters it reads of one request. */
  mostBody: number;
  /** Whether it answers people by their invite, and nobody else. */
  invited?: boolean;
  /** Dollars an answer costs whoever asks, when it does. */
  charge?: string;
  /** The keys it sells: how many answers, and what they cost together. */
  keys?: KeysSaid['packs'];
  /** The percent of each payment that buys $OREY and burns it, when it does. */
  burn?: number;
  /** The percent of each payment that goes to the holders of a token, and which token, when it does. */
  toHolders?: { percent: number; token: string };
  /** What holders of its token get here, in words, when it has a token. */
  holders?: string;
};

/** One visitor, as the limit counts them: an IPv4 address, or the /64 an IPv6 network hands one home. */
export function visitorOf(address: string): string {
  const a = address.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:(?=\d+\.)/, '').replace(/%.*$/, '');
  if (!a.includes(':')) return a || 'unknown';
  const [head, tail] = a.split('::') as [string, string?], left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '') || '0').join(':')}::/64`;
}

/** A website as a browser names it in Origin: scheme, host and port, nothing after. */
export function originFrom(typed: string): string {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`); } catch { throw new Error(`--origin is a website, like https://example.com, not ${typed}`); }
  if (u.pathname !== '/' || u.search || u.hash || u.username) throw new Error(`--origin is a website without a path, like ${u.origin}`);
  return u.origin;
}

/** Every option a desk is started with. */
const OPTIONS = ['origin', 'members', 'holders', 'holder-questions', 'per-answer', 'per-day', 'per-visitor', 'longest-question', 'longest-answer', 'charge', 'prepaid', 'pictures', 'burn', 'to-holders', 'not-to', 'model', 'port', 'host', 'behind-proxy', 'refresh', 'deposit', 'at-once', 'wallet', 'rpc', 'mint', 'proxy', 'tor'];
/** What is wrong with the way a desk was started, in words, or null. A slip in --members or --per-day would open a wallet
 * wider than its owner meant, so a desk starts with nothing it does not know. */
export function slipIn(args: readonly string[]): string | null {
  for (const [i, a] of args.entries()) {
    const [name, ...value] = a.startsWith('--') ? a.slice(2).split('=') : [null];
    if (name === null) {
      if (!args[i - 1]?.startsWith('--')) return `${a.slice(0, 60)} belongs to no option. Several values of one go together with commas, as in --members ana,bo`;
    } else if (!OPTIONS.includes(name)) return `a desk has no option --${name.slice(0, 40)}`;
    else if (value.length) return `write a space between --${name} and its value, not =`;
  }
  return null;
}

type Asked = { to?: unknown; node?: unknown; not?: unknown; bytes?: unknown; sealed?: unknown; more?: unknown; pass?: unknown; /** The other answers of a key, for something that takes several. */ and?: unknown; draw?: unknown; answers?: unknown; list?: unknown };
const read = (text: string): Asked => {
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};

const script = (name: 'ask.js' | 'ask.py' | 'pass.js') => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
/** The Python file with this desk's address in it, so it asks here when nobody names another. Every other line is as written. */
export const pythonFor = (source: string, at: string) => source.replace(/^DESK = ""$/m, () => `DESK = ${JSON.stringify(at)}`);

const BOX = `<h1>Ask anything</h1>
<orrery-ask></orrery-ask>
`;
/** What the page of a desk for some people says to whoever opens it. */
const invited = (at: string) => `<h1>This desk answers the people its owner invited</h1>
<p>Ask from a terminal, with the invite you were given:</p>
<pre>npx -y orrery-node ask --paid-by ${at} --invite YOUR-INVITE "Your question"</pre>
<p>For your AI tools, run this and use the address it prints:</p>
<pre>npx -y orrery-node router --paid-by ${at} --invite YOUR-INVITE</pre>
`;

/** What the page of a desk for the holders of a token says. */
const holding = (at: string, token: string, own: boolean, origin: string) => `<h1>Ask anything</h1>
<orrery-ask holders></orrery-ask>
<section>
<p>This desk pays for the questions of people who hold the token <a href="https://solscan.io/token/${token}">${token}</a>. A wallet signs one line to show what it holds, and nothing moves.</p>
<p>From a terminal, with a wallet that holds it:</p>
<pre>npx -y orrery-node ask --paid-by ${at} --holder wallet.json "Your question"</pre>
${own ? `<p>Put it on your own page</p>
<pre>&lt;script type="module" src="${origin}/ask.js"&gt;&lt;/script&gt;
&lt;orrery-ask holders&gt;&lt;/orrery-ask&gt;</pre>
<p>You see this part because you opened the desk on the computer it runs on.</p>
` : ''}</section>
<script type="module" src="/ask.js"></script>
`;
const plain = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** What the page of a desk that charges says: how to pay from a terminal, and from a program of one's own. */
const charging = (at: string, usd: string, share: ShareState | null, payout: PayoutState | null, others = false, keys: KeysSaid['packs'] = []) => `${others ? `<h2>For everybody else an answer costs $${usd}</h2>` : `<h1>An answer here costs $${usd}</h1>`}
<p>Your question is sealed on your computer. This desk is paid and cannot read it. The computer that reads it does not learn who paid.</p>
<p>Ask from a terminal, with a Solana wallet that holds USDC. It needs no SOL:</p>
<pre>npx -y orrery-node ask --paid-by ${at} --pay your-wallet.json "Your question"</pre>
<p>Or from your own program, with any x402 client:</p>
<pre>import { ask } from '${at.includes('://') ? at : `https://${at}`}/ask.js';
const { answer } = await ask('Your question', { fetch: wrapFetchWithPayment(fetch, client) });</pre>
<p>A question nobody answers costs nothing.</p>
${keys.length ? selling(at, keys) : ''}${share ? burning(share) : ''}${payout ? sharing(payout) : ''}`;

/** The keys a desk sells, on its page. */
const selling = (at: string, keys: KeysSaid['packs']) => `<section>
<p>Or pay once for many: a key with ${keys.map((k) => `${k.answers.toLocaleString('en-US')} answers for $${k.usd}`).join(', ')}.</p>
<pre>npx -y orrery-node key buy ${keys[0].answers} --at ${at} --pay your-wallet.json</pre>
<p>The key is made on your computer and never sent here. This desk can tell that an answer was paid for, and not with which key.</p>
</section>
`;

/** Where a share of the payments went, each buy and burn with its two transactions. */
const burning = (s: ShareState) => `<section>
<p>${s.percent}% of every payment buys $OREY and burns it.${s.last.length ? ` ${s.burned} $OREY burned since ${s.since.slice(0, 10)}, bought for $${s.spent}.` : ''}</p>
${s.last.map((r) => `<p>${r.at.slice(0, 16).replace('T', ' ')} UTC: ${r.burned} $OREY for $${r.usd}, <a href="https://solscan.io/tx/${r.buy}">bought</a> and <a href="https://solscan.io/tx/${r.burn}">burned</a></p>\n`).join('')}</section>
`;

/** What the holders of a token were sent, each transfer with its transaction. */
const sharing = (s: PayoutState) => `<section>
<p>${s.percent}% of every payment goes to the people who hold <a href="https://solscan.io/token/${s.token}">${plain(s.name ?? s.token)}</a>, in USDC.${s.wallets ? ` $${s.sent} sent to ${s.wallets.toLocaleString('en-US')} wallet${s.wallets === 1 ? '' : 's'} since ${s.since.slice(0, 10)}.` : ''}</p>
<p>There is nothing to sign and nothing to claim. Once a day it is divided by what each wallet holds, and a wallet with a USDC account is sent its part from ten cents.</p>
${s.without.length ? `<p>The owner of this desk leaves out ${s.without.map((w) => `<a href="https://solscan.io/account/${w}">${w}</a>`).join(', ')}.</p>\n` : ''}${s.transfers.map((t) => `<p>${t.at.slice(0, 16).replace('T', ' ')} UTC: <a href="https://solscan.io/tx/${t.tx}">$${t.usd} to ${t.wallets} wallet${t.wallets === 1 ? '' : 's'}</a></p>\n`).join('')}</section>
`;

const page = (body: string) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ask privately</title>
<style>
:root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif; color: light-dark(#1b1c1f, #ececee); background: light-dark(#fbfbfa, #111214); }
body { max-width: 640px; margin: 0 auto; padding: clamp(32px, 10vh, 112px) 20px 64px; }
h1 { margin: 0 0 24px; font-size: 28px; font-weight: 500; line-height: 1.2; letter-spacing: -.01em; }
section { margin-top: 64px; padding-top: 24px; border-top: 1px solid light-dark(#0000001a, #ffffff1f); font-size: 14px; color: light-dark(#55575d, #a9abb2); }
section p { margin: 0 0 12px; }
section section { margin-top: 24px; }
a { color: inherit; overflow-wrap: anywhere; }
h2 { margin: 0 0 12px; font-size: 16px; font-weight: 500; line-height: 1.4; color: light-dark(#1b1c1f, #ececee); }
pre { margin: 0 0 24px; padding: 12px 16px; border-radius: 10px; background: light-dark(#f0f0ee, #1b1c1f); color: light-dark(#1b1c1f, #ececee); font: 13px/1.6 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
${body}</html>
`;
const forAll = (own: boolean, at: string) => `${BOX}${own ? `<section>
<p>Put it on your own page</p>
<pre>&lt;script type="module" src="${at}/ask.js"&gt;&lt;/script&gt;
&lt;orrery-ask&gt;&lt;/orrery-ask&gt;</pre>
<p>Or ask from Python, with nothing to install</p>
<pre>curl -sO ${at}/ask.py
python3 ask.py "Your question"</pre>
<p>You see this part because you opened the desk on the computer it runs on.</p>
</section>
` : ''}<script type="module" src="/ask.js"></script>
`;

/** Answers what a page or a terminal sends. `from` is the visitor's address, kept in memory for an hour to count them. */
export function createDesk(till: Till, rules: DeskRules, now: () => number = Date.now): Desk {
  const prepaid = rules.prepaid ?? null;
  const asked = new Map<string, number[]>(), missed = new Map<string, number[]>(), over = new Map<string, number>();
  const keys: Keys = new Map(), waiting: (() => void)[] = [], source = script('ask.js'), python = script('ask.py'), longest = till.longest ?? USUAL, holders = rules.holders ?? null;
  const mostBody = charsOf(longest.question) + AROUND + (holders || prepaid ? PASS_CHARS * (prepaid && till.pictures?.length ? MOST_FOR_ONE : 1) : 0), mostList = Math.max(holders ? holders.most * 48 + 1_000 : 0, prepaid ? prepaid.packs.at(-1)!.answers * 48 + 1_000 : 0), passing = holders ? script('pass.js') : '', shownBy = new Map<string, number[]>();
  let answering = 0;

  const bounced = new Map<string, number[]>(), strange = new Map<string, number[]>(), costs = rules.charge ? usdOf(rules.charge.amount) : null;

  const recent = (m: Map<string, number[]>, who: string) => {
    if (m.size > 2_000) for (const [k, v] of m) if (now() - v.at(-1)! >= HOUR) m.delete(k);
    return (m.get(who) ?? []).filter((t) => now() - t < HOUR);
  };
  const turn = async () => {
    if (answering >= (rules.charge ? AT_ONCE_PAID : AT_ONCE)) await new Promise<void>((go) => waiting.push(go)); else answering += 1;
    return () => { const next = waiting.shift(); if (next) next(); else answering -= 1; };
  };
  const offers = () => {
    const nodes = till.registry.usable().filter((e) => e.wire && !e.unansweredAt && e.upstream !== 'down');
    const all = new Set(nodes.flatMap((e) => (e.manifest?.models ?? []).filter((m) => pays(m, till.perAnswer, longest)).map((m) => m.id)));
    const models = rules.models.length ? rules.models.filter((m) => all.has(m)) : [...all].sort();
    return { models, nodes: nodes.filter((e) => e.manifest?.models.some((m) => models.includes(m.id))).length };
  };

  /** The models that draw here right now, and how many answers of a key a picture by each takes. */
  const drawing = () => {
    const all = prepaid ? till.registry.usable().filter((e) => e.wire && !e.unansweredAt && e.upstream !== 'down').flatMap((e) => (e.manifest?.models ?? []).flatMap((m) => { const n = answersFor(m, till); return n === null ? [] : [{ model: m.id, answers: n }]; })) : [];
    return all.sort((a, b) => a.answers - b.answers).filter((x, i) => all.findIndex((y) => y.model === x.model) === i);
  };

  return {
    offers,
    mostBody: Math.max(mostBody, mostList),
    invited: !!rules.member,
    ...(costs ? { charge: costs } : {}),
    ...(prepaid ? { keys: prepaid.packs } : {}),
    ...(rules.share ? { burn: rules.share.state().percent } : {}),
    ...(rules.payout ? { toHolders: (({ percent, name, token }) => ({ percent, token: name ?? token }))(rules.payout.state()) } : {}),
    ...(holders ? { holders: holders.offer() } : {}),
    async handle(req, from) {
      const url = new URL(req.url), origin = req.headers.get('origin'), own = origin !== null && URL.canParse(origin) && new URL(origin).host === (req.headers.get('host') ?? url.host);
      const theirs = origin !== null && !own && rules.origins.includes(origin);
      const shared = { 'cache-control': 'no-store', vary: 'origin', 'x-content-type-options': 'nosniff', ...(theirs ? { 'access-control-allow-origin': origin, ...(costs ? { 'access-control-expose-headers': `${PRICE_HEADER}, ${RECEIPT_HEADER}` } : {}) } : {}) };
      const json = (status: number, body: unknown, more = {}) => Response.json(body, { status, headers: { ...shared, ...more } });

      // The script is the same for everybody and says nothing about anybody, so any page may load it.
      const reads = req.method === 'GET' || req.method === 'HEAD';
      if (url.pathname === '/ask.js' && reads) return new Response(source, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' } });
      if (holders && url.pathname === '/pass.js' && reads) return new Response(passing, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' } });
      const here = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if (url.pathname === '/ask.py' && reads) return new Response(pythonFor(python, here ? url.origin : url.host), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache', vary: 'host', 'x-content-type-options': 'nosniff' } });
      if (url.pathname === '/' && reads) {
        return new Response(page(holders ? `${holding(here ? url.origin : url.host, holders.token, here, url.origin)}${costs ? `<section>\n${charging(here ? url.origin : url.host, costs, rules.share?.state() ?? null, rules.payout?.state() ?? null, true, prepaid?.packs)}</section>\n` : ''}` : costs ? charging(here ? url.origin : url.host, costs, rules.share?.state() ?? null, rules.payout?.state() ?? null, false, prepaid?.packs) : rules.member ? invited(here ? url.origin : url.host) : forAll(here, url.origin)), { headers: { ...shared, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'", 'referrer-policy': 'no-referrer' } });
      }
      const showing = holders !== null && url.pathname === '/api/pass', selling = prepaid !== null && url.pathname === '/api/key';
      if (url.pathname !== '/api/try' && !showing && !selling) return json(404, { error: 'There is nothing here. Questions go to /api/try.' });
      if (origin !== null && !own && !theirs) return json(403, { error: `This desk does not take questions from pages at ${origin}. Its owner adds a website with --origin.` });
      // The usual x402 client sends the name of a response header with its request, so a browser asks for that one too.
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...shared, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': costs ? `content-type, ${PAYMENT_HEADER}, access-control-expose-headers` : 'content-type', 'access-control-max-age': '86400' } });
      if (selling) {
        // The models its answers can come from: none that could cost more than this desk pays for one.
        if (req.method === 'GET') return json(200, { ...(await prepaid.state()), models: offers().models });
        if (req.method !== 'POST') return json(405, { error: 'A key is bought with POST.' });
        const visitor = visitorOf(from), before = recent(shownBy, visitor), payment = req.headers.get(PAYMENT_HEADER), text = await req.text().catch(() => '');
        if (text.length > mostList) return json(413, { error: 'That is not the list of a key.' });
        if (before.length >= SOLD) return json(429, { error: 'Too many keys were asked for from this address. Try again in an hour.' });
        if (payment && recent(bounced, visitor).length >= BOUNCED) return json(429, { error: 'Payments from this address did not go through. It can buy a key again in an hour. Nothing was charged.' });
        shownBy.set(visitor, [...before, now()]);
        const s = await prepaid.sell(read(text), payment);
        if (s.bounced) {
          bounced.set(visitor, [...recent(bounced, visitor), now()]);
          till.log('a payment for a key failed on Solana after it was sent');
        }
        if (s.status === 503 && !s.price) till.log(`a key was asked for and not sold: ${String(s.body.error)}`);
        return json(s.status, s.body, s.price ? { [PRICE_HEADER]: toHeader(await rules.charge!.tag(url.href, String(s.body.error), s.price)) } : s.payment && s.tx ? { [RECEIPT_HEADER]: rules.charge!.receipt(s.payment, s.tx) } : {});
      }
      if (showing) {
        if (req.method === 'GET') return json(200, await holders.state(till.channels.todaySpent() + till.perAnswer <= till.perDay));
        if (req.method !== 'POST') return json(405, { error: 'A wallet is shown with POST.' });
        const visitor = visitorOf(from), before = recent(shownBy, visitor), text = await req.text().catch(() => '');
        if (text.length > mostList) return json(413, { error: 'That is not a list of blinded passes.' });
        if (before.length >= SHOWN) return json(429, { error: 'Too many signatures from this address. Try again in an hour.' });
        shownBy.set(visitor, [...before, now()]);
        const told = await holders.give(read(text) as { proof?: unknown; list?: unknown }, url.hostname);
        return json(told.status, told.body);
      }
      const invite = /^Bearer +(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? null, name = rules.member?.(invite) ?? null;
      if (rules.member && name === null) return json(401, { error: invite === null ? 'This desk answers the people its owner invited. Ask its owner for an invite, and add it once with --invite.' : 'This invite does not open this desk. Ask its owner for a new one.' }, { 'www-authenticate': 'Bearer' });
      if (req.method === 'GET') { const o = offers(); return json(200, { online: o.nodes > 0, ...o, ...(costs ? { charge: costs } : {}), ...(prepaid ? { keys: prepaid.packs } : {}), ...(till.pictures?.length ? { pictures: drawing() } : {}), ...(rules.share ? { burn: rules.share.state() } : {}), ...(rules.payout ? { toHolders: rules.payout.state() } : {}) }); }
      if (req.method !== 'POST') return json(405, { error: 'Questions are sent with POST.' });

      const text = await req.text().catch(() => '');
      if (text.length > mostBody) return json(413, { error: 'That is more than one sealed question.' });
      const body = read(text);

      if ('to' in body) {
        if (body.draw === true) {
          if (!prepaid || !till.pictures?.length) return json(400, { error: 'This desk pays for answers in words, and not for pictures.' });
          return json(200, { nodes: await sealable(till, { model: null, models: [], keys, draw: true, ...(Array.isArray(body.not) ? { not: body.not } : {}), nowMs: now() }), longest, draws: true });
        }
        const model = typeof body.to === 'string' ? body.to : null, only = typeof body.node === 'string' ? body.node : undefined, bytes = typeof body.bytes === 'number' ? body.bytes : 0;
        if (model !== null && !offers().models.includes(model)) return only ? json(200, { nodes: [], longest }) : json(400, { error: 'No node serves that model for this desk right now.' });
        return json(200, { nodes: await sealable(till, { model, models: rules.models, keys, ...(only ? { only } : {}), ...(Array.isArray(body.not) ? { not: body.not } : {}), nowMs: now(), bytes }), longest });
      }

      const unpaid = async (error: string) => json(402, { error }, { [PRICE_HEADER]: toHeader(await rules.charge!.tag(url.href, error)) }), price = `An answer here costs $${costs} in USDC on Solana, paid with x402.`;
      // Whoever keeps a list of paid services sends nothing and looks for a price. A payment with no question is left alone.
      if (rules.charge && !Object.keys(body).length) return req.headers.get(PAYMENT_HEADER) ? json(400, { error: 'There was no question in this. Nothing was charged.' }) : unpaid(`There was no question in this. ${price}`);
      const s = readSealed(body.sealed, longest.question);
      if (!s) return json(400, { error: 'That is not a sealed question.' });
      const offer = till.registry.entries.get(s.to)?.manifest?.models.find((m) => m.id === s.model), takes = prepaid && offer ? answersFor(offer, till) : null;
      if (rules.models.length && !rules.models.includes(s.model) && takes === null) return json(400, { error: 'This desk does not pay for that model.' });
      const who = name ?? visitorOf(from), mine = recent(asked, who), silent = recent(missed, who);
      if ((over.get(who) ?? -Infinity) > now() - 24 * HOUR) return json(429, { error: `${name === null ? 'This address' : 'Your invite'} asked for longer answers than this desk pays for. It can ask again tomorrow.` });
      if ((recent(bounced, who)).length >= BOUNCED) return json(429, { error: 'Payments from this address did not go through after their answers were ready. It can ask again in an hour.' });
      const inAdvance = prepaid !== null && (body.pass as { paid?: unknown } | undefined)?.paid === true, holds = inAdvance || (holders !== null && 'pass' in body);
      // Several answers of a key go with a picture, which costs as much as they do.
      const passes = inAdvance ? [body.pass, ...(Array.isArray(body.and) ? body.and.slice(0, MOST_FOR_ONE) : [])] : [];
      if (takes !== null && !inAdvance) return json(400, { error: `A picture here is paid with ${takes === 1 ? 'an answer' : `${takes} answers`} of a key.`, answers: takes });
      if (inAdvance && passes.length !== (takes ?? 1)) return json(400, { error: takes === null ? 'A question takes one answer of a key.' : `A picture by ${s.model} takes ${takes} answer${takes === 1 ? '' : 's'} of a key.`, ...(takes === null ? {} : { answers: takes }) });
      if (holders && !holds && !rules.charge) return json(403, { error: `This desk answers the people who hold its token: ${holders.offer()}. Show what a wallet holds, and ask with the passes it gets.`, holders: true });
      if (!holds && mine.length >= rules.perVisitor) return json(429, { error: `This desk pays for ${rules.perVisitor} questions an hour from one ${name === null ? 'visitor' : 'person'}. Try again later.` });
      if (silent.length >= (rules.charge || holds ? NOTHING : 2 * rules.perVisitor)) return json(429, { error: 'Too many of your questions went unanswered. Try again in an hour.' });
      if (waiting.length >= WAITING) return json(503, { error: 'Many people are asking right now. Try again in a minute.' });
      // A pass is used up here and given back when no answer comes. The desk cannot tell whose it is.
      if (holds && recent(strange, who).length >= STRANGE) return json(429, { error: `Too many ${inAdvance ? 'used answers of keys' : 'used passes'} from this address. Try again in an hour.` });
      const not = inAdvance ? await prepaid.takeAll(passes) : null;
      if (not || (holds && !inAdvance && !(await holders!.take(body.pass)))) {
        // Not used up, so it is said with a status of its own: whoever asks takes another one and keeps this.
        if (not && !not.used.length) return json(BUSY, { error: 'A question with that answer of your key is being answered right now.', ...(takes === null ? {} : { busy: not.busy }) });
        strange.set(who, [...recent(strange, who), now()]);
        return json(409, { error: inAdvance ? 'That answer was given already.' : 'That pass is used, or it is from another day.', ...(not && takes !== null ? not : {}) });
      }
      let payment: Payment | null = null;
      if (rules.charge && !holds) {
        const given = req.headers.get(PAYMENT_HEADER);
        if (!given) return unpaid(price);
        const taken = rules.charge.take(given);
        if (typeof taken === 'string') return unpaid(`${taken[0].toUpperCase()}${taken.slice(1)}.`);
        payment = taken;
      }
      if (!holds) asked.set(who, [...mine, now()]);

      const out = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: 1_024 }), pen = out.writable.getWriter(), utf8 = new TextEncoder();
      // Somebody who pays is answered with a status first: what they paid for has begun, or nothing was charged.
      let begins: (why: string | null) => void = () => undefined;
      const begun = new Promise<string | null>((go) => (begins = go));
      const say = (e: DeskEvent) => {
        if (e.t === 'box') begins(null); else if (e.t === 'error') begins(e.error);
        void pen.write(utf8.encode(`${JSON.stringify(e)}\n`)).catch(() => undefined);
      };
      let short: string | null = null;
      void (async () => {
        const done = await turn();
        let how: Carried = 'missed';
        try {
          short = payment && (await rules.charge!.trouble(payment));
          how = short ? 'refused' : await carry(till, s, say, undefined, payment ? { mostMs: PAID_FIRST_MS } : waitFor(s, body.more));
        } finally {
          begins('No answer came.');
          done();
          if (inAdvance && (how === 'answered' || how === 'over')) for (const p of passes) prepaid.answered(p);
          if (how === 'over') over.set(who, now());
          else if (how !== 'answered') {
            // A question nobody answered is not one of theirs.
            if (inAdvance) for (const p of passes) prepaid.back(p); else if (holds) holders!.back(body.pass); else asked.set(who, (asked.get(who) ?? []).slice(0, -1));
            missed.set(who, [...recent(missed, who), now()]);
          }
          if (!asked.get(who)?.length) asked.delete(who);
          await pen.close().catch(() => undefined);
        }
      })().catch((e: Error) => till.log(`a question ended badly (${e.message})`));
      let receipt = {};
      if (payment) {
        const why = await begun, drop = () => void out.readable.cancel().catch(() => undefined);
        if (why !== null) {
          // Nothing was sent to Solana, so the same payment may come with the next try.
          rules.charge!.free(payment);
          drop();
          if ((short as string | null) === NO_SOL) {
            till.log(`the wallet has too little SOL for the network fee of a payment, 0.00001 SOL each, so nobody can pay this desk. Send some to ${rules.charge!.seller}`);
            return json(503, { error: `${NO_SOL[0].toUpperCase()}${NO_SOL.slice(1)}. Nothing was charged.` });
          }
          return short ? unpaid(`${(short as string)[0].toUpperCase()}${(short as string).slice(1)}.`) : json(502, { error: `${why} Nothing was charged.` });
        }
        const paid = await rules.charge!.settle(payment);
        if ('why' in paid) {
          bounced.set(who, [...recent(bounced, who), now()]);
          drop();
          till.log(`an answer was ready and ${paid.why}`);
          return unpaid(`The answer is ready, but ${paid.why}. Ask again with a new payment.`);
        }
        // Whoever may have paid gets the answer. The receipt is left out: nobody can say yet that the transfer is there.
        if ('unknown' in paid) till.log(`an answer went out, and Solana could not be asked whether the payment for it arrived (${paid.unknown})`);
        else {
          till.log(`${payment.payer.toBase58()} paid $${usdOf(payment.units)} (${paid.signature})`);
          rules.share?.took(payment.units);
          rules.payout?.took(payment.units);
          receipt = { [RECEIPT_HEADER]: rules.charge!.receipt(payment, paid.signature) };
        }
      }
      return new Response(out.readable, { headers: { ...shared, ...receipt, 'cache-control': 'no-store, no-transform', 'content-type': 'application/x-ndjson; charset=utf-8', 'x-accel-buffering': 'no' } });
    },
  };
}

/** Whether a proxy says who the visitor is, and in which header: X-Forwarded-For for `true`. */
export type BehindProxy = boolean | string;

/** The address a request came from. Behind a proxy it is the last one in the header it writes; those before it are
 * whatever the visitor sent. */
export const cameFrom = (req: Pick<IncomingMessage, 'headers' | 'socket'>, behindProxy: BehindProxy): string => {
  const said = behindProxy ? String(req.headers[behindProxy === true ? 'x-forwarded-for' : behindProxy.toLowerCase()] ?? '').split(',').at(-1)!.trim() : '';
  return said || req.socket.remoteAddress || 'unknown';
};

/** Serves a desk over HTTP. */
export function serveDesk(desk: Desk, o: { behindProxy: BehindProxy; log(line: string): void }): Server {
  let told = !!desk.invited;
  return createServer((req, res) => {
    if (!o.behindProxy && !told && req.headers['x-forwarded-for']) {
      told = true;
      o.log('visitors come through a proxy, so they are all counted as one. Start the desk with --behind-proxy to count each of them');
    }
    const host = /^[\w.\-:[\]]+$/.test(req.headers.host ?? '') ? req.headers.host! : 'x', body: Buffer[] = [];
    let size = 0;
    const answer = async () => {
      const url = URL.canParse(req.url ?? '/', `http://${host}`) ? new URL(req.url ?? '/', `http://${host}`) : new URL('http://x/none');
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string' && !k.startsWith(':')) headers.set(k, v);
      const method = req.method ?? 'GET';
      const r = await desk.handle(new Request(url, { method: ['GET', 'HEAD', 'OPTIONS', 'POST'].includes(method) ? method : 'DELETE', headers, ...(method === 'POST' ? { body: Buffer.concat(body) } : {}) }), cameFrom(req, o.behindProxy));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      if (!r.body) return void res.end();
      // Somebody who leaves halfway changes nothing: the answer is still read to its end and paid.
      Readable.fromWeb(r.body as Parameters<typeof Readable.fromWeb>[0]).on('error', () => res.destroy()).pipe(res);
    };
    // One byte more than the most is enough to say it is too much.
    req.on('data', (c: Buffer) => { if (size <= desk.mostBody) body.push(c.subarray(0, desk.mostBody + 1 - size)); size += c.length; });
    req.on('end', () => void answer().catch((e: Error) => { o.log(`a request ended badly (${e.message})`); if (!res.headersSent) res.writeHead(500); res.end(); }));
    req.on('error', () => res.destroy());
  });
}

export type DeskOptions = Partial<Omit<DeskRules, 'member' | 'charge' | 'share' | 'payout' | 'holders' | 'prepaid'>> & {
  /** A token, by its address on Solana. Whoever holds enough of it asks for free, and nobody else does. */
  holders?: string;
  /** How many questions a day which share of its supply is worth. */
  holderQuestions?: readonly Tier[] | string;
  /** Names of the people who may ask, when it is not for everybody. Each asks with the invite `orrery desk invite <name>`
   * prints, and a name left out here opens nothing any more. */
  members?: readonly string[];
  /** Dollars an answer costs whoever asks. They pay it in USDC on Solana with x402, into the desk's wallet, and the desk
   * pays the node. Left out, asking is free and the owner pays. */
  charge?: number;
  /** Sells keys for answers that are paid for in advance, at the same price each. */
  prepaid?: boolean;
  /** Has pictures drawn for those keys, with the models named or, for `true`, the ones that were looked at. A picture takes
   * as many answers as pay for it at `perAnswer` each. */
  pictures?: readonly string[] | true;
  /** The percent of each payment that buys $OREY on the market and burns it, with the desk's wallet. */
  burn?: number;
  /** The market it buys on. Jupiter unless set. */
  market?: Market;
  /** The percent of each payment that goes to the people who hold $OREY, or the token named with `holders`, in USDC. */
  toHolders?: number;
  /** Wallets that take no part in it, by address: an exchange's, or your team's. The desk's page names them. */
  notTo?: readonly string[];
  /** How that is read from Solana and sent, and how long until it is next divided. The desk's wallet and about a day
   * unless set. */
  purse?: Purse;
  untilDivided?: () => number;
  /** The wallet that pays for the answers, as a keypair or the path of its key file. */
  wallet: Keypair | string;
  /** A folder where the desk keeps its payment channels. When it starts without one, it finds them again on Solana. */
  home: string;
  /** The Solana RPC the desk reads the network from and settles through. */
  rpc: string;
  /** Seconds between two readings of the list of nodes. 60 unless set; longer asks less of an RPC you pay for. */
  refresh?: number;
  /** Dollars: the most for one answer, the most in a day (UTC), and what each new channel to a node holds. */
  perAnswer?: number;
  perDay?: number;
  deposit?: number;
  /** How many questions it asks of one node at the same time, each on a channel with a deposit of its own: 1 unless set.
   * Only a node that says it answers several at once is asked so. */
  atOnce?: number;
  /** The longest question it carries, in KB (4, 16 or 64), and the longest answer it pays for, in tokens. 4 and 1,000
   * unless set (400 tokens where perAnswer is under a cent). A model that could go past perAnswer with both is left out. */
  longestQuestion?: number;
  longestAnswer?: number;
  /** The settlement mint; USDC unless set. */
  mint?: string;
  log?: (line: string) => void;
};
export type StartedDesk = Desk & { wallet: string; longest: Longest; router: Router; close(): Promise<void> };

/** A model that thinks before it writes can spend 400 tokens on that and hand back nothing, so a desk pays for 1,000. An
 * owner who set a lower price for an answer keeps the length that price was set for, and the models that fit in it. */
export const DESK_ANSWER_TOKENS = 1_000;
export const usualAnswer = (perAnswer: bigint): number => (perAnswer < 10_000n ? ANSWER_TOKENS : DESK_ANSWER_TOKENS);

const units = (n: number, what: string) => {
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${what} is a number of dollars above 0`);
  return BigInt(Math.round(n * 1e6));
};

const tokenFrom = (typed: string): PublicKey => {
  try {
    return new PublicKey(typed.trim());
  } catch {
    throw new Error('--holders takes the address of a token on Solana');
  }
};
const standingIn = (book: HolderBook) => (owner: PublicKey) => book.standing(owner);

/** The folder itself when it can be written to, or one of its own for as long as the desk runs, as on a server whose disk
 * is read-only. */
export function roomIn(home: string, log: (line: string) => void): string {
  try {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    accessSync(home, constants.W_OK);
    return home;
  } catch (e) {
    const own = mkdtempSync(join(tmpdir(), 'orrery-desk-'));
    log(`${home} cannot be written to (${(e as NodeJS.ErrnoException).code ?? 'no reason given'}), so this desk keeps its records in ${own} until it stops`);
    return own;
  }
}

/** Starts a desk: reads the network from Solana, and pays for each answer out of the wallet it is given. */
export async function startDesk(o: DeskOptions): Promise<StartedDesk> {
  const perAnswer = units(o.perAnswer ?? Math.min(0.01, o.charge || 0.01), '--per-answer'), perDay = units(o.perDay ?? 1, '--per-day'), deposit = units(o.deposit ?? 0.5, '--deposit');
  const perVisitor = o.perVisitor ?? (o.charge === undefined ? PER_VISITOR : PER_PAYER), price = o.charge === undefined ? null : units(o.charge, '--charge');
  if (!Number.isInteger(perVisitor) || perVisitor < 1) throw new Error('--per-visitor is a whole number of questions an hour, 1 or more');
  const question = (o.longestQuestion ?? BOX_BYTES / 1024) * 1024, answer = o.longestAnswer ?? usualAnswer(perAnswer);
  if (!BOXES.includes(question)) throw new Error('--longest-question is 4, 16 or 64: the KB a sealed box comes in. Three sizes for everybody, so a question\u2019s length says little about it');
  if (!Number.isSafeInteger(answer) || answer < 1) throw new Error('--longest-answer is a whole number of tokens, 1 or more');
  const names = o.members ? membersFrom(o.members) : null;
  if (names && o.origins?.length) throw new Error('a desk for the people named with --members takes no questions from web pages, so --origin does not go with it. Run a second desk for your website');
  if (names && price) throw new Error('the people named with --members ask on your wallet, so --charge does not go with it. Run a second desk for those who pay');
  if (o.holderQuestions !== undefined && o.holders === undefined) throw new Error('--holder-questions goes with --holders and the address of a token');
  if (names && o.holders !== undefined) throw new Error('a desk answers the people named with --members or the holders of a token, not both. Run a second desk for the others');
  const token = o.holders === undefined ? null : tokenFrom(o.holders), tiers = typeof o.holderQuestions === 'string' ? tiersFrom(o.holderQuestions) : (o.holderQuestions ?? USUAL_TIERS);
  if (price !== null && price < perAnswer) throw new Error(`an answer may cost this desk up to $${usdOf(perAnswer)}, more than the $${usdOf(price)} it would charge. Raise --charge, or lower --per-answer`);
  if (perAnswer > perDay) throw new Error('--per-answer is more than --per-day, so the desk could not pay for one answer');
  const bps = o.burn === undefined ? null : shareOf(o.burn);
  if (o.prepaid && price === null) throw new Error('--prepaid sells answers in advance at the price of --charge, so it goes with that');
  if (o.pictures && !o.prepaid) throw new Error('--pictures are paid with the answers of a key, so it goes with --prepaid');
  if (bps !== null && price === null) throw new Error('--burn is a share of what answers are paid, so it goes with --charge');
  const given = o.toHolders === undefined ? null : partOf(o.toHolders, '--to-holders');
  if (given !== null && price === null) throw new Error('--to-holders is a share of what answers are paid, so it goes with --charge');
  if (o.notTo && given === null) throw new Error('--not-to names wallets that take no part in --to-holders, so it goes with that');
  const without = (o.notTo ?? []).map((w) => {
    try { return new PublicKey(w).toBase58(); } catch { throw new Error(`--not-to takes addresses of wallets on Solana, not ${w.slice(0, 60)}`); }
  });
  if (price !== null && (bps !== null || given !== null)) {
    const left = price - (price * BigInt(bps ?? 0)) / 10_000n - (price * BigInt(given ?? 0)) / 10_000n, gone = [bps && `${bps / 100}% burned`, given && `${given / 100}% for holders`].filter(Boolean).join(' and '), options = [bps && '--burn', given && '--to-holders'].filter(Boolean).join(', ');
    if (left < perAnswer) throw new Error(`with ${gone}, $${usdOf(left < 0n ? 0n : left)} is left of each payment, and an answer may cost this desk up to $${usdOf(perAnswer)}. Raise --charge, or lower ${options} or --per-answer`);
  }
  const refreshSecs = o.refresh ?? 60, atOnce = atOnceFrom(o.atOnce);
  if (!Number.isInteger(refreshSecs) || refreshSecs < 10 || refreshSecs > 86_400) throw new Error('--refresh is seconds between two readings of the list of nodes, from 10 to 86400');
  const wallet = typeof o.wallet === 'string' ? loadKeypair(o.wallet) : o.wallet, log = o.log ?? (() => {});
  const home = roomIn(o.home, log), kept = join(home, 'session.json');
  if (given !== null && home !== o.home) throw new Error(`--to-holders keeps in ${o.home} what each holder is due, and that folder cannot be written to`);
  if (o.prepaid && home !== o.home) throw new Error(`--prepaid keeps in ${o.home} which keys were paid for and which answers were given, and that folder cannot be written to`);
  // The key that signs payments comes out of the wallet, so a desk that starts with an empty disk is still the one that
  // opened its channels. A desk that already keeps a key of its own in a file stays with that one.
  const conn = rpcConnection(o.rpc), session = existsSync(kept) ? loadOrCreateKeypair(kept) : sessionOf(wallet, 'desk');
  const holders = token && new HolderDay({ secret: secretOf(wallet), token: token.toBase58(), name: await symbolOf(conn, token), tiers, standing: standingIn(new HolderBook(conn, 60_000, undefined, { mint: token })) });
  const registry = new Registry(conn, { allowDev: false, measurements: [] }, join(home, 'pins.json'));
  const channels = new Channels(conn, wallet, session, new PublicKey(o.mint ?? USDC_MAINNET), join(home, 'channels.json'), { deposit, topUpBelow: 0n, dailyCap: perDay, owedUpTo: (o.pictures ? BigInt(MOST_FOR_ONE) + 1n : 2n) * perAnswer });
  // The router underneath keeps the list of nodes fresh and hands vouchers over. Nothing outside this computer reaches it.
  const router = new Router({
    port: 0, route: 'auto', minReputation: 0.2, newcomers: 0, registry, channels, conn, refreshSecs, keep: 'none', atOnce,
    holders: new HolderBook(conn, 60_000, undefined, { serveStale: true }), observedPath: join(home, 'observed.json'), peerNotesPath: join(home, 'peer-notes.json'),
    log: (line: string) => log(line === KEEP_NONE_LINE ? 'no question is written to disk, nor its answer, its price or its time; only what each node was paid in all' : line),
  } as ConstructorParameters<typeof Router>[0]);
  await router.start();
  // Channels the wallet has open that are not in the record here: found on Solana once, so no second deposit is made.
  const found = await channels.reclaim().catch((e: Error) => {
    log(`could not look for channels this wallet already has (${e.message.split('\n')[0].slice(0, 120)}); each is looked for again before a new one is opened`);
    return [];
  });
  const left = found.reduce((x, c) => x + c.deposit - c.cumulative, 0n);
  if (found.length) log(`went on with ${found.length === 1 ? 'a payment channel' : `${found.length} payment channels`} this wallet already had open, $${(Number(left) / 1e6).toFixed(2)} left in ${found.length === 1 ? 'it' : 'them'}`);
  const till: Till = { router, channels, registry, own: (e) => e.account.authority.equals(wallet.publicKey), perAnswer, perDay, longest: { question, answer }, ...(o.pictures ? { pictures: o.pictures === true ? PAINTERS : o.pictures } : {}), log };
  const paidIn = new PublicKey(o.mint ?? USDC_MAINNET), charge = price === null ? null : await Charge.on(conn, wallet, paidIn, price, log);
  const share = bps === null ? null : new BurnShare({ dir: home, bps, log, ...(o.market ? { market: o.market } : await marketOf(conn, wallet, paidIn)) });
  const payout = given === null ? null : await (async () => {
    const of = token ?? (await networkToken(conn, '--to-holders has nobody to pay')), program = (await conn.getAccountInfo(of))?.owner;
    if (!program) throw new Error(`there is no token at ${of.toBase58()}`);
    const purse = o.purse ?? purseOf(conn, wallet, paidIn, USDC_DECIMALS, of, program, without), name = await symbolOf(conn, of), now = (await purse.holders()).held.length;
    log(`${now.toLocaleString('en-US')} wallet${now === 1 ? '' : 's'} hold${now === 1 ? 's' : ''} ${name ?? of.toBase58()} now, and ${given / 100}% of every payment goes to such wallets in USDC`);
    return new Payout({ dir: home, bps: given, token: of.toBase58(), name, without, purse, log, ...(o.untilDivided ? { wait: o.untilDivided } : {}) });
  })();
  // A key is sold for more answers than a day here may pay for, so whoever runs this knows it before a buyer finds out.
  const aDay = Number(perDay / perAnswer);
  if (o.prepaid && aDay < PACKS.at(-1)!) log(`$${usdOf(perDay)} a day pays for ${aDay.toLocaleString('en-US')} answers when each costs the most it may, and the largest key has ${PACKS.at(-1)!.toLocaleString('en-US')}. When a day's money is gone its owner waits for the next one. --per-day raises it`);
  const prepaid = o.prepaid && charge ? new Prepaid({ secret: secretOf(wallet), dir: home, charge, log, took: (units) => { share?.took(units); payout?.took(units); } }) : null;
  // What was due when the desk last stopped.
  void share?.work();
  payout?.start();
  const desk = createDesk(till, { origins: (o.origins ?? []).map(originFrom), models: o.models ?? [], perVisitor, ...(names ? { member: memberBy(wallet, names) } : {}), ...(charge ? { charge } : {}), ...(share ? { share } : {}), ...(payout ? { payout } : {}), ...(holders ? { holders } : {}), ...(prepaid ? { prepaid } : {}) });
  return { ...desk, wallet: wallet.publicKey.toBase58(), longest: { question, answer }, router, close: async () => { await router.drain(20_000); await share?.idle(); await payout?.stop(); await router.close(); } };
}
