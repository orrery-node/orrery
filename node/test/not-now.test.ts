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
    c.asked.push(`${n.address} ${n.model}`);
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
    assert.match(route, /const offered = \(d: Demo\) => d\.notNow\.offered\(d\.registry\.usable\(\)\);/);
    assert.match(route, /sealable\(\{ \.\.\.d, registry: \{ usable: \(\) => offered\(d\) \} \}/);
    assert.match(route, /turnedAway: \(address, m\) => d\.notNow\.turnedAway\(address, m\)/);
    assert.equal(route.match(/(pickOutside|newcomerModels)\(offered\(d\)/g)?.length, 3);
    assert.equal(route.match(/theirModels\(d(, now)?\)/g)?.length, 3);
    assert.doesNotMatch(route, /(pickOutside|newcomerModels)\(d\.registry/);
    assert.match(demo, /if \(await meet\(d, n\)\) answered \+= 1;/);
    assert.match(demo, /setInterval\(\(\) => d\.notNow\.look\(d\.registry\.usable\(\)\), 60_000\)/);
    for (const p of ['actions/ask/route.ts', 'wallet/open/route.ts']) assert.match(src(`app/api/${p}`), /d\.notNow\.offered\(d\.registry\.usable\(\)\)/);
  });
});
