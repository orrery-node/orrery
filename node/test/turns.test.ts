import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { shortestLine, Turns, type Waiting } from '../../web/src/lib/turns.ts';

const soon = () => new Promise((go) => setTimeout(go, 5));
/** A place, for somebody who waits for as long as it takes. */
const placeIn = async (t: Turns, node?: string, o?: Waiting) => {
  const place = await t.take(node, o);
  assert.equal(typeof place, 'function', String(place));
  return place as (missed?: boolean) => void;
};

describe('the places a site has for questions', () => {
  it('has so many, and hands one on when it is given up, first come first served', async () => {
    const t = new Turns(2), had: string[] = [], ask = async (name: string) => { const done = await placeIn(t); had.push(name); return done; };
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
    const t = new Turns(4), had: string[] = [], ask = async (name: string, node?: string) => { const done = await placeIn(t, node); had.push(name); return done; };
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

  it('gives a computer that answers several at once that many, and the rest wait for it in line', async () => {
    const t = new Turns(8), had: string[] = [], ask = async (name: string, atOnce?: number) => { const done = await placeIn(t, 'wide', { atOnce }); had.push(name); return done; };
    const a = await ask('a', 3), b = await ask('b', 3), c = await ask('c', 3), d = ask('d', 3), e = ask('e', 3);
    await soon();
    assert.deepEqual([had, t.ahead('wide')], [['a', 'b', 'c'], 3], 'one more would stand behind the two that wait and one that is answered');
    b();
    const four = await d;
    assert.deepEqual(had, ['a', 'b', 'c', 'd']);
    a(), c(), four();
    (await e)();
    assert.equal(t.ahead('wide'), 0);
    const one = await ask('f', 3);
    assert.equal(t.ahead('wide'), 0, 'with room beside it nobody would wait');
    one();
  });

  it('lets nobody past those who wait when a computer has more room than it had', async () => {
    const t = new Turns(8), had: string[] = [], ask = async (name: string, atOnce?: number) => { const done = await placeIn(t, 'grows', { atOnce }); had.push(name); return done; };
    const a = await ask('a'), b = ask('b'), c = ask('c', 4);
    await soon();
    assert.deepEqual(had, ['a']);
    a();
    (await b)(), (await c)();
    assert.deepEqual(had, ['a', 'b', 'c']);
  });

  it('is what the site asks before it carries a sealed question', () => {
    const route = readFileSync(new URL('../../web/src/app/api/try/route.ts', import.meta.url), 'utf8');
    assert.match(route, /const turns = new Turns\(AT_ONCE\);/);
    const asks = route.slice(route.indexOf('async function sealed('), route.indexOf('const page = ')), line = asks.indexOf('await turns.take(s.to, {');
    assert.ok(line > 0 && line < asks.indexOf('await passOn('));
    assert.match(asks, /left: left\.signal, tick: \(\) => say\(\{ t: 'reading' \}\), \.\.\.\(more === true \|\| voice \? \{ mostMs: IN_LINE_MS \} : \{\}\)/);
    assert.match(asks, /cancel\(\) \{\n\s+left\.abort\(\);/);
    assert.match(asks, /turns\.take\(s\.to, \{ atOnce: d\.router\.atOnce\?\.\(s\.to\),/, 'as many at once as its router asks of that node');
    assert.match(asks, /place\(how === 'missed'\);/, 'the next in line hear that it did not answer');
    assert.match(asks, /if \(typeof place !== 'string' \|\| how === 'left'\) misses\.set\(/, 'a line that was too long is not held against whoever stood in it');
    assert.match(route, /nodes: shortestLine\(await l\.nodes, \(a\) => turns\.ahead\(a\)\)/);
  });

  it('lets go of whoever leaves the line, and never asks the node for them', async () => {
    const t = new Turns(8), first = await placeIn(t, 'slow'), gone = new AbortController(), waits = t.take('slow', { left: gone.signal }), after = placeIn(t, 'slow');
    await soon();
    assert.equal(t.ahead('slow'), 3);
    gone.abort();
    assert.equal(await waits, 'left');
    assert.equal(t.ahead('slow'), 2);
    first();
    (await after)();
    assert.deepEqual([t.ahead('slow'), await t.take('slow', { left: gone.signal }), t.ahead('slow')], [0, 'left', 0]);
    // A stream whose reader goes away says so while its question is still in line.
    const busy = await placeIn(t, 'slow'), left = new AbortController();
    let how: unknown = null;
    const reader = new ReadableStream({ async start() { how = await t.take('slow', { left: left.signal }); }, cancel() { left.abort(); } }).getReader();
    await soon();
    await reader.cancel();
    await soon();
    assert.equal(how, 'left');
    busy();
    assert.equal((t as unknown as { taken: number }).taken, 0);
  });

  it('sends whoever has another node to go to on, after a while or when the node fails the one before them', async () => {
    const t = new Turns(8), first = await placeIn(t, 'slow'), beats: number[] = [];
    const waits = t.take('slow', { mostMs: 60, tickMs: 20, tick: () => void beats.push(1) });
    assert.equal(beats.length, 1, 'told at once');
    assert.equal(await waits, 'busy');
    assert.ok(beats.length >= 2, 'and again while it waits');
    const other = t.take('slow', { mostMs: 5_000 }), last = t.take('slow'), third = t.take('slow', { mostMs: 5_000 });
    await soon();
    first(true);
    assert.deepEqual([await other, await third], ['missed', 'missed']);
    // The one with nowhere else to go asks it all the same: it may be awake by now.
    const place = await last;
    assert.equal(typeof place, 'function');
    (place as () => void)();
    assert.equal(t.ahead('slow'), 0);
    // Someone who waits for one of the places, and not for the node, gives the node up with it.
    const one = new Turns(1), held = await placeIn(one, 'a');
    assert.equal(await one.take('b', { mostMs: 20 }), 'busy');
    assert.equal(one.ahead('b'), 0);
    held();
    (await placeIn(one, 'b'))();
  });

  it('names a node with a line in front of it after the others, and allows other people\u2019s one question', () => {
    const nodes = [{ address: 'mac', outside: true }, { address: 'home', outside: true }, { address: 'seed', outside: false }], order = (ahead: Record<string, number>) => shortestLine(nodes, (a) => ahead[a] ?? 0).map((n) => n.address).join(' ');
    assert.deepEqual([order({}), order({ mac: 1 }), order({ mac: 2 }), order({ mac: 3, home: 2 }), order({ seed: 1 }), order({ mac: 4, home: 4, seed: 9 })], ['mac home seed', 'mac home seed', 'home seed mac', 'seed home mac', 'mac home seed', 'mac home seed']);
  });
});
