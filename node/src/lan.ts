import { createSocket, type Socket } from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { PublicKey } from '@solana/web3.js';
import { ed25519Verify, type Sign } from './keys.ts';
import { usd } from './pricing.ts';

/** A node on the same network saying where it can be reached there: its listing, a URL on that network, and when,
 * signed with the node key on its listing. A router that hears it reads the listing on chain by address and, when the
 * node key on it signed this, sends that node's requests to the URL on the network instead of the one on chain. */
export type Beacon = { lan: 1; listing: string; url: string; at: number; sig: string };

/** How often a node says where it is, and how long a router keeps to what it heard. */
export const LAN_EVERY_MS = 15_000;
export const LAN_FRESH_MS = 2 * 60_000;
/** The port a router listens on and a node says where it is on, when neither names one. */
export const LAN_PORT = 7373;
const MAX_BYTES = 1_024;
/** How many listings a router keeps from its network at once: anything past that is dropped until one goes quiet. */
export const LAN_MAX_HEARD = 256;
/** How many routers a router keeps from its network at once. */
export const LAN_MAX_ROUTERS = 64;
const base58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** A LAN flag's value on the command line: the word after it, or `bare` when the flag stands alone (the next word is
 * another flag, or there is none); undefined when the flag is not given. With `bare` null the flag needs a value and
 * says what kind. */
export function lanFlag(argv: string[], name: string, bare: string | null): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  if (v !== undefined && !v.startsWith('--')) return v;
  if (bare === null) throw new Error(`--${name} needs host:port: a router's --lan-listen address, or the network's broadcast address (for example 192.168.1.255:${LAN_PORT}); several, comma separated, where the network drops broadcasts`);
  return bare;
}

/** The bytes a node key signs: a fixed prefix and the listing, URL and time in a fixed key order. */
export function beaconMessage(listing: string, url: string, at: number): Uint8Array {
  return Buffer.concat([Buffer.from('orrery/lan/1'), Buffer.from(JSON.stringify({ listing, url, at }))]);
}

export function signBeacon(listing: string, url: string, at: number, sign: Sign): Beacon {
  return { lan: 1, listing, url, at, sig: Buffer.from(sign(beaconMessage(listing, url, at))).toString('base64') };
}

/** A datagram read as a beacon, or null: anything else on the port is dropped without a word. */
export function parseBeacon(bytes: Buffer | string): Beacon | null {
  if (bytes.length > MAX_BYTES) return null;
  let j: Partial<Beacon>;
  try {
    j = JSON.parse(bytes.toString()) as Partial<Beacon>;
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object' || j.lan !== 1 || typeof j.listing !== 'string' || !base58.test(j.listing)) return null;
  if (typeof j.url !== 'string' || j.url.length > 200 || typeof j.at !== 'number' || !Number.isSafeInteger(j.at) || typeof j.sig !== 'string') return null;
  try {
    const u = new URL(j.url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return { lan: 1, listing: j.listing, url: j.url.replace(/\/$/, ''), at: j.at, sig: j.sig };
}

/** A router on the same network saying where its shared notes are (--lan-announce with --share-notes): its session key,
 * the one that signs those notes, the URL to read them at, and when, signed with that same key. */
export type RouterBeacon = { lan: 1; router: string; url: string; at: number; sig: string };

export function routerBeaconMessage(router: string, url: string, at: number): Uint8Array {
  return Buffer.concat([Buffer.from('orrery/lan-router/1'), Buffer.from(JSON.stringify({ router, url, at }))]);
}

export function signRouterBeacon(router: string, url: string, at: number, sign: Sign): RouterBeacon {
  return { lan: 1, router, url, at, sig: Buffer.from(sign(routerBeaconMessage(router, url, at))).toString('base64') };
}

/** A datagram read as a router's beacon, or null. */
export function parseRouterBeacon(bytes: Buffer | string): RouterBeacon | null {
  if (bytes.length > MAX_BYTES) return null;
  let j: Partial<RouterBeacon>;
  try {
    j = JSON.parse(bytes.toString()) as Partial<RouterBeacon>;
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object' || j.lan !== 1 || typeof j.router !== 'string' || !base58.test(j.router)) return null;
  if (typeof j.url !== 'string' || j.url.length > 200 || typeof j.at !== 'number' || !Number.isSafeInteger(j.at) || typeof j.sig !== 'string') return null;
  try {
    const u = new URL(j.url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return { lan: 1, router: j.router, url: j.url.replace(/\/$/, ''), at: j.at, sig: j.sig };
}

/** Whether the router key in the beacon signed it, and it is recent. */
export function routerBeaconSigned(b: RouterBeacon, now = Date.now()): boolean {
  if (Math.abs(now - b.at) > LAN_FRESH_MS) return false;
  let key: Uint8Array;
  try {
    key = new PublicKey(b.router).toBytes();
  } catch {
    return false;
  }
  return ed25519Verify(key, routerBeaconMessage(b.router, b.url, b.at), Buffer.from(b.sig, 'base64'));
}

/** Whether the node key on the listing signed this beacon, and it is recent: a beacon copied and sent again later is
 * no longer believed after LAN_FRESH_MS. */
export function beaconSigned(b: Beacon, nodeKey: PublicKey, now = Date.now()): boolean {
  if (Math.abs(now - b.at) > LAN_FRESH_MS) return false;
  return ed25519Verify(nodeKey.toBytes(), beaconMessage(b.listing, b.url, b.at), Buffer.from(b.sig, 'base64'));
}

/** `[host:]port` for a router to listen on (any interface when no host is given), or `host:port` for a node to say
 * where it is to (a router's address, or the network's broadcast address). */
export function lanAddress(spec: string, fallbackHost: string | null): { host: string; port: number } {
  const m = /^(?:(.+):)?(\d{1,5})$/.exec(spec.trim());
  const host = m?.[1] ?? fallbackHost;
  const port = Number(m?.[2]);
  if (!m || !host || !Number.isInteger(port) || port < (fallbackHost ? 0 : 1) || port > 65_535) throw new Error(`${spec} is not ${fallbackHost ? '[host:]port' : 'host:port'} (for example ${fallbackHost ? '7373' : '192.168.1.255:7373'})`);
  return { host, port };
}

/** How many addresses one --lan-announce may name. */
export const LAN_MAX_TARGETS = 16;

/** Where a node or a router says it is: one `host:port`, or several comma separated (each router's --lan-listen, for a
 * network that drops broadcasts), each named once. */
export function lanTargets(spec: string): { host: string; port: number }[] {
  const parts = [...new Set(spec.split(',').map((p) => p.trim()).filter(Boolean))];
  if (!parts.length) throw new Error(`${spec} names no address (for example 192.168.1.255:7373, or 192.168.1.30:7373,192.168.1.31:7373)`);
  if (parts.length > LAN_MAX_TARGETS) throw new Error(`--lan-announce names ${parts.length} addresses; at most ${LAN_MAX_TARGETS}, or the network's broadcast address`);
  return parts.map((p) => lanAddress(p, null));
}

/** This computer's first address on a network outside itself, for the URL a node says it is at, or null when it has none. */
export function networkAddress(): string | null {
  for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return null;
}

/** --lan-listen on a loopback address: only this computer can reach it, so no node or router elsewhere on the network
 * is heard. Null when it listens on the network. */
export function lanListenHereLine(listening: string | null): string | null {
  if (!listening) return null;
  const host = listening.slice(0, listening.lastIndexOf(':'));
  if (!(host === 'localhost' || host.startsWith('127.') || host === '::1')) return null;
  return `listening on ${listening} only: no node or router on another computer can be heard there; give --lan-listen a port alone (every interface) or this computer's address on the network`;
}

/** What a node says on its network, as `orrery provider status` and its console show it. */
export type Announcing = { to: string; url: string; sent: number; at: number | null; answered?: number; listensOnly?: string | null; leaning?: Leaning[]; holdersOnly?: { shared: number; refused: number } };

/** A router that sent requests to a node at its address on this network: the router's session key (the one its
 * beacons on this network are signed with), how many it got answered there, and when last; `held`, how many of those
 * went at a $OREY holder price, so its wallet held $OREY. */
export type Leaning = { router: string; answered: number; at: number; held?: number; saved?: string };

/** `orrery provider status`: where this node says it is on its network, to whom, and how many beacons went out. */
export function announceLine(a: Announcing, now = Date.now()): string {
  const last = a.at === null ? 'none sent yet' : `${a.sent} sent, the last ${Math.max(0, Math.round((now - a.at) / 1000))} s ago`;
  return `  on this network       saying where it is to ${a.to.split(',').map((t) => t.trim()).join(', ')} every ${LAN_EVERY_MS / 1000} s, signed with the node key: routers there reach it at ${a.url} (${last})`;
}

/** The node console's sentence for --lan-announce, or nothing when the node does not say where it is. Self-contained:
 * the console page inlines it. */
export function lanSentence(a: { to: string; url: string; sent: number; at: number | null } | null | undefined, now: number): string {
  if (!a) return '';
  const last = a.at === null ? 'none sent yet' : a.sent + ' sent, the last ' + Math.max(0, Math.round((now - a.at) / 1000)) + ' s ago';
  return 'On this network: saying where this node is to ' + a.to.split(',').map((t) => t.trim()).join(', ') + ' every 15 s, signed with the node key; routers there reach it at ' + a.url + ' (' + last + ').';
}

/** Whether a request came in through the address a node gives routers on its network (--lan-url, or the one it made):
 * the Host it was sent to is that address's host and port. */
export function cameViaLan(host: string | string[] | undefined, a: { url: string } | null | undefined): boolean {
  if (!a || typeof host !== 'string' || !host) return false;
  try {
    return new URL(a.url).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

/** Whether a node that says it is at `url` on its network listens only on this computer (`bound`, a loopback address),
 * so no router there could reach it. */
export function listensOnlyHere(bound: string, url: string): boolean {
  const loop = (h: string) => h === 'localhost' || h.startsWith('127.') || h === '::1';
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  return loop(bound) && !loop(host);
}

/** What the node says, once at start, when it tells its network an address it cannot be reached at. */
export function listensOnlyLine(bound: string, url: string): string {
  return `this node listens on ${bound} only, so routers on this network cannot reach it at ${url}: set "host": "0.0.0.0" in its config (or its address on this network) and start it again`;
}

/** `orrery provider status`: the same, or nothing. */
export function listensOnlyStatusLine(a: { url: string; listensOnly?: string | null } | null | undefined): string | null {
  if (!a || !a.listensOnly) return null;
  return `  on this network       but it listens on ${a.listensOnly} only: routers there cannot reach ${a.url} (set "host": "0.0.0.0" in its config)`;
}

/** The node console's sentence for the same, or nothing. Self-contained: the console page inlines it. */
export function listensOnlySentence(a: { url: string; listensOnly?: string | null } | null | undefined): string {
  if (!a || !a.listensOnly) return '';
  return 'But this node listens on ' + a.listensOnly + ' only, so routers there cannot reach ' + a.url + ': set "host": "0.0.0.0" in its config.';
}

/** `orrery provider status`: how many requests came in through the node's address on its network, or nothing when none. */
export function lanAnsweredLine(a: { url: string; answered?: number } | null | undefined): string | null {
  if (!a || !a.answered) return null;
  return `  on this network       ${a.answered} request${a.answered === 1 ? '' : 's'} answered at ${a.url} since the node started`;
}

/** The node console's sentence for the same, or nothing. Self-contained: the console page inlines it. */
export function lanAnsweredSentence(a: { url: string; answered?: number } | null | undefined): string {
  if (!a || !a.answered) return '';
  return a.answered + ' request' + (a.answered === 1 ? '' : 's') + ' answered at ' + a.url + ' since the node started.';
}

/** Counts an answer a router got from this node at its address on this network, whether it went at a $OREY holder
 * price (`off`), and what that price took off it against the list price (`given`, kept as `saved` on the router); the
 * routers leaning hardest come first, and at most LAN_MAX_ROUTERS are kept. */
export function leanOn(a: Announcing, router: string, now = Date.now(), off = 0, given = 0n): void {
  const list = a.leaning ?? [];
  const r = list.find((x) => x.router === router);
  const addSaved = (was: string | undefined): string | undefined => (off > 0 && given > 0n ? usd(BigInt(Math.round(Number(was ?? '0') * 1e6)) + given) : was);
  if (r) {
    r.answered += 1;
    r.at = now;
    if (off > 0) r.held = (r.held ?? 0) + 1;
    const saved = addSaved(r.saved);
    if (saved) r.saved = saved;
  } else {
    const saved = addSaved(undefined);
    list.push({ router, answered: 1, at: now, ...(off > 0 ? { held: 1 } : {}), ...(saved ? { saved } : {}) });
  }
  list.sort((x, y) => y.answered - x.answered || y.at - x.at);
  a.leaning = list.slice(0, LAN_MAX_ROUTERS);
}

/** How many of the routers leaning on a node hold $OREY, as the lines below put it: ", holding $OREY" for the one
 * router, ", all 3 holding $OREY", ", 2 of them holding $OREY", or nothing when none got a holder price. The console's
 * sentence below says the same in its own words, being inlined in the page on its own. */
export function leaningHeldBit(list: { held?: number }[]): string {
  const n = list.length;
  const held = list.filter((r) => r.held).length;
  if (!held) return '';
  return n === 1 ? ', holding $OREY' : held === n ? ', all ' + n + ' holding $OREY' : ', ' + held + ' of them holding $OREY';
}

/** `orrery provider status`: which routers on this network lean on this node, by their keys, and which of them hold
 * $OREY, with how many of their answers went at the holder price; nothing when none lean on it. */
export function lanLeaningLine(a: { url: string; leaning?: Leaning[] } | null | undefined): string | null {
  const list = a?.leaning ?? [];
  if (!list.length) return null;
  const shown = list.slice(0, 3).map((r) => `${r.router.slice(0, 4)}\u2026${r.router.slice(-4)} (${r.answered} answer${r.answered === 1 ? '' : 's'}${r.held ? `, ${r.held} at the $OREY holder price${r.saved ? `, $${r.saved} off` : ''}` : ''})`).join(', ');
  return `  on this network       ${list.length} router${list.length === 1 ? '' : 's'} here lean${list.length === 1 ? 's' : ''} on it${leaningHeldBit(list)}: ${shown}${list.length > 3 ? `, and ${list.length - 3} more` : ''}`;
}

/** `orrery provider status`: the router on this network that asked this node last, and how long ago, or nothing. */
export function lanLastAskedLine(a: { url: string; leaning?: Leaning[] } | null | undefined, now = Date.now()): string | null {
  const list = a?.leaning ?? [];
  if (!list.length) return null;
  const last = list.reduce((x, y) => (y.at > x.at ? y : x));
  const ago = Math.max(0, now - last.at);
  return `  on this network       last asked by ${last.router.slice(0, 4)}\u2026${last.router.slice(-4)} ${ago < 60_000 ? 'under a minute' : `${Math.floor(ago / 60_000)} min`} ago`;
}

/** The node console's sentence for the same, or nothing. Self-contained: the console page inlines it. */
export function lanLastAskedSentence(a: { leaning?: { router: string; at: number }[] } | null | undefined, now: number): string {
  const list = (a && a.leaning) || [];
  if (!list.length) return '';
  const last = list.reduce((x, y) => (y.at > x.at ? y : x));
  const ago = Math.max(0, now - last.at);
  return 'Last asked on this network by ' + last.router.slice(0, 4) + '\u2026' + last.router.slice(-4) + ', ' + (ago < 60000 ? 'under a minute' : Math.floor(ago / 60000) + ' min') + ' ago.';
}

/** The node console's sentence for the same, or nothing. Self-contained: the console page inlines it. */
export function lanLeaningSentence(a: { leaning?: { router: string; answered: number; held?: number; saved?: string }[] } | null | undefined): string {
  const list = (a && a.leaning) || [];
  if (!list.length) return '';
  const held = list.filter((r) => r.held).length;
  const who = !held ? '' : list.length === 1 ? ', holding $OREY' : held === list.length ? ', all ' + list.length + ' holding $OREY' : ', ' + held + ' of them holding $OREY';
  return list.length + ' router' + (list.length === 1 ? '' : 's') + ' on this network lean' + (list.length === 1 ? 's' : '') + ' on this node' + who + ': ' + list.slice(0, 3).map((r) => r.router.slice(0, 4) + '\u2026' + r.router.slice(-4) + ' (' + r.answered + ' answer' + (r.answered === 1 ? '' : 's') + (r.held ? ', ' + r.held + ' at the $OREY holder price' + (r.saved && /^\d+(\.\d+)?$/.test(String(r.saved)) ? ', $' + r.saved + ' off' : '') : '') + ')').join(', ') + (list.length > 3 ? ', and ' + (list.length - 3) + ' more' : '') + '.';
}

/** What a router on the same network shares of what it heard there (GET /orrery/lan): the nodes' own signed beacons,
 * at most LAN_MAX_HEARD, each read as a datagram would be. A router that takes them still checks each signature against
 * the node key on the listing on chain, so a router can pass a beacon on but cannot make one up. */
export function readLanShare(j: unknown): Beacon[] {
  const b = (j as { lan?: number; beacons?: unknown } | null)?.beacons;
  if ((j as { lan?: number } | null)?.lan !== 1 || !Array.isArray(b)) return [];
  return b.slice(0, LAN_MAX_HEARD).flatMap((x) => {
    const parsed = parseBeacon(JSON.stringify(x));
    return parsed ? [parsed] : [];
  });
}

/** What a router heard on its network: the latest beacon for each listing, with when it came. */
export class LanListener {
  private heard = new Map<string, Beacon>();
  /** For a listing whose latest beacon a router on this network passed on (GET /orrery/lan): that router's address. */
  private from = new Map<string, string>();
  private routers = new Map<string, RouterBeacon>();
  private socket: Socket | null = null;
  /** Called when a listing is heard for the first time, or at a new URL. */
  onNew: ((b: Beacon) => void) | null = null;
  /** Called when a router is heard for the first time, or at a new URL. */
  onRouter: ((b: RouterBeacon) => void) | null = null;
  address: string | null = null;

  listen(spec: string): Promise<string> {
    const { host, port } = lanAddress(spec, '0.0.0.0');
    const socket = createSocket({ type: 'udp4', reuseAddr: true });
    socket.on('message', (bytes) => this.take(bytes));
    socket.on('error', () => undefined);
    this.socket = socket;
    return new Promise((done, fail) => {
      socket.once('error', fail);
      socket.bind(port, host, () => {
        socket.off('error', fail);
        const a = socket.address();
        this.address = `${a.address}:${a.port}`;
        done(this.address);
      });
    });
  }

  /** One datagram: a beacon that reads is kept (the newest for its listing), a router's beacon only with the signature of
   * the key it names, anything else is dropped. */
  take(bytes: Buffer | string, now = Date.now(), from?: string): Beacon | null {
    const b = parseBeacon(bytes);
    if (!b) {
      this.takeRouter(bytes, now);
      return null;
    }
    if (Math.abs(now - b.at) > LAN_FRESH_MS) return null;
    const prev = this.heard.get(b.listing);
    if (prev && prev.at >= b.at) return null;
    if (!prev && this.heard.size >= LAN_MAX_HEARD && this.fresh(now).length >= LAN_MAX_HEARD) return null;
    this.heard.set(b.listing, b);
    if (from) this.from.set(b.listing, from);
    else this.from.delete(b.listing);
    if (!prev || prev.url !== b.url) this.onNew?.(b);
    return b;
  }

  private takeRouter(bytes: Buffer | string, now: number): void {
    const r = parseRouterBeacon(bytes);
    if (!r || !routerBeaconSigned(r, now)) return;
    const prev = this.routers.get(r.router);
    if (prev && prev.at >= r.at) return;
    if (!prev && this.routersHeard(now).length >= LAN_MAX_ROUTERS) return;
    this.routers.set(r.router, r);
    if (!prev || prev.url !== r.url) this.onRouter?.(r);
  }

  /** The routers on this network that said where their notes are, each signed with its own key, still recent. */
  routersHeard(now = Date.now()): RouterBeacon[] {
    for (const [k, b] of this.routers) if (Math.abs(now - b.at) > LAN_FRESH_MS) this.routers.delete(k);
    return [...this.routers.values()];
  }

  /** The beacons still recent enough to believe (their signatures are checked against the listing on chain later). */
  fresh(now = Date.now()): Beacon[] {
    for (const [k, b] of this.heard) if (Math.abs(now - b.at) > LAN_FRESH_MS) {
      this.heard.delete(k);
      this.from.delete(k);
    }
    return [...this.heard.values()];
  }

  /** The router on this network that passed on the latest beacon for a listing, or null when it was heard here. */
  passedOnBy(listing: string): string | null {
    return this.heard.has(listing) ? this.from.get(listing) ?? null : null;
  }

  close(): void {
    this.socket?.close();
    this.socket = null;
  }
}

/** A node saying where it is on its network every LAN_EVERY_MS: to one router's address, or to the network's broadcast
 * address so every router on it hears. Returns a function that stops it. */
export function announce(spec: string, beacon: () => Beacon | RouterBeacon, every = LAN_EVERY_MS, onSent?: () => void): () => void {
  const targets = lanTargets(spec);
  const loopback = targets.every(({ host }) => host === 'localhost' || host.startsWith('127.'));
  const socket = createSocket('udp4');
  socket.on('error', () => undefined);
  let timer: NodeJS.Timeout | null = null;
  const send = () => {
    const bytes = Buffer.from(JSON.stringify(beacon()));
    for (const { host, port } of targets) socket.send(bytes, port, host, (err) => {
      if (!err) onSent?.();
    });
  };
  socket.bind(0, loopback ? '127.0.0.1' : undefined, () => {
    if (targets.some(({ host }) => host.endsWith('.255'))) socket.setBroadcast(true);
    send();
    timer = setInterval(send, every);
    timer.unref?.();
  });
  socket.unref();
  return () => {
    if (timer) clearInterval(timer);
    socket.close();
  };
}
