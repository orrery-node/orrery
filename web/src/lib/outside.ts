// Whether an address someone is about to list answers from outside their own network. An operator who tries it from
// the machine itself can be told yes by a modem that only turns their own traffic around, or no by one that will not;
// this server is somewhere else, so what it sees is what a router sees. It asks one thing, GET <address>/health, only
// of addresses on the public internet, follows no redirect and gives back what it made of the answer, never the answer.
import { lookup as dnsLookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { forgetting, letGo } from './forget.ts';

const notPublic = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) notPublic.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]] as const) notPublic.addSubnet(net, bits, 'ipv6');
const unicast = new BlockList();
unicast.addSubnet('2000::', 3, 'ipv6');

/** Whether an IP address is one anyone on the internet can use. IPv6 forms that carry an IPv4 address are not. */
export function publicIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !notPublic.check(ip, 'ipv4');
  return kind === 6 && unicast.check(ip, 'ipv6') && !notPublic.check(ip, 'ipv6');
}

export type Seen =
  | { kind: 'node'; ms: number; models: number; upstream: 'up' | 'down'; provider: string }
  | { kind: 'other'; status: number }
  | { kind: 'bad_address' | 'private' | 'name' | 'refused' | 'silent' | 'certificate' | 'no_tls' | 'cut' };

/** The address as typed, as the URL a node's /health is at; null when it is not one a listing could name. */
export function healthUrl(typed: string): URL | null {
  const t = typed.trim();
  if (!t || t.length > 200 || /\s/.test(t)) return null;
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
  const port = u.port ? Number(u.port) : null;
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || u.search || u.hash) return null;
  if (port !== null && port !== 80 && port !== 443 && port < 1024) return null;
  if (!/^[\w./~-]*$/.test(u.pathname)) return null;
  u.pathname = `${u.pathname.replace(/\/+$/, '').replace(/\/health$/, '')}/health`;
  return u;
}

// A node's /health is a few hundred bytes; anything much longer is something else.
const MOST = 16_384;
const CERT = /^(CERT_|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO_|ERR_TLS_CERT|HOSTNAME_MISMATCH)/;

function failed(code: string): Seen {
  if (code === 'EPRIVATE') return { kind: 'private' };
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'ENODATA') return { kind: 'name' };
  if (code === 'ECONNREFUSED') return { kind: 'refused' };
  if (CERT.test(code)) return { kind: 'certificate' };
  if (code === 'EPROTO' || code.startsWith('ERR_SSL')) return { kind: 'no_tls' };
  if (code === 'ECONNRESET' || code.startsWith('HPE_')) return { kind: 'cut' };
  return { kind: 'silent' };
}

/** One GET of an address, given up on after a while. `allow` judges every address the name resolves to at the moment of
 * connecting, so a name cannot pass the check and then lead somewhere else. */
export function askOutside(url: URL, o: { allow?: (ip: string) => boolean; timeoutMs?: number; headers?: Record<string, string> } = {}): Promise<{ status: number; body: string; ms: number } | { code: string }> {
  const allow = o.allow ?? publicIp;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !allow(host)) return Promise.resolve({ code: 'EPRIVATE' });
  const guarded: LookupFunction = (name, opts, cb) => {
    dnsLookup(name, { all: true }, (e, found) => {
      if (e) return cb(e, '', 0);
      if (!found.length || found.some((a) => !allow(a.address))) return cb(Object.assign(new Error('not a public address'), { code: 'EPRIVATE' }), '', 0);
      if (opts.all) return (cb as unknown as (e: null, a: typeof found) => void)(null, found);
      cb(null, found[0].address, found[0].family);
    });
  };
  return new Promise((done) => {
    const t0 = Date.now();
    const req = (url.protocol === 'https:' ? https : http).request(url, { method: 'GET', agent: false, lookup: guarded, headers: { accept: 'application/json', 'user-agent': 'orrerynode.com address check', ...o.headers } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => {
        body += c;
        if (body.length > MOST) res.destroy();
      });
      res.on('close', () => {
        clearTimeout(timer);
        if (!res.complete && body.length <= MOST) return done({ code: 'ECONNRESET' });
        done({ status: res.statusCode ?? 0, body, ms: Date.now() - t0 });
      });
    });
    const timer = setTimeout(() => {
      done({ code: 'ETIMEDOUT' });
      req.destroy();
    }, o.timeoutMs ?? 8_000);
    req.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      done({ code: e.code ?? '' });
    });
    req.end();
  });
}

/** Asks the address for its /health, marked as the operator's own check so that a node does not count it as a router
 * that found it. */
export async function seenFromOutside(url: URL, o: { allow?: (ip: string) => boolean; timeoutMs?: number } = {}): Promise<Seen> {
  const a = await askOutside(url, { ...o, headers: { 'x-orrery-own-check': '1' } });
  if ('code' in a) return failed(a.code);
  try {
    const h = JSON.parse(a.body) as { ok?: unknown; provider?: unknown; models?: unknown; upstream?: unknown };
    if (a.status === 200 && h.ok === true && typeof h.provider === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(h.provider))
      return { kind: 'node', ms: a.ms, models: Number.isInteger(h.models) ? Number(h.models) : 0, upstream: h.upstream === 'down' ? 'down' : 'up', provider: h.provider };
  } catch {
    // Not the JSON a node answers with: something else is there.
  }
  return { kind: 'other', status: a.status };
}

/** What it means and what to do about it, in a sentence or two. */
export function seenSentence(s: Seen): { ok: boolean; text: string } {
  switch (s.kind) {
    case 'node':
      return s.upstream === 'up'
        ? { ok: true, text: `Routers can reach it. Your node answered from outside in ${s.ms} ms with ${s.models} ${s.models === 1 ? 'model' : 'models'}, and its model server is up.` }
        : { ok: false, text: `The address works: your node answered from outside in ${s.ms} ms. Its model server is not answering it, so start that and check again.` };
    case 'other':
      return { ok: false, text: `Something answered (HTTP ${s.status}), but not an Orrery node. Point the address at the port in "listen" of your provider.json, 7272 unless you changed it, and make sure orrery provider start is running.` };
    case 'private':
      return { ok: false, text: 'That address only works inside your own network. Routers need one that works from anywhere.' };
    case 'name':
      return { ok: false, text: 'That name leads nowhere yet. A new DNS record can take a few minutes to show up.' };
    case 'refused':
      return { ok: false, text: 'The machine is there, but nothing is listening on that port. Start the node, and check the port in the address.' };
    case 'silent':
      return { ok: false, text: 'No answer in eight seconds. A firewall or a modem is usually in the way: open the port, or forward it to the machine with the node.' };
    case 'certificate':
      return { ok: false, text: 'It answers, but its HTTPS certificate does not hold for that name, so routers would turn away.' };
    case 'no_tls':
      return { ok: false, text: 'It answers, but not with HTTPS. A node speaks plain HTTP by itself: put something that handles HTTPS in front of it.' };
    case 'cut':
      return { ok: false, text: 'The connection opened and was cut before an answer. Check what sits in front of the node.' };
    default:
      return { ok: false, text: 'That does not look like an address. It should look like https://gpu.example.com.' };
  }
}

/** Who may ask right now: so many from one address in a window, so many a day in all, so many at the same time. */
export function turns(o: { each: number; windowMs: number; perDay: number; atOnce: number }) {
  const asked = new Map<string, number[]>();
  forgetting((now) => letGo(asked, o.windowMs, now));
  let day = { key: '', n: 0 };
  let open = 0;
  return (who: string, now: number): { no: string } | { done: () => void } => {
    const key = new Date(now).toISOString().slice(0, 10);
    if (day.key !== key) day = { key, n: 0 };
    for (const [k, at] of asked) if (now - at[at.length - 1] >= o.windowMs) asked.delete(k);
    const mine = (asked.get(who) ?? []).filter((t) => now - t < o.windowMs);
    if (mine.length >= o.each) return { no: `${o.each} checks in ${Math.round(o.windowMs / 60_000)} minutes is the most from one place. Try again in a little while.` };
    if (day.n >= o.perDay) return { no: 'This page has done its checks for today. It starts again at 00:00 UTC.' };
    if (open >= o.atOnce) return { no: 'A few checks are running already. Try again in a few seconds.' };
    asked.set(who, [...mine, now]);
    day.n += 1;
    open += 1;
    let over = false;
    return { done: () => void (over || ((over = true), (open -= 1))) };
  };
}
