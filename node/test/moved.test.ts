// A talk that goes on on another device: locked in the browser, left with the site as a box it cannot open, fetched once.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { parsed, readUpTo } from '../../web/src/lib/body.ts';
import { Boxes, MOST_CHARS } from '../../web/src/lib/boxes.ts';
import { fromLink } from '../../web/src/lib/fromlink.ts';
import { boxChars, fetched, GO, leave, linkOf, lock, MINUTES, nameOf, secretIn, SIZES, unlock, USED } from '../../web/src/lib/moved.ts';
import { talkOf, talkText, type Talk } from '../../web/src/lib/talk.ts';
import { qr } from '../src/qr.ts';

const src = (p: string) => readFileSync(fileURLToPath(new URL(`../../web/src/${p}`, import.meta.url)), 'utf8');
const T0 = Date.UTC(2026, 11, 30, 9), MIN = 60_000, name = (i: number) => String(i).padStart(22, 'n'), small = 'A'.repeat(boxChars(SIZES[0]));
const talk: Talk = {
  on: '30 December 2026', heard: { name: 'Wide Gate', address: 'B62qkYa1jq5uJ3NNxJ2dyqS9VYkWCMv5M1tFGAkFhD1', model: 'qwen4-35b-a3b', outside: true }, also: [],
  turns: [{ q: 'My landlord, Marta Okafor, wants $400 for a scratch. Can she?', a: 'Not for ordinary wear.' }, { q: 'And if it is deep?', a: 'Then she can ask for the repair, with a receipt.' }],
};

/** The site: what it keeps, and everything it was ever told. */
function site(now = { at: T0 }) {
  const boxes = new Boxes(), told: string[] = [];
  const get = (async (path: string, o: { method: string; body: string }) => {
    told.push(`${o.method} ${path} ${o.body}`);
    const body = JSON.parse(o.body) as { name: string; box: string };
    if (o.method === 'PUT') { const no = boxes.leave('here', body.name, body.box, now.at); return Response.json(no ? { error: no.error } : {}, { status: no?.status ?? 200 }); }
    const box = boxes.take(body.name, now.at);
    return Response.json(box ? { box } : { error: USED }, { status: box ? 200 : 404 });
  }) as unknown as typeof fetch;
  return { boxes, told, way: { get }, now };
}

describe('a talk on its way to another device', () => {
  it('arrives as it was, and the site was told nothing that opens it', async () => {
    const s = site(), { secret, until } = await leave(talkText(talk), s.way);
    assert.ok(until > Date.now() + (MINUTES - 1) * MIN && until <= Date.now() + MINUTES * MIN);
    assert.deepEqual(talkOf(await fetched(secret, s.way)), talkOf(talkText(talk)));
    assert.equal(talkOf(talkText(talk))!.turns[0]!.q, talk.turns[0]!.q);
    assert.equal(s.told.length, 2);
    for (const t of s.told) assert.ok(!t.includes(secret) && !t.includes('Okafor') && !t.includes('#'), t.slice(0, 80));
    await assert.rejects(fetched(secret, s.way), { message: USED }, 'a link works once');
    assert.deepEqual(s.boxes.held, { boxes: 0, chars: 0 });
  });

  it('leaves in one of three sizes, under a new secret every time', async () => {
    const [a, b, long] = [await lock('a'), await lock('a'), await lock(randomBytes(20_000).toString('hex'))];
    assert.equal(a.box.length, boxChars(SIZES[0]));
    assert.equal((await lock('b'.repeat(200_000))).box.length, a.box.length, 'and is pressed together first');
    assert.equal(long.box.length, boxChars(SIZES[1]));
    assert.equal(new Set([a.secret, b.secret, a.name, b.name, a.box, b.box]).size, 6);
    assert.equal(await nameOf(a.secret), a.name);
    await assert.rejects(lock(randomBytes(600_000).toString('hex') + randomBytes(600_000).toString('hex')), /too long to go through a link\. Save it, and open the file/);
  });

  it('is kept shut from another secret, a changed box and a box that never stops opening', async () => {
    const { secret, name: n, box } = await lock('ours'), other = await lock('theirs');
    assert.equal(await unlock(secret, box), 'ours');
    await assert.rejects(unlock(other.secret, box));
    const s = site();
    s.boxes.leave('here', n, box.replace(/^..../, (x) => (x === 'AAAA' ? 'BBBB' : 'AAAA')), T0);
    await assert.rejects(fetched(secret, s.way), /does not open with this link, so nothing in it is shown/);
    const bomb = gzipSync(Buffer.alloc(40_000_000)), filled = Buffer.alloc(SIZES[1]);
    filled.writeUInt32BE(bomb.length);
    bomb.copy(filled, 4);
    // Locked the way `lock` does it, by somebody who means harm.
    const { hkdfSync, createCipheriv } = await import('node:crypto'), key = Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'base64url'), 'orrery/go/1', 'key', 32)), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
    const shut = Buffer.concat([iv, c.update(filled), c.final(), c.getAuthTag()]).toString('base64');
    await assert.rejects(unlock(secret, shut), /too much/);
  });

  it('goes in a link short enough for a code a phone reads from a screen', async () => {
    const link = linkOf((await lock('x')).secret, 'https://orrerynode.com');
    assert.match(link, /^https:\/\/orrerynode\.com\/try#go=[A-Za-z0-9_-]{22}$/);
    assert.equal(secretIn(new URL(link).hash)?.length, 22);
    assert.match(src('components/MoveIt.tsx'), /link = linkOf\(secret, location\.origin\)/);
    assert.equal(qr(link).length, 29);
    for (const h of ['', '#go=', '#go=short', `${GO}${'a'.repeat(23)}`, '#q=hello', `#go=${'a'.repeat(21)}!`]) assert.equal(secretIn(h), null, h);
    for (const f of ['qr', 'moved']) assert.equal(src(`lib/${f}.ts`), readFileSync(fileURLToPath(new URL(`../src/${f}.ts`, import.meta.url)), 'utf8'), 'a page and a terminal lock it, and draw the code, with the same lines');
  });

  it('says so when the site is away or refuses, and shows nothing that is not a talk', async () => {
    const away = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
    await assert.rejects(leave('x', { get: away }), /^Error: orrerynode\.com can\u2019t be reached right now/);
    await assert.rejects(fetched('a'.repeat(22), { get: away, site: 'https://orrerynode.com' }), /^Error: orrerynode\.com can\u2019t be reached right now/);
    await assert.rejects(fetched(null, { get: away }), { message: USED }, 'a link that was cut short asks for nothing');
    const odd = (async () => Response.json({ box: 'AAAA' })) as unknown as typeof fetch;
    await assert.rejects(fetched('a'.repeat(22), { get: odd }), { message: USED });
    const no = (async () => Response.json({ error: 'There is no room.' }, { status: 503 })) as unknown as typeof fetch;
    await assert.rejects(leave('x', { get: no }), { message: 'There is no room.' });
    assert.match(src('components/useAsk.ts'), /const did = await openTalk\(new File\(\[text\], 'talk\.txt'\), \{ came: true \}\);\n\s+if \(!did\) throw new Error\('What came with that link is not a talk, so nothing is shown\.'\);/);
  });
});

describe('the boxes that wait on the site', () => {
  it('are given once, and are gone after ten minutes', () => {
    const b = new Boxes();
    assert.equal(b.leave('one', name(1), small, T0), null);
    assert.equal(b.leave('one', name(2), small, T0 + MIN), null);
    assert.deepEqual(b.held, { boxes: 2, chars: 2 * small.length });
    assert.equal(b.take(name(1), T0 + 2 * MIN), small);
    assert.equal(b.take(name(1), T0 + 2 * MIN), null);
    assert.equal(b.take(name(2), T0 + 11 * MIN), null);
    assert.deepEqual(b.held, { boxes: 0, chars: 0 });
  });

  it('are locked talks and nothing else, a few from one address, as many as there is room for', () => {
    const b = new Boxes({ room: 5 * small.length, each: 3 });
    for (const [n, box] of [['short', small], [name(1), 'hello'], [name(1), `${small.slice(1)}!`], [name(1), 7], [null, small], [name(1), undefined], ['__proto__', small]] as const) assert.equal(b.leave('x', n, box, T0)?.status, 400);
    for (let i = 0; i < 3; i++) assert.equal(b.leave('one', name(i), small, T0), null);
    assert.equal(b.leave('one', name(3), small, T0)?.status, 429);
    assert.equal(b.leave('two', name(0), small, T0)?.status, 409, 'nobody puts another box in the place of one');
    for (let i = 3; i < 5; i++) assert.equal(b.leave('two', name(i), small, T0), null);
    assert.equal(b.leave('two', name(5), small, T0)?.status, 503);
    assert.equal(b.leave('one', name(5), small, T0 + 10 * MIN), null, 'ten minutes on there is room again');
    for (const n of [undefined, null, 7, {}, 'toString', '__proto__']) assert.equal(b.take(n, T0), null);
  });

  it('keep room for the small ones when somebody fills it with large ones', () => {
    const large = 'A'.repeat(boxChars(SIZES[2])), b = new Boxes({ room: 3 * large.length, each: 9 });
    for (let i = 0; i < 2; i++) assert.equal(b.leave('one', name(i), large, T0), null);
    assert.equal(b.leave('two', name(2), large, T0)?.status, 503);
    assert.equal(b.leave('two', name(3), small, T0), null);
    assert.equal(b.take(name(0), T0), large);
    assert.equal(b.leave('two', name(4), large, T0), null, 'and one that is fetched makes room again');
  });

  it('come in a request that is read no further than one can be long, whatever it says about its length', async () => {
    let sent = 0;
    const endless = () => new Request('http://site/api/box', { method: 'PUT', duplex: 'half', body: new ReadableStream({ pull(c) { sent += 1_000; c.enqueue(new Uint8Array(1_000).fill(65)); } }) } as RequestInit);
    assert.equal(await readUpTo(endless(), 10_000), null);
    assert.ok(sent < 20_000, String(sent));
    const says = (body: string) => new Request('http://site/', { method: 'POST', body });
    assert.equal(await readUpTo(says('{"name":"\u00e9"}'), 13), '{"name":"\u00e9"}');
    assert.equal(await readUpTo(says('{"name":"\u00e9"}'), 12), null);
    assert.equal(await readUpTo(new Request('http://site/', { method: 'POST' }), 5), '');
    assert.deepEqual([parsed('{"a":1}'), parsed('{')], [{ a: 1 }, null]);
    assert.match(src('app/api/try/route.ts'), /const words = await readUpTo\(req, MOST_BODY\);/);
  });

  it('say nothing about who left which, and the page sends them in one request each way', () => {
    const b = new Boxes();
    b.leave('203.0.113.9', name(1), small, T0);
    const kept = b as unknown as { boxes: Map<string, object>; left: Map<string, unknown[]> };
    assert.deepEqual(Object.keys(kept.boxes.get(name(1))!), ['box', 'until']);
    assert.deepEqual(kept.left.get('203.0.113.9'), [T0]);
    const route = src('app/api/box/route.ts');
    assert.match(route, /const no = boxes\(\)\.leave\(visitorOf\(req\.headers\), body\.name, body\.box, Date\.now\(\)\);/);
    assert.match(route, /const box = boxes\(\)\.take\(\(await read\(req, 200\)\)\?\.name, Date\.now\(\)\);/);
    assert.doesNotMatch(route + src('lib/boxes.ts'), /console\.|writeFile|appendFile|node:fs/, 'in memory, and in no log');
    assert.ok(MOST_CHARS > boxChars(SIZES[2]) + 60 && MOST_CHARS < 1_500_000);
  });
});

describe('the page a link opens', () => {
  function page(hash: string, seen = 'visible') {
    const on: Record<string, Set<() => void>> = { hashchange: new Set(), visibilitychange: new Set() }, got: (string | null)[] = [], at = { hash, pathname: '/try', search: '?model=x' }, was: string[] = [];
    const doc = { visibilityState: seen, addEventListener: (t: string, f: () => void) => void on[t]!.add(f), removeEventListener: (t: string, f: () => void) => void on[t]!.delete(f) };
    const stop = fromLink((s) => { got.push(s); was.push(at.hash); }, { location: at, history: { state: 1, replaceState: (_s: unknown, _t: string, to: string) => { assert.equal(to, '/try?model=x'); at.hash = ''; } }, document: doc, addEventListener: doc.addEventListener, removeEventListener: doc.removeEventListener } as unknown as Parameters<typeof fromLink>[1]);
    return { got, at, was, doc, stop, fire: (t: string) => [...on[t]!].forEach((f) => f()), left: () => on.hashchange!.size + on.visibilitychange!.size };
  }
  const secret = 'b'.repeat(22);
  it('takes the secret out of its address before anything else, once', () => {
    const p = page(GO + secret);
    assert.deepEqual([p.got, p.was, p.at.hash], [[secret], [''], '']);
    p.fire('visibilitychange');
    assert.equal(p.got.length, 1);
    p.at.hash = `${GO}short`;
    p.fire('hashchange');
    assert.deepEqual(p.got, [secret, null], 'and says when a link was cut short');
    p.at.hash = '#holders';
    p.fire('hashchange');
    assert.equal(p.got.length, 2);
    p.stop();
    assert.equal(p.left(), 0);
  });
  it('waits until somebody looks, so that a page opened in the background does not use the link up', () => {
    const p = page(GO + secret, 'hidden');
    assert.deepEqual([p.got, p.at.hash], [[], '']);
    p.doc.visibilityState = 'visible';
    p.fire('visibilitychange');
    p.fire('visibilitychange');
    assert.deepEqual(p.got, [secret]);
    assert.deepEqual(page('#q=hello').got, []);
  });
  it('asks before it puts a talk away, and has all it needs before the link is used up', async () => {
    const ask = src('components/useAsk.ts');
    assert.match(ask, /if \(secret && !sure && taken\.current\) return setLinked\(secret\), null;/);
    assert.match(ask, /taken\.current = !!run \|\| busy \|\| !!file \|\| opening;/, 'a file that is being read is something too');
    assert.ok(ask.indexOf("finder()]);\n      const text = await fetched(secret)") > 0);
    const coming = ask.slice(ask.indexOf("if (e.t === 'paid')"));
    assert.match(coming, /^if \(e\.t === 'paid'\) \{ settled = true; if \(keys\.current\?\.using\) off = keys\.current\.answered\(\); else book\.current\?\.answered\(\); \}\n/, 'what was paid for is counted whether or not it is still on the page');
    const left = coming.indexOf('\n        if (!here()) return;\n'), shown = coming.search(/\bset[A-Z]\w*\(/);
    assert.ok(left > 0 && left < shown, 'an answer that is still coming does not land in the talk that was opened');
    assert.match(src('components/TryBox.tsx'), /A talk that comes with it takes the place of what is on this page/);
    const had = globalThis.DecompressionStream, asked: string[] = [], get = (async (u: string) => (asked.push(u), new Response('{"box":"AAA'))) as unknown as typeof fetch;
    try {
      (globalThis as { DecompressionStream?: unknown }).DecompressionStream = undefined;
      await assert.rejects(fetched(secret, { get }), /too old to open a talk by its link/);
      assert.deepEqual(asked, [], 'the box is still there for another browser');
    } finally {
      globalThis.DecompressionStream = had;
    }
    await assert.rejects(fetched(secret, { get }), /The connection broke while it was coming over, and a link works once\./);
    await assert.rejects(fetched(secret, { get: (async () => new Response('gone', { status: 404 })) as unknown as typeof fetch }), /used already, or it is older than ten minutes/);
  });
  it('says where the talk came from, and the page it is on says who holds what', () => {
    const box = src('components/TryBox.tsx'), move = src('components/MoveIt.tsx');
    assert.match(box, /useEffect\(\(\) => fromLink\(\(secret\) => arrive\(secret\)\), \[\]\)/);
    assert.match(box, /run\.came \? <>This talk came over from another device, and its link is used up\. If somebody else sent you that link, the words here are theirs, and the computer that answered may be too\.<\/>/);
    assert.match(box, /void handOver\(\)\.then\(\(ok\) => \{ if \(ok\) setAway\(false\); \}\)/, 'the next follow-up goes back to the one that took it over');
    assert.match(box, /\{away \? 'Go back to the first one' : 'Ask another computer instead'\}/);
    assert.match(box, /\{\(run\.came \|\| run\.kept\) && <div className="saves"><SaveTalk run=\{run\} \/><MoveTalk run=\{run\} \/><\/div>\}/, 'and it can be kept here before anything is asked');
    for (const p of ['components/TryBox.tsx', 'components/AskBar.tsx']) assert.match(src(p), /<SaveTalk run=\{run!?\} \/><MoveTalk run=\{run!?\} \/>/, p);
    assert.match(move, /orrerynode\.com keeps the locked box until your other device fetches it, and has no key to it: the key is in the link, in the part a browser doesn&apos;t send\./);
    assert.match(move, /What this site does see is the internet address of both devices\. Whoever has the link can open the box/);
    assert.match(src('components/MoveTalk.tsx'), /talkText\(await toSave\(talkOfRun\(run, /, 'the signatures go along');
    assert.doesNotMatch(move + src('lib/moved.ts') + src('lib/fromlink.ts'), /localStorage|sessionStorage|sendBeacon|https?:\/\/(?!orrerynode\.com)/);
  });
});
