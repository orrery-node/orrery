// A question in the page's address, after #q=: what a browser's search shortcut makes of it is read back as it was typed,
// one from the address bar is asked at once, one from a link waits, and it does not stay in the address.
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fromAddress, LONGEST, MARK, questionIn, SHORTCUT, SHORTCUT_FOUR } from '../../web/src/lib/addressbar.ts';
import { PAGES } from '../../web/src/lib/pages.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');

/** What Chrome puts in place of %s behind a #: a path's escaping, which leaves & and + alone. */
const chrome = (typed: string) => MARK + [...new TextEncoder().encode(typed)].map((b) => (b > 126 || b < 33 || '"#%<>?[\\]^`{|}'.includes(String.fromCharCode(b)) ? `%${b.toString(16).toUpperCase().padStart(2, '0')}` : String.fromCharCode(b))).join('');

function page(hash: string, more: { referrer?: string; framed?: boolean; visible?: boolean; state?: unknown; how?: string } = {}) {
  const said: [string, boolean][] = [], seen = { address: `/try?model=x${hash}`, state: null as unknown, reloads: 0 }, on: Record<string, Set<() => void>> = { hashchange: new Set(), visibilitychange: new Set() }, self = {};
  const at = { hash, pathname: '/try', search: '?model=x', reload: () => { seen.reloads += 1; } };
  const doc = { referrer: more.referrer ?? '', visibilityState: more.visible === false ? 'hidden' : 'visible', addEventListener: (t: string, f: () => void) => on[t].add(f), removeEventListener: (t: string, f: () => void) => on[t].delete(f) };
  const p = { location: at, history: { state: more.state ?? { kept: 1 }, replaceState: (s: unknown, _: string, to: string) => { seen.state = s; seen.address = to; at.hash = ''; } }, document: doc, performance: { getEntriesByType: () => [{ type: more.how ?? 'navigate' }] }, self, top: more.framed ? {} : self, addEventListener: (t: string, f: () => void) => on[t].add(f), removeEventListener: (t: string, f: () => void) => on[t].delete(f) };
  const stop = fromAddress((q, typed) => said.push([q, typed]), p as unknown as Parameters<typeof fromAddress>[1]);
  return { said, seen, at, doc, stop, fire: (t: string) => [...on[t]].forEach((f) => f()), left: () => on.hashchange.size + on.visibilitychange.size };
}

describe('a question in the address', () => {
  it('is read back the way it was typed', () => {
    for (const q of ['Do I tell her?', 'Is C++ worth learning at 40?', 'Q&A with my boss = bad idea?', '100% sure, or #2?', 'A+B', 'Να το πω στο αφεντικό μου;', 'so/what', 'one', 'C++']) {
      if (q !== 'A+B') assert.equal(questionIn(chrome(q)), q);
      assert.equal(questionIn(MARK + encodeURIComponent(q)), q);
    }
  });

  it('takes a + between words for a space in a link written by hand', () => {
    assert.equal(questionIn('#q=should+I+quit?'), 'should I quit?');
    assert.equal(questionIn('#q=C%2B%2B+or+Rust'), 'C++ or Rust');
  });

  it('is nothing when there is none', () => {
    for (const h of ['', '#', '#terminal', '#q', '#q=', '#q=%20%20', '#q=%E0%A4%A', '#holders', '#Q=hi']) assert.equal(questionIn(h), null, h);
  });
});

describe('a page opened with a question', () => {
  it('asks what was typed in the address bar at once, and takes it out of the address', () => {
    const p = page('#q=Do%20I%20tell%20her%3F');
    assert.deepEqual(p.said, [['Do I tell her?', true]]);
    assert.equal(p.seen.address, '/try?model=x');
    assert.deepEqual(p.seen.state, { kept: 1 }, 'what the page itself keeps there stays');
  });

  it('only fills in what came with a link, in a frame, or is longer than a question', () => {
    assert.deepEqual(page('#q=hi', { referrer: 'https://t.co/' }).said, [['hi', false]]);
    assert.deepEqual(page('#q=hi', { framed: true }).said, [['hi', false]]);
    assert.deepEqual(page(`#q=${'a'.repeat(LONGEST + 1)}`).said, [['a'.repeat(LONGEST), false]]);
    assert.deepEqual(page(`#q=${'a'.repeat(LONGEST)}`).said, [['a'.repeat(LONGEST), true]]);
  });

  it('waits until somebody looks at it, and asks once', () => {
    const p = page('#q=hi', { visible: false });
    assert.deepEqual(p.said, []);
    p.fire('visibilitychange');
    assert.deepEqual(p.said, []);
    p.doc.visibilityState = 'visible';
    p.fire('visibilitychange');
    p.fire('visibilitychange');
    assert.deepEqual(p.said, [['hi', true]]);
  });

  it('starts over when the next one is typed while it is open, and for no other change of the address', () => {
    const p = page('');
    p.at.hash = '#terminal';
    p.fire('hashchange');
    assert.equal(p.seen.reloads, 0);
    p.at.hash = '#q=and%20now%3F';
    p.fire('hashchange');
    assert.equal(p.seen.reloads, 1);
    // Browsers name the page itself as where a reload came from.
    assert.deepEqual(page('#q=and%20now%3F', { referrer: 'https://orrerynode.com/try', how: 'reload' }).said, [['and now?', true]]);
    assert.deepEqual(page('#q=hi', { how: 'reload', framed: true }).said, [['hi', false]]);
    p.stop();
    assert.equal(p.left(), 0);
    const hidden = page('#q=hi', { visible: false });
    hidden.stop();
    assert.equal(hidden.left(), 0);
  });

  it('leaves an address without a question as it is', () => {
    const p = page('#terminal');
    assert.deepEqual([p.said, p.seen.address], [[], '/try?model=x#terminal']);
  });
});

describe('the shortcut', () => {
  it('is an address of a page here, with the place for the words behind the #', () => {
    for (const s of [SHORTCUT, SHORTCUT_FOUR]) {
      const u = new URL(s);
      assert.ok(PAGES.some((x) => x.path === u.pathname), s);
      assert.equal(u.hash, '#q=%s');
      assert.equal(u.search, '', 'nothing of it is sent to the site');
    }
  });

  it('is read by the box on each of those pages', () => {
    for (const f of ['components/TryBox.tsx', 'components/AskSeveral.tsx']) assert.match(src(f), /fromAddress\(\(q, typed\) => \{\s+setOwn\(q\);\s+if \(typed\) (void )?(ask|press)\(q\);\s+\}\)/, f);
    assert.match(src('app/try/page.tsx'), /<TryBox \/>/);
    assert.match(src('app/models/page.tsx'), /<AskSeveral /);
  });

  it('is told together with what the browser itself keeps', () => {
    const page = src('app/try/page.tsx');
    assert.match(page, /Chrome does keep it in your history, and may show it to your search engine for suggestions while you type/);
    assert.match(page, /For a question nobody should come across, open this page and type it in the box\./);
  });
});
