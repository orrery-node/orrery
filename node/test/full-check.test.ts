import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PublicKey } from '@solana/web3.js';
import { parseTdxQuote, tdxImage, verifyTdx } from '../src/tee/tdx.ts';
import { routerVerdict } from '../src/tee/full-check.ts';
import { Registry, type ProviderEntry } from '../src/router/registry.ts';
import { enclaveRows } from '../src/router/enclaves.ts';
import type { TcbSource } from '../src/tee/tcb.ts';

// The real Sapphire Rapids quote with Intel's lists, and a router that verifies it while one of those lists cannot be read.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const quote = fixture('tdx-spr-quote.dat');
const q = parseTdxQuote(quote);
const tcb = JSON.parse(fixture('intel-tdx-tcb.json').toString('utf8')) as TcbSource;
const crls = [fixture('intel-pck-platform.crl'), fixture('intel-root.crl')];
const then = new Date('2026-11-12T00:00:00Z');
const tdx = (o: { crls?: Buffer[]; tcb?: TcbSource | null; allowOutdated?: boolean }) =>
  verifyTdx({ quote, measurement: tdxImage(q), enclaveKey: Buffer.from(q.reportData.subarray(0, 32)), now: then, ...o });

describe('a router acts on a verdict with checks that could not run', () => {
  it('every check ran: verified as before, with --full-check or without', () => {
    for (const full of [false, true]) assert.deepEqual(routerVerdict(tdx({ crls, tcb, allowOutdated: true }), full), { verified: true, reason: 'Intel TDX quote verified', unchecked: [] });
  });

  it('a check that failed is refused for that reason, whatever else was not checked', () => {
    const v = routerVerdict(tdx({ crls: [], tcb }), true);
    assert.equal(v.verified, false);
    assert.match(v.reason, /^older than every level Intel supports/);
  });

  it('lists that could not be read pass by default and are named; --full-check refuses', () => {
    const v = tdx({ crls: [], tcb: null });
    assert.equal(v.ok, true);
    const said = "Intel's current revocation list could not be read; Intel's TCB list for this platform could not be read";
    assert.deepEqual(routerVerdict(v, false), { verified: true, reason: `Intel TDX quote verified, without revocation and patch level (${said})`, unchecked: ['revocation', 'patch level'] });
    assert.deepEqual(routerVerdict(v, true), { verified: false, reason: `revocation and patch level not checked (${said}); --full-check seals only to enclaves whose every check ran`, unchecked: ['revocation', 'patch level'] });
  });

  it('names any check the verifier could not run, an AMD firmware level too', () => {
    const turin = { name: 'firmware', ok: true, skipped: true, detail: 'firmware levels are laid out differently on Turin; not compared yet' };
    assert.equal(routerVerdict({ ok: true, reason: 'AMD SEV-SNP report verified', checks: [{ name: 'chip signature', ok: true, detail: 'signed' }, turin] }, false).reason,
      'AMD SEV-SNP report verified, without firmware (firmware levels are laid out differently on Turin)');
    const three = routerVerdict({ ok: true, reason: 'ok', checks: [{ name: 'a', ok: true, skipped: true, detail: 'x; not checked' }, { name: 'b', ok: true, skipped: true, detail: 'y' }, { name: 'c', ok: true, skipped: true, detail: 'z' }] }, true);
    assert.equal(three.reason, 'a, b and c not checked (x; y; z); --full-check seals only to enclaves whose every check ran');
  });
});

describe('the router verifying a real Intel quote it cannot check in full', () => {
  // A node serving the real quote as its attestation; the router's home holds revocation lists Intel did not sign and a
  // TCB list without its signing chain, both fresh on disk, so nothing is fetched and neither check can run.
  const dir = mkdtempSync(join(tmpdir(), 'orrery-full-check-'));
  mkdirSync(join(dir, 'crl'));
  mkdirSync(join(dir, 'tcb'));
  for (const i of [0, 1, 2]) writeFileSync(join(dir, 'crl', `intel-${i}.crl`), fixture('amd-milan.crl'));
  writeFileSync(join(dir, 'tcb', 'tdx-50806f000000.json'), JSON.stringify({ body: tcb.body, chain: '' }));
  const was = process.env.ORRERY_HOME;
  process.env.ORRERY_HOME = dir;
  const key = Buffer.from(q.reportData.subarray(0, 32));
  const attestation = { kind: 1, measurement: tdxImage(q).toString('hex'), enclaveKey: key.toString('hex'), report: quote.toString('base64'), reportHash: createHash('sha256').update(quote).digest('hex') };
  const server = createServer((req, res) => {
    res.writeHead(req.url === '/v1/attestation' ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(req.url === '/v1/attestation' ? attestation : {}));
  });
  after(() => {
    server.close();
    if (was === undefined) delete process.env.ORRERY_HOME;
    else process.env.ORRERY_HOME = was;
  });
  const entry = async (): Promise<ProviderEntry> => {
    if (!server.listening) await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const port = (server.address() as AddressInfo).port;
    return {
      address: new PublicKey(Buffer.alloc(32, 7)).toBase58(),
      account: { active: true, endpoint: `http://127.0.0.1:${port}`, teeKind: 1, teeKey: key, teeMeasurement: tdxImage(q), teeReportHash: createHash('sha256').update(quote).digest(), teeExpiresAt: BigInt(Math.floor(Date.now() / 1000) + 3_600) },
      manifest: { name: 'Quartz Bay', models: [{ id: 'qwen3-32b' }] },
    } as unknown as ProviderEntry;
  };
  const check = async (fullCheck: boolean) => {
    const reg = new Registry({} as never, { allowDev: false, measurements: [], anyImage: true, fullCheck });
    const e = await entry();
    e.tee = await (reg as unknown as { checkTee(e: ProviderEntry): Promise<ProviderEntry['tee']> }).checkTee(e);
    return { tee: e.tee, row: enclaveRows([e], [], Date.now())[0] };
  };

  it('verifies it by default and says which checks did not run, in the verdict and on the Enclaves panel', async () => {
    const { tee, row } = await check(false);
    assert.equal(tee?.verified, true);
    assert.deepEqual(tee?.unchecked, ['revocation', 'patch level']);
    assert.match(tee?.reason ?? '', /^Intel TDX quote verified, without revocation and patch level \(Intel's current revocation list could not be read; Intel.s TCB list came without its signing chain\)$/);
    assert.deepEqual(row?.unchecked, ['revocation', 'patch level']);
    assert.deepEqual(row?.privateModels, ['qwen3-32b']);
  });

  it('with --full-check refuses it, and a :private prompt has nowhere to go there', async () => {
    const { tee, row } = await check(true);
    assert.equal(tee?.verified, false);
    assert.match(tee?.reason ?? '', /^revocation and patch level not checked \(.+\); --full-check seals only to enclaves whose every check ran$/);
    assert.deepEqual(row?.privateModels, []);
  });
});
