// orrerynode.com/label: what six AI apps say on their App Store labels, and what ours would have to say.
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { LABELS, onWhose, OURS, READ, USES, whoHas, type Kind } from '../../web/src/lib/applabels.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
const of = (app: string) => LABELS.find((l) => l.app === app)!;

describe('the labels of six AI apps', () => {
  it('are as long as they were in the App Store that day, each with its page and version', () => {
    assert.deepEqual(LABELS.map((l) => [l.app, l.lines.length]), [['Gemini', 13], ['ChatGPT', 8], ['Claude', 8], ['Grok', 8], ['Perplexity', 5], ['Venice', 1]]);
    for (const l of LABELS) { assert.match(l.url, /^https:\/\/apps\.apple\.com\/us\/app\/[a-z-]+\/id\d+$/); assert.match(l.version, /^[\d.]+$/); }
    assert.match(READ, /2027$/);
  });
  it('have no line twice, and say of each what it is and what for', () => {
    for (const { app, lines } of LABELS) {
      assert.equal(new Set(lines.map((l) => l.kind)).size, lines.length, app);
      for (const l of lines) { assert.ok(l.what.length && l.for.length, `${app} ${l.kind}`); assert.ok(l.for.every((u) => u in USES)); }
    }
  });
  it('name third-party advertising on one of the six only, as the page says', () => {
    assert.deepEqual(LABELS.flatMap((l) => l.lines.filter((x) => x.for.includes('ads')).map((x) => `${l.app}: ${x.kind}`)), ['ChatGPT: Usage Data']);
    assert.match(src('app/label/page.tsx'), /ChatGPT&apos;s is the only one of the six that names third-party advertising, for usage data/);
    assert.deepEqual(LABELS.filter((l) => l.track).map((l) => l.app), ['Grok']);
    assert.equal(of('Grok').track!.length, 4);
  });
});

describe('a line that is pressed', () => {
  it('says whose label has it, or who has it not where most do', () => {
    assert.equal(onWhose('Health & Fitness'), 'on 2 of the 6 labels: Gemini and ChatGPT');
    assert.equal(onWhose('Usage Data'), 'on 5 of the 6 labels, all but Venice');
    assert.equal(onWhose('Contact Info'), 'on 4 of the 6 labels, all but Perplexity and Venice');
    assert.equal(onWhose('Identifiers'), 'on all 6 labels');
    assert.equal(onWhose('Browsing History'), 'on 1 of the 6 labels: Gemini');
  });
  it('says what it may be used for in plain words', () => {
    assert.deepEqual(whoHas('Search History').map((h) => h.app), ['Gemini', 'ChatGPT']);
    assert.match(whoHas('Usage Data')[1].uses, /^third-party advertising, its maker\u2019s own advertising or marketing, analytics, personalizing the app and making the app work$/);
    assert.equal(whoHas('Identifiers').at(-1)!.what, 'User ID');
  });
});

describe('what ours would say', () => {
  it('has an answer for every line on any of them, and doesn\u2019t say "nothing" where there is something', () => {
    for (const l of LABELS) for (const { kind } of l.lines) assert.ok(OURS[kind].length > 7, kind);
    for (const kind of ['Location', 'Identifiers', 'Usage Data'] as Kind[]) { assert.doesNotMatch(OURS[kind], /^Nothing/); assert.match(OURS[kind], /14 days/); }
    assert.match(OURS['User Content'], /The computer that answers reads it/);
    assert.match(OURS.Purchases, /for anybody to see/);
  });
  it('is true of this site: it sets no cookie, asks for no place and sends no report of a crash', () => {
    for (const f of ['components/AppLabels.tsx', 'components/useAsk.ts', 'components/TryBox.tsx', 'components/AskBar.tsx', 'app/layout.tsx', 'app/api/try/route.ts']) assert.doesNotMatch(src(f), /document\.cookie|geolocation|sendBeacon|Set-Cookie|cookies\(\)/i, f);
  });
  it('stands on a page that says the makers fill in their own labels and nobody checks them', () => {
    assert.match(src('app/label/page.tsx'), /Each company fills in its own\.<\/span> Apple doesn&apos;t check it/);
    assert.match(src('app/at-work/page.tsx'), /href="\/label"/);
  });
});
