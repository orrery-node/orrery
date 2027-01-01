// "carry" in provider.json, or `orrery provider start --carry`: this node lends its address to nodes that have none.
// They dial in and keep a few connections open here (wire-door.ts); a request for <this node>/n/<their node key>/… goes
// down one of them and the answer comes back the same way. This node reads neither: both are sealed to the other
// node's key. It learns which node was asked, how much and when, and says nothing of who asked: a caller's address stops here.
import { createHmac, randomBytes } from 'node:crypto';
import { request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { PublicKey } from '@solana/web3.js';
import { ed25519Verify } from '../keys.ts';
import { DOOR_HEADER, DOOR_PATH, DOOR_PROOF_MS, doorAccept, doorMessage, doorPasses, DoorSocket, isDoorWork, readDoorProof, addressThrough } from '../wire-door.ts';
import { FROM_HEADER, networkOf } from '../place.ts';
import { MOST_MS } from '../reading.ts';
import { SIGN_MS } from './stop.ts';

export type CarryConfig = { nodes?: number; gbPerDay?: number };
export type ListedAs = { nodeKey: string; active: boolean; endpoint: string } | null;

export const CARRY_NODES = 16;
export const CARRY_GB_PER_DAY = 5;
/** Connections one node may have waiting here, and answering. */
const WAITING = 8, ANSWERING = 32;
/** How long a request waits for a connection of a node that is here but has every one in use. */
const WAIT_MS = 2_500;
/** How long a node may be carried before it is on Solana: time to see it work, get the SOL and list it. */
export const BEFORE_LISTING_MS = 24 * 3_600_000;
const LISTED_FOR_MS = 3_600_000, UNLISTED_FOR_MS = 60_000, READS_AN_HOUR = 120;
/** How often a request for work may have a node that was not on Solana looked up again at once, and how far apart. */
const HINTS = 10, HINT_MS = 1_000;
const ANSWER_MS = MOST_MS + 20_000, DAY_MS = 86_400_000;

type Carried = {
  listing: string;
  listed: boolean;
  checkedAt: number;
  since: number;
  waiting: Set<DoorSocket>;
  answering: number;
  answers: number;
  bytes: number;
  queue: ((s: DoorSocket | null) => void)[];
  hints: number;
  /** The mark of the network it dialed in from (place.ts). */
  from: string;
  looking?: Promise<void>;
};

export type CarryState = ReturnType<Carry['status']>;

const amount = (n: number) => (n < 1024 ** 2 ? `${Math.ceil(n / 1024)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(1)} GB`);

/** The nodes this one carries, for `orrery provider status`. */
export function carryLines(c: CarryState): string[] {
  const head = `  carrying              ${c.nodes.length} of ${c.max} node${c.max === 1 ? '' : 's'} with no address of their own, ${amount(c.bytesToday)} of ${amount(c.bytesPerDay)} today`;
  return [head, ...c.nodes.map((n) => `    ${n.listing.slice(0, 4)}\u2026${n.listing.slice(-4)}  ${n.answers.toLocaleString('en-US')} answer${n.answers === 1 ? '' : 's'}, ${amount(n.bytes)}${n.listed ? '' : ', not on Solana yet'}`)];
}

/** What a request may bring to the node it is for: nothing that says who asked. */
const TO_NODE = /^(content-type|content-length|accept|x-orrery-[a-z0-9-]+)$/;
const NEAR = /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|f[cd][0-9a-f]{2}:|fe80:|::1$)/;
/** The network a node dials in from. Where something stands in front of this node, the connection is that one's, and the
 * address is what it wrote down: the last entry of x-forwarded-for is the only one a caller cannot make up, and
 * cf-connecting-ip counts where this node's host says that its edge writes it. */
export function dialedFrom(socket: string | undefined, headers: IncomingHttpHeaders, edge = false): string {
  const a = (socket ?? '').toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');
  const said = !a || NEAR.test(a) ? (edge && String(headers['cf-connecting-ip'] ?? '').trim()) || String(headers['x-forwarded-for'] ?? '').split(',').pop()!.trim() : '';
  return networkOf(said || a);
}

const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'trailer', 'te', 'proxy-authenticate', 'proxy-authorization']);

const say = (res: ServerResponse, status: number, code: string, message: string) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { code, message } }));
};

export class Carry {
  readonly max: number;
  readonly bytesPerDay: number;
  private readonly nodes = new Map<string, Carried>();
  private readonly firstSeen = new Map<string, number>();
  private readonly host: string;
  private readonly secret: Uint8Array;
  private day = { start: 0, bytes: 0 };
  private reads = { start: 0, n: 0 };
  private timer: NodeJS.Timeout;

  constructor(private readonly o: { url: string; config?: CarryConfig | boolean; listedAs: (listing: string) => Promise<ListedAs>; log: (line: string) => void; now?: () => number; /** Whose marks these are: known to this node alone, and the same after a restart. */ secret?: Uint8Array; edge?: boolean }) {
    const c = typeof o.config === 'object' ? o.config : {};
    this.max = c.nodes ?? CARRY_NODES;
    this.bytesPerDay = (c.gbPerDay ?? CARRY_GB_PER_DAY) * 1024 ** 3;
    if (!Number.isInteger(this.max) || this.max < 1 || !(this.bytesPerDay > 0)) throw new Error('"carry" in provider.json is true, or { "nodes": <how many>, "gbPerDay": <how much> }');
    this.host = new URL(o.url).host.toLowerCase();
    this.secret = createHmac('sha256', o.secret ?? randomBytes(32)).update('orrery:from').digest();
    this.timer = setInterval(() => this.tick(), 25_000);
    this.timer.unref?.();
  }

  /** Two nodes at one address get the same mark here, and only this node could say which address that is. */
  private markOf(req: IncomingMessage): string {
    return createHmac('sha256', this.secret).update(dialedFrom(req.socket.remoteAddress, req.headers, this.o.edge)).digest().subarray(0, 9).toString('base64url');
  }

  private now(): number {
    return this.o.now?.() ?? Date.now();
  }

  /** Whether the listing on Solana is this node's, at this address. Read once an hour, or once a minute until it is. */
  private async look(key: string, listing: string, was: Carried | undefined): Promise<{ listed: boolean; checkedAt: number }> {
    const now = this.now();
    if (was && was.listing === listing && now - was.checkedAt < (was.listed ? LISTED_FOR_MS : UNLISTED_FOR_MS)) return was;
    if (now - this.reads.start > 3_600_000) this.reads = { start: now, n: 0 };
    if (this.reads.n >= READS_AN_HOUR) return { listed: was?.listed ?? false, checkedAt: was?.checkedAt ?? 0 };
    this.reads.n++;
    try {
      const on = await this.o.listedAs(listing);
      return { listed: !!on && on.active && on.nodeKey === key && on.endpoint.replace(/\/+$/, '') === addressThrough(this.o.url, key), checkedAt: now };
    } catch {
      return { listed: was?.listed ?? false, checkedAt: was?.checkedAt ?? 0 };
    }
  }

  /** A router asks for work only from a node it found on Solana, so a request for a node that was not there a moment ago
   * says it is now: it is looked up again at once, not at its next minute. A few times, so requests cannot spend the reads. */
  private hinted(key: string, n: Carried): Promise<void> {
    if (n.looking) return n.looking;
    if (n.hints >= HINTS) return Promise.resolve();
    n.hints++;
    // Looked up less than a second ago: the request waits for that second to pass. Turned away, a router leaves the node
    // out until it reads the list again.
    const soon = Math.max(0, HINT_MS - (this.now() - n.checkedAt));
    return (n.looking = (soon ? new Promise((r) => setTimeout(r, soon)) : Promise.resolve()).then(() => this.look(key, n.listing, { ...n, checkedAt: 0 })).then((seen) => {
      n.looking = undefined;
      n.checkedAt = seen.checkedAt || this.now();
      if (seen.listed && !n.listed) this.o.log(`${addressThrough(this.o.url, key)} is on Solana now: routers are let through to it`);
      n.listed = seen.listed;
      if (seen.listed) this.firstSeen.delete(key);
    }));
  }

  /** A node dialing in. */
  async open(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const no = (status: number, code: string, message: string) => {
      const body = JSON.stringify({ error: { code, message } });
      socket.end(`HTTP/1.1 ${status} ${code}\r\ncontent-type: application/json\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`);
    };
    socket.on('error', () => undefined);
    const ws = String(req.headers['sec-websocket-key'] ?? '');
    if ((req.url ?? '').split('?')[0] !== DOOR_PATH || String(req.headers.upgrade ?? '').toLowerCase() !== 'websocket' || !ws) return no(404, 'not_found', 'no such route');
    const p = readDoorProof(req.headers[DOOR_HEADER]);
    if (!p) return no(401, 'door_proof', 'say which node this is: the node key signs the request');
    if (Math.abs(this.now() - p.ms) > DOOR_PROOF_MS) return no(401, 'door_proof', 'the signed time is more than two minutes from now; check this computer\u2019s clock');
    if (!ed25519Verify(new PublicKey(p.node).toBytes(), doorMessage(this.host, p.listing, p.node, p.ms), p.sig)) return no(401, 'door_proof', 'the node key did not sign this, or signed it for another carrier');
    if (this.leaving && !this.nodes.has(p.node)) return no(503, 'carry_leaving', 'this node is stopping; try another');
    const seen = await this.look(p.node, p.listing, this.nodes.get(p.node));
    if (socket.destroyed) return;
    let n = this.nodes.get(p.node);
    const from = this.markOf(req);
    if (!seen.listed) {
      const first = this.firstSeen.get(p.node) ?? this.now();
      if (this.firstSeen.size > 1_000) this.firstSeen.delete(this.firstSeen.keys().next().value!);
      this.firstSeen.set(p.node, first);
      if (this.now() - first > BEFORE_LISTING_MS) return no(403, 'not_listed', 'this node has been here a day without a listing on Solana at this address; list it (orrery provider register) and it is carried again');
    } else this.firstSeen.delete(p.node);
    if (!n) {
      if (this.nodes.size >= this.max) {
        // One that is on Solana goes before one that is not yet.
        const out = seen.listed ? [...this.nodes].find(([, c]) => !c.listed) : undefined;
        if (!out) return no(503, 'carry_full', `this node carries ${this.max} others already; try another`);
        this.drop(out[0]);
      }
      n = { listing: p.listing, ...seen, since: this.now(), waiting: new Set(), answering: 0, answers: 0, bytes: 0, queue: [], hints: 0, from };
      this.nodes.set(p.node, n);
      this.o.log(`carrying ${addressThrough(this.o.url, p.node)}${seen.listed ? '' : ' (not on Solana yet: only its own checks pass)'}`);
    } else if (seen.listed && !n.listed) this.o.log(`${addressThrough(this.o.url, p.node)} is on Solana now: routers are let through to it`);
    n.listing = p.listing;
    n.from = from;
    n.listed = seen.listed;
    n.checkedAt = seen.checkedAt;
    if (n.waiting.size >= WAITING) return no(429, 'door_enough', `${WAITING} connections are waiting for this node already`);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${doorAccept(ws)}\r\n\r\n`);
    const door = new DoorSocket(socket, false, head);
    const node = n;
    door.on('error', () => undefined);
    door.on('close', () => {
      node.waiting.delete(door);
      this.gone(p.node, node);
    });
    // Nothing is said on a connection that waits, and its end is noticed.
    const asked = node.queue.shift();
    if (asked) asked(door);
    else {
      node.waiting.add(door);
      door.resume();
    }
  }

  private gone(key: string, n: Carried): void {
    if (n.waiting.size || n.answering || this.nodes.get(key) !== n) return;
    // Every connection closed: a node that restarts is back in a second or two, one that left is forgotten.
    const t = setTimeout(() => {
      if (n.waiting.size || n.answering || this.nodes.get(key) !== n) return;
      this.nodes.delete(key);
      this.o.log(`no longer carrying ${addressThrough(this.o.url, key)}: it closed its connections`);
    }, 10_000);
    t.unref?.();
  }

  /** Lets a node go: its waiting connections close and it dials again if it wants to. */
  drop(key: string): void {
    const n = this.nodes.get(key);
    this.nodes.delete(key);
    for (const d of n?.waiting ?? []) d.destroy();
  }

  private tick(): void {
    for (const n of this.nodes.values()) for (const d of n.waiting) if (Date.now() - d.heard > 80_000) d.destroy();
  }

  private take(n: Carried): Promise<DoorSocket | null> {
    for (const d of n.waiting) {
      n.waiting.delete(d);
      if (!d.destroyed) return Promise.resolve(d);
    }
    return new Promise((r) => {
      const got = (d: DoorSocket | null) => {
        clearTimeout(t);
        r(d);
      };
      const t = setTimeout(() => {
        n.queue = n.queue.filter((q) => q !== got);
        r(null);
      }, WAIT_MS);
      n.queue.push(got);
    });
  }

  /** The bytes carried today, a day starting with the first after the last one ended. */
  private today(): number {
    if (this.now() - this.day.start > DAY_MS) this.day = { start: this.now(), bytes: 0 };
    return this.day.bytes;
  }

  /** Set once the node that carries is told to stop: it takes no new node and no new work. */
  private leaving = false;
  /** When the answers that went through a moment ago ended, for those whose router has not signed for them yet. */
  private ended: number[] = [];
  leave(): void {
    this.leaving = true;
  }
  /** Answers on their way through now. */
  passing(): number {
    let n = 0;
    for (const c of this.nodes.values()) n += c.answering;
    return n;
  }
  /** Whether an answer is on its way through, or ended a moment ago and its router's signature is still to come. */
  finishing(): boolean {
    this.ended = this.ended.filter((at) => Date.now() - at < SIGN_MS);
    return this.passing() > 0 || this.ended.length > 0;
  }

  /** A request for a node this one carries. */
  async pass(req: IncomingMessage, res: ServerResponse, key: string, path: string): Promise<void> {
    const n = this.nodes.get(key);
    if (!n) return say(res, 503, 'door_closed', 'this node is not connected right now');
    if (this.leaving && req.method === 'POST' && isDoorWork(path)) return say(res, 503, 'door_closed', 'the node in front of this one is stopping');
    if (!n.listed && doorPasses(req.method ?? 'GET', path)) await this.hinted(key, n);
    if (!doorPasses(req.method ?? 'GET', path, n.listed)) return say(res, 404, 'not_found', 'no such route');
    if (this.today() >= this.bytesPerDay) return say(res, 503, 'carry_full', 'the node in front of this one has carried all it does in a day');
    if (n.answering >= ANSWERING) return say(res, 503, 'door_busy', 'every connection to this node is in use');
    n.answering++;
    const door = await this.take(n);
    if (!door) {
      n.answering--;
      return say(res, 503, 'door_busy', 'every connection to this node is in use');
    }
    const done = () => {
      n.answering--;
      n.bytes += door.bytes;
      this.today();
      this.day.bytes += door.bytes;
      door.destroy();
      this.gone(key, n);
    };
    let over = false;
    const once = () => {
      if (over) return;
      over = true;
      clearTimeout(t);
      done();
    };
    const headers: Record<string, string> = { host: this.host };
    for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && TO_NODE.test(k)) headers[k] = String(v);
    const up = httpRequest({ method: req.method, path, headers, createConnection: () => door as never });
    const t = setTimeout(() => up.destroy(new Error('no answer')), ANSWER_MS);
    up.on('response', (r) => {
      clearTimeout(t);
      const back: Record<string, string | string[]> = {};
      for (const [k, v] of Object.entries(r.headers)) if (v !== undefined && !HOP.has(k)) back[k] = v;
      back[FROM_HEADER] = n.from;
      res.writeHead(r.statusCode ?? 502, back);
      r.pipe(res);
      if ((r.statusCode ?? 500) < 400 && req.method === 'POST') n.answers++;
      if (r.statusCode === 200 && req.method === 'POST') r.on('end', () => (isDoorWork(path) ? this.ended.push(Date.now()) : path.startsWith('/orrery/voucher') && this.ended.shift()));
      r.on('end', once);
      // Cut off half way: the caller is told so by its own connection ending early, as with any node.
      r.on('aborted', () => res.destroy());
      r.on('close', once);
    });
    up.on('error', () => {
      if (!res.headersSent) say(res, 502, 'door_lost', 'the connection to this node was lost');
      else if (!res.writableFinished) res.destroy();
      once();
    });
    res.on('close', () => {
      if (!res.writableFinished) up.destroy();
      once();
    });
    req.pipe(up);
  }

  status() {
    return {
      nodes: [...this.nodes].map(([node, n]) => ({ node, listing: n.listing, listed: n.listed, since: n.since, open: n.waiting.size + n.answering, answers: n.answers, bytes: n.bytes })),
      max: this.max, bytesToday: this.today(), bytesPerDay: this.bytesPerDay,
    };
  }

  /** What anyone may ask before dialing in: how many this node carries, and how many more it takes today. */
  room(): { carries: number; max: number; room: number } {
    const spent = this.today() >= this.bytesPerDay;
    return { carries: this.nodes.size, max: this.max, room: spent ? 0 : Math.max(0, this.max - this.nodes.size) };
  }

  close(): void {
    clearInterval(this.timer);
    for (const key of [...this.nodes.keys()]) this.drop(key);
  }
}
