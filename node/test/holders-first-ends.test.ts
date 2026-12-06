import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Connection } from '@solana/web3.js';
import { checkManifest, holdersFirstView } from '../src/manifest.ts';
import { openedLine, Registry, type ProviderEntry } from '../src/router/registry.ts';

const tiers = [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }];
const model = (id: string, holdersOnly?: true) => ({ id, context: 8_192, maxOutput: 1_024, price: { input: 1, output: 1 }, ...(holdersOnly ? { holdersOnly } : {}) });

describe('a node open to $OREY holders first, when its window ends', () => {
  it('is open to every wallet on the router at the next health check, from the list it was read with, and the router says so once', async () => {
    const until = new Date(Date.now() + 300).toISOString();
    const listed = checkManifest({ v: 1, name: 'Dawn Works', authority: 'a', nodeKey: 'k', models: [model('qwen3-8b-dawn'), model('qwen3-8b-early', true)], holder: { tiers }, holdersFirstUntil: until });
    let chainReads = 0;
    const conn = new Proxy({}, { get: () => async () => { chainReads++; return []; } }) as unknown as Connection;
    const reg = new Registry(conn, { allowDev: true, measurements: [] });
    const said: string[] = [];
    reg.onOpened = (e, at) => said.push(openedLine(e.manifest!.name, at));
    // As refresh() leaves it after reading the list: every model kept for holders while the window is open.
    reg.entries.set('dawn', { address: 'dawn', account: { active: true, endpoint: 'http://127.0.0.1:9' }, manifest: holdersFirstView(listed), listedManifest: listed, problem: null, checkedAt: 1, tee: null } as unknown as ProviderEntry);
    const kept = () => ['qwen3-8b-dawn', 'qwen3-8b-early'].map((id) => reg.offers(id)[0]?.offer.holdersOnly ?? false);
    assert.deepEqual(kept(), [true, true]);
    await reg.checkHealth();
    assert.deepEqual(kept(), [true, true]);
    assert.deepEqual(said, []);
    await new Promise((done) => setTimeout(done, 350));
    await reg.checkHealth();
    // Open to every wallet, except the model the node itself lists for holders only.
    assert.deepEqual(kept(), [false, true]);
    assert.equal(reg.entries.get('dawn')!.manifest, listed);
    assert.equal(reg.entries.get('dawn')!.checkedAt, 1);
    assert.equal(chainReads, 0);
    await reg.checkHealth();
    assert.deepEqual(reg.openEndedWindows(), []);
    assert.equal(said.length, 1);
    const at = new Date(until);
    assert.equal(said[0], `Dawn Works is open to every wallet now: it kept its models for $OREY holders first until ${at.getUTCDate()} ${at.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${until.slice(11, 16)} UTC`);
  });

  it('leaves a node alone whose list never had a window, or whose window is still open', () => {
    const conn = {} as unknown as Connection;
    const reg = new Registry(conn, { allowDev: true, measurements: [] });
    const plain = checkManifest({ v: 1, name: 'Plain', authority: 'a', nodeKey: 'k', models: [model('m')] });
    const later = checkManifest({ v: 1, name: 'Later', authority: 'a', nodeKey: 'k', models: [model('m')], holder: { tiers }, holdersFirstUntil: new Date(Date.now() + 3_600_000).toISOString() });
    reg.entries.set('plain', { address: 'plain', account: { active: true, endpoint: 'x' }, manifest: plain, problem: null, checkedAt: 1, tee: null } as unknown as ProviderEntry);
    reg.entries.set('later', { address: 'later', account: { active: true, endpoint: 'x' }, manifest: holdersFirstView(later), listedManifest: later, problem: null, checkedAt: 1, tee: null } as unknown as ProviderEntry);
    assert.deepEqual(reg.openEndedWindows(), []);
    assert.equal(reg.entries.get('later')!.manifest!.models[0].holdersOnly, true);
    assert.equal(reg.entries.get('plain')!.manifest, plain);
  });
});
