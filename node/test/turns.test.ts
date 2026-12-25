import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Turns } from '../../web/src/lib/turns.ts';

const soon = () => new Promise((go) => setTimeout(go, 5));

describe('the places a site has for questions', () => {
  it('has so many, and hands one on when it is given up, first come first served', async () => {
    const t = new Turns(2), had: string[] = [], ask = async (name: string) => { const done = await t.take(); had.push(name); return done; };
    const a = await ask('a'), b = await ask('b'), c = ask('c'), d = ask('d');
    await soon();
    assert.deepEqual(had, ['a', 'b']);
    a();
    (await c)();
    (await d)();
    b();
    assert.deepEqual(had, ['a', 'b', 'c', 'd']);
    assert.deepEqual((await Promise.all([ask('e'), ask('f')])).length, 2, 'every place is free again');
  });

  it('gives one computer one of them, however many ask it, so a slow one does not keep the rest waiting', async () => {
    const t = new Turns(4), had: string[] = [], ask = async (name: string, node?: string) => { const done = await t.take(node); had.push(name); return done; };
    const first = await ask('slow 1', 'slow'), later = [2, 3, 4, 5, 6].map((n) => ask(`slow ${n}`, 'slow'));
    const others = await Promise.all([ask('other', 'other'), ask('third', 'third'), ask('no node')]);
    assert.deepEqual([...had].sort(), ['no node', 'other', 'slow 1', 'third']);
    for (const done of others) done();
    first();
    for (const l of later) (await l)();
    assert.deepEqual(had.slice(4), ['slow 2', 'slow 3', 'slow 4', 'slow 5', 'slow 6']);
    assert.equal((t as unknown as { at: Map<string, unknown> }).at.size, 0);
    assert.equal((t as unknown as { taken: number }).taken, 0);
  });

  it('is what the site asks before it carries a sealed question', () => {
    const route = readFileSync(new URL('../../web/src/app/api/try/route.ts', import.meta.url), 'utf8');
    assert.match(route, /const turns = new Turns\(AT_ONCE\);/);
    assert.match(route, /done = await turns\.take\(s\.to\);/);
  });
});
