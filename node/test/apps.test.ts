// Private AI in somebody's app (/apps): web/public/app.js on the app's page, and the window of orrerynode.com it opens
// (web/src/lib/allowance.ts). The key never reaches the app, no answer is handed out twice, and nothing is lost on the way.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appFrom, choices, dropList, forgetGiven, fromApp, givenTo, hand, keepList, listOfKey, noteGiven, putBack, takeFrom, type App, type Frame } from '../../web/src/lib/allowance.ts';
import { buy, dropKey, keepKey, keptKeys, keyIn, newKey, type OnSale } from '../../web/src/lib/keybuy.ts';
import { fromElsewhere, maySend, notFromThere, readable } from '../../web/src/lib/elsewhere.ts';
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
async function page(site: Awaited<ReturnType<typeof appSite>>, o: { allow?(w: Win, app: App): void; open?: boolean; full?: boolean } = {}) {
  const store = shelf(o.full), here = win(), opened: string[] = [], sent: { url: string; body: string }[] = [];
  const g = {
    localStorage: store, addEventListener: here.addEventListener, removeEventListener: here.removeEventListener,
    window: { open(url: string) {
      opened.push(url);
      if (o.open === false) return null;
      const w = win({ postMessage: (data: unknown, to: string) => { if (to === '*' || to === APP) queueMicrotask(() => here.tell({ source: w, origin: SITE, data })); } });
      const outside = Object.assign(w, { postMessage: (data: unknown, to: string) => { if (to === SITE) queueMicrotask(() => w.tell({ source: w.opener, origin: APP, data })); } });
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
  keepList(store, key.line, got.passes);
  const yes = (n?: number) => async (w: Win, app: App) => { const p = takeFrom(store, key.line, n ?? app.answers); if (!(await hand(app, p, w, 200))) putBack(store, key.line, p); };
  return { store, key, yes, passes: got.passes };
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
    await assert.rejects(ai.ask('Is it up?'), /No computer answered in time/);
    assert.equal(ai.left(), 3);
    up = true;
    // The person used two of the three in a terminal, with the same key.
    for (const p of (JSON.parse(store.m.get('orrery.answers/1')!) as { i: string; o: string }[]).slice(0, 2)) { await site.desk.take({ ...p, paid: true }); site.desk.answered({ ...p, paid: true }); }
    assert.deepEqual([(await ai.ask('Is it up?')).answer, site.asked.length], ['Yes.', 2]);
    while (ai.left()) await ai.ask('And now?').catch((e: { code?: string }) => assert.equal(e.code, 'empty'));
    await assert.rejects(ai.ask('One more?'), (e: Error & { code?: string }) => e.code === 'empty' && /none of your answers left/.test(e.message));
  });

  it('uses a number of its own for each of several questions at once', async () => {
    const site = await appSite(), me = await person(site), { app } = await page(site, { allow: me.yes() }), ai = await app.connect({ answers: 5 });
    await Promise.all(['a', 'b', 'c', 'd'].map((q) => ai.ask(q)));
    assert.deepEqual([site.asked.map((a) => a.messages[0]!.content).sort(), site.carried.length, ai.left()], [['a', 'b', 'c', 'd'], 4, 1]);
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
      w.opener!.postMessage({ allow: 'given', passes: [pass(3), { i: 'x', o: 'y' }, null, { ...pass(4), key: 'ork-' }] }, APP);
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
    for (const stream of [false, true]) { const r = await ai.fetch(at, chat({ stream, messages: TALK })); assert.deepEqual([r.status, ((await r.json()) as { error: { code: string } }).error.code], [503, 'no_answer']); }
    app.forget();
    for (const stream of [false, true]) assert.equal((await ai.fetch(at, chat({ stream, messages: TALK }))).status, 402);
    const why = async (b: object) => { const r = await ai.fetch(at, chat({ messages: TALK, ...b })); return [r.status, ((await r.json()) as { error: { code: string } }).error.code]; };
    for (const b of [{ tools: [{}] }, { n: 2 }, { response_format: { type: 'json_object' } }, { messages: [] }, { messages: TALK.slice(0, 3) }, { messages: [{ role: 'user', content: [{ type: 'image_url' }] }] }, { messages: [{ role: 'tool', content: 'x' }, ...TALK] }]) assert.deepEqual(await why(b), [400, 'text_only']);
    assert.equal((await ai.fetch('https://api.openai.com/v1/embeddings', chat({}))).status, 404);
  });

  it('stops when the app stops it', async () => {
    const site = await appSite(), me = await person(site), { app } = await page(site, { allow: me.yes() }), ai = await app.connect({ answers: 1 }), stop = AbortSignal.abort();
    for (const stream of [false, true]) await assert.rejects(ai.fetch(at, { ...chat({ stream, messages: TALK }), signal: stop }), { name: 'AbortError' });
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
    stop();
    w.tell({ source: opener, origin: APP, data: { answers: 20 } });
    assert.equal(heard.length, 1);
  });

  it('hands them to that website only, and knows when they did not arrive', async () => {
    const said: unknown[] = [], opener = { postMessage: (d: unknown, to: string) => said.push([d, to]) }, w = win(opener), p = [pass(1), pass(2)];
    const ok = hand(app, p.map((x) => ({ ...x, paid: true })), w);
    assert.deepEqual(said, [[{ allow: 'given', passes: p }, APP]]);
    w.tell({ source: opener, origin: 'https://evil.example', data: { got: 2 } });
    w.tell({ source: opener, origin: APP, data: { got: 2 } });
    assert.equal(await ok, true);
    const fewer = hand(app, p, w); w.tell({ source: opener, origin: APP, data: { got: 1 } });
    assert.deepEqual([await fewer, await hand(app, p, w, 20)], [false, false]);
  });

  it('takes answers off the list before anybody sees them, from the end, and puts them back whole', () => {
    const s = shelf(), all = [1, 2, 3, 4, 5].map(pass);
    keepList(s, 'a', all); keepList(s, 'b', [pass(9)]);
    assert.deepEqual([takeFrom(s, 'a', 2), listOfKey(s, 'a')!.length, takeFrom(s, 'none', 2)], [all.slice(3), 3, []]);
    putBack(s, 'a', all.slice(3));
    assert.deepEqual([listOfKey(s, 'a'), takeFrom(s, 'a', 99).length, listOfKey(s, 'a')], [all, 5, []]);
    dropList(s, 'a'); dropList(s, 'b');
    assert.equal(s.m.size, 0);
    // What can't be written down as gone is not handed out.
    const stuck = shelf(); keepList(stuck, 'a', all); stuck.setItem = () => { throw new Error('full'); };
    assert.deepEqual([takeFrom(stuck, 'a', 2), listOfKey(stuck, 'a')!.length], [[], 5]);
    for (const bad of ['', '{', '[]', '7', 'null']) { const x = shelf(); x.m.set('orrery.lists/1', bad); x.m.set('orrery.given/1', bad); assert.deepEqual([listOfKey(x, 'a'), givenTo(x)], [null, []]); }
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
    assert.match(door, /'sealed' in body && inAdvance\(body\.pass\) \? sealed\(req, body\.sealed, body\.pass, body\.more, undefined\) : notFromThere\(\);/);
    assert.match(route, /export async function POST\(req: Request\) \{\n {2}if \(fromElsewhere\(req\)\) return readable\(await fromAnApp\(req\)\);\n/);
    // With such an answer it goes to the desk before the visitor's five are looked at.
    const carry = route.slice(route.indexOf('async function sealed(')), paid = carry.indexOf('if (inAdvance(pass)) {');
    assert.ok(paid > 0 && paid < carry.indexOf('allow(') && /^ {4}return /m.test(carry.slice(paid, carry.indexOf('const desk = page(req)'))));
  });
  it('serves both files as they were written, readable from any page', () => {
    assert.equal(read('public/ask.js'), readFileSync(new URL('../src/desk/ask.js', import.meta.url), 'utf8'));
    assert.match(read('next.config.ts'), /\['\/app\.js', '\/ask\.js'\]\.map\(\(source\) => \(\{ source, headers: \[\{ key: 'Access-Control-Allow-Origin', value: '\*' \}/);
  });
  it('never puts the window in a frame, and takes no press meant for something else', () => {
    assert.match(read('next.config.ts'), /source: '\/\(\(\?!embed\/box\$\)\.\*\)', headers: \[\{ key: 'Content-Security-Policy', value: "frame-ancestors 'self'" \}\]/);
    assert.match(read('src/components/Allow.tsx'), /disabled=\{!ripe \|\| doing !== null \|\| !n\}/);
  });
});

