// Private AI in somebody's app (/apps): web/public/app.js on the app's page, and the window of orrerynode.com it opens
// (web/src/lib/allowance.ts). The key never reaches the app, no answer is handed out twice, and nothing is lost on the way.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAMoment, appFrom, choices, dropList, forgetGiven, fromApp, give, givenTo, keepList, keepSigned, listOfKey, noteGiven, takeFrom, TOO_SOON_MS, type App, type Frame } from '../../web/src/lib/allowance.ts';
import { countedAs, USED_AN_HOUR, UsedAnswers } from '../../web/src/lib/appdoor.ts';
import { buy, dropKey, keepKey, keptKeys, keyIn, newKey, type OnSale } from '../../web/src/lib/keybuy.ts';
import { fromElsewhere, maySend, notFromThere, readable } from '../../web/src/lib/elsewhere.ts';
import { deskAt, type Get } from '../src/ask.ts';
import { visitorOf as visitorAtDesk } from '../src/desk/desk.ts';
import { KeyBook, keyFrom, KeyShelf } from '../src/desk/key.ts';
import { networkOf } from '../../web/src/lib/visitor.ts';
import { appSite } from './appsite.ts';

const web = (p: string) => fileURLToPath(new URL(`../../web/${p}`, import.meta.url)), read = (p: string) => readFileSync(web(p), 'utf8');
const SITE = 'https://orrerynode.com', APP = 'https://notes.example';
const shelf = (full = false) => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('full'); m.set(k, v); }, removeItem: (k: string) => void m.delete(k) }; };
const pass = (n: number) => ({ i: Buffer.alloc(32, n).toString('base64'), o: Buffer.alloc(64, n).toString('base64') });

type Said = { source: unknown; origin: string; data: unknown };
type Win = Frame & { closed: boolean; close(): void; tell(e: Said): void };
/** A window, as far as messages go. */
const win = (opener: unknown = null): Win => {
  const all = new Set<(e: Said) => void>();
  return { opener: opener as Frame['opener'], closed: false, close() { this.closed = true; }, addEventListener: (_, f) => void all.add(f), removeEventListener: (_, f) => void all.delete(f), tell: (e) => { for (const f of [...all]) f(e); } };
};

type Ai = { ask(q: string, o?: object): Promise<{ answer: string; model: string }>; left(): number; apiKey: string; fetch: typeof fetch };
type AppFile = { connect(o?: object): Promise<Ai>; ask: Ai['ask']; left(): number; forget(): void };
let files = 0;
/** app.js on a page of its own, as orrerynode.com serves it: what it calls the page, the window and the site are given here. */
async function page(site: Awaited<ReturnType<typeof appSite>>, o: { allow?(w: Win, app: App): void; open?: boolean; full?: boolean; store?: ReturnType<typeof shelf> } = {}) {
  const store = o.store ?? shelf(o.full), here = win(), opened: string[] = [], sent: { url: string; body: string }[] = [];
  const g = {
    localStorage: store, addEventListener: here.addEventListener, removeEventListener: here.removeEventListener,
    window: { open(url: string) {
      opened.push(url);
      if (o.open === false) return null;
      const w = win({ postMessage: (data: unknown, to: string) => { if (to === '*' || to === APP) queueMicrotask(() => here.tell({ source: w, origin: SITE, data })); } });
      const outside = Object.assign(w, { focus: () => undefined, postMessage: (data: unknown, to: string) => { if (to === SITE) queueMicrotask(() => w.tell({ source: w.opener, origin: APP, data })); } });
      queueMicrotask(() => fromApp((a) => o.allow?.(w, a!), w));
      return outside;
    } },
    fetch: async (url: string, init: { body: string; signal?: AbortSignal }) => {
      init.signal?.throwIfAborted();
      sent.push({ url: String(url), body: init.body });
      const b = JSON.parse(init.body) as { to?: unknown; sealed: Record<string, unknown>; pass: unknown };
      return 'to' in b ? site.list() : b.pass ? site.take(b) : notFromThere();
    },
  };
  const at = join(mkdtempSync(join(tmpdir(), 'orrery-app-')), `app-${++files}.mjs`);
  const text = read('public/app.js').replace("'./ask.js'", JSON.stringify(pathToFileURL(web('public/ask.js')).href)).replace('import.meta.url', `'${SITE}/app.js'`)
    .replace('desk: SITE, pass', 'desk: SITE, pass, fetch: G.fetch');
  writeFileSync(at, `const G = globalThis.__app${files}, { window, localStorage, addEventListener, removeEventListener } = G;\n${text}`);
  (globalThis as Record<string, unknown>)[`__app${files}`] = g;
  return { app: (await import(pathToFileURL(at).href)) as AppFile, store, opened, sent, here };
}
/** Somebody with a key who says yes. */
async function person(site: Awaited<ReturnType<typeof appSite>>, answers = 50) {
  const store = shelf(), key = newKey('orrerynode.com', answers), sale = (await (await site.keys()).json()) as OnSale;
  const got = await buy(key, sale, (_, i) => site.sell(i.body, i.headers['payment-signature'] ?? null), site.wallet(), undefined, site.mint);
  keepKey(store, { ...key, paid: true });
  keepSigned(store, key.line, got.passes);
  const again = async () => (await buy(key, sale, (_, i) => site.sell(i.body, i.headers['payment-signature'] ?? null), null, undefined, site.mint)).passes;
  const yes = (n?: number) => (w: Win, app: App) => void give({ store, line: key.line, app, n: n ?? app.answers, frame: w, signed: again, waitMs: 200 });
  return { store, key, yes, again, passes: got.passes };
}

describe('an app that asks with its user’s answers', () => {
  it('is given so many, asks with them, and never sees the key', async () => {
    const site = await appSite(), me = await person(site), { app, opened, sent, store } = await page(site, { allow: me.yes() });
    const ai = await app.connect({ answers: 20 });
    assert.deepEqual([opened, ai.left(), listOfKey(me.store, me.key.line)!.length], [[`${SITE}/allow`], 20, 30]);
    const heard: string[] = [], a = await ai.ask('What is a payment channel?', { instructions: 'In one line.', on: (e: { t: string; d?: string }) => { if (e.t === 'text') heard.push(e.d!); } });
    assert.deepEqual([a.answer, heard.join(''), ai.left(), site.asked[0]!.messages], ['A payment channel.', 'A payment channel.', 19, [{ role: 'system', content: 'In one line.' }, { role: 'user', content: 'What is a payment channel?' }]]);
    // The site carried a box, and one number that says nothing of the key.
    const all = [...sent.map((s) => s.body), ...site.carried, ...store.m.values()].join(' ');
    assert.ok(!all.includes(me.key.line.split('-')[2]!) && !all.includes('payment channel?'));
    assert.ok(sent.every((s) => s.url === `${SITE}/api/try`));
    // It has some, so nobody is asked again; `again` asks.
    await app.connect({ answers: 20 });
    assert.equal(opened.length, 1);
    await app.connect({ answers: 5, again: true });
    assert.deepEqual([opened.length, ai.left()], [2, 24]);
    app.forget();
    assert.deepEqual([ai.left(), store.m.size], [0, 0]);
  });

  it('keeps an answer nobody gave, skips one that was used elsewhere, and says when none is left', async () => {
    let up = false;
    const site = await appSite(() => (up ? ['Yes.'] : null)), me = await person(site), { app, store } = await page(site, { allow: me.yes() }), ai = await app.connect({ answers: 3 });
    await assert.rejects(ai.ask('Is it up?'), (e: Error & { code?: string }) => e.code === 'no_answer' && /No computer answered in time/.test(e.message));
    assert.equal(ai.left(), 3);
    up = true;
    // The person used two of the three in a terminal, with the same key.
    for (const p of (JSON.parse(store.m.get('orrery.answers/1')!) as { i: string; o: string }[]).slice(0, 2)) { await site.desk.take({ ...p, paid: true }); site.desk.answered({ ...p, paid: true }); }
    assert.deepEqual([(await ai.ask('Is it up?')).answer, site.asked.length], ['Yes.', 2]);
    while (ai.left()) await ai.ask('And now?').catch((e: { code?: string }) => assert.equal(e.code, 'empty'));
    await assert.rejects(ai.ask('One more?'), (e: Error & { code?: string }) => e.code === 'empty' && /none of your answers left/.test(e.message));
  });

  it('keeps one that a terminal is asking with right now, and asks with another', async () => {
    const site = await appSite(), me = await person(site), { app, store } = await page(site, { allow: me.yes() }), ai = await app.connect({ answers: 2 }), held = () => (JSON.parse(store.m.get('orrery.answers/1') ?? '[]') as { i: string; o: string }[]);
    const [one] = held();
    await site.desk.take({ ...one, paid: true });
    assert.equal((await ai.ask('Who pays?')).answer, 'A payment channel.');
    assert.deepEqual(held().map((p) => p.i), [one!.i]);
    await assert.rejects(ai.ask('And now?'), (e: Error & { code?: string }) => e.code === 'empty');
    site.desk.back({ ...one, paid: true });
    await ai.ask('And now?');
    assert.equal(ai.left(), 0);
  });

  it('uses a number of its own for each of several questions at once', async () => {
    const site = await appSite(), me = await person(site), { app } = await page(site, { allow: me.yes() }), ai = await app.connect({ answers: 5 });
    await Promise.all(['a', 'b', 'c', 'd'].map((q) => ai.ask(q)));
    assert.deepEqual([site.asked.map((a) => a.messages[0]!.content).sort(), site.carried.length, ai.left()], [['a', 'b', 'c', 'd'], 4, 1]);
  });

  it('opens one window for two calls, and counts each answer once', async () => {
    const site = await appSite(), me = await person(site), { app, opened } = await page(site, { allow: me.yes() });
    const [a, b] = await Promise.all([app.connect({ answers: 20 }), app.connect({ answers: 20 })]);
    assert.deepEqual([opened.length, a.left(), b.left(), listOfKey(me.store, me.key.line)!.length], [1, 20, 20, 30]);
    // The next one opens a window of its own again.
    await app.connect({ answers: 5, again: true });
    assert.deepEqual([opened.length, a.left()], [2, 25]);
  });

  it('is one app in two tabs: what one uses or puts away is gone in the other', async () => {
    const site = await appSite(), me = await person(site), store = shelf(), one = await page(site, { allow: me.yes(), store }), two = await page(site, { store });
    const ai = await one.app.connect({ answers: 3 }), same = await two.app.connect();
    assert.deepEqual([two.opened.length, same.left()], [0, 3]);
    await same.ask('From the other tab?');
    assert.deepEqual([ai.left(), same.left()], [2, 2]);
    one.app.forget();
    assert.deepEqual([ai.left(), same.left()], [0, 0]);
    await assert.rejects(same.ask('Still?'), (e: { code?: string }) => e.code === 'empty');
    assert.equal(store.m.size, 0);
  });

  it('uses up one answer for one question, also when the model only thought', async () => {
    const site = await appSite(() => []), me = await person(site), { app } = await page(site, { allow: me.yes() });
    site.others = 2;
    const ai = await app.connect({ answers: 9 });
    await assert.rejects(ai.ask('Hard one?'), (e: Error & { code?: string }) => e.code === 'no_answer' && /spent its whole answer thinking/.test(e.message));
    assert.deepEqual([ai.left(), site.carried.length], [8, 1]);
  });

  it('goes on in a browser that keeps nothing', async () => {
    const site = await appSite(), me = await person(site), { app } = await page(site, { allow: me.yes(), full: true }), ai = await app.connect({ answers: 2 });
    await ai.ask('One?');
    assert.equal(ai.left(), 1);
  });

  it('says what went wrong with a word the app can go by', async () => {
    const site = await appSite(), code = (want: string) => (e: { code?: string }) => e.code === want;
    await assert.rejects((await page(site, { open: false })).app.connect(), code('blocked'));
    await assert.rejects((await page(site, { allow: (w) => w.opener!.postMessage({ allow: 'no' }, APP) })).app.connect(), code('refused'));
    await assert.rejects((await page(site, { allow: (w) => w.close() })).app.connect(), code('closed'));
  });

  it('hears nobody but the window it opened, and takes nothing that is not a number of a key', async () => {
    const site = await appSite(), p = await page(site, { allow: (w) => {
      p.here.tell({ source: {}, origin: SITE, data: { allow: 'given', passes: [pass(1)] } });
      p.here.tell({ source: w, origin: 'https://evil.example', data: { allow: 'given', passes: [pass(2)] } });
      w.opener!.postMessage({ allow: 'given', passes: [pass(3), { i: 'x', o: 'y' }, null, { ...pass(4), key: 'ork-' }, pass(3)] }, APP);
    } });
    assert.equal((await p.app.connect({ answers: 4 })).left(), 2);
    assert.deepEqual(JSON.parse(p.store.m.get('orrery.answers/1')!), [pass(3), pass(4)]);
  });
});

describe('the OpenAI library in an app', () => {
  const at = 'https://api.openai.com/v1/chat/completions', chat = (b: object) => ({ method: 'POST', body: JSON.stringify({ model: 'gpt-4o', ...b }) });
  const TALK = [{ role: 'developer', content: 'Be brief.' }, { role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello.' }, { role: 'user', content: [{ type: 'text', text: 'What is' }, { type: 'text', text: 'a channel?' }] }];

  it('gets its answer in its own shape, whole or as it is written', async () => {
    const site = await appSite(), me = await person(site), { app, sent } = await page(site, { allow: me.yes() }), ai = await app.connect({ answers: 5 });
    assert.equal(ai.apiKey, 'none');
    const whole = (await (await ai.fetch(at, chat({ messages: TALK }))).json()) as { model: string; choices: { message: { content: string }; finish_reason: string }[] };
    assert.deepEqual([whole.model, whole.choices[0]!.message.content, whole.choices[0]!.finish_reason], ['gpt-oss-120b', 'A payment channel.', 'stop']);
    assert.deepEqual(site.asked[0]!.messages, [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello.' }, { role: 'user', content: 'What is\na channel?' }]);
    const r = await ai.fetch(at, chat({ stream: true, messages: TALK })), lines = (await r.text()).split('\n\n').filter(Boolean);
    assert.equal(r.headers.get('content-type'), 'text/event-stream');
    assert.equal(lines.at(-1), 'data: [DONE]');
    const chunks = lines.slice(0, -1).map((l) => JSON.parse(l.slice(6)) as { choices: { delta: { content?: string; role?: string }; finish_reason: string | null }[] });
    assert.deepEqual([chunks[0]!.choices[0]!.delta.role, chunks.map((c) => c.choices[0]!.delta.content ?? '').join(''), chunks.at(-1)!.choices[0]!.finish_reason], ['assistant', 'A payment channel.', 'stop']);
    // The address the library would have called is not called.
    assert.ok(sent.every((s) => s.url === `${SITE}/api/try`));
    assert.equal(ai.left(), 3);
  });

  it('is told by the status when nothing comes of it, streamed or not', async () => {
    const site = await appSite(() => null), me = await person(site), { app } = await page(site, { allow: me.yes() }), ai = await app.connect({ answers: 1 });
    for (const stream of [false, true]) { const r = await ai.fetch(at, chat({ stream, messages: TALK })); assert.deepEqual([r.status, ((await r.json()) as { error: { code: string } }).error.code], [503, 'no_answer']); assert.equal(r.headers.get('x-should-retry'), 'false'); }
    app.forget();
    for (const stream of [false, true]) assert.equal((await ai.fetch(at, chat({ stream, messages: TALK }))).status, 402);
    const why = async (b: object) => { const r = await ai.fetch(at, chat({ messages: TALK, ...b })); return [r.status, ((await r.json()) as { error: { code: string } }).error.code]; };
    for (const b of [{ tools: [{}] }, { n: 2 }, { response_format: { type: 'json_object' } }, { messages: [] }, { messages: TALK.slice(0, 3) }, { messages: [{ role: 'user', content: [{ type: 'image_url' }] }] }, { messages: [{ role: 'tool', content: 'x' }, ...TALK] }]) assert.deepEqual(await why(b), [400, 'text_only']);
    assert.equal((await ai.fetch('https://api.openai.com/v1/embeddings', chat({}))).status, 404);
  });

  it('stops when the app stops it', async () => {
    const site = await appSite(), me = await person(site), { app, sent } = await page(site, { allow: me.yes() }), ai = await app.connect({ answers: 1 }), stop = AbortSignal.abort();
    for (const stream of [false, true]) await assert.rejects(ai.fetch(at, { ...chat({ stream, messages: TALK }), signal: stop }), { name: 'AbortError' });
    assert.equal(sent.length, 0);
    // In the middle of it: the list of computers was fetched, and the question no longer goes out.
    for (const stream of [false, true]) {
      const c = new AbortController();
      site.listed = () => c.abort();
      await assert.rejects(ai.fetch(at, { ...chat({ stream, messages: TALK }), signal: c.signal }), { name: 'AbortError' });
    }
    assert.deepEqual([site.carried.length, ai.left()], [0, 1]);
  });
});

describe('what the window goes by', () => {
  const app: App = { at: 'notes.example', origin: APP, answers: 20 };
  it('takes the name of the website from the browser, and an app over https only', () => {
    assert.deepEqual(appFrom({ answers: 20, at: 'bank.example', origin: 'https://bank.example' }, APP), app);
    assert.deepEqual([appFrom({ answers: 7.9 }, 'http://localhost:3000')?.at, appFrom({ answers: 5000 }, APP)?.answers], ['localhost:3000', 100]);
    for (const [d, o] of [[{ answers: 20 }, 'http://notes.example'], [{ answers: 20 }, 'null'], [{ answers: 0 }, APP], [{ answers: '20' }, APP], [{ answers: NaN }, APP], [null, APP]] as const) assert.equal(appFrom(d, o), null);
    // A name in other letters shows as what it is.
    assert.equal(appFrom({ answers: 1 }, new URL('https://n\u043etes.example').origin)?.at, 'xn--ntes-55d.example');
  });

  it('offers what was asked for and nothing the key does not have', () => {
    assert.deepEqual([choices(20, 214), choices(30, 60), choices(20, 12), choices(20, 3), choices(20, 0)], [[5, 20, 50, 100], [5, 20, 30, 50], [5], [3], []]);
  });

  it('listens to the app that opened it, and to nobody when none did', () => {
    const said: unknown[] = [], opener = { postMessage: (d: unknown, to: string) => said.push([d, to]) }, w = win(opener), heard: unknown[] = [];
    assert.equal(fromApp(() => assert.fail(), win()), null);
    const stop = fromApp((a) => heard.push(a), w)!;
    w.tell({ source: {}, origin: APP, data: { answers: 20 } });
    w.tell({ source: opener, origin: APP, data: { got: 1 } });
    w.tell({ source: opener, origin: APP, data: { answers: 20 } });
    assert.deepEqual([said, heard], [[[{ allow: 'ready' }, '*']], [app]]);
    // It can't ask for another number once somebody is looking at the first.
    w.tell({ source: opener, origin: APP, data: { answers: 100 } });
    assert.equal(heard.length, 1);
    stop();
  });

  /** A window on a key with `left` answers, and an app that answers as `does` says. */
  const desk = (left: number, does: (m: { allow?: string }) => unknown) => {
    const s = shelf(), said: { allow?: string; passes?: unknown[] }[] = [], opener = { postMessage: (d: unknown, to: string) => { assert.equal(to, APP); said.push(d as object); const back = does(d as object); if (back) queueMicrotask(() => w.tell({ source: opener, origin: APP, data: back })); } }, w = win(opener);
    keepList(s, 'k', Array.from({ length: left }, (_, i) => pass(i + 1)));
    return { s, said, w, opener, go: (n: number, signed = async () => [] as ReturnType<typeof pass>[]) => give({ store: s, line: 'k', app, n, frame: w, signed, waitMs: 30 }) };
  };
  const honest = (m: { allow?: string }) => (m.allow === 'there?' ? { here: true } : { got: 1 });

  it('hands over nothing before the app has answered', async () => {
    const d = desk(5, () => null);
    setTimeout(() => d.w.tell({ source: d.opener, origin: 'https://evil.example', data: { here: true } }), 5);
    await assert.rejects(d.go(2), /notes\.example isn\u2019t answering any more\. Nothing was given/);
    assert.deepEqual([d.said, listOfKey(d.s, 'k')!.length, givenTo(d.s)], [[{ allow: 'there?' }], 5, []]);
  });

  it('counts them as given from the moment they go out, whatever the app says then', async () => {
    const silent = desk(5, (m) => (m.allow === 'there?' ? { here: true } : null));
    assert.equal(await silent.go(2), false);
    assert.deepEqual([silent.said[1]!.passes!.length, listOfKey(silent.s, 'k')!.length, givenTo(silent.s).map((g) => [g.at, g.answers])], [2, 3, [['notes.example', 2]]]);
    // What went out and what is left are the whole list, with nothing in both.
    assert.deepEqual([...silent.said[1]!.passes as { i: string }[], ...listOfKey(silent.s, 'k')!].map((x) => x.i).sort(), Array.from({ length: 5 }, (_, i) => pass(i + 1).i).sort());
    assert.equal(await desk(5, honest).go(2), true);
  });

  it('gives nothing, and loses nothing, when another window left fewer than that', async () => {
    const d = desk(3, honest);
    await assert.rejects(d.go(4), /another window gave some away/);
    assert.deepEqual([d.said.length, listOfKey(d.s, 'k')!.length, givenTo(d.s)], [1, 3, []]);
  });

  it('never hands one number to two apps, also when the key was forgotten and pasted again', async () => {
    const site = await appSite(), me = await person(site), first = takeFrom(me.store, me.key.line, 20);
    dropKey(me.store, me.key.line);
    assert.ok(!JSON.stringify([...me.store.m]).includes(me.key.line.split('-')[2]!));
    // Two windows had the list signed again: the second does not put back what the first gave away.
    assert.ok(keepSigned(me.store, me.key.line, await me.again()));
    const second = takeFrom(me.store, me.key.line, 20);
    assert.ok(keepSigned(me.store, me.key.line, await me.again()));
    const third = takeFrom(me.store, me.key.line, 10);
    assert.deepEqual([new Set([...first, ...second, ...third].map((p) => p.i)).size, listOfKey(me.store, me.key.line)!.length, takeFrom(me.store, me.key.line, 1)], [50, 0, []]);
    // In a browser that does not know what this one gave, chance keeps the two mostly apart.
    const all = Array.from({ length: 250 }, (_, i) => pass(i % 250)), there = shelf(), here = shelf();
    keepList(there, 'k', all); keepList(here, 'k', all);
    assert.notDeepEqual(takeFrom(there, 'k', 20), takeFrom(here, 'k', 20));
  });

  it('gives numbers that are each good for one answer, and one a terminal used before is the only one refused', async () => {
    const site = await appSite(), me = await person(site), there = new KeyBook(keyFrom(me.key.line), deskAt('orrerynode.com'), (async (_: string, i: { method: string; headers: Record<string, string>; body?: string }) => (i.method === 'GET' ? site.keys() : site.sell(i.body!, null))) as unknown as Get, new KeyShelf(null));
    await there.renew();
    const used = there.next()!;
    assert.ok(await site.desk.take(used));
    site.desk.answered(used);
    const took = [];
    for (const p of takeFrom(me.store, me.key.line, 50)) took.push([p.i, await site.desk.take({ ...p, paid: true })]);
    assert.deepEqual([took.length, took.filter(([, ok]) => !ok).map(([i]) => i)], [50, [used.i]]);
  });

  it('gives nothing from a browser that keeps nothing', async () => {
    const d = desk(0, honest), site = await appSite(), me = await person(site);
    const none = shelf(true);
    await assert.rejects(give({ store: none, line: me.key.line, app, n: 1, frame: d.w, signed: me.again, waitMs: 30 }), /keeps nothing for this site/);
    await assert.rejects(give({ store: null, line: me.key.line, app, n: 1, frame: d.w, signed: me.again, waitMs: 30 }), /keeps nothing for this site/);
    assert.equal(d.said.length, 0);
    const stuck = shelf(); keepList(stuck, 'a', [pass(1), pass(2)]); stuck.setItem = () => { throw new Error('full'); };
    assert.deepEqual([takeFrom(stuck, 'a', 1), listOfKey(stuck, 'a')!.length], [[], 2]);
    for (const bad of ['', '{', '[]', '7', 'null']) { const x = shelf(); for (const n of ['lists', 'given', 'handed']) x.m.set(`orrery.${n}/1`, bad); assert.deepEqual([listOfKey(x, 'a'), givenTo(x)], [null, []]); assert.ok(keepSigned(x, 'a', [pass(1)])); assert.equal(takeFrom(x, 'a', 1).length, 1); }
    dropList(stuck, 'a');
  });

  it('takes no press in the first moment, nor right after it came back to the front', async () => {
    const heard: boolean[] = [], on = new Set<() => void>(), frame = { addEventListener: (_: 'focus', f: () => void) => void on.add(f), removeEventListener: (_: 'focus', f: () => void) => void on.delete(f) }, rest = (ms: number) => new Promise((go) => setTimeout(go, ms));
    const stop = afterAMoment((x) => heard.push(x), frame, 40);
    await rest(15); assert.deepEqual(heard, [false]);
    for (const f of on) f();
    await rest(30); assert.deepEqual(heard, [false, false]);
    await rest(30); assert.deepEqual(heard, [false, false, true]);
    for (const f of on) f();
    assert.equal(heard.at(-1), false);
    stop();
    await rest(60); assert.deepEqual([heard.at(-1), on.size], [false, 0]);
    assert.ok(TOO_SOON_MS >= 500);
  });

  it('writes down who got how many, and forgets it', () => {
    const s = shelf(), g = { at: 'notes.example', answers: 20, when: '2026-12-30T12:00:00.000Z' };
    noteGiven(s, g); noteGiven(s, { ...g, answers: 5 });
    assert.deepEqual(givenTo(s).map((x) => x.answers), [5, 20]);
    for (let i = 0; i < 60; i++) noteGiven(s, g);
    assert.equal(givenTo(s).length, 50);
    forgetGiven(s);
    assert.equal(s.m.size, 0);
  });

  it('reads a key somebody pastes, and forgets its answers with it', async () => {
    const site = await appSite(), me = await person(site);
    assert.deepEqual(keyIn(`  ${me.key.line}\n`, 'orrerynode.com'), me.key);
    assert.throws(() => keyIn(me.key.line, 'desk.example'), /That key is for orrerynode\.com, and not for desk\.example/);
    for (const bad of ['', 'sk-123', me.key.line.replace('ork-50', 'ork-51'), me.key.line.replace(/-[^-]{32,44}-/, '-abc-'), `${me.key.line} x`]) assert.throws(() => keyIn(bad, 'orrerynode.com'), (e: Error) => /That is not a key/.test(e.message) && !e.message.includes(me.key.line.split('-')[2]!));
    dropKey(me.store, me.key.line);
    assert.deepEqual([keptKeys(me.store), listOfKey(me.store, me.key.line), me.store.m.size], [[], null, 0]);
  });
});

describe('the door for apps on the site', () => {
  it('lets a page of another website read an answer, and send nothing but a question', async () => {
    const r = readable(new Response('{"t":"box"}\n', { status: 200, headers: { 'content-type': 'application/x-ndjson' } }));
    assert.deepEqual([r.headers.get('access-control-allow-origin'), r.headers.get('content-type'), await r.text()], ['*', 'application/x-ndjson', '{"t":"box"}\n']);
    const m = maySend();
    assert.deepEqual([m.status, m.headers.get('access-control-allow-methods'), m.headers.get('access-control-allow-headers'), m.headers.get('access-control-allow-credentials')], [204, 'POST', 'content-type', null]);
    assert.equal(fromElsewhere(new Request(SITE, { headers: { 'sec-fetch-site': 'cross-site' } })), true);
  });
  it('carries a question from there only with an answer that was paid for', () => {
    const route = read('src/app/api/try/route.ts'), door = route.slice(route.indexOf('async function fromAnApp'), route.indexOf('export const OPTIONS = maySend;'));
    assert.match(door, /if \(!body \|\| !\('sealed' in body\) \|\| !inAdvance\(body\.pass\)\) return notFromThere\(\);/);
    assert.match(door, /await sealed\(req, body\.sealed, body\.pass, body\.more, undefined, countedAs\(visitor, req\.headers\.get\('origin'\)\)\);\n {2}if \(r\.status === 409\) used\.add\(visitor\);/);
    assert.match(route, /export async function POST\(req: Request\) \{\n {2}if \(fromElsewhere\(req\)\) return readable\(await fromAnApp\(req\)\);\n/);
    // With such an answer it goes to the desk before the visitor's five are looked at.
    const carry = route.slice(route.indexOf('async function sealed(')), paid = carry.indexOf('if (inAdvance(pass)) {');
    assert.ok(paid > 0 && paid < carry.indexOf('allow(') && /^ {4}return /m.test(carry.slice(paid, carry.indexOf('const desk = page(req)'))));
  });
  it('counts an app by address and website, so none can lock the person out of their own key', () => {
    const salt = new Uint8Array(16), at = (v: string, o: string | null, x = salt) => networkOf(countedAs(v, o, x)), mine = at('203.0.113.9', APP);
    assert.match(countedAs('203.0.113.9', APP), /^fd[0-9a-f]{2}(:[0-9a-f]{4}){3}::1$/);
    assert.equal(mine, at('203.0.113.9', APP));
    assert.equal(new Set([mine, at('203.0.113.9', 'https://evil.example'), at('203.0.113.10', APP), at('203.0.113.9', null), at('203.0.113.9', APP, new Uint8Array(16).fill(1)), networkOf('203.0.113.9')]).size, 6);
    assert.equal(visitorAtDesk(countedAs('203.0.113.9', APP, salt)), mine);
    const u = new UsedAnswers(), t = 1_000_000_000;
    for (let i = 0; i < USED_AN_HOUR; i++) { assert.equal(u.over('a', t), false); u.add('a', t); }
    assert.deepEqual([u.over('a', t), u.over('b', t), u.over('a', t + 3_600_001)], [true, false, false]);
  });
  it('serves both files as they were written, readable from any page', () => {
    assert.equal(read('public/ask.js'), readFileSync(new URL('../src/desk/ask.js', import.meta.url), 'utf8'));
    assert.match(read('next.config.ts'), /\['\/app\.js', '\/ask\.js'\]\.map\(\(source\) => \(\{ source, headers: \[\{ key: 'Access-Control-Allow-Origin', value: '\*' \}/);
  });
  it('never puts the window in a frame, and a press waits for its moment', () => {
    assert.match(read('next.config.ts'), /source: '\/\(\(\?!embed\/box\$\)\.\*\)', headers: \[\{ key: 'Content-Security-Policy', value: "frame-ancestors 'self'" \}\]/);
    assert.match(read('src/components/Allow.tsx'), /disabled=\{!ripe \|\| doing !== null \|\| !n\}/);
    assert.match(read('src/components/Allow.tsx'), /useEffect\(\(\) => \(app \? afterAMoment\(setRipe, window\) : undefined\), \[app, mine\]\);/);
  });
});

