import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair } from '@solana/web3.js';
import { auditEnclave } from '../src/tee/audit.ts';
import { checkSource, IMAGE_PREDICATE, parseSources, repoName, sourceRefusal, sourcesLine, UNKNOWN_IMAGE } from '../src/tee/source.ts';
import { parseSnpReport } from '../src/tee/snp.ts';
import { ProviderNode } from '../src/provider/node.ts';
import { enclaveRows, enclavesReport } from '../src/router/enclaves.ts';
import { Registry, type ProviderEntry, type TeePolicy } from '../src/router/registry.ts';
import { StandInBuilds, type BuildLies } from '../devtools/stand-in-evidence.ts';

const builds = new StandInBuilds(), roots = builds.roots, REPO = 'acme/sealed-llama';
const image = Buffer.alloc(48, 0xab), hex = image.toString('hex');
const made = (o: { images?: unknown; repo?: string; tag?: string; lies?: BuildLies } = {}) =>
  builds.record({ repo: o.repo ?? REPO, tag: o.tag ?? 'v2.1.0', predicateType: IMAGE_PREDICATE, predicate: { images: o.images ?? [hex] }, lies: o.lies });

describe('what an enclave’s image was built from', () => {
  it('holds when GitHub’s record is of the stated repository and names the image the chip reported', () => {
    const { source, problem } = checkSource({ source: REPO, build: made() }, image, roots);
    assert.equal(problem, null);
    assert.deepEqual([source!.repo, source!.tag, source!.at.slice(0, 10)], [REPO, 'v2.1.0', '2026-12-20']);
    assert.match(source!.commit, /^[0-9a-f]{40}$/);
    // One release can hold several images: an Intel VM's settings are measured, so each size of VM has its own.
    assert.equal(checkSource({ source: REPO, build: made({ images: ['00'.repeat(48), hex] }) }, image, roots).problem, null);
  });
  it('is nothing, and no fault, when the node says nothing', () => {
    assert.deepEqual(checkSource({}, image), { source: null, problem: null });
  });
  it('does not hold for another image, another repository, another kind of record or one the public log never signed', () => {
    const why = (stated: { source?: unknown; build?: unknown }, r: typeof roots | null = roots) => { const c = checkSource(stated, image, r ?? undefined); assert.equal(c.source, null); return c.problem!; };
    assert.match(why({ source: REPO, build: made({ images: ['00'.repeat(48)] }) }), /booted another image than acme\/sealed-llama built/);
    assert.match(why({ source: REPO, build: made({ images: hex }) }), /booted another image/);
    assert.match(why({ source: REPO, build: made({ repo: 'mallory/sealed-llama' }) }), /built from mallory\/sealed-llama, not from acme\/sealed-llama/);
    assert.match(why({ source: REPO, build: made({ lies: { predicateType: 'https://slsa.dev/provenance/v1' } }) }), /not one of an enclave image/);
    assert.match(why({ source: REPO, build: made() }, null), /public log this version does not know/);
    assert.match(why({ source: REPO }), /passes on no build record/);
    assert.match(why({ build: made() }), /names no repository/);
    for (const source of ['acme', 'acme/a/b', '../x', 'acme/sealed llama', 7, null]) assert.match(why({ source, build: made() }), /names no repository/);
    for (const build of [null, 'x', 7, [], {}]) assert.ok(why({ source: REPO, build }).length > 5);
    assert.match(why({ source: REPO, build: made({ tag: `v${'1'.repeat(100)}` }) }), /cannot be read/);
  });
});

describe('which images a router seals to', () => {
  const source = checkSource({ source: REPO, build: made() }, image, roots).source!;
  it('any with a public source, and none that nobody accounts for unless its owner chose it', () => {
    assert.equal(sourceRefusal(source, {}), null);
    assert.equal(sourceRefusal(null, {}), UNKNOWN_IMAGE);
    for (const chosen of [{ anyImage: true }, { measurements: [hex] }, { trustFirst: true }]) assert.equal(sourceRefusal(null, chosen), null);
  });
  it('with a list of sources, only those', () => {
    const sources = parseSources(' Acme/Sealed-Llama, https://github.com/other/one/ ,');
    assert.deepEqual(sources, ['acme/sealed-llama', 'other/one']);
    assert.equal(sourceRefusal(source, { sources }), null);
    assert.match(sourceRefusal(source, { sources: ['other/one'] })!, /built from acme\/sealed-llama, which is not on this router's list/);
    assert.match(sourceRefusal(null, { sources, anyImage: true, trustFirst: true })!, /nobody says what its image was built from/);
    assert.equal(sourcesLine(sources), 'seals :private prompts only to enclaves whose image GitHub built from acme/sealed-llama, other/one');
    assert.throws(() => parseSources('acme'), /is not a GitHub repository/);
    assert.equal(repoName('a/b'), 'a/b');
  });
});

describe('a router and a node with it', () => {
  const servers: Server[] = [];
  after(() => servers.forEach((s) => s.close()));
  const key = Buffer.alloc(32, 5);
  const dev = Buffer.from(JSON.stringify({ dev: true }));
  /** An entry whose node serves this at /v1/attestation, checked by a router with this policy. */
  const checked = async (attestation: Record<string, unknown>, report: Buffer, p: { kind: number; image: Buffer; key: Buffer }, policy: Partial<TeePolicy>) => {
    const s = createServer((_q, r) => r.setHeader('content-type', 'application/json').end(JSON.stringify({ kind: p.kind, enclaveKey: p.key.toString('hex'), report: report.toString('base64'), ...attestation })));
    servers.push(s);
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
    const e = { address: Keypair.generate().publicKey.toBase58(), manifest: { name: 'Sealed One', models: [{ id: 'm' }] }, account: { active: true, endpoint: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, teeKind: p.kind, teeKey: p.key, teeMeasurement: p.image, teeReportHash: createHash('sha256').update(report).digest(), teeExpiresAt: 4_000_000_000n } } as unknown as ProviderEntry;
    const reg = new Registry({} as never, { allowDev: false, measurements: [], ...policy });
    e.tee = await (reg as unknown as { checkTee(e: ProviderEntry): Promise<ProviderEntry['tee']> }).checkTee(e);
    return e;
  };
  const standIn = (o: Record<string, unknown>, policy: Partial<TeePolicy> = {}) => checked({ ...o }, dev, { kind: 3, image, key }, { allowDev: true, ...policy });

  it('says the source in the verdict, in the row and in orrery enclaves', async () => {
    const e = await standIn({ source: REPO, build: made(), buildRoots: roots });
    assert.equal(e.tee!.verified, true, e.tee!.reason);
    assert.match(e.tee!.reason, /, image built by GitHub from acme\/sealed-llama@v2\.1\.0$/);
    const [row] = enclaveRows([e], []);
    assert.equal(row.source!.repo, REPO);
    assert.match(enclavesReport({ rows: [row] })[1], /verified: .*image built by GitHub from acme\/sealed-llama@v2\.1\.0/);
  });
  it('refuses a node that passes on a record which does not hold, whatever its hardware', async () => {
    const e = await standIn({ source: REPO, build: made({ images: ['00'.repeat(48)] }), buildRoots: roots }, { anyImage: true });
    assert.equal(e.tee!.verified, false);
    assert.match(e.tee!.reason, /booted another image/);
    assert.deepEqual(enclaveRows([e], [])[0].privateModels, []);
  });
  it('with a list of sources seals only to those, a stand-in for testing included', async () => {
    const sources = ['acme/sealed-llama'];
    assert.equal((await standIn({ source: REPO, build: made(), buildRoots: roots }, { sources })).tee!.verified, true);
    assert.match((await standIn({}, { sources })).tee!.reason, /nobody says what its image was built from/);
    assert.match((await standIn({ source: REPO, build: made(), buildRoots: roots }, { sources: ['other/one'] })).tee!.reason, /not on this router's list of sources/);
  });
  it('takes no roots from a node with real hardware: only its own', async () => {
    const { report, vcek, r } = realAmd();
    const own = { kind: 2, image: r.measurement, key: Buffer.from(r.reportData.subarray(0, 32)) };
    const e = await checked({ vcek: vcek.toString('base64'), source: REPO, build: builds.record({ repo: REPO, tag: 'v1', predicateType: IMAGE_PREDICATE, predicate: { images: [r.measurement.toString('hex')] } }), buildRoots: roots }, report, own, { anyImage: true });
    assert.equal(e.tee!.verified, false);
  });
  it('is asked for by orrery enclave verify --node as well', async () => {
    const { report, vcek, r } = realAmd();
    const p = { endpoint: 'https://node.example', teeKind: 2, teeMeasurement: r.measurement, teeKey: Buffer.from(r.reportData.subarray(0, 32)), teeReportHash: createHash('sha256').update(report).digest(), teeExpiresAt: 4_000_000_000n } as never;
    const fetchFn = (async () => ({ ok: true, json: async () => ({ report: report.toString('base64'), vcek: vcek.toString('base64'), enclaveKey: Buffer.from(r.reportData.subarray(0, 32)).toString('hex') }) })) as never;
    const row = (a: Awaited<ReturnType<typeof auditEnclave>>) => a.checks.find((c) => c.name === 'source')!;
    assert.deepEqual(row(await auditEnclave(p, { fetchFn, allowDebug: true })), { name: 'source', ok: false, detail: UNKNOWN_IMAGE });
    assert.equal(row(await auditEnclave(p, { fetchFn, allowDebug: true, anyImage: true })).ok, true);
  });
  it('a node checks its own record when it starts, passes it on, and stops on one routers would refuse', () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-source-')), node = Keypair.generate();
    writeFileSync(join(dir, 'node.json'), JSON.stringify([...node.secretKey]));
    const own = createHash('sha384').update(`orrery-dev-image:${node.publicKey.toBase58()}`).digest('hex');
    const start = (record: unknown) => {
      writeFileSync(join(dir, 'build.json'), JSON.stringify(record));
      return new ProviderNode({ name: 'Sealed One', dataDir: dir, nodeKey: join(dir, 'node.json'), authority: Keypair.generate().publicKey.toBase58(), publicUrl: 'https://node.example', rpcUrl: 'http://127.0.0.1:1', settleMint: Keypair.generate().publicKey.toBase58(), port: 0, region: 'x', upstream: { baseUrl: 'http://127.0.0.1:1' }, models: [], tee: { mode: 'dev', source: REPO, build: join(dir, 'build.json'), buildRoots: roots } } as never);
    };
    const n = start(made({ images: [own] }));
    assert.equal(n.built!.source.repo, REPO);
    assert.deepEqual(Object.keys(n.built!.served).sort(), ['build', 'buildRoots', 'source']);
    assert.throws(() => start(made()), /"source" and "build" under tee: the enclave booted another image than acme\/sealed-llama built; routers refuse it/);
  });
});

/** AMD's own report of a real Milan chip, from the tests of github.com/virtee/sev (the fixture snp.test.ts uses). */
function realAmd() {
  const at = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
  const report = at('snp-milan-report.bin'), vcek = at('snp-milan-vcek.der');
  return { report, vcek, r: parseSnpReport(report) };
}
