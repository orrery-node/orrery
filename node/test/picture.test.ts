// The picture somebody can save of one question and its answers: everything is on it, nothing runs out of it, and it says
// neither who answered nor what that cost.
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cut, LOW, picture, TALL, WIDE, wrap, type Answer, type Measure } from '../../web/src/lib/picture.ts';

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

  it('is made in the browser from the words alone', () => {
    const button = src('components/SavePicture.tsx'), box = src('components/AskSeveral.tsx');
    assert.doesNotMatch(button + src('lib/picture.ts'), /fetch\(|sendBeacon|XMLHttpRequest|FormData|api\//);
    assert.match(box, /\[\{ model: m, text: cells\[m\]\.text \}\]/, 'no computer, no time and no price is handed to it');
    assert.match(box, /Your browser draws the picture, and this site never gets it\. Your question is in it: whoever sees it can tell that you asked, the computers that answered included\./);
    const post = new URL(`https://x.com/intent/post?${new URLSearchParams({ text: /text: '([^']+)'/.exec(button)![1].replaceAll('\\n', '\n') })}`);
    assert.match(post.searchParams.get('text')!, /^I put one question to several AI models at once on @OrreryNode\. No account\.\n\norrerynode\.com\/models$/);
  });
});
