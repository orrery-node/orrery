import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { DAY_USD, Largest, LARGEST_CAP, LARGEST_USD, Programs, PROGRAMS_CAP } from '../../web/src/lib/free.ts';
import { KEPT } from '../../web/src/lib/models.ts';
import { askable, PRESS_IN, PRESS_OUT, thinking, thinksLong } from '../../web/src/lib/newcomers.ts';
import { DAY_CAP, draws, isLarge, listens, LONGEST, OURS_CAP_UNITS, PICTURE_CAP_UNITS } from '../../web/src/lib/passon.ts';

// The models of the site's own node on /try: each is one the node sells, each costs less than what the site signs for one
// answer, and the largest have a part of the day of their own.
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const listIn = (p: string, name: string) => [...new RegExp(`${name} = \\[([^\\]]+)\\]`).exec(read(p))![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
type Sold = { id: string; kind?: string; context: number; maxOutput: number; price: { input: number; output: number } };
const sold = (JSON.parse(read('node/deploy/seed-provider.json')) as { models: Sold[] }).models, listed = listIn('web/src/lib/demo.ts', 'DEMO_MODELS'), shown = listIn('web/src/components/TryBox.tsx', 'const MODELS');
const NEW = ['glm-5.4', 'kimi-k3.1-pro', 'minimax-m4', 'glm-5.3', 'deepseek-v4.1-flash', 'qwen4-35b-a3b'];

describe('the models this site asks its own node for', () => {
  it('are the ones that node sells, on the page and in the route alike, the same one first when nobody picks', () => {
    // One more writes down what somebody says and one draws. Neither is among those to pick from.
    assert.deepEqual(sold.filter((m) => listens(m.id)).map((m) => m.id), ['mimo-v2.6-flash']);
    assert.deepEqual(sold.filter((m) => draws(m.id)).map((m) => [m.id, m.kind]), [['krea-2-turbo', 'image']]);
    assert.deepEqual([...listed].sort(), sold.filter((m) => !listens(m.id) && !draws(m.id)).map((m) => m.id).sort());
    assert.deepEqual([...shown].sort(), [...listed].sort());
    assert.equal(listed[0], 'gpt-oss-120b');
    assert.deepEqual(shown.slice(0, NEW.length), NEW, 'the newest stand first in the list somebody picks from');
    for (const id of listed) assert.ok(KEPT.includes(id), id);
    assert.match(read('web/src/components/TryBox.tsx'), new RegExp(`const NEWEST = ${NEW.length};`));
  });

  it('each cost less than what this site signs for one answer, a question with a file in it too', () => {
    for (const m of sold.filter((m) => !draws(m.id))) {
      assert.ok(askable(m, PRESS_IN, PRESS_OUT, Number(OURS_CAP_UNITS)), m.id);
      assert.ok(askable(m, LONGEST.question / 4, PRESS_OUT, Number(OURS_CAP_UNITS)), `${m.id} with a file`);
    }
    // A picture is a thousand tokens out, whatever is on it, and has an amount of its own.
    for (const m of sold.filter((m) => draws(m.id))) assert.ok(m.price.input * PRESS_IN + m.price.output * 1_000 <= Number(PICTURE_CAP_UNITS) * 1_000_000, m.id);
  });

  it('are told to think briefly where they think at length, and the others are not told anything', () => {
    assert.deepEqual(listed.filter(thinksLong).sort(), [...NEW].sort());
    for (const id of ['gpt-oss-120b', 'llama-3.3-70b', 'deepseek-v3', 'qwen3-235b', 'n3uronik-muse', 'my-glm-5']) assert.equal(thinksLong(id), false, id);
    const route = read('web/src/app/api/try/route.ts');
    assert.equal(route.match(/\.\.\.thinking\((p\.)?model\)/g)?.length, 2);
    assert.match(read('web/src/lib/asksealed.ts'), /\.\.\.thinking\(model\)/);
    for (const id of listed) assert.deepEqual(thinking(id), NEW.includes(id) ? { reasoning_effort: 'low' } : {}, id);
  });

  it('a model with a switch for it is told not to think at all, so that what comes back is an answer', () => {
    for (const id of ['qwen3.8-27b', 'qwen3.8-27b-abliterated-cyber-glp-49', 'qwen3.5-9b']) assert.deepEqual(thinking(id), { reasoning_effort: 'none' }, id);
    for (const id of ['qwen3-14b', 'qwen3-235b', 'qwen2.5-0.5b', 'my-qwen3.8']) assert.deepEqual(thinking(id), {}, id);
    const sent = (model: string) => (requestFitting(LONGEST.question, model, 'Is a gap of 18 months a problem?', []) as { reasoning_effort?: string }).reasoning_effort;
    assert.equal(sent('qwen3.8-27b'), 'none');
    assert.equal(sent('glm-5.4'), 'low');
    assert.equal(sent('gpt-oss-120b'), undefined);
  });
});

describe('the largest models', () => {
  const NOON = Date.UTC(2026, 11, 30, 12);
  const wallet = () => {
    let units = 0n;
    return { purse: { spent: () => units, cap: DAY_CAP, over: 'the day is spent', paid: (c: bigint) => { units += c; } }, now: () => units };
  };

  it('are the three whose answers cost more than a press', () => {
    assert.deepEqual(sold.filter(isLarge).map((m) => m.id), ['glm-5.4', 'kimi-k3.1-pro', 'minimax-m4']);
  });

  it('use up their part of the day, and the others go on answering', () => {
    const all = wallet(), theirs = new Largest(() => NOON).purse(all.purse);
    let answers = 0;
    while (theirs.spent() + OURS_CAP_UNITS <= theirs.cap) { theirs.paid(6_000n); answers += 1; }
    assert.ok(answers >= 35, `${answers} answers`);
    assert.ok(all.now() <= LARGEST_CAP);
    assert.match(theirs.over, /^The largest models have used up what this site pays for them today\. The others still answer\./);
    assert.ok(all.purse.spent() + OURS_CAP_UNITS <= all.purse.cap, 'there is money for the others');
  });

  it('asked by a program, count against both parts, and the one that is used up says so', () => {
    const all = wallet(), programs = new Programs(() => NOON), largest = new Largest(() => NOON), both = largest.purse(programs.purse(all.purse));
    both.paid(LARGEST_CAP);
    assert.deepEqual([programs.spent(), largest.spent(), all.now()], [LARGEST_CAP, LARGEST_CAP, LARGEST_CAP]);
    assert.match(both.over, /^The largest models/);
    programs.purse(all.purse).paid(PROGRAMS_CAP - LARGEST_CAP);
    assert.ok(both.spent() + 1n > both.cap);
    assert.match(largest.purse(programs.purse(all.purse)).over, /^(The largest models|Programs) have used up/);
  });

  it('are named with their part on the docs page', () => {
    const row = /<tr><td>In a day<\/td>.+/.exec(read('web/src/app/docs/page.tsx'))![0];
    assert.ok(row.includes('{LARGEST_USD}'));
    for (const m of sold) assert.equal(row.includes(`<code>${m.id}</code>`), isLarge(m), m.id);
    assert.deepEqual([DAY_USD, LARGEST_USD], ['$0.50', '$0.25']);
  });

  it('answer sealed questions only', () => {
    assert.match(read('web/src/app/api/try/route.ts'), /\(address \? \[address\] : TEAM_NODES\)\.some/, 'and what another node asks for a model of that name is not looked at');
    assert.match(read('web/src/app/api/try/route.ts'), /if \(own && large\(d, wanted\)\) return json\(400, \{ error: `\$\{wanted\} answers sealed questions\./);
  });
});
