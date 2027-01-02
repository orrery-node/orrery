// The site kept on a phone as an app: the steps for the phone somebody holds, what the phone is told about the app, and that
// opened from the home screen it is the question box.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { APP_MANIFEST as m } from '../../web/src/lib/appmanifest.ts';
import { APP_PATH, APP_QR, APP_URL, insideAnApp, KEEP, phoneOf, qrPath } from '../../web/src/lib/homescreen.ts';
import { PAGES } from '../../web/src/lib/pages.ts';
import { qr } from '../src/qr.ts';

const web = (p: string) => new URL(`../../web/${p}`, import.meta.url), src = (p: string) => readFileSync(web(`src/${p}`), 'utf8');
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const IN_X = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/11.40';
const PIXEL = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const VIEW = 'Mozilla/5.0 (Linux; Android 16; Pixel 10; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';

describe('which steps somebody is shown', () => {
  it('goes by the phone in their hand, and an iPad that calls itself a Mac has fingers', () => {
    assert.deepEqual([phoneOf(SAFARI), phoneOf(PIXEL), phoneOf(MAC), phoneOf(MAC, 5), phoneOf('')], ['iphone', 'android', null, 'iphone', null]);
  });
  it('knows a window inside another app, which cannot keep a site, from a browser', () => {
    assert.deepEqual([IN_X, VIEW, SAFARI, PIXEL, MAC].map((u) => insideAnApp(u)), [true, true, false, false, false]);
    assert.equal(insideAnApp(MAC, 5), false);
  });
  it('names the buttons as the phones do', () => {
    assert.match(KEEP.iphone.steps.join(' '), /Share.*Add to Home Screen.*Open as Web App.*tap Add/);
    assert.match(KEEP.android.steps.join(' '), /three dots.*Install and create shortcut, then Install/);
  });
});

describe('the code for the phone of somebody at a computer', () => {
  it('opens the app’s page, by the encoder the package has', () => {
    assert.equal(APP_URL, `https://orrerynode.com${APP_PATH}`);
    assert.deepEqual(APP_QR, qr(APP_URL).map((r) => r.map((x) => (x ? '#' : ' ')).join('').trimEnd()));
  });
  it('is drawn as it is written, square for square', () => {
    const drawn = APP_QR.map(() => new Array<string>(APP_QR.length).fill(' '));
    for (const [, x, y, w] of qrPath(APP_QR).matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) drawn[+y].fill('#', +x, +x + +w);
    assert.deepEqual(drawn.map((r) => r.join('').trimEnd()), APP_QR);
  });
});

describe('what a phone is told about the app', () => {
  const paths = PAGES.map((p) => p.path);
  it('opens as an app of its own at the question box, and stays on this site', () => {
    assert.deepEqual([m.display, m.start_url, m.id, m.scope, 'prefer_related_applications' in m], ['standalone', APP_PATH, APP_PATH, '/', false]);
    for (const p of [m.start_url, ...m.shortcuts.map((s) => s.url)]) assert.ok(paths.includes(p), p);
  });
  it('has the icons Chrome asks for, each the size it says, and one a phone may cut to its own shape', () => {
    for (const i of m.icons) {
      const png = readFileSync(web(`public${i.src}`));
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, i.sizes, i.src);
    }
    assert.deepEqual(m.icons.map((i) => `${i.sizes} ${i.purpose}`), ['192x192 any', '512x512 any', '512x512 maskable']);
  });
  it('is what the site gives out', () => {
    assert.match(src('app/manifest.ts'), /MetadataRoute\.Manifest => APP_MANIFEST;/);
  });
  it('gives an iPhone the name and a bar of its own', () => {
    assert.match(src('app/layout.tsx'), /appleWebApp: \{ capable: true, title: NAME, statusBarStyle: 'black' \}/);
  });
});

describe('the page', () => {
  const page = src('app/app/page.tsx'), css = src('app/app/app.css');
  it('has one question box, and opened from the home screen nothing about installing before it', () => {
    assert.equal((page.match(/<TryBox/g) ?? []).length, 1);
    const home = css.slice(css.indexOf('@media (display-mode: standalone)'));
    assert.match(home, /\.appp__web,[^}]*\{\s*display: none;/);
    assert.match(home, /\.appp__home \{\s*display: block;/);
    assert.ok(page.indexOf('<HomeScreen />') < page.indexOf('appp__home') && page.indexOf('appp__home') < page.indexOf('<TryBox'));
  });
  it('says what the phone keeps and who reads the question', () => {
    assert.match(page, /keeps no list of what you ask, unless you tell it to: then your talks stay on the phone, locked with a passkey\. Without that, close it and the conversation is gone from your phone\. Notes you wrote about yourself stay on it until you remove them\. The computer that answers does read your question/);
  });
  it('is right about that: the box puts nothing in the browser’s storage but a holder’s passes, the notes somebody wrote down and talks that are locked', () => {
    const uses = ['components/useAsk.ts', 'components/TryBox.tsx', 'components/HomeScreen.tsx'].map(src).join('\n');
    assert.equal((uses.match(/localStorage|sessionStorage|indexedDB|document\.cookie|caches\.open/g) ?? []).length, 2);
    assert.match(uses, /try \{ if \(!onPage\) store = window\.localStorage; \} catch[^\n]*\n\s*book\.current = new PassBook\(store\);/);
    assert.match(uses, /const storeHere = \(\): Storage \| null => \{ try \{ return window\.localStorage; \}/);
    for (const line of uses.split('\n').filter((l) => l.includes('storeHere()'))) for (const [, by] of line.matchAll(/(\w+)\(storeHere\(\)/g)) assert.ok(['notesHere', 'keepNotes'].includes(by!), line.trim());
    const kept = src('lib/notes.ts');
    assert.deepEqual(kept.match(/store\??\.\w+Item\([^;]*/g), ["store?.getItem(KEPT) ?? '[]'))", 'store.setItem(KEPT, JSON.stringify(tidy(notes)))', 'store.removeItem(KEPT)'], 'and of those the lines alone');
    const talks = src('components/Talks.tsx');
    assert.equal((talks.match(/localStorage|sessionStorage|indexedDB|document\.cookie|caches\.open/g) ?? []).length, 2);
    assert.deepEqual(talks.match(/\.put\([^)]*\)/g), ['.put(box, t.seen, still)'], 'of a talk the locked box, and nothing else');
    assert.match(talks, /const box = await lockTalk\(lock, t\.id, head, text\);/);
    assert.deepEqual([...new Set(talks.match(/\w+\(storeHere\(\)/g))].sort(), ['keeps(storeHere()', 'lockHere(storeHere()', 'setLock(storeHere()']);
    assert.deepEqual(src('lib/talkplace.ts').match(/store\??!?\.\w+Item\([^;]*/g), ["store?.getItem(LOCK) ?? 'null') as Record<string, string>, l = { cred: unb64(cred!), pub: unb64(pub!), name: name! }", 'store.setItem(LOCK, JSON.stringify({ cred: b64(l.cred), pub: b64(l.pub), name: l.name }))', 'store.removeItem(LOCK)', "store!.setItem(`${LOCK}/try`, '1')", 'store!.removeItem(`${LOCK}/try`)'], 'and beside the boxes which passkey it was and the open half');
  });
  it('fits a phone: a row of links at the foot of a page goes on in the next line instead of making the page wider', () => {
    const css = src('app/site.css'), rows = ['app/page.tsx', 'app/uses/page.tsx', 'app/compare/page.tsx', 'app/onchain/page.tsx', 'app/agents/page.tsx', 'app/bill/page.tsx', 'components/Pair.tsx'];
    for (const f of rows) assert.match(src(f), /<footer className="foot">[\s\S]*<nav aria-label="Elsewhere">/, f);
    for (const of of ['.foot', '.foot nav']) assert.match(css.split(`\n${of} {`)[1]!.split('}')[0]!, /display: flex;\s*flex-wrap: wrap;/, of);
  });
  it('on the first page has three questions in reach of a thumb, in one row that is pushed along, and asks no phone to be a node', () => {
    const bar = src('components/AskBar.tsx'), css = src('app/site.css');
    assert.match(bar, /<div className="bar__qs">\{\[ABOUT_US, \.\.\.MORE\]\.map\(\(q\) => <button key=\{q\} type="button" disabled=\{off \|\| busy\} onClick=\{\(\) => void first\(q\)\}>/);
    const phone = css.slice(css.indexOf('.bar__qs {\n    flex: 0 0 100%;')).split('/* A phone')[0]!;
    assert.match(phone, /overflow-x: auto;/);
    assert.match(phone, /\.bar__qs button:nth-child\(n\) \{\s*display: block;\s*flex: none;\s*height: 44px;/, 'as tall as a thumb needs');
    assert.match(css, /\.bar__qs button:nth-child\(n \+ 3\) \{\s*display: none;/, 'two on a computer, where the line beside them leaves no room for more');
    assert.match(css, /@media \(max-width: 760px\) and \(hover: none\) and \(pointer: coarse\) \{\s*\.pill--node \{\s*display: none;/);
  });
  it('is one press from both question boxes on a phone, and out of the way in the app and on a computer', () => {
    for (const f of ['components/AskBar.tsx', 'components/TryBox.tsx']) assert.match(src(f), /<Link href="\/app" className="onphone">/, f);
    assert.match(src('app/site.css'), /\.onphone \{\s*display: none;\s*\}\s*@media \(hover: none\) and \(pointer: coarse\) and \(display-mode: browser\)/);
  });
});
