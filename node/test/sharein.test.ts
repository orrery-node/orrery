// Something shared to the app from another app on a phone: the phone posts it to one address, a worker on the phone takes that
// post in before it leaves, and the question box asks the worker for it, once.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';
import { APP_MANIFEST } from '../../web/src/lib/appmanifest.ts';
import { DID_NOT_COME, GONE, MESSAGE, NAME, NOT_SHARED, ready, shared, SHARED, SHARE_TARGET, sorted, TAKE, WORKER } from '../../web/src/lib/sharein.ts';

const src = (p: string) => readFileSync(new URL(`../../web/${p}`, import.meta.url), 'utf8'), code = src('public/app-take.js');
const SITE = 'https://orrerynode.com', TEXT = 'Your parcel is held. Pay 1.45 today: https://parcel-fee.example/pay';

/** The worker as a phone runs it: what it listens to, and a clock that only moves when it is told to. */
function phone() {
  const on: Record<string, (e: any) => void> = {}, timers: (() => void)[] = [], calls: string[] = [];
  const never = (what: string) => () => { calls.push(what); throw new Error(what); };
  runInNewContext(code, {
    self: { addEventListener: (k: string, f: (e: any) => void) => { on[k] = f; }, skipWaiting: () => undefined },
    URL, Promise, setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
    Response: { redirect: (to: string, status: number) => ({ to, status }) },
    fetch: never('fetch'), caches: { open: never('caches') }, indexedDB: { open: never('indexedDB') },
  });
  const post = async (fields: Record<string, string | File | File[]>, { method = 'POST', path = TAKE, broken = false } = {}) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) form.append(k, x as string);
    let answer: unknown = 'left to the network';
    on.fetch!({ request: { method, url: SITE + path, formData: async () => { if (broken) throw new Error('not a form'); return form; } }, respondWith: (p: Promise<unknown>) => { answer = p; }, waitUntil: () => undefined });
    return (await answer) as { to: string; status: number } | string;
  };
  const ask = (said: unknown = 'what was shared') => {
    let got: any = 'no word';
    on.message!({ data: said, ports: [{ postMessage: (x: unknown) => { got = x; } }] });
    return got;
  };
  return { on, post, ask, calls, later: () => timers.splice(0).forEach((f) => f()) };
}

describe('the worker on the phone', () => {
  it('takes in what was shared, opens the question box, and hands it over once', async () => {
    const p = phone(), paper = new File(['a lease'], 'lease.txt', { type: 'text/plain' });
    const at = (await p.post({ title: 'A parcel', text: TEXT, url: '', files: [paper, new File([], '')] })) as { to: string; status: number };
    assert.deepEqual([at.to, at.status], [`/app${SHARED}`, 303]);
    const got = p.ask();
    assert.deepEqual([got.title, got.text, got.url, got.files.length, got.files[0].name], ['A parcel', TEXT, '', 1, 'lease.txt'], 'an empty field for a file is no file');
    assert.equal(p.ask(), null, 'it is gone after that');
  });
  it('lets go of it after a minute when nobody asks', async () => {
    const p = phone();
    await p.post({ text: TEXT });
    p.later();
    assert.equal(p.ask(), null);
    assert.match(code, /setTimeout\(letGo, 60_000\)/);
  });
  it('is in charge of that one post and leaves everything else to the browser', async () => {
    const p = phone();
    for (const [path, method] of [['/app', 'GET'], [TAKE, 'GET'], ['/api/try', 'POST'], [`${TAKE}/more`, 'POST']] as const) assert.equal(await p.post({ text: 'x' }, { path, method }), 'left to the network', `${method} ${path}`);
    assert.equal(p.ask('something else'), 'no word');
    assert.deepEqual(Object.keys(p.on).sort(), ['fetch', 'install', 'message']);
  });
  it('writes nothing down and sends nothing, and says so when it could not read it', async () => {
    const p = phone();
    assert.deepEqual(await p.post({ text: TEXT }, { broken: true }), { to: `/app${NOT_SHARED}`, status: 303 });
    assert.equal(p.ask(), null);
    assert.deepEqual(p.calls, []);
    assert.doesNotMatch(code.replace(/^\/\/.*$/gm, ''), /\bfetch\(|caches|indexedDB|localStorage|importScripts|XMLHttpRequest|WebSocket|sendBeacon|https?:/);
  });
});

describe('what it is to the question box', () => {
  const paper = new File(['x'], 'bill.pdf');
  it('a file goes before words, since a phone puts a caption beside it', () => {
    assert.deepEqual(sorted({ files: [paper], text: 'Look at this', title: 'bill.pdf' }), { files: [paper] });
  });
  it('a short text is a message somebody got, and a long one a page', () => {
    assert.deepEqual(sorted({ text: ` ${TEXT} ` }), { message: TEXT });
    const long = 'The committee met. '.repeat(100).trim();
    assert.ok(long.length > MESSAGE);
    assert.deepEqual(sorted({ title: 'A  long\nread', text: long }), { words: long, name: 'A long read' });
    assert.deepEqual(sorted({ text: long }), { words: long, name: NAME });
  });
  it('a page shared from a browser is only its address, wherever the phone put it', () => {
    const at = 'https://news.example/story';
    for (const c of [{ title: 'A story', text: at }, { title: 'A story', text: `A story ${at}` }, { title: 'A story', url: at }, { title: at }, { text: at, url: at }]) assert.deepEqual(sorted(c), { link: at }, JSON.stringify(c));
    assert.deepEqual(sorted({ text: `Is this real? ${at}` }), { message: `Is this real? ${at}` });
    assert.deepEqual(sorted({ text: 'Have a look', url: at }), { message: `Have a look\n${at}` });
  });
  it('and nothing is nothing, whatever shape it has', () => {
    for (const c of [null, {}, { text: '  ', files: [] }, { text: 5, files: 'x' }, { files: [new File([], 'empty.txt')] }]) assert.equal(sorted(c), null);
  });
});

describe('how the box gets it', () => {
  const at = (hash: string) => ({ location: { hash, pathname: '/app', search: '' }, history: { state: 1, replaceState: (_s: unknown, _t: string, to?: string | URL | null) => { page.now = String(to); } } }), page = { now: '' };
  const workers = (answer: unknown, active = true) => ({
    register: async () => undefined,
    getRegistration: async (scope: string) => { assert.equal(scope, TAKE); return { active: active ? { postMessage: (said: string, ports: unknown[]) => { assert.equal(said, 'what was shared'); (ports[0] as { to: (d: unknown) => void }).to(answer); } } : null }; },
  });
  const channel = () => { const port1 = { onmessage: null as ((e: { data: unknown }) => void) | null }; return { port1, port2: { to: (data: unknown) => { if (data !== 'silence') queueMicrotask(() => port1.onmessage?.({ data })); } } }; };
  it('only asks when the page was opened with something, and the address loses the mark', async () => {
    page.now = '';
    assert.equal(await shared({ page: at('') , workers: workers({ text: TEXT }), channel }), null);
    assert.equal(await shared({ page: at('#q=hello'), workers: workers({ text: TEXT }), channel }), null);
    assert.equal(page.now, '');
    assert.deepEqual(await shared({ page: at(SHARED), workers: workers({ text: TEXT }), channel }), { it: { message: TEXT } });
    assert.equal(page.now, '/app');
  });
  it('says why when nothing is there: it waited too long, the worker is gone or says nothing, or the server got it', async () => {
    assert.deepEqual(await shared({ page: at(SHARED), workers: workers(null), channel }), { says: GONE });
    assert.deepEqual(await shared({ page: at(SHARED), workers: workers(null, false), channel }), { says: GONE });
    assert.deepEqual(await shared({ page: at(SHARED), workers: workers('silence'), channel, wait: 10 }), { says: GONE });
    assert.deepEqual(await shared({ page: at(NOT_SHARED), workers: workers({ text: TEXT }), channel }), { says: DID_NOT_COME });
    assert.match(DID_NOT_COME, /came to our server, which threw it away unread/);
  });
  it('sets the worker up for its one address, and a browser without any is no worse off', async () => {
    const asked: unknown[] = [];
    assert.equal(await ready({ register: async (file, o) => { asked.push(file, o); }, getRegistration: async () => undefined }), true);
    assert.deepEqual(asked, [WORKER, { scope: TAKE }]);
    assert.equal(await ready({ register: async () => { throw new Error('private window'); }, getRegistration: async () => undefined }), false);
    assert.equal(await ready(undefined), false);
  });
});

describe('the rest of it', () => {
  it('tells the phone to post, which is the only way a file comes and the only way words stay out of an address', () => {
    assert.equal(APP_MANIFEST.share_target, SHARE_TARGET);
    assert.deepEqual([SHARE_TARGET.action, SHARE_TARGET.method, SHARE_TARGET.enctype], [TAKE, 'POST', 'multipart/form-data']);
    assert.ok(TAKE.startsWith(APP_MANIFEST.scope));
    assert.deepEqual(SHARE_TARGET.params.files.map((f) => f.name), ['files']);
    for (const k of ['image/*', 'application/pdf', 'text/plain']) assert.ok(SHARE_TARGET.params.files[0]!.accept.includes(k), k);
  });
  it('the server looks at nothing it is posted there', () => {
    const route = src('src/app/app/take/route.ts');
    assert.match(route, /await req\.body\?\.cancel\(\)/);
    assert.doesNotMatch(route, /formData|req\.(?:text|json|arrayBuffer|blob|headers)|console|visitorOf/);
  });
  it('the page sets it up, and says what an iPhone doesn’t do', () => {
    const page = src('src/app/app/page.tsx'), says = src('src/components/ShareIn.tsx');
    assert.ok(page.indexOf('<HomeScreen />') < page.indexOf('<ShareIn />') && page.indexOf('<ShareIn />') < page.indexOf('<TryBox'));
    assert.match(says, /useEffect\(\(\) => void ready\(\), \[\]\);/);
    assert.match(says, /That works on Android, once Orrery is installed from Chrome\..*An iPhone lets no website into that list: copy the words there, open Orrery and paste them\./);
    assert.match(src('src/app/scam/page.tsx'), /<Link href="\/app">Orrery on an Android phone<\/Link>/);
  });
  it('the box takes it the way it takes a file, a page and a pasted message, and asks nothing by itself', () => {
    const box = src('src/components/TryBox.tsx'), from = box.indexOf('void shared().then('), part = box.slice(from, box.indexOf('[]);', from));
    assert.match(part, /addFiles\(c\.it\.files\)/);
    assert.match(part, /addWords\(c\.it\.name, c\.it\.words\)/);
    assert.match(part, /addPasted\('', 'link' in c\.it \? c\.it\.link : c\.it\.message, SHARED_NAME\)/);
    assert.doesNotMatch(part, /\bask\(|press\(|send\(/);
  });
});
