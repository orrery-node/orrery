import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StandInEnclave } from '../devtools/stand-in-enclave.ts';
import type { Manifest } from '../src/manifest.ts';
import { EnclaveSource } from '../src/provider/enclave-source.ts';
import { enclaveRows } from '../src/router/enclaves.ts';
import { rank, Stats } from '../src/router/policy.ts';
import { Registry, type ProviderEntry } from '../src/router/registry.ts';
import { expireChecks } from '../src/router/stale-check.ts';

// The chip maker's revocation lists, as this computer already holds them: the test asks no server for them.
process.env.ORRERY_HOME = mkdtempSync(join(tmpdir(), 'orrery-behind-map-'));
mkdirSync(join(process.env.ORRERY_HOME, 'crl'), { recursive: true });
for (const i of [0, 1, 2, 3]) writeFileSync(join(process.env.ORRERY_HOME, 'crl', `amd-${i}.crl`), '');

const enclave = new StandInEnclave();
const price = (input: number) => ({ input, output: input * 3 });
let source: EnclaveSource, node: Server, at = '', passesOn = true, freshReads = 0;
type Inside = { checkBehind(e: ProviderEntry, fresh?: boolean): Promise<ProviderEntry[] | undefined> };

const entry = (more: object = {}): ProviderEntry => ({
  address: 'GlassBox1111111111111111', problem: null, checkedAt: Date.now(), tee: null, wire: Buffer.alloc(32, 1), wireInside: true, enclaveUp: 'up',
  account: { active: true, endpoint: at, teeKind: 0, teeExpiresAt: 0n, teeMeasurement: Buffer.alloc(48), teeKey: Buffer.alloc(32), bonded: 0n, settled: 0n, redeems: 0n, disputes: 0, createdAt: 0n },
  manifest: { v: 1, name: 'Glass Box', models: [{ id: 'llama3.1-8b', price: price(1), context: 8_192, maxOutput: 1_024 }], sealedModels: source.offers } as unknown as Manifest, ...more,
}) as unknown as ProviderEntry;
const map = async (tee: object, e = entry()): Promise<{ r: Registry; e: ProviderEntry }> => {
  const r = new Registry({} as never, { allowDev: true, measurements: [], ...tee } as never);
  r.entries.set(e.address, e);
  e.behind = await (r as unknown as Inside).checkBehind(e);
  return { r, e };
};
const ids = (r: Registry) => r.catalog().map((m) => m.id).sort();

/** How far the node's clock is ahead: it looks for an image nobody had built again after five seconds. */
let later = 0;
before(async () => {
  await enclave.listen();
  source = new EnclaveSource({ by: 'tinfoil', models: [{ id: 'glm-5.3', enclaveModel: 'glm-5-3', price: price(2), context: 128_000, maxOutput: 4_096 }], baseUrl: enclave.url, records: enclave.url, standIn: enclave.standIn }, 'k', () => Date.now() + later);
  node = createServer((req, res) => void (async () => {
    const url = new URL(req.url!, 'http://node');
    if (url.searchParams.has('fresh')) freshReads += 1;
    if (url.pathname !== '/v1/enclave' || !passesOn) return res.writeHead(503).end('{}');
    const papers = await source.evidence(url.searchParams.has('fresh')).catch(() => null);
    return papers ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(papers)) : res.writeHead(503).end('{}');
  })());
  await new Promise<void>((ok) => node.listen(0, '127.0.0.1', ok));
  at = `http://127.0.0.1:${(node.address() as AddressInfo).port}`;
});
after(() => {
  node.closeAllConnections();
  node.close();
  enclave.close();
});

describe('a router that reads a node with an enclave behind it', () => {
  it('offers the enclave’s models beside the node’s own, and counts one node', async () => {
    const { r } = await map({});
    assert.deepEqual(ids(r), ['glm-5.3', 'llama3.1-8b']);
    assert.equal(r.usable().length, 1);
    assert.equal(r.offering().length, 2);
    assert.equal([...r.everyEntry()].length, 2);
    const row = r.catalog().find((m) => m.id === 'glm-5.3')!;
    assert.deepEqual([row.providers, row.private], [1, 1]);
    assert.equal(r.catalog().find((m) => m.id === 'llama3.1-8b')!.private, 0);
  });
  it('offers none of them when their papers do not pass here: a stand-in, an image not on its list, or no papers', async () => {
    const strict = await map({ allowDev: false }), listed = await map({ measurements: ['00'.repeat(48)] });
    assert.deepEqual(ids(strict.r), ['llama3.1-8b']);
    assert.deepEqual(ids(listed.r), ['llama3.1-8b']);
    assert.equal(listed.e.behind![0].tee!.reason, 'image not on your allow list');
    passesOn = false;
    const none = await map({});
    passesOn = true;
    assert.deepEqual(ids(none.r), ['llama3.1-8b']);
    assert.match(none.e.behind![0].tee!.reason, /did not pass on the enclave's papers \(503\)/);
    assert.deepEqual(ids((await map({ measurements: [enclave.image.toString('hex')] })).r), ['glm-5.3', 'llama3.1-8b']);
  });
  it('seals to it on every route, and never ranks one it did not verify', async () => {
    const good = await map({}), bad = await map({ allowDev: false }), stats = new Stats();
    for (const route of ['auto', 'price', 'speed', 'privacy', 'reputation'] as const) {
      const c = rank(good.r.offers('glm-5.3'), route, 100, 100, stats);
      assert.deepEqual(c.map((x) => [x.entry.manifest!.name, x.sealed]), [['Glass Box via Tinfoil', true]], route);
      assert.equal(rank(bad.r.offers('glm-5.3'), route, 100, 100, stats).length, 0, route);
    }
    assert.deepEqual(rank(good.r.offers('llama3.1-8b'), 'auto', 100, 100, stats).map((x) => x.sealed), [false]);
  });
  it('shows it among the enclaves with whose it is and no claim that runs out', async () => {
    const { r } = await map({}), rows = enclaveRows([...r.everyEntry()], []);
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].node, rows[0].verified, rows[0].claimUntil, rows[0].privateModels], ['Glass Box via Tinfoil', true, null, ['glm-5.3']]);
    assert.deepEqual(rows[0].behind, { by: 'tinfoil', name: 'Tinfoil', tag: enclave.tag, repo: 'tinfoilsh/confidential-model-router' });
  });
  it('stops sealing to it once its last check is too old', async () => {
    const { r, e } = await map({});
    assert.equal(expireChecks(r.everyEntry(), Date.now(), 60_000), 0);
    assert.equal(expireChecks(r.everyEntry(), Date.now() + 61_000, 60_000), 1);
    assert.equal(e.behind![0].tee!.verified, false);
    assert.deepEqual(ids(r), ['llama3.1-8b']);
  });
  it('reads the papers again when the key turned out to be gone, and takes the new key only when they pass', async () => {
    const { r, e } = await map({}), old = e.behind![0].tee!.enclaveKey, before = freshReads;
    enclave.restart();
    const again = await r.behindAgain(e.address, 'tinfoil');
    assert.equal(freshReads, before + 1);
    assert.deepEqual(again!.tee!.enclaveKey, enclave.key.publicKey);
    assert.notDeepEqual(again!.tee!.enclaveKey, old);
    assert.equal(e.behind![0], again);
    enclave.update('v9.0.2', false);
    assert.equal(await r.behindAgain(e.address, 'tinfoil'), null);
    assert.deepEqual(ids(r), ['llama3.1-8b']);
    assert.equal(await r.behindAgain('NoSuchNode', 'tinfoil'), null);
    enclave.release('v9.0.2', enclave.image);
    later += 5_000;
    assert.equal((await r.behindAgain(e.address, 'tinfoil'))!.enclaved!.tag, 'v9.0.2');
  });
  it('asks nothing of a node that is closed, broken, or sells none', async () => {
    const { r } = await map({}), inside = r as unknown as Inside;
    assert.equal(await inside.checkBehind(entry({ problem: 'manifest does not match' })), undefined);
    assert.equal(await inside.checkBehind(entry({ manifest: null })), undefined);
    const closed = entry();
    closed.account = { ...closed.account, active: false };
    assert.equal(await inside.checkBehind(closed), undefined);
  });
});
