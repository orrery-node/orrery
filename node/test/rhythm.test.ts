import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { latest, PAUSE, rhythmIn, rhythmText, saidIn, sayWait } from '../../web/src/lib/rhythm.ts';
import { attachWords, FILE_BYTES, leaving, questionsFor, rhythmOf, wentWith, withFile } from '../../web/src/lib/attach.ts';
import { keepBack, withCapitals } from '../../web/src/lib/namesin.ts';
import { CHAT_QUESTIONS, RHYTHM_QUESTIONS } from '../../web/src/lib/questions.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
const SAMPLE = readFileSync(new URL('../../web/public/samples/chat.txt', import.meta.url), 'utf8');
const day = (at: number) => new Date(at).toISOString().slice(0, 16);
/** A chat of many short days between two people, in whatever way a line begins. */
const many = (line: (d: number, h: number, who: string, text: string) => string, n = 20) => Array.from({ length: n }, (_, i) => line(1 + Math.floor(i / 2), 9 + i % 2, i % 2 ? 'Aoife' : 'Tom\u00e1s', i % 2 ? 'fine' : 'how are you?')).join('\n');

describe('what the times of a chat say', () => {
  it('reads when each message was sent, however the messenger writes it', () => {
    const two = (n: number) => String(n).padStart(2, '0');
    const ways: Record<string, string> = {
      'WhatsApp on an iPhone': many((d, h, w, t) => `[${two(d)}/12/2026, ${two(h)}:14:03] ${w}: ${t}`),
      'WhatsApp on Android': many((d, h, w, t) => `12/${d}/26, ${h}:14 AM - ${w}: ${t}`),
      'Telegram': many((d, h, w, t) => `${w}, [${two(d)}/12/2026 ${two(h)}:14]\n${t}\n`),
      'KakaoTalk on a phone': many((d, h, w, t) => `Dec ${d}, 2026 at ${h}:14 AM, ${w} : ${t}`),
      'KakaoTalk in Korean': many((d, h, w, t) => `2026\ub144 12\uc6d4 ${d}\uc77c \uc624\uc804 ${h}:14, ${w} : ${t}`),
      'KakaoTalk on a computer': Array.from({ length: 10 }, (_, i) => `--------------- 2026\ub144 12\uc6d4 ${i + 1}\uc77c \uc6d4\uc694\uc77c ---------------\n[Tom\u00e1s] [\uc624\uc804 9:14] how are you?\n[Aoife] [\uc624\uc804 10:14] fine`).join('\n'),
      'LINE': Array.from({ length: 10 }, (_, i) => `2026/12/${two(i + 1)}(Mon)\n09:14\tTom\u00e1s\thow are you?\n10:14\tAoife\tfine`).join('\n'),
    };
    for (const [name, text] of Object.entries(ways)) {
      const said = saidIn(text);
      assert.equal(said.length, 20, name);
      assert.deepEqual([said[0].who, day(said[0].at), said[0].text], ['Tom\u00e1s', '2026-12-01T09:14', 'how are you?'], name);
      assert.deepEqual([said[19].who, day(said[19].at), said[19].text], ['Aoife', '2026-12-10T10:14', 'fine'], name);
    }
  });

  it('tells the third of April from the fourth of March by the rest of the chat', () => {
    const of = (days: string[]) => saidIn(days.flatMap((d) => [`[${d}, 09:00:00] A: one`, `[${d}, 10:00:00] B: two`]).join('\n')).map((s) => day(s.at).slice(0, 10));
    assert.equal(of(['03/04/2026', '28/04/2026'])[0], '2026-04-03');
    assert.equal(of(['03/04/2026', '04/28/2026'])[0], '2026-03-04');
    // No number over twelve: the days go forward one way only.
    assert.equal(of(['03/04/2026', '01/05/2026'])[0], '2026-04-03');
    assert.equal(of(['03/04/2026', '05/01/2026'])[0], '2026-03-04');
  });

  it('keeps a message of several lines in one piece and leaves out what the messenger says itself', () => {
    const said = saidIn(['[01/12/2026, 09:00:00] Tess: \u200eMessages and calls are end-to-end encrypted. Only people in this chat can read them.', '[01/12/2026, 09:01:00] Tess: first', 'second: line', '[01/12/2026, 09:02:00] Rowan changed the group name', '[01/12/2026, 09:03:00] Rowan: \u200eimage omitted'].join('\n'));
    assert.deepEqual(said.map((s) => [s.who, s.text]), [['Tess', 'first\nsecond: line'], ['Rowan', 'image omitted']]);
  });

  it('counts who starts, who waits, what was left and the silence', () => {
    const at = (d: number, h: number, m: number) => `[${String(d).padStart(2, '0')}/05/2026, ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00]`;
    const r = rhythmIn([
      `${at(1, 9, 0)} Tess: hi`, `${at(1, 9, 4)} Rowan: hi`, `${at(1, 9, 5)} Tess: lunch?`, `${at(1, 9, 45)} Rowan: yes`, `${at(1, 9, 46)} Tess: good`,
      `${at(2, 9, 0)} Tess: you there?`, `${at(2, 9, 1)} Tess: hello?`, `${at(3, 9, 0)} Rowan: sorry, slept`, `${at(3, 9, 1)} Tess: ok`, `${at(3, 9, 9)} Rowan: ok`, `${at(3, 9, 10)} Tess: soup`, `${at(3, 9, 30)} Rowan: yes`,
      `${at(20, 9, 0)} Rowan: hey. sorry`, `${at(20, 9, 1)} Tess: hey`, `${at(20, 9, 2)} Rowan: still friends?`,
    ].join('\n'))!;
    assert.equal(r.talks, 4);
    const [rowan, tess] = ['Rowan', 'Tess'].map((w) => r.people.find((p) => p.who === w)!);
    assert.deepEqual([tess.starts, rowan.starts], [2, 2]);
    assert.deepEqual([rowan.sorry, tess.sorry], [2, 0]);
    // 4, 40, 8, 20 and 1 minutes: one long wait doesn't make somebody slow, and a night isn't an answer.
    assert.equal(rowan.wait, 8);
    assert.deepEqual(r.left.map((l) => [l.who, l.text]), [['Tess', 'you there?'], ['Tess', 'hello?']]);
    assert.deepEqual([day(r.quiet!.from), day(r.quiet!.to), r.quiet!.broke], ['2026-05-03T09:30', '2026-05-20T09:00', 'Rowan']);
    // The last question may still get its answer.
    assert.ok(!r.left.some((l) => l.text === 'still friends?'));
    assert.equal(PAUSE, 6 * 3_600_000);
  });

  it('says nothing about a few lines, one person, or lines without a day', () => {
    assert.equal(rhythmIn('[01/12/2026, 09:00:00] A: hi\n[01/12/2026, 09:01:00] B: hi'), null);
    assert.equal(rhythmIn(many((d, h, _w, t) => `[${d}/12/2026, ${h}:14:03] A: ${t}`)), null);
    assert.equal(rhythmIn(many((_d, h, w, t) => `[${w}] [${h}:14 AM] ${t}`)), null);
    assert.equal(rhythmIn('A lease.\n\n1. The tenant pays on the first.\n'.repeat(40)), null);
    assert.equal(rhythmIn(Array.from({ length: 40 }, (_, i) => `2026-12-${String(1 + i % 28).padStart(2, '0')} 09:00:00 ERROR worker: failed`).join('\n')), null);
  });

  it('reads the made-up chat of the page', () => {
    const r = rhythmIn(SAMPLE)!;
    assert.deepEqual(r.people.map((p) => p.who), ['Tess', 'Rowan']);
    assert.equal(r.people.reduce((n, p) => n + p.said, 0), r.said.length);
    assert.equal(r.people.reduce((n, p) => n + p.starts, 0), r.talks);
    assert.equal(r.quiet!.broke, 'Rowan');
    assert.equal(r.left[r.left.length - 1].text, 'are you serious?');
    assert.ok(r.people[0].starts > 2 * r.people[1].starts);
  });

  it('goes along with the question under stand-ins, before the chat itself', () => {
    const file = keepBack(attachWords('chat.txt', SAMPLE));
    assert.ok(file.chat); assert.ok(rhythmOf(file));
    assert.deepEqual([...questionsFor(file)], [...RHYTHM_QUESTIONS]);
    const went = wentWith(file, RHYTHM_QUESTIONS[0]), whole = withFile(RHYTHM_QUESTIONS[0], leaving(file));
    assert.match(went, /^\d+ messages from 2 March 2026 to 12 June 2026, in \d+ conversations\.\nPerson A: /);
    assert.match(went, /The chat itself[^\n]+\n\n\[02\/03\/2026, 19:16:40\] Person A: /);
    for (const t of [went, whole]) assert.doesNotMatch(t, /Tess|Rowan/i);
    assert.match(whole, /The chat I am asking about:\n/);
    assert.equal(leaving(leaving(file)).rhythm, leaving(file).rhythm);
    // A chat with no days in it is asked about as before.
    const bare = keepBack(attachWords('chat.txt', many((_d, h, w, t) => `[${w}] [${h}:14 AM] ${t}`)));
    assert.ok(bare.chat); assert.deepEqual([...questionsFor(bare)], [...CHAT_QUESTIONS]);
  });

  it('keeps back a name that somebody wrote without a capital', () => {
    const chat = many((d, h, w, t) => `[${String(d).padStart(2, '0')}/12/2026, 0${h % 10}:14:03] ${w}: ${t}`), said = (t: string) => wentWith(keepBack(attachWords('chat.txt', `${chat}\n[11/12/2026, 09:00:00] Aoife: ${t}`)), 'x').split('\n').at(-1)!;
    assert.equal(said('tom\u00e1s?? are you there'), '[11/12/2026, 09:00:00] Person B: Person A?? are you there');
    assert.match(said("you can't say that, aoife's mum heard"), /Person B's mum heard$/);
    assert.match(said('ask daniel about it'), /ask Person C about it$/);
    // What is a word stays one, an address stays whole, and nothing is done to a text that is no chat.
    assert.match(said('he will, in may, if the rose is out'), /he will, in may, if the rose is out$/);
    assert.equal(withCapitals('ask daniel about it'), 'ask daniel about it');
    assert.match(withCapitals(`${chat}\n[11/12/2026, 09:00:00] Aoife: see daniel.example.com and daniel-at-work`), /see daniel\.example\.com and daniel-at-work$/);
    // Somebody called Will is found where he speaks, and "will" is still what somebody does.
    const will = keepBack(attachWords('chat.txt', chat.replaceAll('Aoife', 'Will') + '\n[11/12/2026, 09:00:00] Will: I will'));
    assert.match(wentWith(will, 'x'), /Person B: I will$/);
    assert.match(src('components/useAsk.ts'), /const finder = \(\) => import\('@\/lib\/namesin'\)/);
  });

  it('sends the end of a long chat, and for a question of their own what is closest to it before that', () => {
    const old = '[01/01/2026, 09:00:00] Tess: the cottage key is under the blue pot', filler = Array.from({ length: 900 }, (_, i) => `[${String(2 + Math.floor(i / 40)).padStart(2, '0')}/01/2026, ${String(8 + Math.floor((i % 40) / 4)).padStart(2, '0')}:${String((i % 4) * 9).padStart(2, '0')}:00] ${i % 2 ? 'Rowan' : 'Tess'}: nothing much happened in hour number ${i}`);
    const file = keepBack(attachWords('chat.txt', [old, ...filler].join('\n'))), size = (t: string) => new TextEncoder().encode(JSON.stringify(t)).length;
    const first = wentWith(file, RHYTHM_QUESTIONS[2]), own = wentWith(file, 'Where is the cottage key, under which pot?');
    for (const t of [first, own]) { assert.ok(size(t) <= FILE_BYTES + 60, `${size(t)}`); assert.match(t, /hour number 899$/); assert.match(t, /^901 messages/); }
    assert.doesNotMatch(first, /blue pot/); assert.match(own, /blue pot/);
    assert.match(latest([old, 'more of it', ...filler].join('\n'), 2_000), /^\[\d\d\/01\/2026/);
  });

  it('says how long in the words somebody would use', () => {
    assert.deepEqual([0.4, 1, 41, 89, 120, 150].map(sayWait), ['under a minute', '1 minute', '41 minutes', '89 minutes', '2 hours', '2.5 hours']);
  });

  it('has a page with a chat to try, and sends nothing anywhere', () => {
    const page = src('app/chat/page.tsx'), beat = src('components/Beat.tsx');
    assert.match(page, /<TryBox chat \/>/);
    assert.match(src('components/Attach.tsx'), /import\('@\/lib\/samplechat'\)/);
    assert.match(src('components/KeptBack.tsx'), /\{rhythm && <Beat r=\{rhythm\} \/>\}/);
    for (const t of [beat, src('lib/rhythm.ts'), src('lib/clock.ts')]) assert.doesNotMatch(t, /fetch\(|localStorage|sessionStorage|XMLHttp|sendBeacon|console\./);
  });
});
