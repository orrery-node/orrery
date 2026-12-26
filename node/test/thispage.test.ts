// A bookmark that hands the page somebody is reading to a tab of ours: the code it really runs, against the code that
// takes the words. Two tabs stand in for a browser's, each with its own window.
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { attachWords, withFile } from '../../web/src/lib/attach.ts';
import { PAGE_QUESTIONS } from '../../web/src/lib/questions.ts';
import { bookmark, bookmarkAddress, fromPage, NO_NAME, PAGE_MARK } from '../../web/src/lib/thispage.ts';

const SITE = 'https://orrerynode.com', src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
type Heard = (e: { source: unknown; origin: string; data: unknown }) => void;

/** One browser, two tabs: the page being read, and the one the bookmark opens. */
function browser(page: { title?: unknown; all?: string; picked?: string; apart?: boolean; site?: string; opens?: string }) {
  const site = page.site ?? SITE, theirs = 'https://portal.example', heard = { read: new Set<Heard>(), ours: new Set<Heard>() }, log: { to: string; data: unknown }[] = [], opened: string[] = [], got: [string, string | null][] = [];
  const seen = { address: '', state: null as unknown };
  // What each tab can see of the other one: something to send words to, and nothing else.
  const ours = { postMessage(data: unknown, origin: string) { log.push({ to: origin, data }); if (origin === site || origin === '*') for (const f of [...heard.ours]) f({ source: read, origin: theirs, data }); } };
  const read = { postMessage(data: unknown, origin: string) { log.push({ to: origin, data }); for (const f of [...heard.read]) f({ source: ours, origin: site, data }); } };
  const tab = {
    location: { hash: '', pathname: '/try', search: '' }, history: { state: { kept: 1 }, replaceState: (s: unknown, _: string, to: string) => { seen.state = s; seen.address = to; tab.location.hash = ''; } }, opener: null as unknown,
    addEventListener: (_: string, f: Heard) => heard.ours.add(f), removeEventListener: (_: string, f: Heard) => heard.ours.delete(f),
  };
  const run = (code: string) => runInNewContext(code, {
    String, getSelection: () => ({ toString: () => page.picked ?? '' }), document: { title: page.title ?? 'Lab results', body: { innerText: page.all ?? 'every word on the page' } },
    open: (url: string) => { opened.push(url); tab.location.hash = new URL(url).hash; tab.opener = page.apart ? null : read; return ours; },
    addEventListener: (_: string, f: Heard) => heard.read.add(f), removeEventListener: (_: string, f: Heard) => heard.read.delete(f),
  });
  const land = () => fromPage((name, words) => got.push([name, words]), tab as unknown as Parameters<typeof fromPage>[1]);
  return { run, land, got, opened, log, tab, heard, seen, ours, read };
}
const clicked = (page: Parameters<typeof browser>[0] = {}) => { const b = browser(page); b.run(bookmark(page.site ?? SITE)); b.land(); return b; };

describe('the page somebody is reading, handed over by a bookmark', () => {
  it('gives the words that are picked out, or all of them, under the name of the page', () => {
    assert.deepEqual(clicked({ picked: 'Ferritin 9 ng/mL' }).got, [['Lab results', 'Ferritin 9 ng/mL']]);
    assert.deepEqual(clicked({}).got, [['Lab results', 'every word on the page']]);
    assert.deepEqual(clicked({ picked: ' \n ' }).got, [['Lab results', 'every word on the page']], 'a slip of the mouse is nothing picked');
  });

  it('puts no word of the page in an address: they go from tab to tab, to this site\u2019s and no other', () => {
    const b = clicked({ picked: 'Ferritin 9 ng/mL' });
    assert.deepEqual(b.opened, [`${SITE}/try${PAGE_MARK}`]);
    const words = b.log.filter((m) => JSON.stringify(m.data).includes('Ferritin'));
    assert.deepEqual(words.map((m) => m.to), [SITE]);
    assert.deepEqual(b.log.filter((m) => !words.includes(m)), [{ to: '*', data: 'ready' }], 'what our tab says first tells nothing');
    assert.equal(b.seen.address, '/try');
    assert.deepEqual(b.seen.state, { kept: 1 });
  });

  it('is done after one page: nobody listens on, and the page it came from is let go', () => {
    const b = clicked();
    assert.equal(b.heard.read.size + b.heard.ours.size, 0);
    assert.equal(b.tab.opener, null);
    b.ours.postMessage({ page: 'again', words: 'more' }, SITE);
    assert.equal(b.got.length, 1);
  });

  it('listens to the page that opened it alone, and to nothing that is not words', () => {
    const b = browser({});
    b.run(`open('${SITE}/try${PAGE_MARK}')`);
    b.land();
    const other = { postMessage() {} };
    for (const f of [...b.heard.ours]) f({ source: other, origin: SITE, data: { page: 'x', words: 'from somebody else' } });
    for (const data of [null, 'ready', 7, {}, { words: 5 }, { page: 'x' }, { words: null }]) b.ours.postMessage(data, SITE);
    assert.deepEqual(b.got, []);
    b.ours.postMessage({ page: 'x', words: 'hers' }, SITE);
    assert.deepEqual(b.got, [['x', 'hers']]);
  });

  it('answers our tab only, and only on our site', () => {
    const b = browser({ picked: 'mine' });
    b.run(bookmark(SITE));
    for (const f of [...b.heard.read]) { f({ source: { }, origin: SITE, data: 'ready' }); f({ source: b.ours, origin: 'https://orrerynode.example', data: 'ready' }); }
    assert.deepEqual(b.log, []);
    assert.equal(b.heard.read.size, 1, 'still waiting for the real one');
  });

  it('says so when a site keeps the two tabs apart', () => {
    const b = clicked({ apart: true });
    assert.deepEqual(b.got, [[NO_NAME, null]]);
    assert.equal(b.heard.ours.size, 0);
    assert.match(src('components/useAsk.ts'), /words === null\) throw new Error\('That site keeps its pages from handing anything over\. Copy the part you mean and paste it into the box\.'\)/);
  });

  it('does nothing on a page that was opened any other way', () => {
    for (const hash of ['', '#q=hi', '#pages', '#this-page', '#address-bar']) {
      const b = browser({});
      b.tab.location.hash = hash;
      b.tab.opener = b.read;
      b.land()();
      assert.deepEqual([b.got, b.log, b.heard.ours.size, b.seen.address], [[], [], 0, ''], hash);
    }
  });

  it('keeps a name short and on one line, and does without one', () => {
    for (const [title, name] of [['  Bank\n of\t me \u0000', 'Bank of me'], ['', NO_NAME], [' \n', NO_NAME], [{ toString: 'no' }, NO_NAME], ['a'.repeat(300), 'a'.repeat(80)]] as const) assert.equal(clicked({ title }).got[0][0], name);
  });

  it('is the same as an address, on one line, with nothing a bookmark would lose', () => {
    const at = bookmarkAddress(SITE);
    assert.match(at, /^javascript:[\w%.!~*'()-]+$/);
    const b = browser({ picked: '100% sure # & "quoted"' });
    b.run(decodeURIComponent(at.slice('javascript:'.length)));
    b.land();
    assert.deepEqual(b.got, [['Lab results', '100% sure # & "quoted"']]);
  });

  it('hands nothing on that would take the place of the page it runs on', () => assert.equal(browser({}).run(bookmark(SITE)), undefined));
});

describe('the words of a page beside a question', () => {
  it('wait there like a file, and are asked about by nobody but the visitor', () => {
    const box = src('components/TryBox.tsx'), part = /fromPage\(\(name, words\) => \{([^]*?)\n  \}\)/.exec(box)?.[1] ?? '';
    assert.match(part, /addWords\(name, words\)/);
    assert.doesNotMatch(part, /\b(ask|send|follow)\(/);
    assert.match(box, /file\?\.page \? PAGE_QUESTIONS : file \? FILE_QUESTIONS : QUESTIONS/, 'with questions somebody has about a page');
    assert.ok(PAGE_QUESTIONS.length === 3 && PAGE_QUESTIONS.every((q) => q.length < 40 && !/^How do I get out/.test(q)));
  });

  it('go to the computer that answers without the name of their page, which may be your own address', () => {
    const page = { name: 'Your results (3) - jordan@mail.example - Mail', text: 'Ferritin 9', page: true as const };
    assert.equal(withFile('Is it bad?', page), 'Is it bad?\n\nThe page I am reading:\nFerritin 9');
    assert.equal(withFile('Is it bad?', { name: 'results.pdf', text: 'Ferritin 9' }), 'Is it bad?\n\nresults.pdf:\nFerritin 9', 'a file goes under the name its owner gave it');
    assert.match(src('components/useAsk.ts'), /setFile\(\{ \.\.\.attachWords\(name, words\), \.\.\.\(name === PASTED \? \{\} : \{ page: true as const \}\) \}\)/);
  });

  it('can be read before they go', () => assert.match(src('components/TryBox.tsx'), /\{file\.page && \([^]*?<pre>\{file\.text\}<\/pre>/));

  it('are refused when there are none, or too many to look through', () => {
    assert.deepEqual(attachWords('Lab results', ' Ferritin 9 \n'), { name: 'Lab results', text: 'Ferritin 9' });
    assert.throws(() => attachWords('Lab results', ' \n '), /^Error: Lab results is empty\.$/);
    assert.throws(() => attachWords('Lab results', 'a'.repeat(1_000_001)), /more than a million letters/);
    assert.equal(attachWords('About PDFs', 'A PDF begins with %PDF-1.7').text, 'A PDF begins with %PDF-1.7', 'words about a PDF are not one');
  });

  it('come from a bookmark whose code is on the page, whole', () => {
    const it = src('components/PageBookmark.tsx');
    assert.match(it, /<pre className="num">\{bookmark\(here\)\}<\/pre>/);
    assert.match(it, /setAttribute\('href', bookmarkAddress\(window\.location\.origin\)\)/);
    assert.match(src('app/try/page.tsx'), /this site is never sent them/);
  });
});
