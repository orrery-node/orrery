// A node without an address of its own. A computer at home cannot be opened from outside: no port, no domain name, no
// certificate. So it dials out to a node that has all three, keeps a few connections open there, and requests come back
// down them ("through" in provider.json, `--through`). The node at the other end carries it ("carry", `--carry`) under
// an address of its own, <carrier>/n/<node key>, which is what the home node lists on Solana.
//
// Every connection is an ordinary WebSocket, so it passes the balancers and hosts a node may sit behind, and holds one
// HTTP request. The request inside is sealed to the home node's own key: the carrier sees a size, a time and which node,
// never a word. This file is what both ends share: the proof a node signs, what may pass, and the connection itself.
import { createHash, randomBytes } from 'node:crypto';
import { Duplex } from 'node:stream';

/** Where a node opens a connection to its carrier. */
export const DOOR_PATH = '/orrery/door';
/** What the node shows when it does: `<listing>.<node key>.<ms>.<signature>`. */
export const DOOR_HEADER = 'x-orrery-door';
/** How far a proof's time may be from the carrier's clock. */
export const DOOR_PROOF_MS = 120_000;

/** What the node key signs: the carrier it is for, so a proof shown to one node is no use at another. */
export function doorMessage(carrier: string, listing: string, node: string, ms: number): Uint8Array {
  return new TextEncoder().encode(`orrery-door|${carrier.toLowerCase()}|${listing}|${node}|${ms}`);
}

export type DoorProof = { listing: string; node: string; ms: number; sig: Buffer };

const KEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** The header read back, or null when it is not one. Nothing in it is checked yet. */
export function readDoorProof(header: unknown): DoorProof | null {
  const [listing, node, ms, sig, ...rest] = String(header ?? '').split('.');
  if (rest.length || !KEY.test(listing ?? '') || !KEY.test(node ?? '') || !/^\d{13}$/.test(ms ?? '') || !/^[\w-]{86}$/.test(sig ?? '')) return null;
  return { listing, node, ms: Number(ms), sig: Buffer.from(sig, 'base64url') };
}

export function doorHeader(p: { listing: string; node: string; ms: number; sig: Uint8Array }): string {
  return `${p.listing}.${p.node}.${p.ms}.${Buffer.from(p.sig).toString('base64url')}`;
}

/** The address a node has through a carrier: what it lists on Solana. */
export function addressThrough(carrier: string, node: string): string {
  return `${carrier.replace(/\/+$/, '')}/n/${node}`;
}

/** `/n/<node key>/v1/wire?x=1` as the node it names and the path that node is asked; null for any other path. */
export function throughPath(path: string): { node: string; path: string } | null {
  const m = path.match(/^\/n\/([1-9A-HJ-NP-Za-km-z]{32,44})(\/[^\s]*)?$/);
  return m ? { node: m[1], path: m[2] || '/' } : null;
}

const READS = new Set(['/health', '/v1/manifest', '/v1/manifest/next', '/v1/wire', '/v1/attestation', '/v1/enclave', '/orrery/known', '/orrery/burns', '/orrery/channel']);
const WORK = new Set(['/v1/chat/completions', '/v1/embeddings', '/v1/rerank', '/v1/audio/speech', '/v1/images/generations']);
const PAYS = new Set(['/orrery/channel', '/orrery/voucher', '/orrery/book']);
/** What a node not on Solana yet may be asked through a carrier: enough for its operator to see that it works. */
const BEFORE_LISTING = new Set(['/health', '/v1/manifest', '/v1/wire', '/v1/attestation']);

/** Whether a request may pass a door: what routers ask nodes, and nothing else. Both ends hold to it, so a carrier is
 * not a way to publish anything but a node, and a carrier cannot reach the console of a node it carries. */
export function doorPasses(method: string, path: string, listed = true): boolean {
  const p = path.split('?')[0];
  if (method === 'GET') return listed ? READS.has(p) : BEFORE_LISTING.has(p);
  return method === 'POST' && listed && (WORK.has(p) || PAYS.has(p));
}

/** Whether this is a request for an answer, which must come sealed through a door. */
export const isDoorWork = (path: string) => WORK.has(path.split('?')[0]);

/** Said to a request that came through a door in the clear: the carrier could have read it. */
export const DOOR_SEALED = 'this node is reached through another one, so it answers only requests sealed to its own key; read /v1/wire and seal to it';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const doorKey = () => randomBytes(16).toString('base64');
export const doorAccept = (key: string) => createHash('sha1').update(key + GUID).digest('base64');

const MAX_FRAME = 1024 * 1024;
const CHUNK = 64 * 1024;
const [CONT, BINARY, CLOSE, PING, PONG] = [0, 2, 8, 9, 10];

/** One WebSocket as a plain two-way stream (RFC 6455, binary frames only). The end that dialed masks what it sends, as
 * the protocol asks. Node's HTTP server and client both take a stream like this in place of a socket. */
export class DoorSocket extends Duplex {
  /** When the other end was last heard from, a pong counted: a connection silent for long is dead. */
  heard = Date.now();
  /** Bytes of requests and answers through it, both ways. */
  bytes = 0;
  /** Called once, when the first byte of a request arrives and before it can be read: the connection is in use. */
  private first: (() => void) | null;
  private held: Buffer[] = [];
  private heldBytes = 0;
  private ended = false;

  /** `head`: what already arrived behind the handshake, which may be a whole request; `first` is set before it is read. */
  constructor(private readonly under: Duplex & { setNoDelay?: (on: boolean) => unknown; setTimeout?: (ms: number) => unknown }, private readonly dialed: boolean, head?: Buffer, first?: (door: DoorSocket) => void) {
    super({ allowHalfOpen: false });
    this.first = first ? () => first(this) : null;
    under.setNoDelay?.(true);
    under.setTimeout?.(0);
    under.on('data', (b: Buffer) => this.took(b));
    under.on('end', () => this.over());
    // The other end closes as soon as it has sent everything. What came and is not read yet, because whoever it goes to is
    // slower, is still handed on before this end closes too.
    under.on('close', () => {
      this.over();
      if (this.readableLength) this.once('end', () => this.destroy()); else this.destroy();
    });
    under.on('error', (e: Error) => { if (!this.ended) this.destroy(e); });
    if (head?.length) this.took(head);
  }

  /** Node's HTTP code asks these of a socket. */
  setTimeout(): this { return this; }
  setNoDelay(): this { return this; }
  setKeepAlive(): this { return this; }
  ref(): this { return this; }
  unref(): this { return this; }

  ping(): void {
    if (!this.destroyed && !this.ended) this.frame(PING, Buffer.alloc(0));
  }

  private over(): void {
    if (this.ended) return;
    this.ended = true;
    this.push(null);
  }

  private took(b: Buffer): void {
    this.heard = Date.now();
    this.held.push(b);
    this.heldBytes += b.length;
    let buf = this.held.length === 1 ? b : Buffer.concat(this.held, this.heldBytes);
    while (buf.length >= 2 && !this.destroyed) {
      const op = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f, at = 2;
      if (len === 126) {
        if (buf.length < 4) break;
        len = buf.readUInt16BE(2);
        at = 4;
      } else if (len === 127) {
        if (buf.length < 10) break;
        const n = buf.readBigUInt64BE(2);
        if (n > BigInt(MAX_FRAME)) return void this.destroy(new Error('a frame too large for a door'));
        len = Number(n);
        at = 10;
      }
      // The end that dialed masks and the other does not; anything else is not the protocol.
      if (len > MAX_FRAME || masked === this.dialed || (buf[0] & 0x70) !== 0) return void this.destroy(new Error('not a door frame'));
      if (masked) at += 4;
      if (buf.length < at + len) break;
      let body = buf.subarray(at, at + len);
      if (masked) body = mask(body, buf.subarray(at - 4, at));
      buf = buf.subarray(at + len);
      if (op === BINARY || op === CONT) {
        this.bytes += body.length;
        const first = body.length ? this.first : null;
        if (first) {
          this.first = null;
          first();
        }
        if (body.length && !this.ended && !this.push(body)) this.under.pause();
      } else if (op === PING) this.frame(PONG, body);
      else if (op === CLOSE) {
        this.over();
        this.under.end();
      } else if (op !== PONG) return void this.destroy(new Error('not a door frame'));
    }
    this.held = buf.length ? [buf] : [];
    this.heldBytes = buf.length;
  }

  private frame(op: number, body: Buffer, cb?: (e?: Error | null) => void): void {
    if (this.under.destroyed || !this.under.writable) return void cb?.(new Error('the door is closed'));
    const n = body.length;
    const head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65_536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 0xff]) : Buffer.alloc(10);
    if (n >= 65_536) {
      head[0] = 0x80 | op;
      head[1] = 127;
      head.writeBigUInt64BE(BigInt(n), 2);
    }
    if (!this.dialed) return void this.under.write(Buffer.concat([head, body]), cb);
    head[1] |= 0x80;
    const key = randomBytes(4);
    this.under.write(Buffer.concat([head, key, mask(body, key)]), cb);
  }

  override _read(): void {
    this.under.resume();
  }

  override _write(chunk: Buffer | string, enc: BufferEncoding, cb: (e?: Error | null) => void): void {
    const b = typeof chunk === 'string' ? Buffer.from(chunk, enc) : chunk;
    this.bytes += b.length;
    let at = 0;
    const next = (e?: Error | null): void => {
      if (e || at >= b.length) return cb(e);
      const part = b.subarray(at, at + CHUNK);
      at += CHUNK;
      this.frame(BINARY, part, next);
    };
    next();
  }

  override _final(cb: (e?: Error | null) => void): void {
    this.frame(CLOSE, Buffer.from([0x03, 0xe8]), () => {
      this.under.end();
      cb();
    });
  }

  override _destroy(e: Error | null, cb: (e?: Error | null) => void): void {
    this.under.destroy();
    cb(e);
  }
}

function mask(body: Buffer, key: Buffer): Buffer {
  const out = Buffer.allocUnsafe(body.length);
  for (let i = 0; i < body.length; i++) out[i] = body[i] ^ key[i & 3];
  return out;
}
