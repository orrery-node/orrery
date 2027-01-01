// The picture somebody can save of one question and its answers: everything is on it, nothing runs out of it, and it says
// neither who answered nor what that cost.
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { cut, LOW, names, onePicture, paint, picture, TALL, WIDE, wrap, type Answer, type Measure } from '../../web/src/lib/picture.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
/** Half as wide as it is tall, every letter. */
const measure: Measure = (t, size) => [...t].length * size * 0.5;
const of = (q: string, answers: Answer[]) => picture(q, answers, measure, 'orrerynode.com/models', 'Orrery');
const say = (words: number) => Array.from({ length: words }, (_, i) => `word${i}`).join(' ');
const four = (n: number): Answer[] => ['a', 'b', 'c', 'd'].map((m) => ({ model: `model-${m}`, text: say(n) }));
const right = (p: ReturnType<typeof of>) => p.lines.map((l) => (l.right ? l.x : l.x + measure(l.text, l.size, l.weight)));

describe('a picture of the answers', () => {
  it('holds the question, every model and every word when they fit', () => {
    const p = of('Do I tell her?', four(30)), all = p.lines.map((l) => l.text).join(' ');
    assert.ok(all.startsWith('Do I tell her?'));
    for (const a of four(30)) assert.ok(all.includes(a.model));
    assert.equal(all.match(/word29/g)?.length, 4);
    assert.equal(all.includes('\u2026'), false);
    assert.ok(all.includes('orrerynode.com/models') && all.endsWith('Orrery'));
  });

  it('stays inside its edges whatever is in it, and says where something was cut', () => {
    for (const n of [1, 2, 3, 4]) for (const words of [1, 60, 900]) for (const q of ['Why?', say(60), 'x'.repeat(400)]) {
      const p = of(q, four(words).slice(0, n)), what = `${n} answers of ${words} words, a question of ${q.length} letters`;
      assert.equal(p.width, WIDE);
      assert.ok(p.height >= LOW && p.height <= TALL, `${what}: ${p.height}`);
      assert.ok(Math.max(...right(p)) <= WIDE - 80, what);
      assert.ok(Math.max(...p.lines.map((l) => l.y)) < p.height, what);
      const foot = p.lines.at(-1)!, last = p.lines.filter((l) => l !== foot && l !== p.lines.at(-2)).at(-1)!;
      assert.ok(last.y < foot.y - 30, `${what}: the last answer ends above the foot`);
      assert.equal(p.lines.some((l) => l.text.endsWith('\u2026')), words === 900, what);
    }
  });

  it('draws short answers larger than long ones', () => {
    const size = (n: number) => of('Why?', four(n)).lines.find((l) => l.text.startsWith('word0'))!.size;
    assert.ok(size(8) > size(60) && size(60) > size(200));
  });

  it('breaks text without spaces, keeps the lines an answer had, and drops the marks around words', () => {
    assert.deepEqual(wrap('abcdefgh', 3, (t) => t.length), ['abc', 'def', 'gh']);
    assert.deepEqual(wrap('one two\n\n three', 7, (t) => t.length), ['one two', 'three']);
    assert.deepEqual(cut(['abc', 'def', 'ghi'], 2, 3, (t) => t.length), ['abc', 'de\u2026']);
    const p = of('Why?', [{ model: 'm', text: '**No.** Wait a day.\n- then *ask*' }]), all = p.lines.map((l) => l.text);
    assert.ok(all.includes('No. Wait a day.') && all.includes('\u2022 then ask'), all.join('|'));
  });

  it('shows who was in the wrong and not who they are, until whoever asked puts the names in', () => {
    const chat = '[19/12/2026, 18:02:11] Nina: you said yes\n[19/12/2026, 18:04:40] Daniel: I did not\n[19/12/2026, 18:05:40] Nina: call Marco, 020 7946 0321';
    const { hidden } = keepBack({ name: 'chat.txt', text: chat }), q = 'Is Nina right?', text = '**Daniel** is in the wrong. Nina has it in writing.';
    assert.deepEqual(names(q, text, hidden).map((h) => h.show), ['Nina', 'Daniel']);
    const out = onePicture(q, { model: 'gpt-oss-120b', text }, hidden);
    assert.deepEqual(out, { question: 'Is Person A right?', answers: [{ model: 'gpt-oss-120b', text: '**Person B** is in the wrong. Person A has it in writing.' }], where: '3 names and a phone number stayed in the browser. orrerynode.com/try' });
    const drawn = picture(out.question, out.answers, measure, out.where, 'Orrery').lines.map((l) => l.text).join(' ');
    assert.ok(drawn.includes('Person B is in the wrong') && !/Nina|Daniel|Marco|7946/.test(drawn), drawn);
    assert.deepEqual(onePicture(q, { model: 'gpt-oss-120b', text }, hidden, true), { question: q, answers: [{ model: 'gpt-oss-120b', text }], where: 'The AI read Person A for Nina. orrerynode.com/try' });
    // A name somebody chose to send is one they chose to show.
    assert.equal(onePicture(q, { model: 'm', text }, hidden!.map((h) => (h.show === 'Nina' ? { ...h, go: true as const } : h))).question, q);
    assert.deepEqual(onePicture('Why?', { model: 'm', text: 'So.' }, undefined), { question: 'Why?', answers: [{ model: 'm', text: 'So.' }], where: 'Asked with no account at orrerynode.com/try' });
    assert.deepEqual(names('Why?', 'So.', hidden), [], 'and there is nothing to choose where no name is in it');
  });

  it('draws the stand-ins in green where they stand, and moves nothing', () => {
    const put: [string, number, string][] = [];
    const on = { fillStyle: '', font: '', textAlign: '', textBaseline: '', fillRect() {}, measureText: (t: string) => ({ width: t.length * 10 }), fillText(t: string, x: number) { put.push([t, x, this.fillStyle]); } };
    const p = picture('Is Person A right?', [{ model: 'm', text: 'Ask Person B at [email 1].' }], measure, 'x', 'Orrery');
    paint(on as unknown as CanvasRenderingContext2D, p, 'sans');
    assert.deepEqual(put.filter(([t, , c]) => t && c === '#14f195').map(([t]) => t), ['Person A', 'm', 'Person B', '[email 1]']);
    assert.deepEqual(put.slice(0, 3), [['Is ', 88, '#f7f7f7'], ['Person A', 118, '#14f195'], [' right?', 198, '#f7f7f7']]);
    const size = (n: number) => of('Why?', four(n).slice(0, 1)).lines.find((l) => l.text.startsWith('word0'))!.size;
    assert.ok(size(12) === 58 && size(12) > size(300), 'one short answer is drawn large');
  });

  it('is on the page and on the first screen, and is handed the model and the words, not the computer or the price', () => {
    const button = src('components/SavePicture.tsx');
    assert.match(button, /onePicture\(askedOf\(run\.q\)\.q, \{ model: paid\.model, text: run\.text \}, hidden, real\)/);
    assert.match(button, /useState\(false\), paid/, 'the stand-ins are what it starts with');
    for (const p of ['components/TryBox.tsx', 'components/AskBar.tsx']) assert.match(src(p), /<SaveAnswer run=/, p);
    assert.match(src('components/TryBox.tsx'), /The picture and the link have your question in them, so whoever gets one can tell that you asked\./);
    const long = picture('Why?', [{ model: 'm', text: 'So.' }], measure, say(80), 'Orrery'), foot = long.lines.at(-2)!;
    assert.ok(foot.text.endsWith('\u2026') && foot.x + measure(foot.text, foot.size, 400) < WIDE - 280, 'a long line at the foot ends before the name');
  });

  it('is made in the browser from the words alone', () => {
    const button = src('components/SavePicture.tsx'), box = src('components/AskSeveral.tsx');
    assert.doesNotMatch(button + src('lib/picture.ts'), /fetch\(|sendBeacon|XMLHttpRequest|FormData|api\//);
    assert.match(box, /\[\{ model: m, text: cells\[m\]\.text \}\]/, 'no computer, no time and no price is handed to it');
    assert.match(box, /Your browser draws the picture, and this site never gets it\. Your question is in it: whoever sees it can tell that you asked, the computers that answered included\./);
    const post = new URL(`https://x.com/intent/post?${new URLSearchParams({ text: /text: '([^']+)'/.exec(button)![1].replaceAll('\\n', '\n') })}`);
    assert.match(post.searchParams.get('text')!, /^I put one question to several AI models at once on @OrreryNode\. No account\.\n\norrerynode\.com\/models$/);
  });
});
