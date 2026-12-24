// "through" in provider.json, or `orrery provider init --through <node>`: this node has no address of its own, so it
// dials out to a node that carries others (carry.ts) and is reached there. A few connections wait at the carrier; each
// takes one request and is replaced by another. Nothing on this computer listens to the outside.
import { request as httpRequest, type Server } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { Duplex } from 'node:stream';
import type { Sign } from '../keys.ts';
import { addressThrough, DOOR_HEADER, DOOR_PATH, doorAccept, doorHeader, doorKey, doorMessage, DoorSocket } from '../wire-door.ts';
import type { Short } from './window.ts';

/** Connections kept waiting at the carrier: as many requests can arrive at the same moment without one waiting. */
export const SPARES = 4;
const PING_MS = 25_000, DEAD_MS = 70_000, MOST_WAIT_MS = 60_000;

/** The carrier's address as provider.json gives it, or an error in words. */
export function carrierUrl(given: string): string {
  let u: URL;
  try {
    u = new URL(given);
  } catch {
    throw new Error(`"through" is the address of a node that carries others, like https://your-node.example.com; ${JSON.stringify(given)} is not one`);
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`"through" is an http(s) address; ${given} is not one`);
  return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
}

export type ThroughState = { carrier: string; address: string; open: number; since: number | null; carried: number; refused: string | null };

/** The way this node is reached, for `orrery provider status`. */
export function throughLine(t: ThroughState): string {
  const n = `${t.carried.toLocaleString('en-US')} request${t.carried === 1 ? '' : 's'} came through since start`;
  return `  reached through       ${t.open ? `${t.carrier}, ${t.open} connection${t.open === 1 ? '' : 's'} open; ${n}` : `${t.carrier} is not carrying this node${t.refused ? `: ${t.refused}` : ''}; it tries again by itself`}`;
}

export class Through {
  readonly address: string;
  private readonly host: string;
  private readonly waiting = new Set<DoorSocket>();
  private dialing = 0;
  private fails = 0;
  private since: number | null = null;
  private carried: number;
  private refused: string | null = null;
  private said: string | null = null;
  private again: NodeJS.Timeout | null = null;
  private pings: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(private readonly o: { carrier: string; listing: string; node: string; sign: Sign; server: () => Server | null; log: (line: string, short?: Short) => void; carried?: number }) {
    this.host = new URL(o.carrier).host;
    this.carried = o.carried ?? 0;
    this.address = addressThrough(o.carrier, o.node);
  }

  start(): void {
    this.fill();
    this.pings = setInterval(() => {
      for (const d of this.waiting) {
        if (Date.now() - d.heard > DEAD_MS) d.destroy();
        else d.ping();
      }
    }, PING_MS);
    this.pings.unref?.();
  }

  state(): ThroughState {
    return { carrier: this.host, address: this.address, open: this.waiting.size, since: this.since, carried: this.carried, refused: this.refused };
  }

  stop(): void {
    this.stopped = true;
    if (this.again) clearTimeout(this.again);
    if (this.pings) clearInterval(this.pings);
    for (const d of this.waiting) d.destroy();
  }

  private fill(): void {
    if (this.stopped || this.again) return;
    // One at a time while the carrier does not take them, all that are missing once it does.
    const want = this.fails ? 1 : SPARES;
    while (this.waiting.size + this.dialing < want) this.dial();
  }

  private lost(why: string): void {
    // Closed by this end: nothing was lost, and nothing is tried again.
    if (this.stopped) return;
    this.fails++;
    this.refused = why;
    if (!this.waiting.size) this.since = null;
    if (this.said !== why && !this.waiting.size) {
      this.said = why;
      this.o.log(`${this.host} is not carrying this node: ${why}. Trying again until it does`);
    }
    if (this.stopped || this.again) return;
    this.again = setTimeout(() => {
      this.again = null;
      this.fill();
    }, Math.min(MOST_WAIT_MS, 1_000 * 2 ** Math.min(this.fails - 1, 6)));
    this.again.unref?.();
  }

  private dial(): void {
    this.dialing++;
    let over = false;
    const end = (why?: string) => {
      if (over) return;
      over = true;
      this.dialing--;
      if (why) this.lost(why);
    };
    const key = doorKey();
    const ms = Date.now();
    const u = new URL(`${this.o.carrier}${DOOR_PATH}`);
    const proof = doorHeader({ listing: this.o.listing, node: this.o.node, ms, sig: this.o.sign(doorMessage(this.host, this.o.listing, this.o.node, ms)) });
    const req = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, { headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': key, [DOOR_HEADER]: proof }, agent: false, timeout: 15_000 });
    req.on('timeout', () => req.destroy(new Error('it did not answer in 15 seconds')));
    req.on('error', (e: NodeJS.ErrnoException) => end(e.code === 'ECONNREFUSED' ? 'it refused the connection' : e.code === 'ENOTFOUND' ? 'there is no such name' : e.message.split('\n')[0]));
    req.on('response', (r) => {
      let body = '';
      r.on('data', (b) => (body = (body + b).slice(0, 2_000)));
      r.on('close', () => end(((): string => {
        try {
          return (JSON.parse(body) as { error: { message: string } }).error.message;
        } catch {
          return r.statusCode === 404 ? 'it does not carry other nodes' : `it answered ${r.statusCode}`;
        }
      })()));
    });
    req.on('upgrade', (r, socket: Duplex, head: Buffer) => {
      if (this.stopped || r.headers['sec-websocket-accept'] !== doorAccept(key)) {
        socket.destroy();
        return end('it did not answer as a node that carries others');
      }
      const at = Date.now();
      let used = false;
      // The request that comes down it goes to this node's own server, as if it had come in at the port.
      const door = new DoorSocket(socket, true, head, (d) => {
        used = true;
        this.waiting.delete(d);
        this.carried++;
        this.o.server()?.emit('connection', d);
        // Not before this one is counted: it may have come with the handshake.
        queueMicrotask(() => this.fill());
      });
      door.on('error', () => undefined);
      if (!used) this.waiting.add(door);
      door.on('close', () => {
        if (!this.waiting.delete(door)) return;
        // One closed as soon as it opened, or the last one gone: the carrier is leaving or full, so not again at once.
        if (Date.now() - at < 1_000 || (!this.waiting.size && !this.dialing)) this.lost('it closed the connection');
        else this.fill();
      });
      end();
      this.fails = 0;
      this.refused = null;
      if (this.since === null) {
        // The first time, a window has said so already (cli.ts, the way in); after a loss it is news.
        const back = this.said !== null;
        this.since = Date.now();
        this.said = null;
        this.o.log(`${this.host} carries this node: routers reach it at ${this.address}. Requests come sealed to this node\u2019s own key, so ${this.host} sees how much and when, not what`, back ? ['way in', `${this.host} carries this node again`] : null);
      }
      this.fill();
    });
    req.end();
  }
}
