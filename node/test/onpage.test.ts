// One line of HTML on somebody else's website (web/public/private.js) and the question box it puts there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { DAY_CAP } from '../../web/src/lib/passon.ts';
import { BOXES_CAP, OnPages, Programs, PROGRAMS_CAP } from '../../web/src/lib/free.ts';
import { ASK_CHARS, BOX_HEADER, fromHost, hostFrom, MOST_ASKS, ONE_TAG, OPEN_TALL, tellTall } from '../../web/src/lib/onpage.ts';

const web = (p: string) => readFileSync(fileURLToPath(new URL(`../../web/${p}`, import.meta.url)), 'utf8');
const HOME = 'https://orrerynode.com';

/** Just enough of a browser for the script: a page with these words, and what was sent to the frame. */
function page(data: Record<string, string> = {}, { background = 'rgb(255, 255, 255)', head = false } = {}) {
  const sent: { to: string; data: Record<string, unknown> }[] = [], hears: Record<string, ((e: unknown) => void)[]> = {}, placed: string[] = [];
  const main = { innerText: 'Shoes have to be unworn.' }, part = { innerText: 'Only this part.' };
  const body = { innerText: 'Menu Shoes have to be unworn. Imprint', parentElement: null, append: () => void placed.push('at the end') }, spot = { append: () => void placed.push('in #help') };
  const frame: Record<string, any> = { style: {}, parentElement: body, contentWindow: { postMessage: (d: Record<string, unknown>, to: string) => void sent.push({ to, data: d }) } };
  const headTag = {}, script = { src: `${HOME}/private.js`, dataset: { ...data } as Record<string, string>, parentElement: head ? headTag : body, after: () => void placed.push('after the line') };
  const document = {
    currentScript: script, scripts: [script], title: 'Returns', readyState: 'complete', body, head: headTag, activeElement: null as unknown,
    createElement: (t: string) => (t === 'iframe' ? frame : { getContext: () => { let c = ''; return { clearRect() {}, set fillStyle(v: string) { c = v; }, fillRect() {}, getImageData: () => ({ data: [...(c.match(/\d+/g) ?? [0, 0, 0]).slice(0, 3).map(Number), 255] }) }; } }),
    querySelector: (s: string) => (s === 'main' ? main : s === '#part' ? part : s === '#help' ? spot : null),
  };
  const run = () => runInNewContext(web('public/private.js'), { document, URL, addEventListener: (t: string, f: (e: unknown) => void) => void (hears[t] ??= []).push(f), getComputedStyle: () => ({ backgroundColor: background }) });
  run();
  const say = (data: unknown, source: unknown = frame.contentWindow, origin = HOME) => hears.message?.forEach((f) => f({ data, source, origin }));
  return { frame, sent, placed, say, run, main, document, blur: () => hears.blur!.forEach((f) => f({})) };
}

describe('one line of HTML on another website', () => {
  it('puts a frame of orrerynode.com where it stands, and tells it nothing before the frame is there', () => {
    const p = page();
    assert.deepEqual([p.frame.src, p.placed, p.sent], [`${HOME}/embed/box`, ['after the line'], []]);
    assert.deepEqual([p.frame.loading, p.frame.referrerPolicy], ['lazy', 'no-referrer'], 'and which page it is on is not sent');
    p.run();
    assert.equal(p.placed.length, 1, 'one line, one box');
    assert.deepEqual([page({ in: '#help' }).placed, page({}, { head: true }).placed], [['in #help'], ['at the end']]);
  });

  it('hands over the title, the words, the offered questions and the tone, to that frame alone', () => {
    const p = page({ ask: 'Who pays the postage?|Can I return worn shoes?' });
    p.say({ box: 'ready' });
    assert.deepEqual(JSON.parse(JSON.stringify(p.sent)), [{ to: HOME, data: { page: 'Returns', words: 'Shoes have to be unworn.', asks: ['Who pays the postage?', 'Can I return worn shoes?'], tone: 'light' } }]);
    p.say({ box: 'ready' }, {});
    p.say({ box: 'ready' }, p.frame.contentWindow, 'https://elsewhere.example');
    assert.equal(p.sent.length, 1);
    const q = page({ about: '#part' }, { background: 'rgb(12, 12, 14)' });
    q.say({ box: 'ready' });
    assert.deepEqual([q.sent[0]!.data.words, q.sent[0]!.data.tone], ['Only this part.', 'dark']);
    const r = page({ tone: 'light' }, { background: 'rgb(12, 12, 14)' });
    r.say({ box: 'ready' });
    assert.equal(r.sent[0]!.data.tone, 'light');
  });

  it('hands over the words again when the page has changed by the time somebody goes to the box', () => {
    const p = page();
    p.say({ box: 'ready' });
    p.blur();
    p.document.activeElement = p.frame;
    p.blur();
    assert.equal(p.sent.length, 1, 'nothing changed');
    p.main.innerText = 'Another page.';
    p.blur();
    assert.equal(p.sent.at(-1)!.data.words, 'Another page.');
  });

  it('takes a height from the frame and nothing else', () => {
    const p = page();
    for (const [tall, is] of [[180, '180px'], [9_000, '640px'], [1, '96px']] as const) { p.say({ tall }); assert.equal(p.frame.style.height, is); }
    p.say({ tall: 300 }, {});
    p.say({ tall: 'expression(1)', q: 'x' });
    assert.equal(p.frame.style.height, '96px');
    const script = web('public/private.js');
    assert.ok(!/fetch\(|XMLHttp|sendBeacon|localStorage|cookie|innerHTML/.test(script), 'it asks nobody anything and keeps nothing');
    assert.ok(ONE_TAG.includes('src="https://orrerynode.com/private.js"') && script.includes(ONE_TAG));
  });
});

describe('the box in that frame', () => {
  it('listens to the page it stands on, and to nobody else', () => {
    const parent = { said: [] as unknown[], postMessage(m: unknown, to: string) { this.said.push([m, to]); } }, on: ((e: { source: unknown; origin: string; data: unknown }) => void)[] = [], got: unknown[] = [];
    const frame = { parent, addEventListener: (_: 'message', f: (typeof on)[number]) => void on.push(f), removeEventListener: () => void on.pop() };
    const stop = fromHost((h) => void got.push(h), frame)!;
    assert.deepEqual(parent.said, [[{ box: 'ready' }, '*']]);
    const data = { page: 'Returns', words: 'w', asks: [], tone: 'light' };
    on[0]!({ source: {}, origin: 'https://a.example', data });
    on[0]!({ source: parent, origin: 'https://a.example', data: { hello: 1 } });
    assert.deepEqual(got, []);
    on[0]!({ source: parent, origin: 'https://a.example', data });
    assert.deepEqual(got, [{ page: 'Returns', words: 'w', asks: [], tone: 'light', at: 'a.example' }]);
    stop();
    assert.equal(on.length, 0);
    const alone = { addEventListener: () => assert.fail(), removeEventListener() {} } as unknown as Parameters<typeof fromHost>[1] & { parent: unknown };
    alone.parent = alone as never;
    assert.equal(fromHost(() => undefined, alone), null);
  });

  it('shows of what it was handed only what fits, without characters nobody sees', () => {
    const h = hostFrom({ page: ` A\u0007 \u202epage ${'x'.repeat(99)}`, words: 'w', asks: ['a', 'a', '', 7, 'b', 'c', 'd', 'e'.repeat(300)], tone: 'neon' }, 'null')!;
    assert.deepEqual([h.page.length <= 80 && h.page.startsWith('A page x'), h.asks, h.tone, h.at], [true, ['a', 'b', 'c'], 'dark', '']);
    assert.equal(hostFrom({ words: 'w', asks: ['e'.repeat(300)] }, HOME)!.asks[0]!.length, ASK_CHARS);
    assert.deepEqual([hostFrom({ words: 'w' }, HOME)!.page, MOST_ASKS, hostFrom(null, HOME), hostFrom('w', HOME)], ['That page', 3, null, null]);
  });

  it('has one height once somebody has asked, so that page can\u2019t tell a long answer from a short one', () => {
    const said: unknown[] = [];
    tellTall(163.2, { parent: { postMessage: (m: unknown) => void said.push(m) } });
    assert.deepEqual(said, [{ tall: 164 }]);
    const box = web('src/components/PageBox.tsx');
    assert.match(box, /if \(open\) return tellTall\(OPEN_TALL\);/);
    assert.equal(box.match(/tellTall\(/g)!.length, 2, 'that one, and the one before anybody asked');
    assert.ok(!/postMessage|localStorage|dangerouslySet/.test(box) && OPEN_TALL <= 640);
    assert.match(box, /host\.at !== window\.location\.host \? <>\{host\.at\} can&apos;t read this\.<\/>/, 'which is said where it is true');
  });

  it('is the only page of the site that may stand in a frame elsewhere', async () => {
    const { default: config } = await import('../../web/next.config.ts'), rules = await config.headers!(), kept = rules.find((r) => r.headers.some((h) => h.key === 'Content-Security-Policy'))!;
    assert.deepEqual(kept.headers, [{ key: 'Content-Security-Policy', value: "frame-ancestors 'self'" }]);
    const re = new RegExp(`^${kept.source}$`);
    assert.deepEqual(['/', '/key', '/try', '/embed', '/embed/box/x', '/embed/box'].map((p) => re.test(p)), [true, true, true, true, true, false]);
  });
});

describe('what the site pays for answers on other websites', () => {
  it('is a part of what it pays for programs, so its own page always has the rest of the day', () => {
    assert.ok(BOXES_CAP < PROGRAMS_CAP && PROGRAMS_CAP < DAY_CAP);
    let day = 0n;
    const all = { spent: () => day, cap: DAY_CAP, over: 'the day', paid: (c: bigint) => { day += c; } }, now = () => Date.UTC(2026, 11, 30, 12), boxes = new OnPages(now), programs = new Programs(now), purse = boxes.purse(programs.purse(all));
    while (purse.spent() < purse.cap) purse.paid(1_000n);
    assert.deepEqual([day, boxes.spent(), programs.spent()], [BOXES_CAP, BOXES_CAP, BOXES_CAP]);
    assert.match(purse.over, /^orrerynode\.com has paid for as many answers on other websites as it does in a day\..* orrerynode\.com\/try\.$/);
    assert.ok(programs.purse(all).spent() < DAY_CAP, 'and programs go on');
    const full = new Programs(now);
    full.purse(all).paid(PROGRAMS_CAP);
    assert.match(new OnPages(now).purse(full.purse(all)).over, /on other websites/, 'whoever reads it is on a page that has never heard of programs');
  });

  it('is counted by a header the box sends', () => {
    assert.match(web('src/components/useAsk.ts'), /onPage \? \{ \.\.\.init, headers: \{ \.\.\.init\.headers, \[BOX_HEADER\]: '1' \} \} : init/);
    assert.match(web('src/components/PageBox.tsx'), /useAsk\(null, null, null, true\)/);
    assert.match(web('src/app/api/try/route.ts'), /all = req\.headers\.has\(BOX_HEADER\) \? onPages\.purse\(programs\.purse\(everybody\)\) : page\(req\) \? everybody : programs\.purse\(everybody\)/);
    assert.equal(BOX_HEADER, 'x-orrery-box');
  });
});
