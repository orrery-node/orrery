import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Connection } from '@solana/web3.js';
import { checkManifest, holdersFirstView, holdersWindowUntil } from '../src/manifest.ts';
import { openedLine, Registry, type ProviderEntry } from '../src/router/registry.ts';
import { opensToAllAt } from '../src/router/policy.ts';

const tiers = [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }];

describe('a router knows the holder hours a node lists on its price list', () => {
  it('keeps the node for $OREY holders in them, opens it to every wallet after, and keeps it again when they come back the next day', () => {
    const listed = checkManifest({ v: 1, name: 'Hour Glass', authority: 'a', nodeKey: 'k', models: [{ id: 'phi-4-glass', context: 16_384, maxOutput: 1_024, price: { input: 1, output: 1 } }], holder: { tiers }, holderHours: { from: '14:00', to: '16:00' } });
    const inside = Date.parse('2026-12-09T14:30:00Z');
    const after = Date.parse('2026-12-09T16:05:00Z');
    const next = Date.parse('2026-12-10T14:01:00Z');
    const reg = new Registry({} as unknown as Connection, { allowDev: true, measurements: [] });
    const said: string[] = [];
    reg.onOpened = (e, at) => said.push(openedLine(e.manifest!.name, at, e.listedManifest?.holderHours));
    reg.entries.set('glass', { address: 'glass', account: { active: true, endpoint: 'x' }, manifest: holdersFirstView(listed, inside), listedManifest: listed, problem: null, checkedAt: 1, tee: null } as unknown as ProviderEntry);
    const glass = () => reg.entries.get('glass')!;
    assert.equal(holdersWindowUntil(listed, inside), '2026-12-09T16:00:00.000Z');
    assert.equal(opensToAllAt(glass(), 'phi-4-glass', inside), '2026-12-09T16:00:00.000Z');
    assert.deepEqual(reg.openEndedWindows(inside), []);
    assert.equal(glass().manifest!.models[0].holdersOnly, true);
    assert.equal(reg.openEndedWindows(after).length, 1);
    assert.equal(glass().manifest, listed);
    assert.equal(glass().listedManifest, listed);
    assert.deepEqual(said, ['Hour Glass is open to every wallet now, until its holder hours come back: it keeps every model for $OREY holders from 14:00 to 16:00 UTC every day']);
    assert.deepEqual(reg.openEndedWindows(after), []);
    assert.deepEqual(reg.openEndedWindows(next), []);
    assert.equal(glass().manifest!.models[0].holdersOnly, true);
    assert.equal(opensToAllAt(glass(), 'phi-4-glass', next), '2026-12-10T16:00:00.000Z');
    assert.equal(said.length, 1);
  });
});
