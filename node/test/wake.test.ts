import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { newcomersToAsk, turnsOf } from '../../web/src/lib/newcomers.ts';
import { LEFT_AT_MOST_MS, LOOK_AGAIN_MS, NotNow } from '../../web/src/lib/notnow.ts';
import { ASLEEP_MS, asleep, AT_MOST_MS, BETWEEN_MS, Coming, isComing, READING_MS, SLOW_MS, statusAt, Wake, WAKE } from '../../web/src/lib/wake.ts';

const MIN = 60_000, home = { address: 'home', model: 'llama3.2-3b', name: 'Home' };
const trip = (atMin: number, ttftMs: number | null, provider = 'home', model = 'llama3.2-3b', inputTokens = 170) => ({ provider, model, at: atMin * MIN, ttftMs, inputTokens });

test('a model nobody asked for a while is asleep, until it is seen to begin at once after such a while', () => {
  assert.equal(asleep([], home, 100 * MIN), true, 'after a restart of the site nothing is known, and a visitor would be the one to find out');
  assert.equal(asleep([trip(0, 7_000)], home, 4 * MIN), false, 'it was asked four minutes ago');
  assert.equal(asleep([trip(0, 7_000)], home, 5 * MIN), true);
  assert.equal(asleep([trip(0, 1_400)], home, 60 * MIN), true, 'somebody else may have asked it just before the first question');
  assert.equal(asleep([trip(0, 1_400), trip(20, 1_300)], home, 60 * MIN), false, 'a node that keeps its model ready needs no waking');
  assert.ok(ASLEEP_MS < 5 * MIN && SLOW_MS > 2_000);
});

test('only first words after a quiet while say how long waking takes', () => {
  const warmAfterwards = [trip(0, 8_000), trip(1, 400), trip(2, 380), trip(3, 390)];
  assert.equal(asleep(warmAfterwards, home, 20 * MIN), true, 'the quick ones came while it was awake');
  const upgraded = [trip(0, 8_000), trip(10, 900), trip(20, 800), trip(30, 850)];
  assert.equal(asleep(upgraded, home, 60 * MIN), false, 'since then it has kept its model ready');
  assert.equal(asleep([trip(0, 8_000), trip(10, 900), trip(20, 6_000), trip(30, 850)], home, 60 * MIN), true, 'one of the last three was slow');
  assert.equal(asleep([trip(0, 900, 'home', 'other-model'), trip(10, 900, 'home', 'other-model')], home, 60 * MIN), true, 'another model of the same node says nothing of this one');
  assert.equal(asleep([trip(0, null), trip(10, null)], home, 60 * MIN), true, 'nobody measured it');
});

test('a short question says nothing of how long one with the lines before it takes', () => {
  // One of the site's own few words is read in no time by a computer that needs seven seconds for a visitor's question.
  const short = [trip(0, 2_200, 'home', 'llama3.2-3b', 26), trip(10, 2_195, 'home', 'llama3.2-3b', 1), trip(20, 2_300, 'home', 'llama3.2-3b', 26)];
  assert.equal(asleep(short, home, 60 * MIN), true);
  assert.equal(asleep([...short, trip(21, 700)], home, 60 * MIN), true, 'and one that came right after it was not after a quiet while');
  assert.equal(asleep([...short, trip(40, 900)], home, 60 * MIN), false);
});

const at = (o: { trips?: ReturnType<typeof trip>[]; spent?: bigint; ok?: boolean; throws?: boolean } = {}) => {
  const asked: string[] = [], said: string[] = [];
  const wake = new Wake({
    trips: () => o.trips ?? [trip(0, 7_000)],
    ask: async (n) => { asked.push(`${n.address} ${n.model}`); if (o.throws) throw new Error('gone'); return { ok: o.ok ?? true, ms: 6_400 }; },
    spent: () => o.spent ?? 0n, cap: 500_000n, log: (l) => said.push(l),
  });
  return { wake, asked, said };
};

test('however many visitors open the page, one word is asked, and again only after a quiet while', async () => {
  const { wake, asked, said } = at();
  const first = await Promise.all([1, 2, 3, 4].map(() => wake.look(home, 10 * MIN)));
  assert.deepEqual(first, [true, false, false, false]);
  assert.equal(await wake.look(home, 13 * MIN), false);
  assert.equal(await wake.look(home, 15 * MIN), true);
  assert.deepEqual(asked, ['home llama3.2-3b', 'home llama3.2-3b']);
  assert.match(said[0]!, /^Home has llama3\.2-3b ready again, before anybody asked \(6400 ms\)$/);
});

test('nothing is asked when nobody is next, when half of the day is spent, and a node that is gone breaks nothing', async () => {
  assert.equal(await at().wake.look(null, 10 * MIN), false);
  const poor = at({ spent: 250_000n });
  assert.equal(await poor.wake.look(home, 10 * MIN), false);
  assert.equal(poor.asked.length, 0);
  assert.equal(await at({ spent: 249_999n }).wake.look(home, 10 * MIN), true);
  const gone = at({ throws: true });
  assert.equal(await gone.wake.look(home, 10 * MIN), false);
  assert.equal(await gone.wake.look(home, 11 * MIN), false);
  assert.equal(gone.asked.length, 1);
  assert.equal(gone.said.length, 0);
});

test('a model that has a machine started for it is asked again until it is there, and nobody waits for that', async () => {
  const run = async (said: { ok: boolean; why?: string; said?: string }[], o: { trips?: () => ReturnType<typeof trip>[]; spent?: () => bigint } = {}) => {
    const waits: number[] = [], log: string[] = [];
    let asks = 0, clock = 0;
    const ok = await new Wake({
      trips: o.trips ?? (() => [trip(0, 7_000)]), spent: o.spent ?? (() => 0n), cap: 500_000n, log: (l) => log.push(l), now: () => clock, pause: async (ms) => { waits.push(ms); clock += ms; },
      ask: async () => { const r = said[Math.min(asks++, said.length - 1)]!; clock += /timeout after (\d+)/.exec(r.said ?? '') ? 26_480 : 300; return { ms: 3_700, ...r }; },
    }).look(home, 10 * MIN);
    return { ok, asks, waits, log };
  };
  const late = { ok: false, why: 'refused', said: 'timeout after 26480ms' }, loading = { ok: false, why: 'refused', said: 'your node took the question, but its model server turned it away, as one does while a model is still loading' }, there = { ok: true };
  assert.deepEqual(await run([late, loading, there]), { ok: true, asks: 3, waits: [BETWEEN_MS, BETWEEN_MS], log: ['Home has llama3.2-3b ready again, before anybody asked (3700 ms, 57 s after it was first asked)'] });
  // One that turns them away at once has as long to come as one that lets them wait.
  assert.equal((await run([...Array.from({ length: 8 }, () => loading), there])).ok, true, 'it took two minutes');
  const never = await run([loading]), hung = await run([late]);
  assert.deepEqual([never.ok, never.asks, hung.asks], [false, 10, 4], 'and then it is left alone');
  assert.match(never.log[0]!, /^Home did not have llama3\.2-3b ready after 138 s and 10 tries$/);
  assert.equal((await run([{ ok: false, why: 'silent' }, there])).ok, true);
  for (const no of [{ ok: false, why: 'budget' }, { ok: false, why: 'refused' }, { ok: false, why: 'refused', said: 'fetch failed' }]) assert.equal((await run([no, there])).asks, 1, JSON.stringify(no));
  let looks = 0;
  assert.equal((await run([late, there], { trips: () => (looks++ ? [trip(0, 7_000), trip(10, 2_000)] : [trip(0, 7_000)]) })).asks, 1, 'somebody\u2019s question found it ready');
  let asked = 0;
  assert.equal((await run([late, there], { spent: () => (asked++ ? 250_000n : 0n) })).asks, 1);
  assert.ok(AT_MOST_MS + 26_500 + BETWEEN_MS < ASLEEP_MS, 'it is over before the next visitor may start it again');
});

const loading = { ok: false, why: 'refused', byModel: true, said: 'your node took the question, but its model server turned it away, as one does while a model is still loading' };

test('while a model is being started its node is not the one a question goes to, and from the first word on it is', async () => {
  const ways: string[] = [], seen: boolean[] = [];
  let clock = 0, asks = 0;
  const coming: Coming = new Coming({ now: () => clock, pause: async (ms) => { clock += ms; seen.push(coming.of('home')); } });
  const { r, tries, ms, gaveUp } = await coming.until('home', async (go) => { ways.push(`${go} ${coming.of('home')}`); return ++asks < 4 ? loading : { ok: true, ms: 900 }; });
  assert.deepEqual([r?.ok, tries, ms, gaveUp, coming.of('home'), coming.of('other')], [true, 4, 45_000, false, false, false]);
  assert.deepEqual(ways, ['1 false', '2 true', '3 true', '4 true'], 'nobody is kept from it before it has said that it is not there');
  assert.deepEqual(seen, [true, true, true]);
  // Two of its models at once: it is there again when neither is on its way any more, also when a question breaks.
  const two = new Coming({ pause: () => new Promise((go) => setImmediate(go)) });
  let left = 3;
  const slow = two.until('home', async () => (left-- ? loading : { ok: true })), breaks = two.until('home', async (go) => { if (go === 2) throw new Error('gone'); return loading; });
  await assert.rejects(breaks, /gone/);
  assert.equal(two.of('home'), true);
  assert.equal((await slow).r?.ok, true);
  assert.equal(two.of('home'), false);
  assert.deepEqual([null, { ok: true }, { ok: false, why: 'budget' }, { ok: false, why: 'silent' }, { ok: false, said: 'timeout after 20960ms' }, loading].map(isComing), [false, false, false, true, true, true]);
});

test('a model that takes two minutes to start is not taken off the page for it, and one that never starts is, so the next one is woken', async () => {
  let clock = 0, starts = 120_000;
  const asked: string[] = [], coming = new Coming({ now: () => clock, pause: async (ms) => { clock += ms; } });
  // As lib/demo puts them together: the site's own question goes on until the model is there, and that decides.
  const own = async (n: { address: string; model: string }) => { const from = clock, { r } = await coming.until(n.address, async () => { asked.push(n.model); return clock - from >= starts ? { ok: true } : loading; }); desk.heard(n, r!); };
  const desk: NotNow = new NotNow(own, undefined, () => clock);
  desk.turnedAway('home', 'glm');
  await new Promise((go) => setImmediate(go));
  assert.deepEqual([desk.off('home', 'glm'), asked.length], [false, 9]);
  starts = Infinity;
  clock += LOOK_AGAIN_MS;
  const wake = new Wake({ trips: () => [trip(-60, 7_000)], ask: async () => loading, spent: () => 0n, cap: 500_000n, now: () => clock, coming, never: (n, r) => desk.heard(n, r) });
  assert.equal(await wake.look({ address: 'home', model: 'broken' }, clock), false);
  assert.deepEqual([desk.off('home', 'broken'), desk.off('home', 'glm')], [true, false], 'the wake says so too');
  assert.deepEqual(desk.offered([{ address: 'home', manifest: { models: [{ id: 'broken' }, { id: 'glm' }] } }])[0]!.manifest.models.map((m) => m.id), ['glm']);
  assert.ok(LOOK_AGAIN_MS > AT_MOST_MS && LEFT_AT_MOST_MS > AT_MOST_MS, 'one look is over before the next');
  // A node whose first word was only late is not said to refuse anything.
  const late = new Wake({ trips: () => [trip(-60, 7_000)], ask: async () => ({ ok: false, why: 'silent' }), spent: () => 0n, cap: 500_000n, now: () => clock, coming, never: (n, r) => desk.heard(n, r) });
  await late.look({ address: 'home', model: 'slow' }, clock);
  assert.equal(desk.off('home', 'slow'), false);
});

test('one that never comes is started less and less often, and one that comes again is as good as new', async () => {
  let clock = 0, comes = false, asks = 0;
  const wake = new Wake({ trips: () => [trip(-60, 7_000)], ask: async () => { asks++; return comes ? { ok: true, ms: 900 } : { ok: false, said: 'while a model is still loading' }; }, spent: () => 0n, cap: 500_000n, now: () => clock, pause: async (ms) => { clock += ms; } });
  const tries = async (from: number, to: number) => { const at: number[] = []; for (let m = from; m < to; m++) { const had = asks; await wake.look(home, m * MIN); if (asks > had) at.push(m); } return at; };
  assert.deepEqual(await tries(0, 200), [0, 5, 14, 32, 68, 140], 'five minutes, nine, eighteen, and then every hour and twelve');
  comes = true;
  assert.deepEqual(await tries(212, 226), [212, 217, 222]);
});

test('a tab that was only left open has nobody\u2019s computer started for it', () => {
  assert.deepEqual([statusAt(0), statusAt(READING_MS - 1), statusAt(READING_MS)], ['/api/try', '/api/try', '/api/try?still']);
  const read = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
  assert.match(read('app/api/try/route.ts'), /if \(page\(req\) && !asked\.has\('still'\)\) \{/);
  for (const f of ['NetworkBoard', 'PaidTape']) assert.match(read(`components/${f}.tsx`), /fetch\(statusAt\(Date\.now\(\) - since\)\)[\s\S]*const back = \(\) => \{ if \(!document\.hidden\) since = Date\.now\(\); \};/, f);
});

test('being woken takes nobody\u2019s turn, and is not the question a new node is owed', () => {
  const real = [trip(0, 1_000, 'a'), trip(1, 1_000, 'b')], woken = [...real, { ...trip(2, 7_000, 'a'), woke: true }];
  assert.equal(turnsOf(woken)('a'), turnsOf(real)('a'));
  const price = { input: 10n, output: 10n }, node = { address: 'a', account: { registeredAt: 1 }, manifest: { models: [{ id: 'llama3.2-3b', price }] } };
  assert.equal(newcomersToAsk([node], [{ provider: 'a', at: 5, woke: true }], 10, 0).length, 1);
  assert.equal(newcomersToAsk([node], [{ provider: 'a', at: 5 }], 10, 0).length, 0);
});

test('the site wakes it when a page opens, with the lines every question begins with and one word, and nothing of the visitor', async () => {
  assert.deepEqual(WAKE, { say: 'Hi', words: 1, wake: true });
  const route = readFileSync(new URL('../../web/src/app/api/try/route.ts', import.meta.url), 'utf8'), get = route.slice(route.indexOf('export async function GET'), route.indexOf('export async function POST'));
  assert.match(get, /for \(const n of about \? about\.filter\(\(m\) => known\.includes\(m\)\)\.map\(\(m\) => due\(d, m\)\) : \[next\]\) ready\(d, n\);/);
  assert.match(route, /const ready = [^\n]*if \(n && !turns\.ahead\(n\.address\)\) void d\.wake\.look\(n\);/, 'one that is answering somebody is awake');
  assert.match(get, /\.filter\(\(t\) => !t\.woke\)/, 'it is not shown among the answers people asked for');
  const demo = readFileSync(new URL('../../web/src/lib/demo.ts', import.meta.url), 'utf8');
  assert.match(demo, /ask: \(n, go\) => ownQuestion\(d, n, DEMO_PORT, \{ \.\.\.WAKE, again: go > 1 \}\)/);
  // What wakes it begins with the very message a visitor's question begins with, marked the same way.
  assert.match(demo, /\.\.\.\(q\.wake \? \{ apart: 'the site', alike: 1 \} : \{\}\), messages: \[\.\.\.\(q\.wake \? \[\{ role: 'system', content: ORRERY_FACTS \}\] : \[\]\), \{ role: 'user', content: q\.sound \? \[[^\n]*\] : q\.picture \? \[[^\n]*\] : q\.say \}\]/);
  const { requestFitting } = await import('../../web/src/lib/asksealed.ts'), { ORRERY_FACTS } = await import('../../web/src/lib/facts.ts');
  const asked = requestFitting(4_096, 'llama3.2-3b', 'Why is the sky blue?', []) as unknown as { alike?: number; apart: string; messages: { role: string; content: string }[] };
  assert.deepEqual([asked.alike, asked.messages[0]], [1, { role: 'system', content: ORRERY_FACTS }]);
  assert.ok(ORRERY_FACTS.length / 4 > 100, 'long enough to be told from a short question');
  // With a file the first message says what kind of file it is: that is not the same for everybody, and is not marked.
  const file = requestFitting(16_384, 'llama3.2-3b', 'Can I leave early?', [], { name: 'lease.pdf', text: 'Clause 1. The tenant may not leave early.' } as never) as unknown as { alike?: number };
  assert.ok(!('alike' in file));
  assert.equal(route.match(/apart: crypto\.randomUUID\(\)\.slice\(0, 13\), alike: 1/g)?.length, 2, 'and a question the site carries unsealed is its own asker too');
});

test('a page about one model has that one ready, one that asks several has them all, and after an answer the next computer is', () => {
  const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
  // A visitor of /models/llama3.2-3b used to wait nine seconds while a computer nobody was about to ask had been woken.
  assert.match(src('app/models/[id]/page.tsx'), /<TryBox first=\{id\} \/>/);
  assert.match(src('components/TryBox.tsx'), /= useAsk\(start, first\);/);
  assert.match(src('components/useAsk.ts'), /const look = \(\) => fetch\(about \? `\/api\/try\?about=\$\{encodeURIComponent\(about\)\}` : '\/api\/try'\)/);
  assert.match(src('components/AskSeveral.tsx'), /useEffect\(\(\) => \{ fetch\(`\/api\/try\?about=\$\{first\.map\(encodeURIComponent\)\.join\(','\)\}`\)/);
  const route = src('app/api/try/route.ts');
  // No more of them than one press asks, and only models somebody serves now.
  assert.match(route, /asked\.get\('about'\)\?\.split\(','\)\.slice\(0, MOST\), known = about \? askableModels\(d, Date\.now\(\)\) : \[\];/);
  assert.match(route, /if \(how === 'answered' && !together && page\(req\)\) ready\(d, due\(d, null, \[s\.to\]\)\);/);
});
