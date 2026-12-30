import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it, mock } from 'node:test';
import { earOf, getLanguage, hears, lineOf, listen, nameOf, QUIET_MS, readOut, tellsVoices, tongues, toReadIn, toSay, Unsure, voiceFor, writtenIn, type Ended, type Hears } from '../../web/src/lib/aloud.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');

type State = 'available' | 'downloadable' | 'downloading' | 'unavailable';
/** A browser that writes speech down by itself, as the standard describes it. */
function browser(has: Record<string, State>, { poor = false, lies = false }: { /** Has no ear for whole sentences. */ poor?: boolean; /** Won't be told where to do it. */ lies?: boolean } = {}) {
  const log: string[] = [], made: InstanceType<typeof Ear>[] = [];
  class Ear {
    static available(o: { langs: string[]; processLocally?: boolean; quality?: string }): Promise<string> {
      log.push(`available ${o.langs} ${o.processLocally} ${o.quality ?? '-'}`);
      return Promise.resolve(poor && o.quality ? 'unavailable' : has[o.langs[0]!] ?? 'unavailable');
    }
    static install(o: { langs: string[]; processLocally?: boolean }): Promise<boolean> {
      log.push(`install ${o.langs} ${o.processLocally}`);
      if (has[o.langs[0]!] !== 'downloadable') return Promise.resolve(false);
      has[o.langs[0]!] = 'available';
      return Promise.resolve(true);
    }
    lang = ''; continuous = false; interimResults = false; quality = 'command';
    onstart: (() => void) | null = null; onresult: ((e: unknown) => void) | null = null; onerror: ((e: { error: string }) => void) | null = null; onend: (() => void) | null = null;
    #local = false;
    get processLocally() { return this.#local; }
    set processLocally(v: boolean) { if (!lies) this.#local = v; }
    constructor() { made.push(this); }
    start() { log.push(`start ${this.lang} ${this.processLocally} ${this.quality}`); }
    /** Somebody has said yes to the microphone. */
    yes() { this.onstart?.(); }
    /** Told to stop, it still has the last word to give. */
    slow: string[] | null = null;
    stop() { log.push('stop'); if (!this.slow) this.onend?.(); }
    abort() { log.push('abort'); this.onerror?.({ error: 'aborted' }); this.onend?.(); }
    hear(...lines: string[]) { this.onresult?.({ results: lines.map((transcript, i) => ({ 0: { transcript }, isFinal: i < lines.length - 1 })) }); }
  }
  return { w: { SpeechRecognition: Ear }, log, made };
}
const HERE: Hears = { lang: 'en-US', here: true, well: true };
const talk = (b: ReturnType<typeof browser>, h: Hears = HERE) => {
  const lines: string[] = [], ends: Ended[] = [];
  let opened = 0;
  const l = listen(b.w, h, { open: () => { opened++; }, words: (x) => lines.push(x), end: (w) => ends.push(w) });
  return { ...l, lines, ends, opened: () => opened, rec: b.made.at(-1)! };
};

describe('a question said out loud', () => {
  it('counts a browser only when it can be told to write speech down on the device', async () => {
    const good = browser({ 'en-US': 'available' });
    assert.ok(earOf(good.w));
    assert.ok(earOf({ webkitSpeechRecognition: good.w.SpeechRecognition }));
    assert.equal(earOf({}), null);
    // One that knows how to write speech down and not where: the sound would go to whoever makes it.
    class Old { static available() { return Promise.resolve('available'); } static install() { return Promise.resolve(true); } start() {} }
    assert.equal(earOf({ SpeechRecognition: Old }), null);
    assert.equal(earOf({ webkitSpeechRecognition: class { processLocally = false; } }), null);
    assert.equal(await hears({ SpeechRecognition: Old }, ['en-US']), null);
  });

  it('looks for the reader\u2019s own language first, and always for it on the device', async () => {
    assert.deepEqual(tongues(['ko', 'en']), ['ko-KR', 'en-US']);
    assert.deepEqual(tongues(['en-GB', 'fr-CA']), ['en-GB', 'en-US', 'fr-CA', 'fr-FR']);
    assert.deepEqual(tongues(['not a language', 'pt']), ['pt-BR', 'en-US']);
    assert.deepEqual(tongues([]), ['en-US']);
    const b = browser({ 'en-US': 'available', 'de-DE': 'downloadable' });
    assert.deepEqual(await hears(b.w, ['de-AT', 'en-US']), { lang: 'de-DE', here: false, well: true });
    assert.deepEqual(await hears(b.w, ['ko-KR']), { lang: 'en-US', here: true, well: true });
    assert.equal(await hears(browser({}).w, ['ko-KR']), null);
    assert.deepEqual(await hears(browser({ 'en-US': 'available' }, { poor: true }).w, ['en-US']), { lang: 'en-US', here: true, well: false });
    // A browser that had no answer has not said no.
    const w = { SpeechRecognition: class extends browser({}).w.SpeechRecognition { static override available() { return Promise.reject(new Error('busy')); } } };
    await assert.rejects(() => hears(w, ['en-US']), Unsure);
    assert.ok(b.log.length > 3);
    for (const l of b.log) assert.match(l, /^available \S+ true /);
  });

  it('gets a language only when it is asked to', async () => {
    const b = browser({ 'fr-FR': 'downloadable' }), h = (await hears(b.w, ['fr']))!;
    assert.equal(h.here, false);
    assert.ok(!b.log.some((l) => l.startsWith('install')));
    assert.equal(await getLanguage(b.w, h), true);
    assert.equal(b.log.at(-1), 'install fr-FR true');
    assert.equal((await hears(b.w, ['fr']))!.here, true);
    assert.equal(await getLanguage(b.w, { ...h, lang: 'xx-XX' }), false);
    assert.equal(await getLanguage({}, h), false);
    assert.equal(nameOf('fr-FR'), 'French');
    // The way some phones write theirs, which is no name of a language to a browser.
    assert.equal(nameOf('zh_CN_#Hans'), 'Chinese');
    assert.equal(nameOf('?!'), '?!');
  });

  it('writes down as it is said, and never starts one that won\u2019t stay on the device', () => {
    const b = browser({ 'en-US': 'available' }), t = talk(b);
    assert.equal(b.log.at(-1), 'start en-US true dictation');
    assert.ok(t.rec.continuous && t.rec.interimResults);
    t.rec.hear('can my landlord');
    t.rec.hear('Can my landlord keep the deposit?', ' he says the');
    assert.deepEqual(t.lines, ['can my landlord', 'Can my landlord keep the deposit? he says the']);
    t.drop();
    t.drop();
    t.stop();
    assert.deepEqual(t.ends, ['done']);
    assert.equal(b.log.filter((l) => l === 'abort').length, 1);
    assert.ok(!b.log.includes('stop'));
    t.rec.hear('and something after that');
    assert.equal(t.lines.length, 2);

    const lies = browser({ 'en-US': 'available' }, { lies: true }), no = talk(lies);
    assert.deepEqual(no.ends, ['failed']);
    assert.ok(!lies.log.some((l) => l.startsWith('start')));
  });

  it('takes the last words along when somebody presses stop, and waits for them only so long', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const b = browser({}), t = talk(b);
      t.rec.yes();
      t.rec.slow = [];
      t.rec.hear('can he keep');
      t.stop();
      t.stop();
      assert.deepEqual([t.ends, b.log.filter((l) => l === 'stop').length], [[], 1]);
      t.rec.hear('Can he keep the deposit?');
      t.rec.onend?.();
      assert.deepEqual([t.ends, t.lines.at(-1)], [['done'], 'Can he keep the deposit?']);
      const stuck = talk(b);
      stuck.rec.yes();
      stuck.rec.slow = [];
      stuck.rec.hear('one');
      stuck.stop();
      // The last words don't buy it another eight seconds, and neither does a yes that comes late.
      stuck.rec.yes();
      stuck.rec.hear('one two');
      mock.timers.tick(2_000);
      assert.deepEqual([stuck.ends, b.log.at(-1)], [['done'], 'abort']);
    } finally { mock.timers.reset(); }
  });

  it('turns the microphone off by itself when nobody says anything more', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const b = browser({}), t = talk(b);
      // Somebody who still looks at the browser's question is not silent.
      mock.timers.tick(QUIET_MS * 5);
      assert.deepEqual([t.ends, t.opened()], [[], 0]);
      t.rec.yes();
      assert.equal(t.opened(), 1);
      mock.timers.tick(QUIET_MS - 1);
      t.rec.hear('one');
      mock.timers.tick(QUIET_MS - 1);
      assert.deepEqual(t.ends, []);
      // A noise is a result with no new word in it.
      t.rec.hear('one');
      t.rec.hear('one', ' ');
      mock.timers.tick(1);
      assert.deepEqual([t.ends, t.lines], [['quiet'], ['one']]);
      const silent = talk(b);
      silent.rec.yes();
      mock.timers.tick(QUIET_MS);
      assert.deepEqual(silent.ends, ['nothing']);
      assert.deepEqual(silent.lines, []);
    } finally { mock.timers.reset(); }
  });

  it('says why it ended', () => {
    for (const [error, why] of [['not-allowed', 'refused'], ['audio-capture', 'no-mic'], ['no-speech', 'nothing'], ['service-not-allowed', 'failed'], ['language-not-supported', 'failed']] as const) {
      const t = talk(browser({}));
      t.rec.onerror?.({ error });
      t.rec.onend?.();
      assert.deepEqual(t.ends, [why], error);
    }
    // It heard something and then nothing: that is no failure to hear.
    const some = talk(browser({}));
    some.rec.hear('one');
    some.rec.onerror?.({ error: 'no-speech' });
    some.rec.onend?.();
    assert.deepEqual(some.ends, ['quiet']);
    const E = browser({}).w.SpeechRecognition;
    const t: Ended[] = [];
    listen({ SpeechRecognition: class extends E { override start() { throw new Error('already started'); } } }, HERE, { words() {}, end: (w) => t.push(w) });
    assert.deepEqual(t, ['failed']);
  });

  it('puts what was heard together the way the language is written', () => {
    const r = (...l: string[]) => l.map((transcript) => ({ 0: { transcript }, isFinal: true }));
    assert.equal(lineOf(r(' one ', '', 'two'), 'en-US'), 'one two');
    assert.equal(lineOf(r('\u5927\u5bb6\u3055\u3093', '\u304c'), 'ja-JP'), '\u5927\u5bb6\u3055\u3093\u304c');
    assert.equal(lineOf(r(), 'en-US'), '');
  });

  it('is in both fields of the question page, with a button only where the browser can', () => {
    const box = src('components/TryBox.tsx'), mic = src('components/useMic.tsx'), lib = src('lib/aloud.ts');
    assert.match(box, /const mic = useMic\(own, setOwn, [^;]*, micMore = useMic\(more, setMore, /);
    for (const x of ['{mic.button}', '{mic.line}', '{micMore.button}', '{run.paid && micMore.line}']) assert.ok(box.includes(x), x);
    assert.match(mic, /here = can && known !== 'nothing' && !\(gaveUp && way\),/);
    assert.match(mic, /if \(why === 'failed'\) giveUp\(\);/, 'what failed once on the device is not offered again and again');
    assert.match(mic, /button: \(here \|\| way\) && \(/);
    assert.match(mic, /line: \(can \|\| way \|\| says\) && \(/);
    // Nothing asks by itself, nothing is kept, and nothing here could send a sound anywhere: that is useTape's, after a yes.
    assert.doesNotMatch(mic + lib, /fetch\(|XMLHttp|WebSocket|MediaRecorder|getUserMedia|localStorage|sessionStorage|sendBeacon/);
    assert.doesNotMatch(mic, /submit|send\(/);
    // Off when somebody types, asks, turns to another tab, leaves the page, or puts the talk out of sight.
    assert.match(mic, /if \(document\.hidden\) gone\(\)/);
    assert.match(mic, /const gone = \(\) => \{ changed\.current\+\+; ear\.current\?\.drop\(\); tape\.drop\(\); \};\s+const typed = \(\) => \{ gone\(\); tape\.typed\(\); \};/);
    assert.match(mic, /away\.current = true; ear\.current\?\.drop\(\);/);
    assert.match(mic, /const left = \(since: number\) => changed\.current !== since \|\| blocked\.current \|\| document\.hidden;/);
    assert.equal(mic.match(/left\(was\)/g)?.length, 2, 'after asking the browser, and after asking who can listen');
    for (const x of ['mic.typed(); setOwn(e.target.value)', 'micMore.typed(); setMore(e.target.value)', 'off: unseen || busy || status?.online === false || !!run', 'off: unseen || busy || !run?.paid']) assert.ok(box.includes(x), x);
    assert.match(src('components/AskSeveral.tsx'), /<TryBox [^>]*away=\{!talking\}/);
    // Asking a browser before anybody pressed brings some of them down.
    assert.doesNotMatch(/useEffect\(\(\) => \{\s+away\.current = false;[^]*?\}, \[\]\);/.exec(mic)![0], /hears/);
  });
});

const voice = (name: string, lang: string, localService = true, dflt = false) => ({ name, lang, localService, default: dflt });

describe('an answer read out', () => {
  it('knows what language it is in', () => {
    const says: Record<string, string> = {
      en: 'Yes, but only for damage that is more than normal wear. Ask for the list in writing, and keep a copy of it.',
      es: 'S\u00ed, pero solo por los da\u00f1os que no son del uso normal. Pida la lista por escrito.',
      fr: 'Oui, mais seulement pour les d\u00e9g\u00e2ts qui ne sont pas d\u2019usure. Demandez la liste et gardez une copie dans vos papiers.',
      de: 'Ja, aber nur f\u00fcr Sch\u00e4den, die nicht normal sind. Verlangen Sie die Liste und bewahren Sie das auf.',
      it: 'S\u00ec, ma solo per i danni che non sono di usura normale. Chieda la lista con una copia.',
      pt: 'Sim, mas s\u00f3 para os danos que n\u00e3o s\u00e3o do uso normal. Pe\u00e7a a lista com uma c\u00f3pia.',
      nl: 'Ja, maar alleen voor schade die niet normaal is. Vraag om de lijst en bewaar het.',
      vi: '\u0110\u01b0\u1ee3c, nh\u01b0ng ch\u1ec9 cho h\u01b0 h\u1ecfng kh\u00f4ng ph\u1ea3i l\u00e0 hao m\u00f2n c\u1ee7a s\u1eed d\u1ee5ng.',
      ko: '\ub124, \ud558\uc9c0\ub9cc \ubcf4\ud1b5\uc758 \ub9c8\ubaa8\ub294 \uc544\ub2d9\ub2c8\ub2e4.', ja: '\u306f\u3044\u3002\u305f\u3060\u3057\u901a\u5e38\u306e\u6d88\u8017\u306f\u5225\u3067\u3059\u3002', zh: '\u53ef\u4ee5\uff0c\u4f46\u6b63\u5e38\u78e8\u635f\u4e0d\u7b97\u3002',
      ru: '\u0414\u0430, \u043d\u043e \u0442\u043e\u043b\u044c\u043a\u043e \u0437\u0430 \u0443\u0449\u0435\u0440\u0431.', uk: '\u0422\u0430\u043a, \u0430\u043b\u0435 \u043b\u0438\u0448\u0435 \u0437\u0430 \u0448\u043a\u043e\u0434\u0443, \u0449\u043e \u0454 \u0431\u0456\u043b\u044c\u0448\u043e\u044e.',
    };
    for (const [lang, t] of Object.entries(says)) assert.equal(writtenIn(t), lang, t);
    // English that quotes a word of another language stays English.
    assert.equal(writtenIn('The word \u201c\u6577\u91d1\u201d on the lease is the deposit, and it is what you get back when you leave.'), 'en');
    assert.equal(writtenIn('$1,240.00'), null);
    assert.equal(writtenIn('Zyx qwv'), null);
    // Short ones, made of words that other languages have too.
    for (const [lang, t] of [
      ['en', 'I\u2019m sorry, I can\u2019t do that. I\u2019d need to see it.'], ['en', 'A lien is a legal claim on a house. A lender has a lien until a loan is paid.'], ['en', 'No. He has 30 days to return it.'],
      ['fr', 'Il faut demander la liste de la caution et de la remise.'], ['es', 'La carta de la renta y la lista de da\u00f1os.'], ['pt', 'N\u00e3o, a carta do banco \u00e9 uma c\u00f3pia.'], ['de', 'Ja, das geht auch ohne Anwalt.'],
      ['nb', 'Nei, du m\u00e5 ikke betale. Hva st\u00e5r det etter datoen p\u00e5 brevet av banken?'], ['da', 'Nej, du skal ikke betale. Hvad st\u00e5r der efter datoen p\u00e5 brevet af banken?'],
      ['pl', 'Nie, to jest zwyk\u0142e zu\u017cycie i nie musisz za to p\u0142aci\u0107.'], ['hu', 'Nem, ez csak kop\u00e1s, \u00e9s azt nem kell kifizetni.'], ['ro', 'Nu, este o uzur\u0103 normal\u0103 \u0219i nu trebuie s\u0103 pl\u0103ti\u021bi pentru ea.'],
      ['ar', '\u0646\u0639\u0645\u060c \u0648\u0644\u0643\u0646 \u0641\u0642\u0637 \u0644\u0644\u0623\u0636\u0631\u0627\u0631 \u0627\u0644\u062d\u0642\u064a\u0642\u064a\u0629.'], ['fa', '\u0628\u0644\u0647\u060c \u0648\u0644\u06cc \u0641\u0642\u0637 \u0628\u0631\u0627\u06cc \u062e\u0633\u0627\u0631\u062a \u06a9\u0647 \u067e\u0631\u062f\u0627\u062e\u062a \u0645\u06cc \u06a9\u0646\u06cc\u062f.'], ['ur', '\u062c\u06cc \u06c1\u0627\u06ba\u060c \u0644\u06cc\u06a9\u0646 \u0635\u0631\u0641 \u0646\u0642\u0635\u0627\u0646 \u06a9\u06d2 \u0644\u06cc\u06d2\u06d4'],
    ] as const) assert.equal(writtenIn(t), lang, t);
    for (const [lang, t] of [
      ['da', 'Ja, men kun for skader.'], ['da', 'Nej, det kan tage en m\u00e5ned.'], ['da', 'Nej, men du kan bede udlejer om en kvittering.'], ['nb', 'Nei, det er ikke lov. Du har rett til en kvittering.'],
      ['it', 'No, il locatore paga caldaia e tubi.'], ['en', 'It\u2019s a landlord\u2019s job to do repairs.'], ['en', 'You\u2019ve got until Friday. They\u2019ve said so.'],
      ['es', '\u00bfMi casero puede subir la renta de mi casa?'], ['nb', 'Kan utleier beholde depositumet for en ripe i gulvet?'],
    ] as const) assert.ok([lang, lang === 'da' ? 'nb' : lang === 'nb' ? 'da' : lang].includes(writtenIn(t)!), `${t} ${writtenIn(t)}`);
    // Half Spanish by its common words: it may leave that open, and then the question says.
    assert.equal(writtenIn('No, ha diritto a un rimborso.') ?? 'it', 'it');
    assert.equal(toReadIn('No, ha diritto a un rimborso.', 'Il locatore pu\u00f2 tenere la cauzione per un graffio?'), 'it');
    // What the reader's browser speaks tips it.
    assert.equal(writtenIn('Nei, det er ikke lov. Du har rett til en kvittering.', ['no', 'en-US']), 'nb');
    assert.equal(writtenIn('Nej, det kan tage en m\u00e5ned.', ['da-DK']), 'da');
  });

  it('has every word once in a list', () => {
    const lists = /const COMMON[^]*?\n\};/.exec(src('lib/aloud.ts'))![0];
    for (const [, lang, list] of lists.matchAll(/(\w\w): '([^']*)'/g)) { const w = list!.split(' '); assert.deepEqual(w.filter((x, i) => w.indexOf(x) !== i), [], lang); }
  });

  it('goes by the question when the answer is too short to say, and by the words and not the code in it', () => {
    assert.equal(toReadIn('Yes.', 'Can he keep the deposit for a scratch on the floor?'), 'en');
    assert.equal(toReadIn('Ja.', 'Muss ich das bezahlen, wenn es nicht im Vertrag steht?'), 'de');
    assert.equal(toReadIn('Austin', '\ud14d\uc0ac\uc2a4\uc758 \uc8fc\ub3c4\ub294?'), 'en');
    assert.equal(toReadIn('42', 'How many?'), null);
    assert.equal(toReadIn('S\u00ed.', '\u00bfMi casero puede subir la renta de mi casa?'), 'es');
    assert.equal(toReadIn('Yes, he can. Ask him.', ''), 'en');
    // A language with no list here is not read out as if it were English.
    assert.equal(toReadIn('Hindi, maliban kung may sira ang sahig na higit pa sa karaniwang gasgas mula sa araw-araw na paggamit nito.', 'Puwede ba niyang itago ang deposito?'), null);
    assert.equal(toReadIn('M\u00f5\u00f5bli eest jah.', ''), null);
    // Letters nobody here has a list for are not read by an English voice.
    assert.equal(toReadIn('\u10d3\u10d8\u10d0\u10ee', 'Is it?'), null);
    const code = '\uc774 \ucf54\ub4dc\ub97c \uc4f0\uc138\uc694.\n\n```js\nfor (const it of list) if (it.is) do_to(it, that, the, and, for, with, your);\n```\n\uadf8\ub7ec\uba74 \ub429\ub2c8\ub2e4.';
    assert.equal(toReadIn(toSay(code).join(' '), ''), 'ko');
    assert.deepEqual(toSay(code), ['\uc774 \ucf54\ub4dc\ub97c \uc4f0\uc138\uc694.', '\uadf8\ub7ec\uba74 \ub429\ub2c8\ub2e4.']);
  });

  it('takes a voice of this device or none', () => {
    const v = [voice('Albert', 'en-US'), voice('Google US English', 'en-US', false), voice('Eddy', 'en-US'), voice('Samantha', 'en-US'), voice('Daniel', 'en-GB'), voice('Yuna', 'ko-KR', true, true), voice('Google fran\u00e7ais', 'fr-FR', false)];
    assert.equal(voiceFor(v, 'en')!.name, 'Samantha');
    assert.equal(voiceFor(v, 'en', ['en-GB'])!.name, 'Daniel');
    assert.equal(voiceFor(v, 'ko')!.name, 'Yuna');
    assert.equal(voiceFor(v, 'fr'), null);
    assert.equal(voiceFor([voice('Ava (Premium)', 'en-US'), voice('Samantha', 'en-US')].reverse(), 'en')!.name, 'Ava (Premium)');
    // The way some phones write it.
    assert.equal(voiceFor([voice('nb', 'no_NO')], 'nb')!.name, 'nb');
    assert.equal(voiceFor([voice('en', 'en_US')], 'en')!.name, 'en');
    // One that doesn't say where it is counts as elsewhere.
    assert.equal(voiceFor([{ name: 'x', lang: 'en-US' } as never], 'en'), null);
    assert.equal(tellsVoices('Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/158.0.0.0 Mobile Safari/537.36', []), false);
    assert.equal(tellsVoices('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/158.0.0.0 Safari/537.36', v), true);
    // A tablet that says it is a computer.
    assert.equal(tellsVoices('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/158.0.0.0 Safari/537.36', [voice('English United States', 'en_US')]), false);
  });

  it('says the words and not the marks', () => {
    const lines = toSay('## What to do\n\n**Yes**, he can keep *some* of it. See [the rule](https://www.example.gov/a/b?c=1) or https://texaslawhelp.org/deposits.\n\n- Ask in writing\n* Keep a copy\n\n| Item | Amount |\n|---|---:|\n| Paint | $120 |\n\n---\n\n```js\nconst a = 1;\n```\nThat is `all`.', 'There is code here.');
    assert.deepEqual(lines, ['What to do', 'Yes, he can keep some of it. See the rule or texaslawhelp.org.', 'Ask in writing', 'Keep a copy', 'Item, Amount', 'Paint, $120', 'There is code here.', 'That is all.']);
    assert.deepEqual(toSay('```\nnever closed\nand on', 'There is code here.'), ['There is code here.']);
    // Code on one line opens nothing: the rest of the answer is still said.
    assert.deepEqual(toSay('```npm install```\nThen start it.'), ['npm install', 'Then start it.']);
    assert.deepEqual(toSay('| Item | Cost |\n|---|---|\n| paint<br>nails | **$12** |\n\n<b>Keep</b> the <i>receipt</i>.'), ['Item, Cost', 'paint, nails, $12', 'Keep the receipt.']);
    assert.deepEqual(toSay('See https://en.wikipedia.org/wiki/Lien_(law). It is short.'), ['See en.wikipedia.org. It is short.']);
    // An address ends where its letters do, and what comes right after it is said.
    assert.deepEqual(toSay('\u8a73\u3057\u304f\u306fhttps://www.nta.go.jp/taxes/\u3092\u898b\u3066\u304f\u3060\u3055\u3044\u3002\u7533\u544a\u306f\u4e09\u6708\u3067\u3059\u3002').join(''), '\u8a73\u3057\u304f\u306fnta.go.jp\u3092\u898b\u3066\u304f\u3060\u3055\u3044\u3002\u7533\u544a\u306f\u4e09\u6708\u3067\u3059\u3002');
    assert.deepEqual(toSay('Start at **https://a.com/x**, then <https://b.org/y?z=1>. Or `https://c.net:8080`!'), ['Start at a.com, then b.org. Or c.net!']);
    assert.deepEqual(toSay(' \n---\n'), []);
  });

  it('reads something long a few sentences at a time, and leaves nothing out', () => {
    const one = 'The deposit is $1,240.50 and he has 30 days. ', long = one.repeat(40).trim(), parts = toSay(long);
    assert.ok(parts.length > 5);
    assert.ok(parts.every((p) => p.length <= 220), String(Math.max(...parts.map((p) => p.length))));
    assert.equal(parts.join(' '), long);
    assert.ok(parts.every((p) => p.endsWith('days.')));
    const run = 'word '.repeat(300).trim(), cut = toSay(run);
    assert.ok(cut.every((p) => p.length <= 330));
    assert.equal(cut.join(' '), run);
    const chars = '\u5b57'.repeat(1_000);
    assert.equal(toSay(chars).join(''), chars);
    const began = performance.now();
    toSay('```\n'.repeat(4_000) + '[a]('.repeat(4_000) + '* '.repeat(4_000));
    assert.ok(performance.now() - began < 1_500, `${performance.now() - began} ms`);
  });

  it('goes from line to line until it is through or somebody stops it', () => {
    const spoken: string[] = [], said: { text: string; onend: (() => void) | null; onerror: (() => void) | null }[] = [];
    let quiet = 0, ended = 0;
    const speech = { speaking: false, pending: false, speak: (u: never) => { said.push(u); spoken.push((u as { text: string }).text); }, cancel: () => { quiet++; } };
    const make = (text: string) => ({ text, onend: null, onerror: null }) as never;
    readOut(speech, make, ['one', 'two'], () => { ended++; });
    said[0]!.onend!();
    said[1]!.onend!();
    assert.deepEqual([spoken, ended, quiet], [['one', 'two'], 1, 0]);
    const stop = readOut(speech, make, ['three', 'four'], () => { ended++; });
    stop();
    stop();
    said[2]!.onend!();
    assert.deepEqual([spoken, ended, quiet], [['one', 'two', 'three'], 2, 1]);
    readOut(speech, make, ['five', 'six'], () => { ended++; });
    said[3]!.onerror!();
    assert.deepEqual([spoken.length, ended], [4, 3]);
    readOut(speech, make, [], () => { ended++; });
    assert.equal(ended, 4);
    // Something else still speaks: it is told to stop, and this waits a moment.
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      speech.speaking = true;
      const s = readOut(speech, make, ['seven'], () => { ended++; });
      assert.deepEqual([spoken.length, quiet], [4, 2]);
      mock.timers.tick(100);
      assert.equal(spoken.at(-1), 'seven');
      s();
      const never = readOut(speech, make, ['eight'], () => {});
      never();
      mock.timers.tick(100);
      assert.equal(spoken.at(-1), 'seven');
    } finally { mock.timers.reset(); }
  });

  it('never listens to itself', () => {
    const speech = { speaking: false, pending: false, speak() {}, cancel() { heard.push('cancel'); } }, heard: string[] = [], make = (text: string) => ({ text }) as never;
    readOut(speech, make, ['a', 'b'], () => heard.push('read'));
    const t = talk(browser({}));
    assert.deepEqual(heard, ['read', 'cancel']);
    readOut(speech, make, ['c'], () => heard.push('read again'));
    assert.deepEqual(t.ends, ['nothing']);
    const one = talk(browser({}));
    const two = talk(browser({}));
    assert.deepEqual([one.ends.length, two.ends.length, heard.at(-2)], [1, 0, 'read again']);
    two.drop();
  });

  it('is under every answer that has a voice here', () => {
    assert.ok(src('components/TryBox.tsx').includes('{run.paid && <ReadAloud text={run.text} asked={run.q} away={unseen} />}'));
    const c = src('components/ReadAloud.tsx');
    assert.match(c, /if \(!voice\) return null;/);
    assert.match(c, /u\.voice = voice;/);
    assert.match(c, /tellsVoices\(navigator\.userAgent, all\) \? voiceFor/);
    assert.match(c, /if \(away\) quiet\(\)/);
    assert.match(c, /aria-live="off"/);
    assert.doesNotMatch(c, /fetch|localStorage/);
  });
});
