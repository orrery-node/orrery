// Search engines hear about a page when a deploy changed it, once that version answers, and about nothing else.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { CHANGED } from '../../web/src/data/changed.ts';
import { changedSince, INDEX_KEY, INDEX_NOW, sitemapRows, tellSearch } from '../../web/src/lib/indexnow.ts';
import { PAGES } from '../../web/src/lib/pages.ts';

const rows = sitemapRows(), base = new URL(rows[0].url).origin;
const xml = (at: (path: string) => string | undefined, leaveOut = '') => `<?xml version="1.0"?>\n<urlset>\n${rows.filter((r) => r.url !== `${base}${leaveOut}`).map((r) => { const t = at(new URL(r.url).pathname); return `<url>\n<loc>${r.url}</loc>\n${t ? `<lastmod>${t}</lastmod>\n` : ''}</url>`; }).join('\n')}\n</urlset>`;
/** A model's page changes with the list of them. */
const when = (p: string) => CHANGED[p.startsWith('/models/') ? '/models' : p];
const now = xml(when);

/** The site as `versions` serve it, one after another, and the engine's door. */
function web(versions: (string | null)[], o: { key?: string | null; status?: number; down?: boolean } = {}) {
  const posts: { url: string; body: { host: string; key: string; keyLocation: string; urlList: string[] } }[] = [], pauses: number[] = [], lines: string[] = [];
  let at = 0;
  const get = async (url: string, init?: RequestInit) => {
    if (o.down) throw new Error('fetch failed');
    if (url === INDEX_NOW) { posts.push({ url, body: JSON.parse(String(init!.body)) }); return new Response('', { status: o.status ?? 200 }); }
    if (url === `${base}/${INDEX_KEY}.txt`) return o.key === null ? new Response('no such page', { status: 404 }) : new Response(o.key ?? INDEX_KEY);
    assert.equal(url, `${base}/sitemap.xml`);
    const v = versions[Math.min(at, versions.length - 1)];
    return v === null ? new Response('', { status: 503 }) : new Response(v);
  };
  return { posts, pauses, lines, run: () => tellSearch(get, { log: (l) => void lines.push(l), pause: async (ms) => { pauses.push(ms); at++; } }) };
}

describe('when each page last changed', () => {
  it('is known for every page there is, as a time that has been', () => {
    assert.deepEqual(Object.keys(CHANGED), PAGES.map((p) => p.path));
    for (const [p, t] of Object.entries(CHANGED)) assert.ok(/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(t) && Date.parse(t) > Date.parse('2026-11-01') && Date.parse(t) < Date.now() + 60_000, `${p} ${t}`);
  });
  it('is read out of a sitemap page by page: a new page, a new time and a sitemap without times count, the same do not', () => {
    assert.deepEqual(changedSince(now, rows), []);
    assert.deepEqual(changedSince(xml((p) => (p === '/run' ? '2026-11-20T08:00Z' : when(p))), rows), [`${base}/run`]);
    assert.deepEqual(changedSince(xml(when, '/compare'), rows), [`${base}/compare`]);
    assert.equal(changedSince(xml(() => undefined), rows).length, rows.length);
    assert.deepEqual(changedSince(xml((p) => new Date(when(p)).toISOString()), rows), [], 'however the same moment is written');
  });
});

describe('telling the search engines', () => {
  it('waits until this version answers, then says which pages changed, once', async () => {
    const old = xml((p) => (p === '/run' || p === '/try' ? '2026-11-20T08:00Z' : when(p))), s = web([old, old, old, now]);
    assert.equal(await s.run(), 'told of 2 changed pages: 200');
    assert.deepEqual(s.posts.map((p) => p.body), [{ host: new URL(base).host, key: INDEX_KEY, keyLocation: `${base}/${INDEX_KEY}.txt`, urlList: [`${base}/try`, `${base}/run`] }]);
    assert.deepEqual(s.pauses, [60_000, 60_000, 60_000]);
    assert.deepEqual(s.lines, ['[search] told of 2 changed pages: 200']);
  });
  it('says nothing when the same version starts again', async () => {
    const s = web([now]);
    assert.equal(await s.run(), 'no page changed');
    assert.deepEqual([s.posts.length, s.pauses.length], [0, 0]);
  });
  it('says nothing when it cannot know: no sitemap, a version that never goes live, a key file that is not there', async () => {
    const away = web([null]), stuck = web([xml(() => undefined)]), noKey = web([xml(() => undefined), now], { key: null }), other = web([xml(() => undefined), now], { key: 'something else' });
    assert.match(await away.run(), /could not be read/);
    for (const s of [stuck, noKey, other]) { assert.match(await s.run(), /was not live after 15 minutes/); assert.equal(s.pauses.length, 15); }
    for (const s of [away, stuck, noKey, other]) assert.equal(s.posts.length, 0);
  });
  it('keeps the site up when the engine or the network is away', async () => {
    assert.equal(await web([xml(() => undefined), now], { status: 429 }).run(), `told of ${rows.length} changed pages: 429`);
    assert.equal(await web([now], { down: true }).run(), 'not told: fetch failed');
  });
  it('has its key in a file of that name, and starts only on the real site', async () => {
    assert.match(INDEX_KEY, /^[0-9a-f]{32}$/);
    assert.equal(readFileSync(new URL(`../../web/public/${INDEX_KEY}.txt`, import.meta.url), 'utf8'), INDEX_KEY);
    const { register } = await import('../../web/src/instrumentation.ts'), real = globalThis.fetch, was = { ...process.env };
    let asked = 0;
    globalThis.fetch = (async () => { asked++; throw new Error('stop here'); }) as typeof fetch;
    const log = console.log;
    console.log = () => undefined;
    try {
      const start = async (env: Record<string, string>) => { for (const k of ['NEXT_RUNTIME', 'RENDER_GIT_BRANCH', 'NEXT_PHASE']) delete process.env[k]; Object.assign(process.env, env); await register(); await new Promise((go) => setTimeout(go, 20)); return asked; };
      assert.equal(await start({ NEXT_RUNTIME: 'nodejs' }), 0, 'on somebody’s own computer');
      assert.equal(await start({ NEXT_RUNTIME: 'nodejs', RENDER_GIT_BRANCH: 'try-something' }), 0, 'from another branch');
      assert.equal(await start({ NEXT_RUNTIME: 'edge', RENDER_GIT_BRANCH: 'main' }), 0);
      assert.equal(await start({ NEXT_RUNTIME: 'nodejs', RENDER_GIT_BRANCH: 'main', NEXT_PHASE: 'phase-production-build' }), 0, 'while it is built');
      assert.equal(await start({ NEXT_RUNTIME: 'nodejs', RENDER_GIT_BRANCH: 'main' }), 1);
    } finally { globalThis.fetch = real; console.log = log; process.env = was; }
  });
});
