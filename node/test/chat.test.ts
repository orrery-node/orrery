import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { leaving, withFile } from '../../web/src/lib/attach.ts';
import { sendersIn } from '../../web/src/lib/chat.ts';
import { findPrivate, keepBack } from '../../web/src/lib/findprivate.ts';
import { CHAT_QUESTIONS } from '../../web/src/lib/questions.ts';
import { unveil, unveiling, veil } from '../../web/src/lib/veil.ts';

// A chat saved out of a messenger: whoever speaks in it is somebody, whatever they are called and in whatever letters.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const file = (text: string) => ({ name: 'chat.txt', text });
const who = (text: string) => [...new Set(sendersIn(text).map((s) => s.who))];
const goes = (text: string) => leaving(keepBack(file(text))).text;

const CHATS: Record<string, string> = {
  'WhatsApp on an iPhone': '[21/12/2026, 22:14:03] Zuzka: did you tell him\n[21/12/2026, 22:15:40] Tolu Adeyemi: not yet, Zuzka',
  'WhatsApp on an iPhone, with the marks it leaves': '\u200e[12/21/26, 10:14:03\u202fPM] ~\u202fZuzka: \u200edid you tell him\n[12/21/26, 10:15:40\u202fPM] Tolu Adeyemi: not yet, Zuzka',
  'WhatsApp on Android': '12/21/26, 10:14 PM - Messages are end-to-end encrypted.\n12/21/26, 10:14 PM - Zuzka: did you tell him\n12/21/26, 10:15 PM - Tolu Adeyemi: not yet, Zuzka',
  'WhatsApp in German': '21.12.26, 22:14 - Zuzka: did you tell him\n21.12.26, 22:15 - Tolu Adeyemi: not yet, Zuzka',
  Telegram: 'Zuzka, [21/12/2026 22:14]\ndid you tell him\n\nTolu Adeyemi, [21/12/2026 22:15]\nnot yet, Zuzka',
  'KakaoTalk on a computer': '[Zuzka] [10:14 PM] did you tell him\n[Tolu Adeyemi] [10:15 PM] not yet, Zuzka',
  'KakaoTalk on a phone': 'Dec 21, 2026 at 10:14 PM, Zuzka : did you tell him\nDec 21, 2026 at 10:15 PM, Tolu Adeyemi : not yet, Zuzka',
  LINE: '22:14\tZuzka\tdid you tell him\n22:15\tTolu Adeyemi\tnot yet, Zuzka\n22:16\tZuzka\twhy',
  Discord: 'Zuzka \u2014 Today at 10:14 PM\ndid you tell him\nTolu Adeyemi \u2014 Today at 10:15 PM\nnot yet, Zuzka\nZuzka \u2014 Today at 10:16 PM\nwhy',
  Slack: 'Zuzka  10:14 PM\ndid you tell him\nTolu Adeyemi  10:15 PM\nnot yet, Zuzka\nZuzka  10:16 PM\nwhy',
};

describe('a chat', () => {
  for (const [from, text] of Object.entries(CHATS)) {
    it(`is known for what it is, from ${from}`, () => {
      assert.deepEqual(who(text), ['Zuzka', 'Tolu Adeyemi']);
      const out = goes(text);
      for (const s of ['Zuzka', 'Tolu', 'Adeyemi']) assert.ok(!out.includes(s), `${s} went along: ${out}`);
      assert.ok(out.includes('Person A') && out.includes('Person B') && /did you tell him/.test(out) && /not yet, Person A/.test(out), out);
      assert.equal(keepBack(file(text)).chat, true);
    });
  }

  it('is not what a log, a timetable, minutes or a transcript is', () => {
    const others = {
      'a log': '[2026-12-21, 18:02:11] ERROR: disk full\n[2026-12-21, 18:02:12] WARN: retrying',
      'an app\u2019s log': '[21/12/2026, 18:02:11] production.ERROR: no such table\n[21/12/2026, 18:02:12] production.INFO: done',
      'a server\u2019s log': '2026-12-21 18:02:11 - nginx: started\n2026-12-21 18:02:12 - sshd: listening',
      'a timetable': 'Breakfast  8:00 AM\nLunch  12:30 PM\nDinner  7:00 PM',
      'a letter': 'Dear Zuzka,\nThe meeting is on 21/12/2026, 18:00: please come.\nBest,\nTolu',
      'one line': '[21/12/2026, 22:14:03] Zuzka: hello',
    };
    for (const [what, text] of Object.entries(others)) assert.deepEqual(sendersIn(text), [], what);
    assert.equal(keepBack(file(others['a timetable'])).chat, undefined);
    assert.ok(goes(others['a log']).includes('ERROR'));
  });

  it('keeps a name back that is also an ordinary word, once somebody by that name speaks', () => {
    const out = goes('[21/12/2026, 22:14:03] Grace Holloway: hi\n[21/12/2026, 22:15:40] Mark: hi Grace\n[21/12/2026, 22:16:40] Will: is Mark coming');
    for (const s of ['Grace', 'Holloway', 'Mark', 'Will:']) assert.ok(!out.includes(s), `${s} went along: ${out}`);
  });

  it('takes the whole of what somebody is saved as, and knows them by a part of it', () => {
    const out = goes("[21/12/2026, 22:14:03] Jean-Luc d'Arcy: hi\n[21/12/2026, 22:15:40] Nina from the gym: Jean-Luc, no\n[21/12/2026, 22:16:40] nina_k: @Nina hello");
    assert.equal(out, '[21/12/2026, 22:14:03] Person A: hi\n[21/12/2026, 22:15:40] Person B: Person A, no\n[21/12/2026, 22:16:40] Person C: @Person B hello');
  });

  it('leaves a mother a mother: what somebody is to you leads to nobody, and is what the quarrel is about', () => {
    const out = goes('[21/12/2026, 22:14:03] Mum \u2764\ufe0f: you promised\n[21/12/2026, 22:15:40] Me: I know\n[21/12/2026, 22:16:02] Uncle Zsolt: ask Mum\n[21/12/2026, 22:16:40] +44 7911 123456: who is this\n[21/12/2026, 22:17:40] Family Chat: Chat renamed');
    assert.ok(out.includes('Mum \u2764\ufe0f: you promised') && out.includes('Me: I know') && out.includes('ask Mum') && /Uncle Person A: /.test(out), out);
    assert.ok(!/Zsolt|7911/.test(out) && out.endsWith('Family Chat: Chat renamed'), out);
  });

  it('knows whoever speaks in letters it has no list of names for', () => {
    const ko = keepBack(file('[\ud669\uc7ac\ud604] [\uc624\ud6c4 10:14] \ud1a0\uc694\uc77c\uc5d0 \uac04\ub2e4\uace0 \ud588\uc796\uc544\n[\ubc15\uc11c\uc724] [\uc624\ud6c4 10:15] \uc7ac\ud604\uc544 \ub098 \uadf8\ub7f0 \ub9d0 \ud55c \uc801 \uc5c6\uc5b4\n[\ud669\uc7ac\ud604] [\uc624\ud6c4 10:16] \uc11c\uc724\uc774\uac00 \uadf8\ub7ac\uc5b4, \ubc15\uc11c\uc724\uc774'));
    assert.deepEqual(ko.hidden!.map((h) => [h.as, h.show]), [['Person A', '\ud669\uc7ac\ud604'], ['Person B', '\ubc15\uc11c\uc724']]);
    assert.equal(leaving(ko).text, '[Person A] [\uc624\ud6c4 10:14] \ud1a0\uc694\uc77c\uc5d0 \uac04\ub2e4\uace0 \ud588\uc796\uc544\n[Person B] [\uc624\ud6c4 10:15] Person A\uc544 \ub098 \uadf8\ub7f0 \ub9d0 \ud55c \uc801 \uc5c6\uc5b4\n[Person A] [\uc624\ud6c4 10:16] Person B\uc774\uac00 \uadf8\ub7ac\uc5b4, Person B\uc774');
    const phone = '2026\ub144 12\uc6d4 21\uc77c \uc624\ud6c4 10:14, \ud669\uc7ac\ud604 : \uc5b4\ub514\uc57c\n2026\ub144 12\uc6d4 21\uc77c \uc624\ud6c4 10:15, \ubc15\uc11c\uc724 : \uc9d1';
    assert.deepEqual(who(phone), ['\ud669\uc7ac\ud604', '\ubc15\uc11c\uc724']);
    const zh = goes('[2026/12/21, 22:14:03] 小明: 你说过你会来\n[2026/12/21, 22:15:40] 王芳: 我没有告诉小明这件事');
    assert.ok(!/小明|王芳/.test(zh) && /我没有告诉Person A这件事/.test(zh), zh);
    const ru = goes('[21.12.2026, 22:14:03] Олег: ты обещал\n[21.12.2026, 22:15:40] Света: Олег, нет');
    assert.ok(!/Олег|Света/.test(ru), ru);
    // A name inside a longer Korean word is that word.
    assert.equal(veil('\uc88b\uc740\uc9c0 \ubaa8\ub974\uaca0\uc5b4, \uc740\uc9c0\uc57c', [{ kind: 'name', as: 'Person A', show: '\uc740\uc9c0', words: ['\uc740\uc9c0'] }]), '\uc88b\uc740\uc9c0 \ubaa8\ub974\uaca0\uc5b4, Person A\uc57c');
  });

  it('is asked about as a chat, with questions people have about one', () => {
    const chat = keepBack(file(CHATS.Telegram));
    assert.match(withFile('Who is right?', leaving(chat)), /^Who is right\?\n\nThe chat I am asking about:\nPerson A, \[/);
    assert.ok(CHAT_QUESTIONS.length === 3 && CHAT_QUESTIONS.every((q) => q.length < 40 && q.endsWith('?')));
    assert.match(src('components/TryBox.tsx'), /file\?\.chat \? CHAT_QUESTIONS/);
    assert.match(src('components/AskBar.tsx'), /file\?\.chat \? CHAT_QUESTIONS : (?:file\?\.mail \? MAIL_QUESTIONS : )?(?:file\?\.twice \? VERSION_QUESTIONS : )?(?:file && statementOf\(file\) \? STATEMENT_QUESTIONS : )?FILE_QUESTIONS/);
    assert.match(src('components/KeptBack.tsx'), /only knows who is speaking/);
  });

  it('is looked through in no time, and so is a long text that is not one', () => {
    const long = Array.from({ length: 12_000 }, (_, i) => `[21/12/2026, 22:14:03] ${i % 2 ? 'Zuzka' : 'Tolu'}: message ${i} for ${i % 2 ? 'Tolu' : 'Zuzka'}`).join('\n');
    for (const text of [long, 'a '.repeat(450_000), '12:14 '.repeat(150_000), '[21/12/2026, '.repeat(70_000), '\ud669\uc7ac\ud604 '.repeat(200_000)]) {
      const t = performance.now();
      sendersIn(text);
      assert.ok(performance.now() - t < 1500, `${text.slice(0, 20)} took ${Math.round(performance.now() - t)} ms`);
    }
    assert.ok(!/Zuzka|Tolu/.test(goes(long)));
  });
});

describe('an answer in another language', () => {
  const hidden = [{ kind: 'name' as const, as: 'Person A', show: 'Nina', words: ['Nina'] }, { kind: 'company' as const, as: 'Company A', show: 'Kestrel Labs', words: ['Kestrel Labs'] }];
  const said: [string, string][] = [
    ['Person A\ub294 \uc57d\uc18d\uc744 \uc9c0\ucf30\uace0, Company A\uc5d0\uc11c\ub3c4 Person A\uc758 \ub9d0\uc774 \ub9de\uc2b5\ub2c8\ub2e4.', 'Nina\ub294 \uc57d\uc18d\uc744 \uc9c0\ucf30\uace0, Kestrel Labs\uc5d0\uc11c\ub3c4 Nina\uc758 \ub9d0\uc774 \ub9de\uc2b5\ub2c8\ub2e4.'],
    ['我认为Person A是对的。', '我认为Nina是对的。'],
    ['Person Aさんが正しいです。', 'Ninaさんが正しいです。'],
    ['Прав Person A, а не Company A.', 'Прав Nina, а не Kestrel Labs.'],
    ['Person Ab and XPerson A are nobody.', 'Person Ab and XPerson A are nobody.'],
  ];
  it('gets the names back too, with an ending written onto them', () => {
    for (const [from, to] of said) assert.equal(unveil(from, hidden), to);
  });
  it('gets them back while it is still coming, wherever it is cut', () => {
    for (const [from, to] of said) {
      for (let cut = 1; cut < from.length; cut++) {
        const u = unveiling(hidden);
        assert.equal(u.more(from.slice(0, cut)) + u.more(from.slice(cut)) + u.end(), to, `cut at ${cut}`);
      }
    }
  });
  it('says nothing is found where nothing is', () => assert.deepEqual(findPrivate('\ud1a0\uc694\uc77c\uc5d0 \ub9cc\ub098\uc790'), []));
});
