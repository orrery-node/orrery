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
import { ANSWER_TOKENS, BOXES, BOX_BYTES, USUAL, type Longest } from '../ask.ts';
import { USDC_MAINNET } from '../brand.ts';
import { rpcConnection } from '../chain/connect.ts';
import { HolderBook } from '../holder.ts';
import { loadKeypair, loadOrCreateKeypair, sessionOf } from '../keys.ts';
import { Channels } from '../router/channels.ts';
import { Registry } from '../router/registry.ts';
import { Router } from '../router/server.ts';
import { carry, charsOf, pays, readSealed, sealable, type Carried, type DeskEvent, type Keys, type Till } from './carry.ts';
import { memberBy, membersFrom } from './invites.ts';

export const DESK_PORT = 7400;
/** Questions one visitor may ask in an hour, unless the owner says otherwise. */
export const PER_VISITOR = 10;
const HOUR = 3_600_000;
/** What a sealed question may have around its box: the node, the model and the key it was sealed with. Nothing longer than
 * that and the largest box this desk carries is read. */
const AROUND = 2_692;
/** Answers on their way at once, and how many questions may wait for one of those places. */
const AT_ONCE = 4, WAITING = 32;

export type DeskRules = {
  /** Websites whose pages may ask here, https://example.com for one. The desk's own page and terminals always may. */
  origins: readonly string[];
  /** The models to answer with, the first one first. Any chat model within the price of one answer when left empty. */
  models: readonly string[];
  /** Questions one visitor may ask in an hour. */
  perVisitor: number;
  /** Whose invite a request carries. With it only they may ask, each counted by name; without it anybody may. */
  member?: (invite: string | null) => string | null;
};
export type Desk = {
  handle(req: Request, from: string): Promise<Response>;
  /** What it can answer with right now: the models, and how many nodes serve one of them. */
  offers(): { models: string[]; nodes: number };
  /** The most characters it reads of one request. */
  mostBody: number;
  /** Whether it answers people by their invite, and nobody else. */
  invited?: boolean;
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
const OPTIONS = ['origin', 'members', 'per-answer', 'per-day', 'per-visitor', 'longest-question', 'longest-answer', 'model', 'port', 'host', 'behind-proxy', 'deposit', 'wallet', 'rpc', 'mint', 'proxy', 'tor'];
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

type Asked = { to?: unknown; node?: unknown; bytes?: unknown; sealed?: unknown };
const read = (text: string): Asked => {
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};

const script = () => readFileSync(new URL('./ask.js', import.meta.url), 'utf8');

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
pre { margin: 0 0 24px; padding: 12px 16px; border-radius: 10px; background: light-dark(#f0f0ee, #1b1c1f); color: light-dark(#1b1c1f, #ececee); font: 13px/1.6 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
${body}</html>
`;
const forAll = (own: boolean, at: string) => `${BOX}${own ? `<section>
<p>Put it on your own page</p>
<pre>&lt;script type="module" src="${at}/ask.js"&gt;&lt;/script&gt;
&lt;orrery-ask&gt;&lt;/orrery-ask&gt;</pre>
<p>You see this part because you opened the desk on the computer it runs on.</p>
</section>
` : ''}<script type="module" src="/ask.js"></script>
`;

/** Answers what a page or a terminal sends. `from` is the visitor's address, kept in memory for an hour to count them. */
export function createDesk(till: Till, rules: DeskRules, now: () => number = Date.now): Desk {
  const asked = new Map<string, number[]>(), missed = new Map<string, number[]>(), over = new Map<string, number>();
  const keys: Keys = new Map(), waiting: (() => void)[] = [], source = script(), longest = till.longest ?? USUAL, mostBody = charsOf(longest.question) + AROUND;
  let answering = 0;

  const recent = (m: Map<string, number[]>, who: string) => {
    if (m.size > 2_000) for (const [k, v] of m) if (now() - v.at(-1)! >= HOUR) m.delete(k);
    return (m.get(who) ?? []).filter((t) => now() - t < HOUR);
  };
  const turn = async () => {
    if (answering >= AT_ONCE) await new Promise<void>((go) => waiting.push(go)); else answering += 1;
    return () => { const next = waiting.shift(); if (next) next(); else answering -= 1; };
  };
  const offers = () => {
    const nodes = till.registry.usable().filter((e) => e.wire && !e.unansweredAt && e.upstream !== 'down');
    const all = new Set(nodes.flatMap((e) => (e.manifest?.models ?? []).filter((m) => pays(m, till.perAnswer, longest)).map((m) => m.id)));
    const models = rules.models.length ? rules.models.filter((m) => all.has(m)) : [...all].sort();
    return { models, nodes: nodes.filter((e) => e.manifest?.models.some((m) => models.includes(m.id))).length };
  };

  return {
    offers,
    mostBody,
    invited: !!rules.member,
    async handle(req, from) {
      const url = new URL(req.url), origin = req.headers.get('origin'), own = origin !== null && URL.canParse(origin) && new URL(origin).host === (req.headers.get('host') ?? url.host);
      const theirs = origin !== null && !own && rules.origins.includes(origin);
      const shared = { 'cache-control': 'no-store', vary: 'origin', 'x-content-type-options': 'nosniff', ...(theirs ? { 'access-control-allow-origin': origin } : {}) };
      const json = (status: number, body: unknown, more = {}) => Response.json(body, { status, headers: { ...shared, ...more } });

      // The script is the same for everybody and says nothing about anybody, so any page may load it.
      const reads = req.method === 'GET' || req.method === 'HEAD';
      if (url.pathname === '/ask.js' && reads) return new Response(source, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' } });
      if (url.pathname === '/' && reads) {
        const here = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
        return new Response(page(rules.member ? invited(here ? url.origin : url.host) : forAll(here, url.origin)), { headers: { ...shared, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'", 'referrer-policy': 'no-referrer' } });
      }
      if (url.pathname !== '/api/try') return json(404, { error: 'There is nothing here. Questions go to /api/try.' });
      if (origin !== null && !own && !theirs) return json(403, { error: `This desk does not take questions from pages at ${origin}. Its owner adds a website with --origin.` });
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...shared, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
      const invite = /^Bearer +(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? null, name = rules.member?.(invite) ?? null;
      if (rules.member && name === null) return json(401, { error: invite === null ? 'This desk answers the people its owner invited. Ask its owner for an invite, and add it once with --invite.' : 'This invite does not open this desk. Ask its owner for a new one.' }, { 'www-authenticate': 'Bearer' });
      if (req.method === 'GET') { const o = offers(); return json(200, { online: o.nodes > 0, ...o }); }
      if (req.method !== 'POST') return json(405, { error: 'Questions are sent with POST.' });

      const text = await req.text().catch(() => '');
      if (text.length > mostBody) return json(413, { error: 'That is more than one sealed question.' });
      const body = read(text);

      if ('to' in body) {
        const model = typeof body.to === 'string' ? body.to : null, only = typeof body.node === 'string' ? body.node : undefined, bytes = typeof body.bytes === 'number' ? body.bytes : 0;
        if (model !== null && !offers().models.includes(model)) return only ? json(200, { nodes: [], longest }) : json(400, { error: 'No node serves that model for this desk right now.' });
        return json(200, { nodes: await sealable(till, { model, models: rules.models, keys, ...(only ? { only } : {}), nowMs: now(), bytes }), longest });
      }

      const s = readSealed(body.sealed, longest.question);
      if (!s) return json(400, { error: 'That is not a sealed question.' });
      if (rules.models.length && !rules.models.includes(s.model)) return json(400, { error: 'This desk does not pay for that model.' });
      const who = name ?? visitorOf(from), mine = recent(asked, who), silent = recent(missed, who);
      if ((over.get(who) ?? -Infinity) > now() - 24 * HOUR) return json(429, { error: `${name === null ? 'This address' : 'Your invite'} asked for longer answers than this desk pays for. It can ask again tomorrow.` });
      if (mine.length >= rules.perVisitor) return json(429, { error: `This desk pays for ${rules.perVisitor} questions an hour from one ${name === null ? 'visitor' : 'person'}. Try again later.` });
      if (silent.length >= 2 * rules.perVisitor) return json(429, { error: 'Too many of your questions went unanswered. Try again in an hour.' });
      if (waiting.length >= WAITING) return json(503, { error: 'Many people are asking right now. Try again in a minute.' });
      asked.set(who, [...mine, now()]);

      const out = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: 1_024 }), pen = out.writable.getWriter(), utf8 = new TextEncoder();
      const say = (e: DeskEvent) => void pen.write(utf8.encode(`${JSON.stringify(e)}\n`)).catch(() => undefined);
      void (async () => {
        const done = await turn();
        let how: Carried = 'missed';
        try { how = await carry(till, s, say); } finally {
          done();
          if (how === 'over') over.set(who, now());
          else if (how !== 'answered') {
            // A question nobody answered is not one of theirs.
            asked.set(who, (asked.get(who) ?? []).slice(0, -1));
            missed.set(who, [...recent(missed, who), now()]);
          }
          if (!asked.get(who)?.length) asked.delete(who);
          await pen.close().catch(() => undefined);
        }
      })().catch((e: Error) => till.log(`a question ended badly (${e.message})`));
      return new Response(out.readable, { headers: { ...shared, 'cache-control': 'no-store, no-transform', 'content-type': 'application/x-ndjson; charset=utf-8', 'x-accel-buffering': 'no' } });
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

export type DeskOptions = Partial<Omit<DeskRules, 'member'>> & {
  /** Names of the people who may ask, when it is not for everybody. Each asks with the invite `orrery desk invite <name>`
   * prints, and a name left out here opens nothing any more. */
  members?: readonly string[];
  /** The wallet that pays for the answers, as a keypair or the path of its key file. */
  wallet: Keypair | string;
  /** A folder where the desk keeps its payment channels. When it starts without one, it finds them again on Solana. */
  home: string;
  /** The Solana RPC the desk reads the network from and settles through. */
  rpc: string;
  /** Dollars: the most for one answer, the most in a day (UTC), and what each new channel to a node holds. */
  perAnswer?: number;
  perDay?: number;
  deposit?: number;
  /** The longest question it carries, in KB (4, 16 or 64), and the longest answer it pays for, in tokens. 4 and 400 unless
   * set. A model that could go past perAnswer with both is left out. */
  longestQuestion?: number;
  longestAnswer?: number;
  /** The settlement mint; USDC unless set. */
  mint?: string;
  log?: (line: string) => void;
};
export type StartedDesk = Desk & { wallet: string; router: Router; close(): Promise<void> };

const units = (n: number, what: string) => {
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${what} is a number of dollars above 0`);
  return BigInt(Math.round(n * 1e6));
};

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
  const perAnswer = units(o.perAnswer ?? 0.01, '--per-answer'), perDay = units(o.perDay ?? 1, '--per-day'), deposit = units(o.deposit ?? 0.5, '--deposit');
  const perVisitor = o.perVisitor ?? PER_VISITOR;
  if (!Number.isInteger(perVisitor) || perVisitor < 1) throw new Error('--per-visitor is a whole number of questions an hour, 1 or more');
  const question = (o.longestQuestion ?? BOX_BYTES / 1024) * 1024, answer = o.longestAnswer ?? ANSWER_TOKENS;
  if (!BOXES.includes(question)) throw new Error('--longest-question is 4, 16 or 64: the KB a sealed box comes in. Three sizes for everybody, so a question\u2019s length says little about it');
  if (!Number.isSafeInteger(answer) || answer < 1) throw new Error('--longest-answer is a whole number of tokens, 1 or more');
  const names = o.members ? membersFrom(o.members) : null;
  if (names && o.origins?.length) throw new Error('a desk for the people named with --members takes no questions from web pages, so --origin does not go with it. Run a second desk for your website');
  if (perAnswer > perDay) throw new Error('--per-answer is more than --per-day, so the desk could not pay for one answer');
  const wallet = typeof o.wallet === 'string' ? loadKeypair(o.wallet) : o.wallet, log = o.log ?? (() => {});
  const home = roomIn(o.home, log), kept = join(home, 'session.json');
  // The key that signs payments comes out of the wallet, so a desk that starts with an empty disk is still the one that
  // opened its channels. A desk that already keeps a key of its own in a file stays with that one.
  const conn = rpcConnection(o.rpc), session = existsSync(kept) ? loadOrCreateKeypair(kept) : sessionOf(wallet, 'desk');
  const registry = new Registry(conn, { allowDev: false, measurements: [] }, join(home, 'pins.json'));
  const channels = new Channels(conn, wallet, session, new PublicKey(o.mint ?? USDC_MAINNET), join(home, 'channels.json'), { deposit, topUpBelow: 0n, dailyCap: perDay, owedUpTo: 2n * perAnswer });
  // The router underneath keeps the list of nodes fresh and hands vouchers over. Nothing outside this computer reaches it.
  const router = new Router({
    port: 0, route: 'auto', minReputation: 0.2, newcomers: 0, registry, channels, conn, refreshSecs: 60, keep: 'none',
    holders: new HolderBook(conn, 60_000, undefined, { serveStale: true }), observedPath: join(home, 'observed.json'), peerNotesPath: join(home, 'peer-notes.json'), log,
  } as ConstructorParameters<typeof Router>[0]);
  await router.start();
  // Channels the wallet has open that are not in the record here: found on Solana once, so no second deposit is made.
  const found = await channels.reclaim().catch((e: Error) => {
    log(`could not look for channels this wallet already has (${e.message.split('\n')[0].slice(0, 120)}); each is looked for again before a new one is opened`);
    return [];
  });
  const left = found.reduce((x, c) => x + c.deposit - c.cumulative, 0n);
  if (found.length) log(`went on with ${found.length === 1 ? 'a payment channel' : `${found.length} payment channels`} this wallet already had open, $${(Number(left) / 1e6).toFixed(2)} left in ${found.length === 1 ? 'it' : 'them'}`);
  const till: Till = { router, channels, registry, own: (e) => e.account.authority.equals(wallet.publicKey), perAnswer, perDay, longest: { question, answer }, log };
  const desk = createDesk(till, { origins: (o.origins ?? []).map(originFrom), models: o.models ?? [], perVisitor, ...(names ? { member: memberBy(wallet, names) } : {}) });
  return { ...desk, wallet: wallet.publicKey.toBase58(), router, close: async () => { await router.drain(20_000); await router.close(); } };
}
