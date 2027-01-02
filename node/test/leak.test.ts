import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { hostOf, NOWHERE, PAGES, told, tryOne, WAYS, type Way } from '../../web/src/lib/leak.ts';
import { onlyHere, ruleFor } from '../../web/src/lib/onlyhere.ts';

const WEB = new URL('../../web/', import.meta.url), read = (p: string) => readFileSync(new URL(p, WEB), 'utf8');
const rules = (line: string) => Object.fromEntries(line.split('; ').map((r) => [r.split(' ')[0], r.split(' ').slice(1)]));

describe('a page of ours may talk to this site and to nobody else', () => {
  it('names no address but its own in any rule', () => {
    for (const line of [onlyHere(), onlyHere({ framed: true })]) {
      assert.doesNotMatch(line, /https?:|wss?:|\*|\.[a-z]/);
      const r = rules(line);
      assert.deepEqual([r['default-src'], r['connect-src'], r['frame-src'], r['form-action'], r['worker-src'], r['object-src']], [["'self'"], ["'self'"], ["'self'"], ["'self'"], ["'self'"], ["'none'"]]);
      assert.ok(Object.values(r).flat().every((v) => ["'self'", "'none'", "'unsafe-inline'", 'data:', 'blob:'].includes(v)), line);
    }
  });
  it('lets only the question box stand on other people’s pages, and runs made-up code only while it is being built', () => {
    assert.match(onlyHere(), /frame-ancestors 'self'$/);
    assert.doesNotMatch(onlyHere({ framed: true }), /frame-ancestors/);
    assert.doesNotMatch(onlyHere(), /unsafe-eval/);
    assert.match(onlyHere({ dev: true }), /script-src 'self' 'unsafe-inline' 'unsafe-eval';/);
  });
  it('goes out with every page, the box included', async () => {
    const { default: config } = await import(new URL('next.config.ts', WEB).href) as { default: { headers(): Promise<{ source: string; headers: { key: string; value: string }[] }[]> } };
    const sent = (await config.headers()).filter((h) => h.headers.some((x) => x.key === 'Content-Security-Policy'));
    for (const [path, want] of [['/', onlyHere()], ['/try', onlyHere()], ['/key', onlyHere()], ['/leak', onlyHere()], ['/embed', onlyHere()], ['/embed/box', onlyHere({ framed: true })]]) {
      const fits = sent.filter((h) => (h.source.includes('(') ? new RegExp(`^${h.source}$`).test(path) : h.source === path));
      assert.deepEqual(fits.flatMap((h) => h.headers.map((x) => x.value)), [want], path);
    }
  });
  it('is not worked around: nothing a page runs asks another address', () => {
    for (const f of readdirSync(new URL('src/components/', WEB))) assert.doesNotMatch(read(`src/components/${f}`), /(?:fetch|WebSocket|EventSource|sendBeacon)\(\s*['"`](?!\/(?!\/))/, f);
  });
});

describe('the page that tries to leak what you type', () => {
  const pretend = (say: (at: string, tell: (e: object) => void) => void): Way => ({ id: 'x', name: 'x', is: 'x', go: (at) => say(at, (e) => document.dispatchEvent(Object.assign(new Event('securitypolicyviolation'), e))) });
  const had = (globalThis as { document?: unknown }).document;
  const inPage = async <T>(run: () => Promise<T>): Promise<T> => { (globalThis as { document?: unknown }).document = new EventTarget(); try { return await run(); } finally { (globalThis as { document?: unknown }).document = had; } };
  it('counts a way as refused only when the browser says so about that address', () => inPage(async () => {
    assert.deepEqual(await tryOne(pretend((at, tell) => tell({ disposition: 'enforce', blockedURI: `https://${at}/call`, effectiveDirective: 'connect-src' })), NOWHERE, 'w', 20), { refused: 'connect-src' });
    assert.deepEqual(await tryOne(pretend((_, tell) => tell({ disposition: 'enforce', blockedURI: 'https://other.example/x', effectiveDirective: 'img-src' })), NOWHERE, 'w', 20), { refused: null });
    assert.deepEqual(await tryOne(pretend((at, tell) => tell({ disposition: 'report', blockedURI: `https://${at}/x`, effectiveDirective: 'img-src' })), NOWHERE, 'w', 20), { refused: null });
    assert.deepEqual(await tryOne(pretend(() => undefined), NOWHERE, 'w', 20), { refused: null });
  }));
  it('still listens when a browser throws as it refuses', () => inPage(async () => {
    assert.deepEqual(await tryOne(pretend((at, tell) => { setTimeout(() => tell({ disposition: 'enforce', blockedURI: `wss://${at}/line`, effectiveDirective: 'connect-src' }), 5); throw new Error('SecurityError'); }), NOWHERE, 'w', 200), { refused: 'connect-src' });
  }));
  it('tries eight different ways, and sends to an address nobody can own unless it is given one', () => {
    assert.equal(WAYS.length, 8);
    assert.equal(new Set(WAYS.map((w) => w.id)).size, 8);
    assert.match(NOWHERE, /\.example$/);
    assert.deepEqual(['https://Example.com/a?b', 'my.site.co.uk', 'localhost', '127.0.0.1', 'orrerynode.com', 'a b.com', '', 'x"><b>.com'].map((t) => hostOf(t, 'orrerynode.com')), ['example.com', 'my.site.co.uk', null, null, null, null, null, null]);
  });
  it('names our own rule for what a browser calls by a longer name', () => {
    assert.deepEqual(['connect-src', 'script-src-elem', 'style-src-elem', 'img-src', 'frame-src', 'form-action'].map(ruleFor), ['connect-src', 'script-src', 'style-src', 'img-src', 'frame-src', 'form-action']);
    assert.deepEqual(told({ a: { refused: 'img-src' }, b: { refused: null } }), { refused: 1, quiet: 1 });
  });
  it('counts the companies it names, and says allowed is not sent', () => {
    for (const p of PAGES) if (p.names) { assert.equal(p.to, `${p.names.length} other companies`, p.who); assert.equal(new Set(p.names).size, p.names.length); }
    assert.deepEqual(PAGES.filter((p) => p.ours).map((p) => [p.to, p.pictures]), [['Itself', 'Itself']]);
    const page = read('src/app/leak/page.tsx');
    assert.match(page, /A list says what a page is allowed to do\. It doesn&apos;t say that your words went there/);
    assert.match(page, /That computer does read your question/);
    assert.match(page, /A list can&apos;t stop a server\./);
  });
});
