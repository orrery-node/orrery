import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { newcomersToAsk, turnsOf } from '../../web/src/lib/newcomers.ts';
import { ASLEEP_MS, asleep, BETWEEN_MS, GOES, SLOW_MS, Wake, WAKE } from '../../web/src/lib/wake.ts';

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
    let asks = 0;
    const ok = await new Wake({ trips: o.trips ?? (() => [trip(0, 7_000)]), ask: async () => ({ ms: 3_700, ...said[asks++]! }), spent: o.spent ?? (() => 0n), cap: 500_000n, log: (l) => log.push(l), pause: async (ms) => { waits.push(ms); } }).look(home, 10 * MIN);
    return { ok, asks, waits, log };
  };
  const late = { ok: false, why: 'refused', said: 'timeout after 26480ms' }, loading = { ok: false, why: 'refused', said: 'your node took the question, but its model server turned it away, as one does while a model is still loading' }, there = { ok: true };
  assert.deepEqual(await run([late, loading, there]), { ok: true, asks: 3, waits: [BETWEEN_MS, BETWEEN_MS], log: ['Home has llama3.2-3b ready again, before anybody asked (3700 ms, the third time it was asked)'] });
  assert.deepEqual([(await run([late, late, late, late, there])).asks, GOES], [4, 4], 'and then it is left alone');
  assert.equal((await run([{ ok: false, why: 'silent' }, there])).ok, true);
  for (const no of [{ ok: false, why: 'budget' }, { ok: false, why: 'refused' }, { ok: false, why: 'refused', said: 'fetch failed' }]) assert.equal((await run([no, there])).asks, 1, JSON.stringify(no));
  let looks = 0;
  assert.equal((await run([late, there], { trips: () => (looks++ ? [trip(0, 7_000), trip(10, 2_000)] : [trip(0, 7_000)]) })).asks, 1, 'somebody\u2019s question found it ready');
  let asked = 0;
  assert.equal((await run([late, there], { spent: () => (asked++ ? 250_000n : 0n) })).asks, 1);
  assert.ok(GOES * 26_500 + (GOES - 1) * BETWEEN_MS < ASLEEP_MS, 'it is over before the next visitor may start it again');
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
  assert.match(get, /if \(page\(req\)\) \{/);
  assert.match(get, /for \(const n of about \? about\.filter\(\(m\) => known\.includes\(m\)\)\.map\(\(m\) => due\(d, m\)\) : \[next\]\) ready\(d, n\);/);
  assert.match(route, /const ready = [^\n]*if \(n && !turns\.ahead\(n\.address\)\) void d\.wake\.look\(n\);/, 'one that is answering somebody is awake');
  assert.match(get, /\.filter\(\(t\) => !t\.woke\)/, 'it is not shown among the answers people asked for');
  const demo = readFileSync(new URL('../../web/src/lib/demo.ts', import.meta.url), 'utf8');
  assert.match(demo, /ask: \(n\) => ownQuestion\(d, n, DEMO_PORT, WAKE\)/);
  // What wakes it begins with the very message a visitor's question begins with, marked the same way.
  assert.match(demo, /\.\.\.\(q\.wake \? \{ apart: 'the site', alike: 1 \} : \{\}\), messages: \[\.\.\.\(q\.wake \? \[\{ role: 'system', content: ORRERY_FACTS \}\] : \[\]\), \{ role: 'user', content: q\.say \}\]/);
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
  assert.match(route, /searchParams\.get\('about'\)\?\.split\(','\)\.slice\(0, MOST\), known = about \? askableModels\(d, Date\.now\(\)\) : \[\];/);
  assert.match(route, /if \(how === 'answered' && !together && page\(req\)\) ready\(d, due\(d, null, \[s\.to\]\)\);/);
});
