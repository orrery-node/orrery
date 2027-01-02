// The site's own code for questions, in a process of its own, for breakin.ts to go through. The route is the one that
// orrerynode.com runs (web/src/app/api/try/route.ts). Around it stands a router that lists one node on this computer.
// DUMP writes down everything this process has in memory: the heap with every string whole, then every buffer.
import { createServer } from 'node:http';
import { closeSync, openSync, statSync, writeSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { Session } from 'node:inspector';
import { Readable } from 'node:stream';
import { writeHeapSnapshot } from 'node:v8';
import { NotNow } from '../../web/src/lib/notnow.ts';

type Listed = { address: string; wire: string; nodeKey: string; endpoint: string; model: string; name: string };
const listed = JSON.parse(process.env.BREAKIN_NODE!) as Listed;
const bytes = (hex: string) => new Uint8Array(Buffer.from(hex, 'hex'));
const PRICE = { input: 600_000, output: 2_000_000 };
const entry = {
  address: listed.address, wire: bytes(listed.wire), seen: Date.now(),
  account: { registeredAt: BigInt(Math.floor(Date.now() / 1000) - 86_400 * 30), endpoint: listed.endpoint, authority: listed.address, nodeKey: { toBytes: () => bytes(listed.nodeKey) } },
  manifest: { name: listed.name, models: [{ id: listed.model, price: PRICE, maxOutput: 2048, context: 32_768 }] },
};
let opened = 0;
const channels = new Map<string, { channel: string; provider: string; cumulative: bigint; voucher: string | null; deposit: bigint }>();
const spent = () => [...channels.values()].reduce((x, c) => x + c.cumulative, 0n), quiet = () => undefined;
const demo = {
  wallet: listed.address,
  router: { trips: [] as unknown[], atOnce: () => 50, inLane: (a: string, fn: (door?: string) => Promise<unknown>) => fn(a), stats: { ok: quiet, fail: quiet, all: () => new Map() }, close: async () => undefined },
  channels: {
    list: () => [...channels.values()], todaySpent: spent, forget: (a: string) => void channels.delete(a),
    ensure: async (a: string) => channels.get(a) ?? (channels.set(a, { channel: `channel${++opened}`, provider: a, cumulative: 0n, voucher: null, deposit: 200_000_000n }), channels.get(a)!),
    settle: (a: string, r: { cost: bigint }) => { const c = channels.get(a)!; c.cumulative += r.cost; return (c.voucher = String(c.cumulative)); },
  },
  registry: { entries: new Map([[listed.address, entry]]), usable: () => [entry], offers: () => [{ entry, offer: entry.manifest.models[0] }], noteRequest: quiet, refreshWire: async () => undefined, refresh: async () => undefined },
  notNow: new NotNow(async () => undefined as never, quiet), coming: { of: () => null }, wake: { look: async () => undefined }, listings: { left: () => 0 },
};
(globalThis as Record<string, unknown>).__orreryDemo = { boot: Promise.resolve(demo), sweeper: null, lastSweep: Date.now(), lookedAt: new Map(), handed: new Map() };
const route = (await import(`../../web/src/app/api/${'try'}/route.ts`)) as { POST(r: Request): Promise<Response> };

/** Every buffer that is still held anywhere in this process, one after another. */
function buffers(to: string): number {
  const out = openSync(to, 'w'), s = new Session(), ask = (method: string, params: object) => { let got: unknown; s.post(method, params, (e, r) => { if (e) throw e; got = r; }); return got as { result: { objectId: string }; objects: { objectId: string } }; };
  let n = 0;
  (globalThis as Record<string, unknown>).__each = (all: (ArrayBuffer | SharedArrayBuffer)[]) => { for (const b of all) { try { if (b.byteLength) { writeSync(out, new Uint8Array(b)); n += 1; } } catch { /* given away to somebody else */ } } };
  s.connect();
  for (const kind of ['ArrayBuffer', 'SharedArrayBuffer']) {
    const { result } = ask('Runtime.evaluate', { expression: `${kind}.prototype` }), { objects } = ask('Runtime.queryObjects', { prototypeObjectId: result.objectId });
    ask('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: 'function () { globalThis.__each(this); }' });
  }
  s.disconnect();
  closeSync(out);
  return n;
}

const server = createServer((req, res) => void (async () => {
  const url = new URL(req.url!, 'http://site');
  if (url.pathname === '/dump') {
    const to = url.searchParams.get('to')!, held = buffers(`${to}.buffers`);
    writeHeapSnapshot(`${to}.heap`);
    return res.end(JSON.stringify({ buffers: held, bytes: statSync(`${to}.buffers`).size + statSync(`${to}.heap`).size, resident: process.memoryUsage().rss }));
  }
  const r = await route.POST(new Request(`http://site${req.url}`, { method: 'POST', headers: req.headers as Record<string, string>, body: Readable.toWeb(req) as unknown as BodyInit, duplex: 'half' } as RequestInit));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  if (r.body) Readable.fromWeb(r.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res); else res.end();
})().catch((e) => { console.error((e as Error).stack); res.statusCode = 500; res.end(); }));
server.listen(0, '127.0.0.1', () => console.log(`READY ${(server.address() as AddressInfo).port}`));
