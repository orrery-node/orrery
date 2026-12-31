import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { newcomerModels, newcomersToAsk, pickOutside } from '../../web/src/lib/newcomers.ts';
import { LEFT_AT_MOST_MS, LOOK_AGAIN_MS, NotNow, type Look } from '../../web/src/lib/notnow.ts';

// A node lists two models and its model server answers with one of them. The site offers the one that answers.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const node = (address: string, ...models: string[]) => ({ address, account: { registeredAt: 1n }, manifest: { name: address, models: models.map((id, i) => ({ id, price: { input: 100_000, output: 200_000 + i } })) } });

/** The desk with a clock and a list of what it asked; `answers` says what each of its own questions comes to. */
function desk(answers: (n: Look) => boolean) {
  const c = { now: 1_000_000, asked: [] as string[], logged: [] as string[] };
  const d: NotNow = new NotNow(async (n) => {
    c.asked.push(`${n.photo ? 'photo ' : n.long ? 'long ' : ''}${n.address} ${n.model}`);
    d.heard(n, answers(n) ? { ok: true } : { ok: false, byModel: true });
  }, (l) => void c.logged.push(l), () => c.now);
  return Object.assign(c, { d });
}
const settled = () => new Promise((r) => setImmediate(r));

describe('a model its node cannot answer with right now', () => {
  it('is left out once the site\u2019s own question to it is turned away too, and the node\u2019s other model is not', async () => {
    const t = desk((n) => n.model !== 'broken'), nodes = [node('A', 'broken', 'works'), node('B', 'broken')];
    t.d.turnedAway('A', 'broken');
    await settled();
    assert.deepEqual(t.asked, ['A broken']);
    assert.deepEqual(t.d.offered(nodes).map((n) => n.manifest.models.map((m) => m.id)), [['works'], ['broken']]);
    assert.equal(t.d.offered(nodes)[1], nodes[1], 'a node with nothing left out is the same one');
    assert.equal(nodes[0].manifest.models.length, 2, 'the list the router reads is not touched');
    assert.match(t.logged[0], /turns broken away: not offered until it answers with it$/);
  });

  it('stays when only a visitor\u2019s question was turned away, however many of them send one', async () => {
    const t = desk(() => true), nodes = [node('A', 'works')];
    for (let i = 0; i < 50; i++) { t.d.turnedAway('A', 'works'); await settled(); }
    assert.deepEqual([t.asked.length, t.d.offered(nodes)[0]], [1, nodes[0]], 'fifty bad questions cost one of the site\u2019s own');
    t.now += LOOK_AGAIN_MS;
    t.d.turnedAway('A', 'works');
    await settled();
    assert.equal(t.asked.length, 2);
  });

  it('is asked again after ten minutes, then twenty, never later than an hour, and is back when it answers', async () => {
    let runs = false;
    const t = desk(() => runs), nodes = [node('A', 'm')], at: number[] = [], from = t.now;
    t.d.turnedAway('A', 'm');
    await settled();
    for (let m = 1; m <= 260; m++) {
      t.now += 60_000;
      const before = t.asked.length;
      t.d.look(nodes);
      await settled();
      if (t.asked.length > before) at.push((t.now - from) / 60_000);
    }
    assert.deepEqual(at, [10, 30, 70, 130, 190, 250]);
    assert.equal(LEFT_AT_MOST_MS, 3_600_000);
    runs = true;
    t.now += LEFT_AT_MOST_MS;
    t.d.look(nodes);
    await settled();
    assert.equal(t.d.off('A', 'm'), false);
    assert.match(t.logged.at(-1)!, /answers with m again$/);
    assert.equal(t.logged.length, 2, 'it is said when it goes and when it is back, and not each time in between');
  });

  it('keeps since when, for whoever runs the node, through every look until the model answers', async () => {
    let runs = false;
    const t = desk((n) => runs || !!n.long), from = t.now;
    t.d.turnedAway('A', 'm');
    await settled();
    t.now += 5 * 60_000;
    t.d.turnedAway('A', 'two');
    await settled();
    for (let m = 1; m <= 90; m++) { t.now += 60_000; t.d.look([node('A', 'm', 'two')]); await settled(); }
    assert.deepEqual(t.d.away('A'), [{ model: 'm', since: from }, { model: 'two', since: from + 5 * 60_000 }]);
    assert.deepEqual(t.d.away('B'), []);
    runs = true;
    for (let m = 1; m <= 60; m++) { t.now += 60_000; t.d.look([node('A', 'm', 'two')]); await settled(); }
    assert.deepEqual(t.d.away('A'), []);
    runs = false;
    t.d.heard({ address: 'A', model: 'm' }, { ok: false, byModel: true });
    assert.deepEqual(t.d.away('A'), [{ model: 'm', since: t.now }], 'the next time is a new one');
    t.d.heard({ address: 'C', model: 'm', long: true }, { ok: false, byModel: true });
    await settled();
    assert.ok(!t.d.away('C').some((a) => a.model.startsWith('long')), 'no room for a long one is not told here');
  });

  it('is not judged by a question that never got as far as the model, and is forgotten when the node stops listing it', async () => {
    const t = desk(() => false);
    t.d.heard({ address: 'A', model: 'm' }, { ok: false });
    assert.equal(t.d.off('A', 'm'), false);
    t.d.turnedAway('A', 'm');
    await settled();
    assert.equal(t.d.off('A', 'm'), true);
    t.d.look([]);
    assert.equal(t.d.off('A', 'm'), true, 'a node that is away for a while is not a node without the model');
    t.d.look([node('A', 'other')]);
    assert.equal(t.d.off('A', 'm'), false);
  });

  it('is left out for long questions only when it answers a typed one, and is back for them once it has answered a long one', async () => {
    let room = false;
    const t = desk((n) => !n.long || room), nodes = [node('A', 'small', 'works'), node('B', 'small')], ids = (long: boolean) => t.d.offered(nodes, long).map((n) => n.manifest.models.map((m) => m.id));
    t.d.turnedAway('A', 'small', true);
    await settled();
    assert.deepEqual(t.asked, ['long A small', 'A small'], 'a typed one after it, to tell the length from the model');
    assert.deepEqual([ids(false), ids(true)], [[['small', 'works'], ['small']], [['works'], ['small']]]);
    assert.equal(t.d.offered(nodes, false)[0], nodes[0], 'for a typed question it is the same node');
    assert.match(t.logged[0], /turns a long question to small away: not offered for one until it answers with it$/);
    for (let i = 0; i < 30; i++) { t.d.turnedAway('A', 'small', true); await settled(); }
    assert.equal(t.asked.length, 2, 'whatever visitors send, the site asks once in ten minutes');
    room = true;
    t.now += LOOK_AGAIN_MS;
    t.d.look(nodes);
    await settled();
    assert.deepEqual([t.asked.at(-1), ids(true)], ['long A small', [['small', 'works'], ['small']]]);
    assert.match(t.logged.at(-1)!, /answers long questions with small again$/);
    t.d.look([node('A', 'works')]);
    assert.equal(t.d.off('A', 'small', true), false);
  });

  it('is left out for every question when it was the model and not the length', async () => {
    const t = desk(() => false), nodes = [node('A', 'my model', 'works')];
    t.d.turnedAway('A', 'my model', true);
    await settled();
    assert.deepEqual(t.asked, ['long A my model', 'A my model']);
    for (const long of [false, true]) assert.deepEqual(t.d.offered(nodes, long)[0].manifest.models.map((m) => m.id), ['works']);
    // A typed question it answers brings it back for those, and not for long ones.
    t.d.heard({ address: 'A', model: 'my model' }, { ok: true });
    assert.deepEqual([t.d.off('A', 'my model'), t.d.off('A', 'my model', true)], [false, true]);
  });

  it('has the site ask a long one that is as long as a page out of a file, with the same room left for the answer', async () => {
    const { LONG } = (await import(`../../web/src/lib/${'demo'}.ts`)) as { LONG: { say: string; words: number } };
    const { QUESTION_BYTES, LONG_BYTES } = await import('../../web/src/lib/sealbox.ts');
    assert.ok(LONG.say.length > 2 * QUESTION_BYTES && LONG.say.length < LONG_BYTES - QUESTION_BYTES, String(LONG.say.length));
    // Four letters to a token: it fits in 4,096 tokens beside the answer, and not in 2,048.
    assert.ok(LONG.say.length / 4 + LONG.words < 4_096 && LONG.say.length / 5 + LONG.words > 2_048);
    assert.equal(LONG.words, 1_000);
  });

  it('is given no photo once it turned a picture of the site\u2019s own away, and every other question still', async () => {
    let sees = false;
    const t = desk((n) => !n.photo || sees), nodes = [node('A', 'm')];
    for (let i = 0; i < 20; i++) { t.d.turnedAway('A', 'm', true, true); await settled(); }
    assert.deepEqual(t.asked, ['photo A m'], 'one look in ten minutes, however many send a broken one');
    assert.deepEqual([t.d.blind('A', 'm'), t.d.blind('A', 'other'), t.d.off('A', 'm'), t.d.off('A', 'm', true), t.d.away('A')], [true, false, false, false, []]);
    assert.match(t.logged[0]!, /turns a photo for m away: not offered for one until it answers with it$/);
    assert.equal(t.d.offered(nodes, true)[0], nodes[0]);
    sees = true;
    t.now += LOOK_AGAIN_MS;
    t.d.look(nodes);
    await settled();
    assert.deepEqual([t.asked.length, t.d.blind('A', 'm')], [2, false]);
    const fine = desk(() => true);
    fine.d.turnedAway('A', 'm', true, true);
    await settled();
    assert.equal(fine.d.blind('A', 'm'), false, 'a photo nobody could read says nothing about the model');
  });

  it('is asked with a picture of one word, as a picture, for no more than a photo may cost', async () => {
    const { ownQuestion, PHOTO } = (await import(`../../web/src/lib/${'demo'}.ts`)) as { ownQuestion: (d: unknown, n: unknown, port: number, q: unknown) => Promise<{ ok: boolean }>; PHOTO: { say: string; picture: string } };
    const { createServer } = await import('node:http'), got: { cost: unknown; body: { messages: { content: unknown }[] } }[] = [];
    const router = createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; got.push({ cost: req.headers['x-orrery-max-cost'], body: JSON.parse(b) }); res.end(JSON.stringify({ choices: [{ message: { content: 'READY' } }] })); });
    await new Promise<void>((r) => router.listen(0, '127.0.0.1', r));
    const d = { router: { trips: [], stats: { all: () => new Map() } } };
    assert.equal((await ownQuestion(d, { address: 'A', model: 'm' }, (router.address() as { port: number }).port, PHOTO)).ok, true);
    await new Promise((r) => router.close(r));
    assert.deepEqual(got[0]!.body.messages.at(-1)!.content, [{ type: 'text', text: PHOTO.say }, { type: 'image_url', image_url: { url: PHOTO.picture } }]);
    assert.equal(got[0]!.cost, '0.01');
    assert.match(PHOTO.picture, /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/);
  });

  it('is remembered by its whole name when that has a space in it', async () => {
    const t = desk(() => false), nodes = [node('A', 'my model', 'works')];
    t.d.turnedAway('A', 'my model');
    await settled();
    t.now += LOOK_AGAIN_MS;
    t.d.look(nodes);
    await settled();
    assert.deepEqual(t.asked, ['A my model', 'A my model']);
    assert.deepEqual(t.d.offered(nodes)[0].manifest.models.map((m) => m.id), ['works']);
  });

  it('leaves the node in every choice the page makes, with a model it answers with', async () => {
    const now = Date.UTC(2026, 11, 25, 20, 50), fresh = (n: ReturnType<typeof node>) => ({ ...n, account: { registeredAt: BigInt(now / 1000 - 86_400) } });
    const t = desk((n) => n.model !== 'cheap'), nodes = [fresh(node('A', 'cheap', 'dear'))];
    assert.equal(pickOutside(nodes, [], now, [])?.model, 'cheap');
    t.d.turnedAway('A', 'cheap');
    await settled();
    const offered = t.d.offered(nodes);
    assert.equal(pickOutside(offered, [], now, [])?.model, 'dear');
    assert.deepEqual(newcomerModels(offered, [], now), ['dear']);
    assert.deepEqual(newcomersToAsk(offered, [], now, now), [{ address: 'A', model: 'dear' }], 'so the round still asks it, and pays it');
  });

  it('is what the site goes by: its list, a press, its rounds, and where a visitor pays', () => {
    const route = src('lib/askable.ts') + src('app/api/try/route.ts'), demo = src('lib/demo.ts');
    assert.match(route, /const offered = \(d: Demo, long = false\) => d\.notNow\.offered\(d\.registry\.usable\(\), long\);/);
    assert.match(route, /sealable\(\{ \.\.\.d, registry: \{ usable: \(\) => offered\(d, file && !photo\) \} \}/);
    assert.match(route, /turnedAway: \(address, m\) => d\.notNow\.turnedAway\(address, m, file, isPicture\(s\) && !voice, voice\)/);
    assert.match(route, /blind: \(a, m\) => \(sound \? d\.notNow\.deaf\(a, m\) : d\.notNow\.blind\(a, m\)\), sound, small/);
    assert.match(route, /takesIt\(false\) && !takesIt\(true\)\) return json\(400, \{ error: 'Nobody who serves that model takes a question this long right now\. Pick another one\.' \}\)/);
    assert.match(demo, /q = n\.sound \? SOUND : n\.photo \? PHOTO : n\.long \? LONG : OWN;[\s\S]{0,200}ownQuestion\(d, n, port, \{ \.\.\.q, again: go > 1 \}\)[\s\S]{0,260}d\.notNow\.heard\(n, r!\);/, 'it asks until the model is there, and then it judges');
    assert.match(route, /\(model === null && d\.coming\.of\(a\) \? Infinity : cooling\(d\)\(a\)\)/);
    assert.equal(route.match(/TEAM_NODES, notThereYet\(d, null\)\)/g)?.length, 2);
    assert.equal(route.match(/(pickOutside|newcomerModels)\(offered\(d\)/g)?.length, 3);
    assert.equal(route.match(/theirModels\(d(, now)?\)/g)?.length, 3);
    assert.doesNotMatch(route, /(pickOutside|newcomerModels)\(d\.registry/);
    assert.match(demo, /const r = await ownQuestion\(d, n, port\), of = meet\(d, n, r, port\);\n    came\.push\(isComing\(r\) \? of : await of\);/, 'one that is being started keeps nobody else waiting');
    assert.match(demo, /setInterval\(\(\) => d\.notNow\.look\(d\.registry\.usable\(\)\), 60_000\)/);
    for (const p of ['actions/ask/route.ts', 'wallet/open/route.ts']) assert.match(src(`app/api/${p}`), /d\.notNow\.offered\(d\.registry\.usable\(\)\)/);
  });
});
