// What the site tells a search engine and an AI assistant about itself: every page is in the list, nothing that has no end
// is, and each command in llms.txt is the one the pages show.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CA, PROGRAM_ID } from '../../web/src/brand.ts';
import { ASK_FROM, ASK_LINE, JS_GET, JS_SWAP, PY_LINE } from '../../web/src/lib/askline.ts';
import { LLMS_TXT } from '../../web/src/lib/llms.ts';
import { NOT_CRAWLED, PAGES, PREVIEWS } from '../../web/src/lib/pages.ts';
import { PACKAGE_VERSION } from '../src/version.ts';

const APP = join(dirname(fileURLToPath(import.meta.url)), '../../web/src/app');
const pages = (dir: string, at = ''): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? pages(join(dir, f.name), `${at}/${f.name}`) : f.name === 'page.tsx' ? [at || '/'] : []));

describe('the site’s list of its own pages', () => {
  it('has every page there is, once, and none that stands for many', () => {
    const real = pages(APP);
    assert.deepEqual(PAGES.map((p) => p.path).sort(), real.filter((p) => !p.includes('[')).sort());
    for (const p of real.filter((x) => x.includes('['))) assert.ok(NOT_CRAWLED.some((n) => p.startsWith(n)), `${p} has no end of pages under it`);
    for (const p of PAGES) assert.ok(!NOT_CRAWLED.some((n) => `${p.path}/`.startsWith(n)) && p.is.length > 10 && p.is.length < 150, p.path);
  });
  it('lets the programs that draw a link’s preview read what others are asked to leave', () => {
    assert.ok(PREVIEWS.includes('Twitterbot'));
    assert.match(readFileSync(join(APP, 'robots.ts'), 'utf8'), /userAgent: PREVIEWS, allow: '\/' \}/);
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
