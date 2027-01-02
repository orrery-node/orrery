// What the site tells a search engine and an AI assistant about itself: every page is in the list, nothing that has no end
// is, and each command in llms.txt is the one the pages show.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CA, NAME, NPM_URL, PROGRAM_ID, REPO_URL, TICKER } from '../../web/src/brand.ts';
import { RELEASES } from '../../web/src/data/changelog.ts';
import { ABOUT_SITE, aboutJson } from '../../web/src/lib/about.ts';
import { ASK_FROM, ASK_LINE, JS_GET, JS_SWAP, PY_LINE } from '../../web/src/lib/askline.ts';
import { LLMS_TXT } from '../../web/src/lib/llms.ts';
import { IN_A_FRAME, NOT_CRAWLED, PAGES, PREVIEWS } from '../../web/src/lib/pages.ts';
import { PACKAGE_VERSION } from '../src/version.ts';

const APP = join(dirname(fileURLToPath(import.meta.url)), '../../web/src/app');
const pages = (dir: string, at = ''): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? pages(join(dir, f.name), `${at}/${f.name}`) : f.name === 'page.tsx' ? [at || '/'] : []));

describe('the site’s list of its own pages', () => {
  it('has every page there is, once, and none that stands for many', () => {
    const real = pages(APP);
    assert.deepEqual([...PAGES.map((p) => p.path), ...IN_A_FRAME].sort(), real.filter((p) => !p.includes('[')).sort());
    for (const p of IN_A_FRAME) assert.match(readFileSync(join(APP, p, 'page.tsx'), 'utf8'), /robots: \{ index: false, follow: false \}/, `${p} asks not to be listed`);
    // A model's page is one of a list somebody has read (models.test.ts); every other page of many has no end of them.
    for (const p of real.filter((x) => x.includes('[') && x !== '/models/[id]')) assert.ok(NOT_CRAWLED.some((n) => p.startsWith(n)), `${p} has no end of pages under it`);
    for (const p of PAGES) assert.ok(!NOT_CRAWLED.some((n) => `${p.path}/`.startsWith(n)) && p.is.length > 10 && p.is.length < 150, p.path);
  });
  it('leads to every page from another one, and from the first screen to the two for a paper and a letter in hand', () => {
    const web = join(APP, '..'), files = (readdirSync(web, { recursive: true, encoding: 'utf8' })).filter((f) => /\.tsx?$/.test(f) && f !== 'lib/pages.ts' && !f.startsWith('data/'));
    const text = new Map(files.map((f) => [f, readFileSync(join(web, f), 'utf8')]));
    for (const { path } of PAGES.filter((p) => p.path !== '/')) {
      const own = `app${path}/page.tsx`, [, over, one] = /^(.*)\/([^/]+)$/.exec(path)!;
      const leads = (t: string) => t.includes(`"${path}"`) || t.includes(`"${path}#`) || t.includes(`'${path}'`) || t.includes(`'${path}#`) || (!!over && t.includes(`\`${over}/\${`) && [...text.values()].some((x) => x.includes(`'${one}'`)));
      assert.ok([...text].some(([f, t]) => f !== own && leads(t)), `nothing leads to ${path}`);
    }
    const bar = text.get('components/AskBar.tsx')!;
    assert.match(bar, /\{!talking && !file && <span>Or bring <Link href="\/contract">a contract<\/Link>, <Link href="\/statement">a bank statement<\/Link>, <Link href="\/blood-test">a blood test<\/Link>, <Link href="\/chat">a chat<\/Link>, <Link href="\/resume">your résumé<\/Link> or <Link href="\/history">all you told ChatGPT<\/Link><\/span>\}/);
    assert.match(text.get('app/uses/page.tsx')!, /<Link href="\/contract">contract to sign<\/Link> and an <Link href="\/scam">email you doubt<\/Link>/);
  });
  it('lets the programs that draw a link’s preview read what others are asked to leave', () => {
    assert.ok(PREVIEWS.includes('Twitterbot'));
    assert.match(readFileSync(join(APP, 'robots.ts'), 'utf8'), /userAgent: PREVIEWS, allow: '\/' \}/);
  });
});

describe('what a search result shows', () => {
  const shown = PAGES.map((p) => {
    const pair = p.path.startsWith('/compare/'), src = readFileSync(pair ? join(APP, '../components/Pair.tsx') : join(APP, p.path === '/' ? 'layout.tsx' : `${p.path.slice(1)}/page.tsx`), 'utf8');
    const lines = pair ? /title = `([^`]+)`/ : /metadata[^]*?title: (?:`([^`]+)`|'([^']+)')/;
    const m = lines.exec(src);
    return { path: p.path, title: (m?.[1] ?? m?.[2] ?? '').replace('${NAME}', NAME).replace('${TICKER}', TICKER).replace('${nameOf(p)}', p.path.split('/')[2] ?? '') };
  });
  it('is a title of its own for every page, that names us and fits on the line', () => {
    assert.equal(new Set(shown.map((s) => s.title)).size, PAGES.length);
    for (const { path, title } of shown) assert.ok(title.includes(NAME) && !title.includes('${') && title.length >= 20 && title.length <= 66, `${path}: ${title} (${title.length})`);
  });
  it('says what somebody would look for, not only what we call the page', () => {
    const of = (path: string) => shown.find((s) => s.path === path)!.title;
    assert.match(of('/run'), /AI .*computer.*USDC/);
    assert.match(of('/docs'), /OpenAI-compatible/);
    assert.match(of('/integrations'), /Claude Code/);
    assert.match(of('/compare/venice'), /vs venice/i);
  });
});

describe('what a search engine is told the site is', () => {
  it('names the newest release and the places that are ours, in one element the first page has', () => {
    const [org, , app] = ABOUT_SITE['@graph'] as { [k: string]: unknown }[];
    assert.deepEqual([app.softwareVersion, app.dateModified], [RELEASES[0].version, RELEASES[0].at]);
    assert.ok((org.sameAs as string[]).includes(REPO_URL!) && (org.sameAs as string[]).includes(NPM_URL));
    assert.equal(app.license, 'https://opensource.org/license/mit');
    assert.equal((JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { license: string }).license, 'MIT');
    assert.deepEqual(JSON.parse(aboutJson()), ABOUT_SITE);
    assert.equal(aboutJson().includes('<'), false);
    assert.equal((readFileSync(join(APP, 'page.tsx'), 'utf8').match(/application\/ld\+json/g) ?? []).length, 1);
  });
  it('has an icon for a browser tab, for a search result and for a phone', () => {
    const files = readdirSync(APP);
    for (const f of ['favicon.ico', 'icon.svg', 'apple-icon.png']) assert.ok(files.includes(f), f);
  });
});

describe('llms.txt', () => {
  it('has the form assistants read: a name, one line on what it is, then sections', () => {
    const lines = LLMS_TXT.split('\n');
    assert.equal(lines[0], '# Orrery');
    assert.match(lines[2], /^> .{80,}/);
    assert.ok((LLMS_TXT.match(/^## /gm) ?? []).length >= 5);
    assert.ok(LLMS_TXT.length < 8_000, `${LLMS_TXT.length}`);
  });
  it('gives the commands the pages give, from a release that has them, and the real addresses', () => {
    assert.ok(LLMS_TXT.includes(ASK_LINE) && LLMS_TXT.includes(PY_LINE));
    const at = (v: string) => v.split('.').map(Number).reduce((a, n) => a * 1_000 + n, 0);
    assert.ok(at(PACKAGE_VERSION!) >= at(ASK_FROM));
    assert.ok(LLMS_TXT.includes(PROGRAM_ID) && LLMS_TXT.includes(CA!));
    for (const p of PAGES) assert.ok(LLMS_TXT.includes(`(https://orrerynode.com${p.path})`), p.path);
  });
  it('shows a JavaScript program the one option, by a name the package has, as /try does', async () => {
    const page = readFileSync(new URL('../../web/src/app/try/page.tsx', import.meta.url), 'utf8'), [, name] = /import \{ (\w+) \} from 'orrery-node'/.exec(JS_SWAP) ?? [];
    assert.ok(LLMS_TXT.includes(JS_SWAP) && LLMS_TXT.includes(JS_GET) && page.includes('{JS_SWAP}') && page.includes('{JS_GET}'));
    assert.equal(typeof (await import('../src/embed.ts') as unknown as Record<string, unknown>)[name], 'function', name);
    assert.ok(JS_SWAP.includes(`${name}('orrerynode.com'`));
  });
  it('says who reads a question, and promises no income and no perfect secrecy', () => {
    for (const said of ['The node that answers reads it.', 'does not learn who asked', 'cannot open it', 'Nobody should be promised an income', 'Do not tell anybody that nobody at all can read their question', 'open models only']) assert.ok(LLMS_TXT.includes(said), said);
    assert.equal(/anonymous|untraceable|guarantee|profit|APY|yield/i.test(LLMS_TXT), false);
  });
});
