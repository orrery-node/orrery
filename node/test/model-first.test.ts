import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Connection } from '@solana/web3.js';
import { checkManifest, checkModelFirstUntil, holdersFirstView, modelFirstNow, modelsFirstPending } from '../src/manifest.ts';
import { modelOpenedLine, openedLine, Registry, type ProviderEntry } from '../src/router/registry.ts';
import { nodeOpensToAllAt, opensToAllAt } from '../src/router/policy.ts';
import { firstUntilOf, hoursUntilOf } from '../src/router/server.ts';

const tiers = [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }];
const model = (id: string, extra: Record<string, unknown> = {}) => ({ id, context: 8_192, maxOutput: 1_024, price: { input: 1, output: 1 }, ...extra });
const when = (iso: string) => { const at = new Date(iso); return `${at.getUTCDate()} ${at.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${iso.slice(11, 16)} UTC`; };

describe('a new model opened to $OREY holders first', () => {
  it('is listed with its own time, needs holder tiers, and is never also kept for holders for good', () => {
    const until = new Date(Date.now() + 3_600_000).toISOString();
    const listed = checkManifest({ v: 1, name: 'Fresh', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: until }), model('qwen3-8b')], holder: { tiers } });
    assert.equal(listed.models[0].holdersFirstUntil, until);
    assert.throws(() => checkManifest({ v: 1, name: 'Fresh', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: until })] }), /kimi-new opens to holders first, which needs holder tiers/);
    assert.throws(() => checkManifest({ v: 1, name: 'Fresh', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: 'soon' })], holder: { tiers } }), /holdersFirstUntil for kimi-new, when listed, is a time/);
    assert.throws(() => checkManifest({ v: 1, name: 'Fresh', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: until, holdersOnly: true })], holder: { tiers } }), /one or the other/);
    assert.throws(() => checkModelFirstUntil({ id: 'kimi-new', holdersFirstUntil: until }, false), /set "holder" tiers too/);
    assert.throws(() => checkModelFirstUntil({ id: 'kimi-new', holdersFirstUntil: 'tomorrow' }, true), /"holdersFirstUntil" for kimi-new is a time/);
    assert.throws(() => checkModelFirstUntil({ id: 'kimi-new', holdersOnly: true, holdersFirstUntil: until }, true), /leave out "holdersFirstUntil" on it/);
    assert.doesNotThrow(() => checkModelFirstUntil({ id: 'qwen3-8b' }, false));
  });

  it('is kept for holders on the router until its time, while the rest of the node stays open to all', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const until = '2026-12-10T14:00:00.000Z';
    const listed = checkManifest({ v: 1, name: 'Fresh', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: until }), model('qwen3-8b'), model('early', { holdersOnly: true })], holder: { tiers } });
    const view = holdersFirstView(listed, now);
    assert.deepEqual(view.models.map((o) => o.holdersOnly ?? false), [true, false, true]);
    assert.equal(modelsFirstPending(listed, now), true);
    assert.equal(modelFirstNow(listed.models[0], now), true);
    assert.equal(holdersFirstView(listed, Date.parse(until) + 1), listed);
    assert.equal(modelsFirstPending(listed, Date.parse(until) + 1), false);
    assert.equal(opensToAllAt({ listedManifest: listed }, 'kimi-new', now), until);
    assert.equal(opensToAllAt({ listedManifest: listed }, 'qwen3-8b', now), null);
    assert.equal(opensToAllAt({ listedManifest: listed }, 'early', now), null);
    assert.equal(nodeOpensToAllAt({ listedManifest: listed }, 'kimi-new', now), null);
  });

  it('opens with the later of its own time and the node\'s own window', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const own = '2026-12-10T14:00:00.000Z';
    const node = '2026-12-10T16:00:00.000Z';
    const later = checkManifest({ v: 1, name: 'Fresh', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: own }), model('qwen3-8b')], holder: { tiers }, holdersFirstUntil: node });
    assert.deepEqual(holdersFirstView(later, now).models.map((o) => o.holdersOnly ?? false), [true, true]);
    assert.equal(opensToAllAt({ listedManifest: later }, 'kimi-new', now), node);
    const sooner = checkManifest({ v: 1, name: 'Fresh', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: node }), model('qwen3-8b')], holder: { tiers }, holdersFirstUntil: own });
    assert.equal(opensToAllAt({ listedManifest: sooner }, 'kimi-new', now), node);
    assert.equal(opensToAllAt({ listedManifest: sooner }, 'qwen3-8b', now), own);
  });

  it('does not make an answer say the node is open to holders first: that header stays for the node\'s own window', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const listed = checkManifest({ v: 1, name: 'Fresh', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: '2026-12-10T14:00:00.000Z' })], holder: { tiers } });
    assert.equal(firstUntilOf({ listedManifest: listed }, 'kimi-new', now), null);
    assert.equal(hoursUntilOf({ listedManifest: listed }, 'kimi-new', now), null);
  });

  it('is opened by the router at the first health check after its time, from the list it holds, and the router says which model, once', async () => {
    const until = new Date(Date.now() + 300).toISOString();
    const listed = checkManifest({ v: 1, name: 'Fresh Works', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: until }), model('qwen3-8b')], holder: { tiers } });
    let chainReads = 0;
    const conn = new Proxy({}, { get: () => async () => { chainReads++; return []; } }) as unknown as Connection;
    const reg = new Registry(conn, { allowDev: true, measurements: [] });
    const said: string[] = [];
    reg.onOpened = (e, at, m) => said.push(m ? modelOpenedLine(e.manifest!.name, m, at) : openedLine(e.manifest!.name, at));
    reg.entries.set('fresh', { address: 'fresh', account: { active: true, endpoint: 'http://127.0.0.1:9' }, manifest: holdersFirstView(listed), listedManifest: listed, problem: null, checkedAt: 1, tee: null } as unknown as ProviderEntry);
    const kept = () => ['kimi-new', 'qwen3-8b'].map((id) => reg.offers(id)[0]?.offer.holdersOnly ?? false);
    assert.deepEqual(kept(), [true, false]);
    await reg.checkHealth();
    assert.deepEqual(kept(), [true, false]);
    assert.deepEqual(said, []);
    await new Promise((done) => setTimeout(done, 350));
    await reg.checkHealth();
    assert.deepEqual(kept(), [false, false]);
    assert.equal(reg.entries.get('fresh')!.manifest, listed);
    assert.equal(reg.entries.get('fresh')!.listedManifest, undefined);
    assert.equal(chainReads, 0);
    await reg.checkHealth();
    assert.deepEqual(said, [`Fresh Works opens kimi-new to every wallet now: it kept it for $OREY holders first until ${when(until)}`]);
  });

  it('keeps a model in its own window for holders after the node\'s window ends, and says the node opened', async () => {
    const nodeUntil = new Date(Date.now() + 200).toISOString();
    const ownUntil = new Date(Date.now() + 3_600_000).toISOString();
    const listed = checkManifest({ v: 1, name: 'Dawn Works', authority: 'a', nodeKey: 'k', models: [model('kimi-new', { holdersFirstUntil: ownUntil }), model('qwen3-8b')], holder: { tiers }, holdersFirstUntil: nodeUntil });
    const conn = {} as unknown as Connection;
    const reg = new Registry(conn, { allowDev: true, measurements: [] });
    const said: string[] = [];
    reg.onOpened = (e, at, m) => said.push(m ? modelOpenedLine(e.manifest!.name, m, at) : openedLine(e.manifest!.name, at));
    reg.entries.set('dawn', { address: 'dawn', account: { active: true, endpoint: 'x' }, manifest: holdersFirstView(listed), listedManifest: listed, problem: null, checkedAt: 1, tee: null } as unknown as ProviderEntry);
    assert.deepEqual(reg.entries.get('dawn')!.manifest!.models.map((o) => o.holdersOnly ?? false), [true, true]);
    await new Promise((done) => setTimeout(done, 250));
    assert.equal(reg.openEndedWindows().length, 1);
    assert.deepEqual(reg.entries.get('dawn')!.manifest!.models.map((o) => o.holdersOnly ?? false), [true, false]);
    assert.equal(reg.entries.get('dawn')!.listedManifest, listed);
    assert.deepEqual(said, [`Dawn Works is open to every wallet now: it kept its models for $OREY holders first until ${when(nodeUntil)}`]);
    assert.deepEqual(reg.openEndedWindows(), []);
  });
});
