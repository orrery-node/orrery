import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { inSeconds, newcomersToAsk, small, pickOutside, PRESS_CAP_UNITS, PRESS_OUT, pressHeaders, turnsOf, unfiltered, waitsOf } from '../../web/src/lib/newcomers.ts';
import { eachLine, wordsIn } from '../../web/src/lib/live.ts';
import { attachWords, questionsFor } from '../../web/src/lib/attach.ts';
import { FILE_QUESTIONS, MAIL_QUESTIONS, QUESTIONS } from '../../web/src/lib/questions.ts';

// One press on /try asks a node other people run, and the page shows the answer as it happens.
const now = Date.UTC(2026, 11, 22, 9, 0, 0);
const node = (address: string, daysAgo: number, models: { id: string; price: { input: number; output: number }; kind?: string; holdersOnly?: boolean }[], more: Record<string, unknown> = {}) =>
  ({ address, account: { registeredAt: BigInt(Math.floor(now / 1000 - daysAgo * 86_400)) }, manifest: { name: `${address} name`, models }, ...more });
const chat = { id: 'small', price: { input: 100_000, output: 400_000 } };
const muse = { id: 'muse', price: { input: 600_000, output: 2_000_000 } };
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');

describe('one press on /try', () => {
  it('goes to a node outside the team, however long ago it listed, with the cheapest chat model it has', () => {
    const nodes = [node('Team', 60, [chat]), node('Early', 18, [muse, { id: 'draw', price: { input: 1, output: 1 }, kind: 'image' }, { id: 'held', price: { input: 1, output: 1 }, holdersOnly: true }])];
    assert.deepEqual(pickOutside(nodes, [], now, ['Team']), { address: 'Early', name: 'Early name', model: 'muse' });
    assert.deepEqual(pickOutside([node('Two', 2, [muse, chat])], [], now, ['Team'])?.model, 'small');
  });

  it('goes to no small model, which whoever wants one picks by name', () => {
    const tiny = { ...chat, id: 'qwen2.5-0.5b-instruct' }, three = { ...chat, id: 'llama3.2-3b' }, eight = { ...muse, id: 'llama3.1-8b' };
    assert.equal(pickOutside([node('A', 1, [tiny]), node('B', 2, [three])], [], now, []), null, 'the rest of the network answers');
    assert.deepEqual(pickOutside([node('A', 1, [tiny]), node('B', 2, [three, eight])], [], now, []), { address: 'B', name: 'B name', model: 'llama3.1-8b' });
    assert.deepEqual(['qwen2.5-0.5b-instruct', 'llama3.2-3b', 'gemma-3-4b-it', 'gemma-4-e4b', 'smollm2-135m', 'qwen/qwen3-1.7b'].filter((m) => !small(m)), []);
    assert.deepEqual(['llama3.1-8b', 'qwen3.6-35b-a3b', 'qwen3-14b', 'mistral-7b', 'n3uronik-muse', 'glm-5.3-flash', 'gpt-oss-120b', 'minimax-m4', 'deepseek-v4.1-flash', 'mimo-v2.6-flash'].filter(small), []);
  });

  it('goes to a model as its makers left it, and to one without its refusals when somebody picks that', () => {
    const plain = { ...muse, id: 'qwen3.8-27b' }, bare = { ...chat, id: 'qwen3.8-27b-abliterated' };
    assert.deepEqual(pickOutside([node('A', 1, [bare, plain])], [], now, []), { address: 'A', name: 'A name', model: 'qwen3.8-27b' }, 'the cheaper one is passed over');
    assert.equal(pickOutside([node('A', 1, [bare])], [], now, []), null, 'the rest of the network answers');
    // This site\u2019s own question goes to the plain one too, and a node that has no other still gets it.
    const own = (models: typeof plain[]) => newcomersToAsk([node('A', 1, models)], [], now, now - 60_000).map((n) => n.model);
    assert.deepEqual([own([bare, plain]), own([bare])], [['qwen3.8-27b'], ['qwen3.8-27b-abliterated']]);
    assert.deepEqual(['Qwen3-8B-Uncensored', 'llama-3.3-70b-instruct-abliterated', 'gemma-4-27b-heretic', 'mistral-7b-unfiltered'].filter((m) => !unfiltered(m)), []);
    assert.deepEqual(['llama3.1-8b', 'qwen3.8-27b', 'gpt-oss-120b', 'glm-5.4', 'kimi-k3.1-pro', 'minimax-m4', 'hermes-4-70b', 'mimo-v2.6-flash'].filter(unfiltered), []);
    assert.match(src('lib/passon.ts'), /model === null \? !unfiltered\(x\.id\) : x\.id === model/, 'nor does a photo or a file nobody named a model for');
  });

  it('takes turns: the node asked least first, then the newest', () => {
    const nodes = [node('A', 9, [chat]), node('B', 3, [chat]), node('C', 1, [chat])];
    assert.equal(pickOutside(nodes, [], now, [])?.address, 'C');
    assert.equal(pickOutside(nodes, [{ provider: 'C' }], now, [])?.address, 'B');
    assert.equal(pickOutside(nodes, [{ provider: 'C' }, { provider: 'B' }], now, [])?.address, 'A');
  });

  it('gives more turns to a node that begins to answer sooner, and leaves nobody out', () => {
    const nodes = [node('Quick', 9, [chat]), node('Slow', 3, [chat]), node('Slower', 1, [chat])], ms: Record<string, number> = { Quick: 1_400, Slow: 10_700, Slower: 45_000 };
    const trips: { provider: string; ttftMs: number }[] = [], got: Record<string, number> = { Quick: 0, Slow: 0, Slower: 0 };
    for (let i = 0; i < 100; i++) {
      const p = pickOutside(nodes, trips, now, [])!.address;
      got[p] += 1;
      trips.push({ provider: p, ttftMs: ms[p] });
    }
    // The first three questions meet the three of them; after that 1.4 s, 10.7 s and the longest wait that counts, 20 s.
    assert.deepEqual(trips.slice(0, 3).map((t) => t.provider), ['Slower', 'Slow', 'Quick']);
    assert.deepEqual(got, { Quick: 83, Slow: 11, Slower: 6 });
  });

  it('sends nobody first to a node whose model took long only to wake, after a restart when no one was asked yet', () => {
    const nodes = [node('Sleepy', 1, [chat]), node('Quick', 9, [chat])], woke = { provider: 'Sleepy', model: 'small', ttftMs: 6_949, woke: true };
    assert.equal(pickOutside(nodes, [], now, [])?.address, 'Sleepy', 'with nothing known the newest goes first');
    const trips: { provider: string; model: string; ttftMs: number; woke?: boolean }[] = [woke], got: string[] = [];
    for (let i = 0; i < 9; i++) {
      const p = pickOutside(nodes, trips, now, [])!.address;
      got.push(p);
      trips.push({ provider: p, model: 'small', ttftMs: p === 'Quick' ? 600 : 900 });
    }
    assert.deepEqual(got.slice(0, 8), [...Array(7).fill('Quick'), 'Sleepy'], 'seven quick answers, and it has its turn');
    // Awake, it began in 0.9 s: it is a quick one from then on, whatever the waking took.
    assert.equal(got[8], 'Sleepy');
    assert.equal(turnsOf([{ ...woke, ttftMs: 300 }])('Sleepy'), 1_000);
  });

  it('asks a node for another of its models while the cheapest keeps people waiting for the first word', () => {
    const nodes = [node('A', 1, [muse, chat])], took = (model: string, ...ms: number[]) => ms.map((ttftMs) => ({ provider: 'A', model, ttftMs }));
    const asks = (trips: { provider: string; model: string; ttftMs: number }[]) => pickOutside(nodes, trips, now, [])?.model;
    assert.equal(asks(took('small', 900)), 'small');
    assert.equal(asks(took('small', 16_400)), 'muse');
    assert.equal(asks(took('small', 900, 1_100, 16_400)), 'small', 'one long wait among short ones is not how it usually is');
    assert.equal(asks([...took('small', 16_400), ...took('muse', 9_000)]), 'small', 'when both take long, the cheaper one');
    assert.equal(asks([{ provider: 'B', model: 'small', ttftMs: 16_400 }]), 'small', 'how long it takes somewhere else says nothing');
    assert.equal(pickOutside([node('A', 1, [chat])], took('small', 16_400), now, [])?.model, 'small', 'the only one it has');
  });

  it('goes by how long a node usually takes, so one long prompt does not cost it its turns', () => {
    const turn = turnsOf([...[1_500, 1_400, 30_000, 1_600, 1_500].map((ttftMs) => ({ provider: 'A', ttftMs })), { provider: 'B', ttftMs: 0 }, { provider: 'B' }]);
    assert.equal(turn('A'), 5 * 1_500);
    assert.equal(turn('B'), 2 * 1_000, 'one whose time was never taken counts as quick');
    assert.equal(turn('C'), 0, 'and one not asked yet goes first');
    // The middle of the last nine: a node that has moved to a better computer is a quick one again after five answers.
    const moved = (n: number) => turnsOf([...Array(20).fill(12_000), ...Array(n).fill(1_000)].map((ttftMs) => ({ provider: 'A', ttftMs })))('A') / (20 + n);
    assert.deepEqual([moved(4), moved(5)], [12_000, 1_000]);
  });

  it('says beside each model how long it usually takes to begin, and nothing where that is not known', () => {
    const one = (model: string, ttftMs: number, more = {}) => ({ provider: 'A', model, ttftMs, ...more });
    const trips = [one('small', 1_400), one('small', 9_000), one('small', 1_100), one('big', 14_305), one('big', 16_978), one('put-away', 5_121, { woke: true }), one('unread', 0)];
    assert.deepEqual(waitsOf(trips, ['small', 'big', 'put-away', 'unread', 'never']), { small: 1_400, big: 14_305 });
    // Only the last nine count, so a model that got a better computer is a quick one again after five answers.
    assert.deepEqual(waitsOf([...Array(20).fill(one('small', 12_000)), ...Array(5).fill(one('small', 800))], ['small']), { small: 800 });
    assert.deepEqual([40, 800, 1_449, 9_949, 9_950, 14_305].map(inSeconds), ['0.1 s', '0.8 s', '1.4 s', '9.9 s', '10 s', '14 s']);
    assert.match(src('app/api/try/route.ts'), /waits: waitsOf\(d\.router\.trips, \[\.\.\.DEMO_MODELS, \.\.\.newModels\]\)/);
    assert.match(src('components/TryBox.tsx'), /m && waits\[m\] \? <>\{' '\}<small>\{inSeconds\(waits\[m\]\)\}<\/small><\/>/);
  });

  it('leaves out a node that is off, cooling down, priced past the press, or has only the team\u2019s', () => {
    const steep = { id: 'steep', price: { input: 0, output: Math.ceil((PRESS_CAP_UNITS * 1_000_000) / PRESS_OUT) + 1 } };
    assert.equal(pickOutside([node('Dark', 2, [chat], { unansweredAt: now })], [], now, []), null);
    assert.equal(pickOutside([node('Idle', 2, [chat], { upstream: 'down' })], [], now, []), null);
    assert.equal(pickOutside([node('Cool', 2, [chat])], [], now, [], () => now + 5_000), null);
    assert.equal(pickOutside([node('Steep', 2, [steep])], [], now, []), null);
    assert.equal(pickOutside([node('Team', 2, [chat])], [], now, ['Team']), null);
    assert.equal(pickOutside([{ ...node('Unread', 2, []), manifest: null }], [], now, []), null);
  });

  it('is kept to that node, with no wait and within the cap', () => {
    assert.deepEqual(pressHeaders('Early'), { 'x-orrery-provider': 'Early', 'x-orrery-patience': '0', 'x-orrery-max-cost': '0.005' });
  });

  it('is what the page\u2019s questions do, and names no model unless the visitor picked one', () => {
    const box = src('components/TryBox.tsx');
    assert.match(box, /<button type="button" onClick=\{\(\) => press\(q\)\}/);
    assert.match(box, /if \(!fit\(q\)\.length\) return ask\(q\);/, 'one press, unless a note has to do with it');
    assert.match(box, /void send\(withNotes\(q, about\), model\);/);
    assert.match(src('components/useAsk.ts'), /await askSealed\(q\.trim\(\), model, /);
    assert.match(src('lib/asksealed.ts'), /post\(\{ to: model \}\)/);
    const route = src('app/api/try/route.ts');
    assert.match(route, /if \(body\?\.live === true\) return live\(d, prompt, typeof body\.model === 'string' \? wanted : null\);/);
    assert.match(route, /pickOutside\(offered\(d\), d\.router\.trips, Date\.now\(\), TEAM_NODES, notThereYet\(d, null\)\)/);
    assert.ok(route.indexOf('const refused = allow(ip);') < route.indexOf('if (body?.live === true)'), 'the limit per address holds for a press too');
  });
});

describe('the bar on the first screen', () => {
  const bar = src('components/AskBar.tsx');

  it('is in the hero, and asks the network the same way /try does', () => {
    const home = src('app/page.tsx');
    assert.match(home.slice(home.indexOf('className="hero'), home.indexOf('className="facts')), /<AskBar \/>/);
    assert.match(bar, /= useAsk\(\);/);
  });

  it('asks the question it shows when nothing is typed, so one press is enough', () => {
    assert.match(bar, /else void first\(q \|\| FIRST\);/);
    assert.match(bar, /const first = async \(q: string\) => \{ \(await ask\(q\)\) \|\| setOwn\(\(now\) => now \|\| q\); \};/, 'and one that nobody answered is in the field again');
    assert.match(bar, /placeholder=\{talking \? 'Ask a follow-up' : file \? aboutIt : FIRST\}/);
    assert.match(bar, /<button type="submit" className="pill" disabled=\{off \|\| busy \|\| \(talking && !own\.trim\(\)\)\}>/);
    assert.match(bar, /const \[FIRST, \.\.\.MORE\] = QUESTIONS;/);
    assert.match(bar, /\[ABOUT_US, \.\.\.MORE\]\.map\(\(q\) => <button key=\{q\} type="button" disabled=\{off \|\| busy\} onClick=\{\(\) => void first\(q\)\}>/, 'and so are the others beside it');
    assert.match(src('components/TryBox.tsx'), /\{questionsFor\(file, mail\)\.map\(/, 'the same ones as on /try');
    assert.deepEqual([questionsFor(), questionsFor(null, true), questionsFor(attachWords('a.txt', 'Some words.')), questionsFor(attachWords('a.txt', 'Some words.'), true)], [QUESTIONS, QUESTIONS, FILE_QUESTIONS, MAIL_QUESTIONS]);
  });

  it('asks a question that got no answer again with one press, of any model when the one picked was busy, and not one the site said no to', () => {
    const hook = src('components/useAsk.ts'), box = src('components/TryBox.tsx');
    assert.match(hook, /if \(!from && !again && !wallet && !\(e instanceof Said && e\.status < 500\)\) setMissed\(\{ q: q\.trim\(\), model \}\);/);
    assert.equal(hook.match(/setMissed\(null\);/g)?.length, 5, 'gone with the next question, when a file is added, when a job is put beside one, when the answer is closed, and when a saved talk is opened');
    assert.match(box, /onClick=\{\(\) => \{ setModel\(null\); void send\(onceMore\(missed\.q, notes, turned\), null\); \}\}>\{missed\.model \? 'Ask any other model' : 'Ask again'\}</);
  });

  it('never puts what was typed in an address', () => {
    assert.match(bar, /e\.preventDefault\(\);/);
    assert.match(bar, /action="\/try"/);
    assert.doesNotMatch(bar.slice(bar.indexOf('<input'), bar.indexOf('/>', bar.indexOf('<input'))), /\bname=/, 'a form sent before the script has loaded carries no question');
    assert.doesNotMatch(bar, /[?&]q=/);
  });
});

describe('the answer as it comes in', () => {
  const bytes = (parts: Uint8Array[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(p); c.close(); } });
  const lines = async (parts: Uint8Array[]) => { const out: string[] = []; await eachLine(bytes(parts), (l) => out.push(l)); return out; };

  it('is put together from however the network cut it, a letter in two pieces included', async () => {
    const all = new TextEncoder().encode('{"d":"na\u00efve"}\r\n\n{"d":"\ud55c"}\n{"last":1}');
    for (const size of [1, 2, 3, 7, 1000]) {
      const parts: Uint8Array[] = [];
      for (let i = 0; i < all.length; i += size) parts.push(all.slice(i, i + size));
      assert.deepEqual(await lines(parts), ['{"d":"na\u00efve"}', '{"d":"\ud55c"}', '{"last":1}'], `cut every ${size}`);
    }
    assert.deepEqual(await lines([]), []);
  });

  it('takes only the words from the router\u2019s stream, and stops at an error in it', () => {
    assert.equal(wordsIn('data: {"choices":[{"delta":{"content":"Hi "}}]}'), 'Hi ');
    assert.equal(wordsIn('data: {"choices":[{"delta":{"reasoning_content":"hm"}}]}'), '');
    assert.equal(wordsIn('data: {"choices":[]}'), '');
    assert.equal(wordsIn(': orrery {"cost":"0.1"}'), '');
    assert.equal(wordsIn('data: [DONE]'), '');
    assert.equal(wordsIn('event: ping'), '');
    assert.throws(() => wordsIn('data: {"error":{"message":"the node went away"}}'), /the node went away/);
  });
});
