// Who was sent a sentence that somebody typed into a page: read off the recording a browser makes of its own traffic (a HAR
// file). Everything here runs in the browser of whoever drops the file. Nothing is asked of anybody, and no AI looks at it.

export type Place = 'address' | 'body' | 'header' | 'socket';
export type How = 'plain' | 'base64' | 'hex' | 'packed';
/** One time the sentence, or a piece of it, was sent somewhere: how much of it, and how many milliseconds into the recording. */
export interface Got { at: number; place: Place; how: How; chars: number; starts: number }
export interface Host {
  host: string;
  calls: number;
  /** It belongs to the page that was recorded, going by its name. */
  own: boolean;
  is?: Known;
  got: Got[];
  /** Requests in which something stood that can't be read from here: packed in another way, or locked. */
  unread: number;
  /** Email addresses it was sent, the middle left out. */
  mails: string[];
  /** Every time it was called, in order, and what that call had of the sentence. */
  beats: Beat[];
}
export type Is = 'all' | 'some' | 'unread' | 'none';
export interface Beat { at: number; is: Is }
export interface Trail { site: string; words: string; hosts: Host[]; calls: number; lasted: number; /** What was sent before the whole of it was, and how much earlier. */ early: { host: string; said: string; before: number } | null }

export interface Known { of: string; does: string }
const KINDS: readonly (readonly [string, string, readonly string[]])[] = [
  ['counts visitors', 'Counts who visits and what they press', ['google-analytics.com Google Analytics', 'analytics.google.com Google Analytics', 'segment.io Segment', 'segment.com Segment', 'mixpanel.com Mixpanel', 'amplitude.com Amplitude', 'posthog.com PostHog', 'heapanalytics.com Heap', 'heap-api.com Heap', 'plausible.io Plausible', 'usefathom.com Fathom', 'cloudflareinsights.com Cloudflare Web Analytics', 'pendo.io Pendo', 'rudderstack.com RudderStack', 'snowplowanalytics.com Snowplow', 'scorecardresearch.com Comscore', 'vercel-insights.com Vercel Analytics', 'matomo.cloud Matomo']],
  ['loads scripts', 'Loads the scripts a site\u2019s marketing adds', ['googletagmanager.com Google Tag Manager', 'tealiumiq.com Tealium', 'adobedtm.com Adobe']],
  ['films the screen', 'Keeps recordings of what visitors do on a page', ['hotjar.com Hotjar', 'hotjar.io Hotjar', 'fullstory.com Fullstory', 'logrocket.io LogRocket', 'logrocket.com LogRocket', 'lr-ingest.io LogRocket', 'lr-ingest.com LogRocket', 'clarity.ms Microsoft Clarity', 'mouseflow.com Mouseflow', 'smartlook.com Smartlook', 'smartlook.cloud Smartlook', 'crazyegg.com Crazy Egg', 'inspectlet.com Inspectlet', 'contentsquare.net Contentsquare']],
  ['collects errors', 'Collects errors and how fast a page is', ['sentry.io Sentry', 'datadoghq.com Datadog', 'datadoghq.eu Datadog', 'browser-intake-datadoghq.com Datadog', 'browser-intake-us5-datadoghq.com Datadog', 'nr-data.net New Relic', 'newrelic.com New Relic', 'bugsnag.com Bugsnag', 'honeycomb.io Honeycomb', 'rollbar.com Rollbar', 'raygun.io Raygun', 'grafana.net Grafana']],
  ['runs experiments', 'Decides who sees which version of a page', ['statsig.com Statsig', 'statsigapi.net Statsig', 'featureassets.org Statsig', 'launchdarkly.com LaunchDarkly', 'split.io Split', 'optimizely.com Optimizely', 'growthbook.io GrowthBook', 'eppo.cloud Eppo']],
  ['shows ads', 'Measures ads and who saw them', ['doubleclick.net Google Ads', 'googleadservices.com Google Ads', 'googlesyndication.com Google Ads', 'connect.facebook.net Meta', 'bat.bing.com Microsoft Advertising', 'analytics.tiktok.com TikTok', 'ads-twitter.com X Ads', 'ads.linkedin.com LinkedIn', 'snap.licdn.com LinkedIn', 'sc-static.net Snap', 'tr.snapchat.com Snap', 'alb.reddit.com Reddit', 'criteo.com Criteo', 'taboola.com Taboola', 'outbrain.com Outbrain', 'adroll.com AdRoll', 'ct.pinterest.com Pinterest']],
  ['talks to customers', 'Runs the help bubble or the mail to customers', ['intercom.io Intercom', 'intercomcdn.com Intercom', 'zendesk.com Zendesk', 'zdassets.com Zendesk', 'hubspot.com HubSpot', 'hs-scripts.com HubSpot', 'crisp.chat Crisp', 'drift.com Drift', 'customer.io Customer.io', 'braze.com Braze', 'klaviyo.com Klaviyo', 'onesignal.com OneSignal']],
  ['looks for bots', 'Tells people from programs', ['recaptcha.net Google reCAPTCHA', 'hcaptcha.com hCaptcha', 'challenges.cloudflare.com Cloudflare Turnstile', 'arkoselabs.com Arkose Labs', 'datadome.co DataDome', 'fingerprint.com Fingerprint', 'fpjs.io Fingerprint']],
  ['takes payments', 'Takes payments', ['stripe.com Stripe', 'stripe.network Stripe', 'paypal.com PayPal', 'paddle.com Paddle']],
  ['signs people in', 'Signs people in, or measures ads', ['facebook.com Meta']],
  ['signs people in', 'Signs people in', ['accounts.google.com Google', 'auth0.com Auth0', 'clerk.com Clerk', 'clerk.dev Clerk', 'workos.com WorkOS', 'stytch.com Stytch']],
];
const KNOWN = new Map(KINDS.flatMap(([, does, list]) => list.map((l) => { const at = l.indexOf(' '); return [l.slice(0, at), { of: l.slice(at + 1), does }] as const; })));
/** Whose address it is, for the ones that are on many pages. */
export function known(host: string): Known | undefined {
  for (let h = host; h.includes('.'); h = h.slice(h.indexOf('.') + 1)) { const k = KNOWN.get(h); if (k) return k; }
  return undefined;
}
const TWO = /\.(?:co|com|net|org|gov|edu|ac|or|ne|go)\.[a-z]{2}$/;
/** The part of an address somebody had to register: chat.shop.co.uk belongs to shop.co.uk. */
export const registered = (host: string): string => (/^[\d.]+$|:/.test(host) ? host : host.split('.').slice(TWO.test(host) ? -3 : -2).join('.'));

const ORDER: readonly Is[] = ['none', 'unread', 'some', 'all'];
const LEAST = 14, DEEP = 3, text = new TextDecoder('utf-8', { fatal: true }), wide = new TextDecoder('utf-16le', { fatal: true });
const flat = (s: string) => s.toLowerCase().replace(/[\s\u00a0]+/g, ' ');
/** The longest piece of the sentence that stands in a text, beginning at one of its words; null under fourteen characters. */
export function piece(s: string, words: string): { chars: number; starts: number } | null {
  let best: { chars: number; starts: number } | null = null;
  for (let a = 0; a >= 0 && words.length - a >= LEAST; a = words.indexOf(' ', a) + 1 || -1) {
    if (best && words.length - a <= best.chars) break;
    if (!s.includes(words.slice(a, a + LEAST))) continue;
    let lo = LEAST, hi = words.length - a;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s.includes(words.slice(a, a + m))) lo = m; else hi = m - 1; }
    if (!best || lo > best.chars) best = { chars: lo, starts: a };
  }
  return best;
}

const decode = (b: Uint8Array): string | null => {
  if (b.length > 8 && b[1] === 0 && b[3] === 0 && b[5] === 0) try { return wide.decode(b.subarray(0, b.length & ~1)); } catch { /* not that */ }
  try { const s = text.decode(b); return odd(s) ? null : s; } catch { return null; }
};
/** Made of more than letters: what a program packed, and not what one wrote down. */
const odd = (s: string): boolean => { let n = 0; const end = Math.min(s.length, 4000); for (let i = 0; i < end; i++) { const c = s.charCodeAt(i); if ((c < 32 && c !== 9 && c !== 10 && c !== 13) || c === 0xfffd || (c > 126 && c < 160)) n++; } return n > end * 0.02; };
const fromBase64 = (s: string): Uint8Array | null => { try { return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')), (c) => c.charCodeAt(0)); } catch { return null; } };
async function unpack(b: Uint8Array): Promise<Uint8Array | null> {
  const as = b[0] === 0x1f && b[1] === 0x8b ? 'gzip' : b[0] === 0x78 && ((b[0] << 8) | b[1]) % 31 === 0 ? 'deflate' : null;
  if (!as) return null;
  try { return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream(as))).arrayBuffer()); } catch { return null; }
}
/** The same words, written the other ways a program writes them: %20 for a space, \u0041 for an A. */
function plainer(s: string): string[] {
  const out = [s]; let j = s;
  for (let i = 0; i < DEEP && j.includes('\\'); i++) { j = j.replace(/\\(?:u([0-9a-fA-F]{4})|([nrt])|(.))/g, (_, u: string, w: string, c: string) => (u ? String.fromCharCode(parseInt(u, 16)) : w ? ' ' : c)); out.push(j); }
  for (const t of [s, j]) { let u = t; for (let i = 0; i < DEEP && /%[0-9a-fA-F]{2}/.test(u); i++) { u = u.replace(/\+/g, ' ').replace(/(?:%[0-9a-fA-F]{2})+/g, (m) => { try { return decodeURIComponent(m); } catch { return m; } }); out.push(u); } }
  if (/\w\+\w/.test(s) && !s.includes('%')) out.push(s.replace(/\+/g, ' '));
  return [...new Set(out)];
}
interface Bit { s: string; how: How }
/** Everything that can be read in what was sent, and whether something stood in it that can't. */
async function opened(what: string | Uint8Array, how: How = 'plain', deep = DEEP): Promise<{ bits: Bit[]; dark: boolean }> {
  if (typeof what !== 'string') {
    const un = await unpack(what); if (un) return opened(un, 'packed', deep);
    const s = decode(what); return s === null ? { bits: [], dark: what.length > 0 } : opened(s, how, deep);
  }
  if (odd(what)) { const b = /^[\u0000-\u00ff]*$/.test(what) ? await unpack(Uint8Array.from(what, (c) => c.charCodeAt(0))) : null; return b ? opened(b, 'packed', deep) : { bits: [{ s: what, how }], dark: true }; }
  const ways = plainer(what), bits: Bit[] = ways.map((s) => ({ s, how })); let dark = false;
  if (deep > 0) for (const m of new Set(ways.flatMap((s) => s.match(/[A-Za-z0-9+/_-]{24,}={0,2}/g) ?? []))) {
    if (/^(?:[0-9a-f]{2}){16,}$/i.test(m)) { const b = Uint8Array.from(m.match(/../g)!, (h) => parseInt(h, 16)), s = decode(b); if (s) { bits.push({ s, how: 'hex' }); continue; } }
    const b = fromBase64(m), more = b && await opened(b, 'base64', deep - 1);
    if (more?.bits.length) bits.push(...more.bits);
    // A short one is a number somebody gave a visit, and not a place to put words.
    if (more?.dark && m.length > 200) dark = true;
  }
  return { bits, dark };
}

interface Header { name?: string; value?: string }
interface Entry { startedDateTime?: string; request?: { url?: string; method?: string; bodySize?: number; headers?: Header[]; postData?: { text?: string; encoding?: string; params?: { name?: string; value?: string }[] } }; _webSocketMessages?: { type?: string; time?: number; opcode?: number; data?: string }[]; _resourceType?: string }
const QUIET = /^(?::|accept|user-agent$|sec-|content-(?:type|length)$|host$|connection$|cookie$|cache-control$|pragma$|priority$|dnt$|if-)/i;
const masked = (m: string) => m.replace(/^(.)[^@]*@(.)[^.]*/, '$1\u2026@$2\u2026');
export const NOT_A_RECORDING = 'That isn\u2019t a recording of a browser\u2019s traffic. It is a file that ends in .har and comes out of the Network tab.';
export const TOO_SHORT = 'Put in the sentence you typed there, at least fourteen characters of it.';

/** What a recording says: every address the page called, and whether the sentence was in what it was sent. */
export async function heard(har: string, sentence: string): Promise<Trail> {
  const words = flat(sentence).trim(); if (words.length < LEAST) throw new Error(TOO_SHORT);
  let log: { entries?: Entry[]; pages?: { title?: string }[] } | undefined;
  try { log = (JSON.parse(har) as { log?: typeof log }).log; } catch { /* said below */ }
  const entries = (Array.isArray(log?.entries) ? log.entries : []).filter((e) => /^(?:https?|wss?):/.test(e?.request?.url ?? ''));
  if (entries.length === 0) throw new Error(NOT_A_RECORDING);
  const time = (e: Entry) => Date.parse(e.startedDateTime ?? ''), all = entries.map(time).filter(Number.isFinite), zero = all.length ? Math.min(...all) : 0;
  const hostOf = (u?: string) => { try { return new URL(u ?? '').hostname.toLowerCase(); } catch { return ''; } };
  const site = hostOf(log?.pages?.[0]?.title) || hostOf(entries.find((e) => e._resourceType === 'document')?.request?.url) || hostOf(entries[0].request!.url), mine = registered(site);
  const hosts = new Map<string, Host>(); let last = 0, since = performance.now();
  for (const e of entries) {
    // A long recording takes seconds to read, and the page stays alive meanwhile.
    if (performance.now() - since > 40) { await new Promise((r) => setTimeout(r, 0)); since = performance.now(); }
    const r = e.request!, name = hostOf(r.url), at = Number.isFinite(time(e)) ? time(e) - zero : 0; if (!name) continue;
    const own = registered(name) === mine, is = known(name), h = hosts.get(name) ?? { host: name, calls: 0, own, ...(is && !own ? { is } : {}), got: [], unread: 0, mails: [], beats: [] }; hosts.set(name, h); h.calls++; last = Math.max(last, at);
    const sent: { place: Place; what: string | Uint8Array; at: number }[] = [{ place: 'address', what: r.url!, at }];
    for (const x of r.headers ?? []) if (x.name && x.value && !QUIET.test(x.name)) sent.push({ place: 'header', what: x.value, at });
    const p = r.postData, body = p?.text || (p?.params ?? []).map((x) => `${x.name}=${x.value}`).join('&');
    if (body) sent.push({ place: 'body', what: p?.encoding === 'base64' ? fromBase64(body) ?? body : body, at });
    else if ((r.bodySize ?? 0) > 0 && r.method !== 'GET') { h.unread++; h.beats.push({ at, is: 'unread' }); }
    for (const m of e._webSocketMessages ?? []) if (m.type === 'send' && m.data) { const t = m.time ? Math.round(m.time * 1000 - zero) : at; last = Math.max(last, t); sent.push({ place: 'socket', what: m.opcode === 2 ? fromBase64(m.data) ?? m.data : m.data, at: t }); }
    const beats = new Map<number, Is>([[at, 'none']]), worse = (t: number, is: Is) => { if (ORDER.indexOf(is) > ORDER.indexOf(beats.get(t) ?? 'none')) beats.set(t, is); else if (!beats.has(t)) beats.set(t, is); };
    for (const s of sent) {
      const { bits, dark } = await opened(s.what); let best: Got | null = null;
      for (const b of bits) { const f = piece(flat(b.s), words); if (f && (!best || f.chars > best.chars)) best = { at: s.at, place: s.place, how: b.how, ...f }; }
      if (best) { h.got.push(best); worse(s.at, best.chars === words.length ? 'all' : 'some'); } else if (dark && s.place !== 'address' && s.place !== 'header') { h.unread++; worse(s.at, 'unread'); } else worse(s.at, 'none');
      for (const b of bits) for (const m of b.s.match(/[\w.+-]{2,40}@[a-z\d-]{2,40}(?:\.[a-z]{2,12}){1,2}\b/gi) ?? []) { const k = masked(m.toLowerCase()); if (!h.mails.includes(k)) h.mails.push(k); }
    }
    for (const [t, is] of beats) h.beats.push({ at: t, is });
  }
  const rank = (h: Host) => Math.max(0, ...h.got.map((g) => g.chars)) * 10 + (h.unread ? 2 : 0) + (h.own ? 0 : 1), list = [...hosts.values()].sort((a, b) => rank(b) - rank(a) || b.calls - a.calls);
  for (const h of list) { h.got.sort((a, b) => a.at - b.at); h.beats.sort((a, b) => a.at - b.at); }
  const every = list.flatMap((h) => h.got.map((g) => ({ h, g }))), whole = every.filter(({ g }) => g.chars === words.length).sort((a, b) => a.g.at - b.g.at)[0];
  // Only the beginning of it, and before the whole was sent: it went while somebody was still typing.
  const first = whole && every.filter(({ g }) => g.starts === 0 && g.chars < words.length && g.at < whole.g.at).sort((a, b) => a.g.at - b.g.at)[0];
  return { site, words, hosts: list, calls: entries.length, lasted: last, early: first ? { host: first.h.host, said: words.slice(0, first.g.chars), before: whole.g.at - first.g.at } : null };
}
/** It had the whole sentence, some of it, something that can't be read, or nothing. */
export const state = (h: Host, words: string): Is => { const most = Math.max(0, ...h.got.map((g) => g.chars)); return most >= words.length ? 'all' : most > 0 ? 'some' : h.unread ? 'unread' : 'none'; };

const WHO = ['My walrus', 'Our goose', 'Her llama', 'A heron', 'Their otter', 'His tortoise', 'My ferret', 'Our badger'], NAME = ['Bartholomew', 'Clementine', 'Ignatius', 'Philippa', 'Leopold', 'Winifred', 'Ambrose', 'Henrietta'], DID = ['misplaced', 'repainted', 'auctioned', 'alphabetized', 'borrowed', 'polished', 'buried', 'photographed'], WHAT = ['umbrellas', 'trombones', 'teaspoons', 'lanterns', 'harpsichords', 'doorknobs', 'accordions', 'marmalades'];
/** A sentence nobody has typed before, so that wherever it turns up it is this one. */
export function sentence(random: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32): string {
  const one = (l: string[]) => l[Math.floor(random() * l.length)];
  return `${one(WHO)} ${one(NAME)} ${one(DID)} ${1000 + Math.floor(random() * 9000)} ${one(WHAT)}`;
}

/** What a file says in one line, and what that is about. */
export function summed(t: Trail): { got: Host[]; part: Host[]; dark: Host[]; says: string } {
  const of = (is: Is) => t.hosts.filter((h) => state(h, t.words) === is), got = of('all'), part = of('some'), dark = of('unread'), n = got.length + part.length;
  const others = [...got, ...part].filter((h) => !h.own).length;
  return { got, part, dark, says: n === 0 ? (dark.length ? 'Your words weren\u2019t found' : 'Nobody got your words') : n === 1 && others === 0 ? `Only ${[...got, ...part][0].host} got your words` : `${n} ${n === 1 ? 'address' : 'addresses'} got ${got.length ? '' : 'some of '}your words` };
}
const NUM = (n: number) => n.toLocaleString('en-US');
/** "12 seconds", "1 minute", for how long something took. */
export const took = (ms: number): string => (ms < 950 ? 'less than a second' : ms < 59_500 ? `${Math.round(ms / 1000)} second${Math.round(ms / 1000) === 1 ? '' : 's'}` : `${Math.round(ms / 60_000)} minute${Math.round(ms / 60_000) === 1 ? '' : 's'}`);
/** What one address had, in words. */
export function had(h: Host, words: string): string {
  const is = state(h, words), whole = h.got.filter((x) => x.chars >= words.length).length, n = whole || h.got.length, bits = whole ? h.got.length - whole : 0, g = h.got.find((x) => x.chars === Math.max(...h.got.map((y) => y.chars))), how = g?.how === 'base64' ? ', written in base64' : g?.how === 'hex' ? ', written as numbers' : g?.how === 'packed' ? ', packed' : '', where = g?.place === 'address' ? ' inside the web address' : g?.place === 'header' ? ' in a header' : '';
  if (is === 'none') return 'None of it';
  if (is === 'unread') return h.unread === 1 ? 'One box that can\u2019t be read here' : `${NUM(h.unread)} boxes that can\u2019t be read here`;
  return `${is === 'all' ? 'All of it' : `\u201c${words.slice(g!.starts, g!.starts + g!.chars).trim()}\u201d`}${where}${how}${n > 1 ? `, ${NUM(n)} times` : ''}${bits ? `, and ${bits === 1 ? 'a piece' : `${NUM(bits)} pieces`} before` : ''}`;
}
