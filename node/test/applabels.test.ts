// orrerynode.com/label: what eight AI apps say on their App Store labels, and what ours would have to say.
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { LABELS, onWhose, OURS, READ, USES, whoHas, type Kind } from '../../web/src/lib/applabels.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
const of = (app: string) => LABELS.find((l) => l.app === app)!;

describe('the labels of eight AI apps', () => {
  it('are as long as they were in the App Store that day, each with its page and version', () => {
    assert.deepEqual(LABELS.map((l) => [l.app, l.lines.length]), [['Meta AI', 15], ['Gemini', 13], ['ChatGPT', 8], ['Claude', 8], ['Grok', 8], ['DeepSeek', 7], ['Copilot', 6], ['Venice', 1]]);
    for (const l of LABELS) { assert.match(l.url, /^https:\/\/apps\.apple\.com\/us\/app\/[a-z-]+\/id\d+$/); assert.match(l.version, /^[\d.]+$/); }
    assert.match(READ, /2027$/);
  });
  it('have no line twice, and say of each what it is and what for', () => {
    for (const { app, lines } of LABELS) {
      assert.equal(new Set(lines.map((l) => l.kind)).size, lines.length, app);
      for (const l of lines) { assert.ok(l.what.length && l.for.length, `${app} ${l.kind}`); assert.ok(l.for.every((u) => u in USES)); }
    }
  });
  it('name third-party advertising on three of the eight, as the page says', () => {
    const ads = (l: typeof LABELS[number]) => l.lines.filter((x) => x.for.includes('ads')).map((x) => x.kind);
    assert.deepEqual(LABELS.filter((l) => ads(l).length).map((l) => l.app), ['Meta AI', 'ChatGPT', 'Copilot']);
    for (const app of ['ChatGPT', 'Copilot']) assert.deepEqual(ads(of(app)), ['Usage Data']);
    assert.equal(ads(of('Meta AI')).length, 12); for (const kind of ['User Content', 'Search History', 'Financial Info'] as Kind[]) assert.ok(ads(of('Meta AI')).includes(kind));
    assert.match(src('app/label/page.tsx'), /Three of the eight name third-party advertising: ChatGPT&apos;s and Copilot&apos;s for usage data, and Meta AI&apos;s for 12 of its 15 lines/);
    assert.deepEqual(LABELS.filter((l) => l.track).map((l) => l.app), ['Grok', 'Copilot']);
    assert.deepEqual(of('Copilot').track, ['Identifiers']);
    assert.equal(of('Grok').track!.length, 4);
  });
});

describe('a line that is pressed', () => {
  it('says whose label has it, or who has it not where most do', () => {
    assert.equal(onWhose('Health & Fitness'), 'on 3 of the 8 labels: Meta AI, Gemini and ChatGPT');
    assert.equal(onWhose('Usage Data'), 'on 7 of the 8 labels, all but Venice');
    assert.equal(onWhose('Location'), 'on 6 of the 8 labels, all but Copilot and Venice');
    assert.equal(onWhose('Identifiers'), 'on all 8 labels');
    assert.equal(onWhose('Browsing History'), 'on 2 of the 8 labels: Meta AI and Gemini');
    assert.equal(onWhose('Surroundings'), 'on 1 of the 8 labels: Meta AI');
  });
  it('says what it may be used for in plain words', () => {
    assert.deepEqual(whoHas('Search History').map((h) => h.app), ['Meta AI', 'Gemini', 'ChatGPT', 'DeepSeek']);
    assert.match(whoHas('Usage Data')[2].uses, /^third-party advertising, its maker\u2019s own advertising or marketing, analytics, personalizing the app and making the app work$/);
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
