import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PublicKey } from '@solana/web3.js';
import { parseTdxQuote } from '../src/tee/tdx.ts';
import { Registry, type ProviderEntry } from '../src/router/registry.ts';
import { enclaveRows, enclavesReport } from '../src/router/enclaves.ts';

// A router started with --trust-first-image says which image it holds each enclave to, and since when.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const quote = fixture('tdx-spr-quote.dat');
const q = parseTdxQuote(quote);
const image = Buffer.from(q.mrtd).toString('hex');
const other = 'c0'.repeat(48);
const at = Date.parse('2026-12-17T16:22:00Z');
const now = Date.parse('2026-12-18T09:00:00Z');

const row = (held: { image: string; at: number } | null | undefined, verified = true) => {
  const e = {
    address: new PublicKey(Buffer.alloc(32, 9)).toBase58(),
    account: { teeKind: 1, teeMeasurement: Buffer.from(q.mrtd), teeExpiresAt: BigInt(Math.floor(now / 1000) + 86_400) },
    manifest: { name: 'Larkspur', models: [{ id: 'qwen3-32b' }] },
    tee: { verified, dev: false, reason: verified ? 'Intel TDX quote verified' : 'image changed', enclaveKey: Buffer.alloc(32), ...(held === undefined ? {} : { held }) },
    teeAt: now,
  } as unknown as ProviderEntry;
  return enclaveRows([e], [], now)[0];
};

describe('orrery enclaves says which image a router holds each enclave to', () => {
  it('beside the image a node booted: held since the minute its report first passed', () => {
    const r = row({ image, at });
    assert.equal(r.heldImage, image);
    assert.equal(r.heldSince, '2026-12-17T16:22:00.000Z');
    const line = enclavesReport({ rows: [r] }, now)[1];
    assert.ok(line.includes(`image ${image.slice(0, 8)}…${image.slice(-4)}  held since 17 Dec 16:22 UTC  verified: `), line);
  });

  it('a node that lists another image now: the image it is held to, refused', () => {
    const r = row({ image: other, at }, false);
    assert.equal(r.heldImage, other);
    const line = enclavesReport({ rows: [r] }, now)[1];
    assert.ok(line.includes(`held to c0c0c0c0…c0c0 since 17 Dec 16:22 UTC  refused: `), line);
  });

  it('a router started without --trust-first-image says nothing of it', () => {
    for (const r of [row(undefined), row(null)]) {
      assert.equal(r.heldImage, null);
      assert.equal(r.heldSince, null);
      assert.ok(!enclavesReport({ rows: [r] }, now)[1].includes('held'));
    }
  });
});

describe('the router holds a real Intel enclave to its image and carries it on the verdict', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-held-image-'));
  mkdirSync(join(dir, 'crl'));
  mkdirSync(join(dir, 'tcb'));
  for (const i of [0, 1, 2]) writeFileSync(join(dir, 'crl', `intel-${i}.crl`), fixture('amd-milan.crl'));
  const tcb = JSON.parse(fixture('intel-tdx-tcb.json').toString('utf8')) as { body: string };
  writeFileSync(join(dir, 'tcb', 'tdx-50806f000000.json'), JSON.stringify({ body: tcb.body, chain: '' }));
  const was = process.env.ORRERY_HOME;
  process.env.ORRERY_HOME = dir;
  const key = Buffer.from(q.reportData.subarray(0, 32));
  const attestation = { kind: 1, measurement: image, enclaveKey: key.toString('hex'), report: quote.toString('base64'), reportHash: createHash('sha256').update(quote).digest('hex') };
  const server = createServer((req, res) => {
    res.writeHead(req.url === '/v1/attestation' ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(req.url === '/v1/attestation' ? attestation : {}));
  });
  after(() => {
    server.close();
    if (was === undefined) delete process.env.ORRERY_HOME;
    else process.env.ORRERY_HOME = was;
  });
  const entry = async (measurement: Buffer): Promise<ProviderEntry> => {
    if (!server.listening) await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const port = (server.address() as AddressInfo).port;
    return {
      address: new PublicKey(Buffer.alloc(32, 8)).toBase58(),
      account: { active: true, endpoint: `http://127.0.0.1:${port}`, teeKind: 1, teeKey: key, teeMeasurement: measurement, teeReportHash: createHash('sha256').update(quote).digest(), teeExpiresAt: BigInt(Math.floor(Date.now() / 1000) + 3_600) },
      manifest: { name: 'Larkspur', models: [{ id: 'qwen3-32b' }] },
    } as unknown as ProviderEntry;
  };
  const checkWith = async (reg: Registry, measurement: Buffer) => {
    const e = await entry(measurement);
    e.tee = await (reg as unknown as { checkTee(e: ProviderEntry): Promise<ProviderEntry['tee']> }).checkTee(e);
    return e;
  };

  it('kept in router/first-images.json: the first pass holds the image, and a later listing of another image is refused with the held one on its row', async () => {
    const firstPath = join(dir, 'router', 'first-images.json');
    const reg = new Registry({} as never, { allowDev: false, measurements: [], trustFirst: true }, undefined, undefined, firstPath);
    const before = Date.now();
    const first = await checkWith(reg, Buffer.from(q.mrtd));
    assert.equal(first.tee?.verified, true);
    assert.equal(first.tee?.held?.image, image);
    assert.ok((first.tee?.held?.at ?? 0) >= before);
    const r1 = enclaveRows([first], [], Date.now())[0];
    assert.equal(r1.heldImage, image);
    assert.equal(r1.heldSince, new Date(first.tee!.held!.at).toISOString());
    const later = await checkWith(reg, Buffer.from(other, 'hex'));
    assert.equal(later.tee?.verified, false);
    assert.equal(later.tee?.held?.image, image);
    assert.equal(enclaveRows([later], [], Date.now())[0].heldImage, image);
  });

  it('without --trust-first-image nothing is held', async () => {
    const reg = new Registry({} as never, { allowDev: false, measurements: [] });
    const e = await checkWith(reg, Buffer.from(q.mrtd));
    assert.equal(e.tee?.verified, true);
    assert.equal(e.tee?.held, undefined);
    assert.equal(enclaveRows([e], [], Date.now())[0].heldImage, null);
  });
});
