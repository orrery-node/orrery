import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { encrypt, newEnclaveKey, openRequest, padFrame, wireMessage } from '../src/seal.ts';
import type { BoardRow } from '../../web/src/lib/board.ts';
import type { LiveEvent } from '../../web/src/lib/live.ts';
import { COUNTS_AS, MOST, Sets } from '../../web/src/lib/sets.ts';
import { askSeveral, choices } from '../../web/src/lib/several.ts';

// One question to several models at once, on /models: each is sealed on its own to the computer that serves it, and all
// of them together count as two of a visitor's five questions.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const row = (name: string, models: [string, number][], more: Partial<BoardRow> = {}) =>
  ({ address: `at ${name}`, name, team: false, live: true, firstWordMs: null, models: models.map(([id, output]) => ({ id, input: 100, output, cachedInput: null, context: 8192 })), ...more }) as BoardRow;

describe('the models a question to several begins with', () => {
  const seed = row('Seed', [['large', 900], ['small', 100]], { team: true, firstWordMs: 400 }), mac = row('Mac', [['muse', 2000]], { firstWordMs: 1700 }), rig = row('Rig', [['cheap', 50], ['good', 80]], { firstWordMs: 5000 }), fresh = row('Fresh', [['tiny', 300]]);
  const asks = ['large', 'small', 'muse', 'cheap', 'good', 'tiny'];

  it('is one for each computer, other people’s before ours and the quickest first', () => {
    assert.deepEqual(choices([seed, fresh, rig, mac], asks).first, ['muse', 'cheap', 'tiny', 'small']);
  });

  it('takes the model a computer last answered with, so one it cannot run is not what a visitor meets first', () => {
    assert.deepEqual(choices([rig, mac], asks, { 'at Rig': 'good' }).first.slice(0, 2), ['muse', 'good']);
    assert.deepEqual(choices([rig, mac], asks, { 'at Rig': 'gone' }).first.slice(0, 2), ['muse', 'cheap']);
  });

  it('fills up with the others when fewer computers are up, and never names one twice', () => {
    assert.deepEqual(choices([seed, mac], asks).first, ['muse', 'small', 'large']);
    assert.deepEqual(choices([row('A', [['same', 5]]), row('B', [['same', 5], ['other', 9]])], ['same', 'other']).first, ['same', 'other']);
    const many = Array.from({ length: 7 }, (_, i) => row(`N${i}`, [[`m${i}`, 10]]));
    assert.equal(choices(many, many.map((r) => r.models[0].id)).first.length, MOST);
  });

  it('offers every model that can be asked, the chosen ones first, with who serves it', () => {
    const { all } = choices([seed, mac, row('Mac two', [['muse', 2000]]), row('Off', [['gone', 10]], { live: false }), row('Reader', [['vectors', 0]])], [...asks, 'gone', 'vectors']);
    assert.deepEqual(all, [{ model: 'muse', by: '2 computers' }, { model: 'small', by: 'Seed' }, { model: 'large', by: 'Seed' }]);
    assert.deepEqual(choices([], asks), { all: [], first: [] });
  });
});

describe('one question sealed to several models', () => {
  const QUESTION = 'Does the ferryman still owe me?';
  const make = () => { const k = Keypair.generate(), wire = newEnclaveKey(); return { wire, at: { address: k.publicKey.toBase58(), name: 'A computer', outside: true, context: 8192, key: wire.publicKey.toString('hex'), sig: Buffer.from(signerOf(k)(wireMessage(wire.publicKey))).toString('hex'), node: Buffer.from(k.publicKey.toBytes()).toString('hex') } }; };

  const ask = async (models: string[], off: string[] = []) => {
    const nodes = new Map(models.map((m) => [m, make()])), bodies: Record<string, unknown>[] = [], heard: Record<string, string> = {}, said: Record<string, string> = {}, paid: string[] = [];
    const get = async (_: string, init: { body: string }) => {
      const b = JSON.parse(init.body) as { to?: string; sealed?: { model: string; epk: string; box: string } };
      bodies.push(b);
      if (b.to) return Response.json({ nodes: [{ ...nodes.get(b.to)!.at, model: b.to }] });
      const m = b.sealed!.model, o = openRequest(nodes.get(m)!.wire, b.sealed!);
      heard[m] = o.plaintext.toString('utf8').trim();
      const lines: unknown[] = off.includes(m) ? [{ t: 'error', error: `${m} is away.` }]
        : [{ t: 'node', name: m, address: '', outside: true, sealed: 'browser', ms: 1 }, { t: 'box', d: encrypt(o.key, padFrame(JSON.stringify({ choices: [{ delta: { content: `${m} says no.` } }] }))).toString('base64') }, { t: 'paid', cost: '0.000010' }];
      return new Response(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
    };
    const how = await askSeveral(QUESTION, models, (m, e: LiveEvent) => { if (e.t === 'text') said[m] = (said[m] ?? '') + e.d; else if (e.t === 'paid') paid.push(m); }, get);
    return { how, bodies, heard, said, paid };
  };

  it('goes out in a box for each, with the same word beside them, and every model answers in its own place', async () => {
    const r = await ask(['a', 'b', 'c']), sealed = r.bodies.filter((b) => 'sealed' in b) as { set: string; sealed: { box: string } }[];
    assert.deepEqual(r.how, ['a', 'b', 'c'].map((model) => ({ model, error: null })));
    assert.deepEqual(r.said, { a: 'a says no.', b: 'b says no.', c: 'c says no.' });
    assert.equal(new Set(sealed.map((b) => b.sealed.box)).size, 3);
    assert.equal(new Set(sealed.map((b) => b.set)).size, 1);
    assert.match(sealed[0].set, /^[0-9a-f-]{36}$/);
    assert.ok(r.bodies.filter((b) => 'to' in b).every((b) => !('set' in b)));
    assert.ok(!JSON.stringify(r.bodies).includes('ferryman'));
  });

  it('tells no computer that others were asked', async () => {
    const r = await ask(['a', 'b']), set = (r.bodies.find((b) => 'set' in b) as { set: string }).set;
    for (const m of ['a', 'b']) {
      assert.ok(r.heard[m].includes(QUESTION));
      assert.ok(!r.heard[m].includes(set));
    }
    assert.doesNotMatch(src('lib/passon.ts'), /\bset\b\s*:/);
  });

  it('lets one that is away say so, and the others answer', async () => {
    const r = await ask(['a', 'b'], ['a']);
    assert.deepEqual(r.how, [{ model: 'a', error: 'a is away.' }, { model: 'b', error: null }]);
    assert.deepEqual(r.paid, ['b']);
  });

  it('asks four at most, and none twice', async () => {
    assert.deepEqual((await ask(['a', 'a', 'b', 'c', 'd', 'e'])).how.map((h) => h.model), ['a', 'b', 'c', 'd']);
  });
});

describe('how the site counts them', () => {
  const ID = '0f3a1c52-7d1e-4b8a-9c55-2f6f0d1b7e11';
  const join = (s: Sets, visitor: string, model: string, now = 0, id: unknown = ID) => { const c = s.cost(visitor, id, model, now); if (c !== 1) s.take(visitor, id, model, now); return c; };

  it('as two questions, however many models there are', () => {
    const s = new Sets();
    assert.deepEqual(['a', 'b', 'c', 'd'].map((m) => join(s, 'home', m)), [COUNTS_AS, 0, 0, 0]);
    assert.equal(COUNTS_AS, 2);
  });

  it('and as one more for a fifth model, a second time at one that answered or is answering, and anything without the word', () => {
    const s = new Sets();
    for (const m of ['a', 'b', 'c', 'd']) join(s, 'home', m);
    s.done('home', ID, 'a', true);
    assert.deepEqual(['e', 'a', 'b'].map((m) => s.cost('home', ID, m, 1)), [1, 1, 1]);
    for (const id of [undefined, null, 7, '', 'x'.repeat(36), 'a'.repeat(41), { toString: () => ID }]) assert.equal(s.cost('home', id, 'a', 1), 1);
  });

  it('lets a model that brought no answer be asked again, at the next computer that serves it', () => {
    const s = new Sets();
    join(s, 'home', 'a');
    join(s, 'home', 'b');
    assert.equal(s.done('home', ID, 'a', false), 0);
    assert.equal(join(s, 'home', 'a'), 0);
  });

  it('gives both back when nobody answered, and keeps them when one did', () => {
    const none = new Sets(), one = new Sets();
    for (const s of [none, one]) for (const m of ['a', 'b']) join(s, 'home', m);
    assert.deepEqual([none.done('home', ID, 'a', false), none.done('home', ID, 'b', false)], [0, COUNTS_AS]);
    assert.equal(none.cost('home', ID, 'a', 1), COUNTS_AS, 'and the next one begins anew');
    assert.deepEqual([one.done('home', ID, 'a', true), one.done('home', ID, 'b', false)], [0, 0]);
  });

  it('is one visitor’s, and is over after five minutes', () => {
    const s = new Sets();
    join(s, 'home', 'a');
    assert.equal(s.cost('office', ID, 'b', 1), COUNTS_AS);
    assert.equal(s.cost('home', ID, 'b', 5 * 60_000), 0);
    assert.equal(s.cost('home', ID, 'b', 5 * 60_000 + 1), COUNTS_AS);
  });

  it('is what the route does, for a page and for nothing else', () => {
    const route = src('app/api/try/route.ts');
    assert.match(route, /cost = pass !== undefined \|\| voice \|\| drawn \? 0 : page\(req\) && !box \? sets\.cost\(ip, set, s\.model\) : 1/);
    assert.match(route, /!cost \? null : allow\(ip, cost\);/);
    assert.match(route, /if \(mine\.length \+ cost > PER_IP\) return/);
    assert.match(route, /for \(let i = 0; i < again; i\+\+\) hits\.get\(ip\)\?\.pop\(\);/);
    assert.ok(route.indexOf('if (refused) return') < route.indexOf('sets.take('), 'one turned away begins no set');
  });
});

describe('/models', () => {
  it('says who reads the question and who pays, where the answers are', () => {
    const box = src('components/AskSeveral.tsx');
    assert.match(box, /Every computer it went to has read the question, and none can see who asked\./);
    assert.match(box, /can&apos;t open/);
    assert.match(src('app/models/page.tsx'), /choices\(b\.rows, \(b\.asks \?\? \[\]\)\.filter\(plain\), b\.last\)/);
  });

  it('goes on with one of the answers, with the computer that gave it and nobody else, and keeps the rest', () => {
    const box = src('components/AskSeveral.tsx'), one = src('components/TryBox.tsx'), use = src('components/useAsk.ts');
    assert.match(box, /<TryBox key=\{talk\.model\} start=\{talk\.run\} away=\{!talking\} onAgain=\{over\} \/>/);
    assert.match(box, /run: runOf\(asked!\.q, \{ text, paid \}, cells\[model\]\?\.both\)/);
    assert.match(one, /= useAsk\(start, first\);/);
    assert.match(use, /useState<Run \| null>\(start\)/);
    assert.match(use, /runOf = \(q: string, \{ text, paid \}: Answer, both = false\): Run => \(\{ before: \[\], also: \[\], q, file: null, [^\n]*node: \{ \.\.\.paid\.provider, [^\n]*, text, paid \}\)/);
    assert.match(use, /const past = from\?\.paid \? \{ node: over \? null : from\.paid\.provider\.address, turns: /, 'a follow-up names the computer it goes to');
    assert.match(box, /<div className="ask sev" ref=\{top\} hidden=\{talking\}>/, 'the other answers stay on the page behind it');
  });

  it('shows the same ones when a link to it is shared, drawn when it is asked for and only with checked names', () => {
    assert.match(src('app/models/opengraph-image.tsx'), /choices\(b\.rows, \(b\.asks \?\? \[\]\)\.filter\(plain\), b\.last\)/);
    for (const f of ['opengraph-image.tsx', 'twitter-image.tsx']) assert.match(src(`app/models/${f}`), /^export const dynamic = 'force-dynamic';$/m, f);
  });
});
