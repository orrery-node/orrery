// orrerynode.com/translate: a paper goes out in parts, each a sealed question of its own, and stands beside its translation
// with every number, date and name looked up again. The computers are stand-ins that open and seal with a node's code.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type SealedBox } from '../src/seal.ts';
import { LETTER, LETTER_NAME } from '../../web/src/data/letter.ts';
import { alsoFound, findPrivate, keepBack } from '../../web/src/lib/findprivate.ts';
import { LONG_BYTES } from '../../web/src/lib/sealbox.ts';
import { asRead, asWritten, ENGLISH, isNumbered, LANGUAGES, lookedAt, MOST_PARTS, paragraphsIn, partsOf, partText, readersOwn, saidIn, TRANSLATES, type To } from '../../web/src/lib/translate.ts';
import { writers, type Passer, type Tools } from '../../web/src/lib/passon.ts';
import { AT_ONCE, cutInto, fillPaper, mostEach, paperFrom, partOf, SHARED_IN, sharesOf, shownWith, textOf, whoShares, WRITES_WELL, type Heard, type Paper, type SentTo } from '../../web/src/lib/translated.ts';
import { staying, veil } from '../../web/src/lib/veil.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const into = (name: string): To => LANGUAGES.find((l) => l.name === name)!;

/** The site with some computers behind it. `say` is what a model writes about the request it was handed, or a refusal, and
 * `cut` how many tokens it says it wrote. */
function site(say: (asked: string, by: string, nth: number) => string | { status: number; error: string }, o: { names?: string[]; has?: (model: string | null) => boolean; cut?: number; /** Listed a moment ago and gone by now. */ off?: string[]; /** Takes the question and never answers. */ mute?: string[]; /** Does not hear so many of the calls for its key after its first answer. */ deaf?: Record<string, number> } = {}) {
  const nodes = (o.names ?? ['Alder', 'Birch']).map((name) => ({ name, address: Keypair.generate().publicKey.toBase58(), key: Keypair.generate(), wire: { ...newEnclaveKey(), mlkem: mlkemKey() } }));
  const asked: { by: string; words: string; system: string; request: string }[] = [], bodies: string[] = [], to: (string | null)[] = [];
  const get = async (_: string, init: { body: string }): Promise<Response> => {
    bodies.push(init.body);
    const b = JSON.parse(init.body) as { to?: string | null; not?: string[]; bytes?: number; each?: true; node?: string; sealed?: { to: string; box: string } & Record<string, string> };
    if (b.each) return Response.json({ nodes: nodes.map((n) => ({ address: n.address, name: n.name, model: `muse-of-${n.name}`, outside: true })) });
    if (!b.sealed) {
      if (!b.node) assert.equal(b.bytes, LONG_BYTES, 'a paper goes in the larger box');
      to.push(b.to ?? null);
      const up = o.has && !o.has(b.to ?? null) ? [] : nodes, called = nodes.find((n) => n.address === b.node)?.name ?? '';
      if (o.deaf?.[called] && asked.some((a) => a.by === called)) { o.deaf[called]!--; return Response.json({ nodes: [] }); }
      return Response.json({ nodes: up.filter((n) => !b.not?.includes(n.address) && (!b.node || (n.address === b.node && !o.off?.includes(n.name)))).map((n) => ({ address: n.address, name: n.name, model: b.to ?? 'muse', outside: true, context: 32_000, node: hex(n.key.publicKey.toBytes()), key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), mlkem: n.wire.mlkem.ek.toString('base64'), mlkemSig: hex(signerOf(n.key)(mlkemMessage(n.wire.publicKey, n.wire.mlkem.ek))) })) });
    }
    const n = nodes.find((x) => x.address === b.sealed!.to)!, opened = openRequest(n.wire, b.sealed as unknown as SealedBox), request = JSON.parse(opened.plaintext.toString('utf8')) as { messages: { role: string; content: string }[] };
    const words = request.messages.at(-1)!.content, said = say(words, n.name, asked.length);
    if (o.mute?.includes(n.name)) { asked.push({ by: n.name, words, system: '', request: '' }); return new Response(`${JSON.stringify({ t: 'error', error: 'It broke off.' })}\n`); }
    if (typeof said !== 'string') return Response.json({ error: said.error }, { status: said.status });
    asked.push({ by: n.name, words, system: request.messages[0]!.content, request: JSON.stringify(request) });
    const box = (d: string) => encrypt(opened.key, padFrame(JSON.stringify({ choices: [{ delta: { content: d } }] }))).toString('base64'), third = Math.ceil(said.length / 3) || 1;
    const paid = { t: 'paid', model: 'muse', provider: { address: n.address, name: n.name }, outside: true, inputTokens: 300, outputTokens: o.cut ?? 40, cost: '0.000400', ttftMs: 5, totalMs: 9, sealed: 'browser', holderOff: 0, channel: null, spentToday: '0.01', card: null };
    return new Response([{ t: 'node', name: n.name, address: n.address, outside: true, sealed: 'browser', ms: 5 }, ...[0, 1, 2].map((k) => ({ t: 'box', d: box(said.slice(k * third, (k + 1) * third)) })), paid].map((e) => `${JSON.stringify(e)}\n`).join(''));
  };
  return { get, asked, bodies, to };
}
const file = (text: string, name = 'letter.txt') => keepBack({ name, text });
/** As the page opens one. */
const paperOn = (f: { name: string; text: string }): Paper => paperFrom(f, (text) => alsoFound(text, text, []));
/** Sends a paper through and keeps what the page would. */
async function send(s: ReturnType<typeof site>, paper: Paper, to: To = ENGLISH, have: ReadonlyMap<number, string> = new Map()) {
  let said: ReadonlyMap<number, string> = have, seen = 0;
  const parts: Record<number, Heard> = {}, again: [number, number][] = [], paid: string[] = [];
  const stopped = await fillPaper(paper, to, have, { said: (x) => { said = x; seen++; }, on: (k, h) => { parts[k] = h; }, paid: (p) => { paid.push(p.provider.name); } }, s.get, { again: (n, ms) => again.push([n, ms]), pauseMs: 5 });
  return { said, seen, parts, again, paid, stopped };
}
/** A model that does as it was told, and only writes every paragraph in capitals. */
const shout = (words: string, but: (n: number) => boolean = () => false) => [...words.matchAll(/^=== (\d+) ===\n([\s\S]*?)(?=\n\n=== |$(?![\s\S]))/gm)].filter(([, n]) => !but(Number(n))).map(([, n, t]) => `=== ${n} ===\n${t!.replace(/(?<!\[)\b\p{Ll}[\p{L}]*/gu, (w) => w.toLocaleUpperCase('de'))}`).join('\n\n');
const LONG = Array.from({ length: 12 }, (_, i) => `Absatz ${i + 1}. ${'Hier steht ein Satz, der etwas sagt. '.repeat(14).trim()}`).join('\n\n');

describe('a paper, cut into parts', () => {
  it('has the paragraphs of the letter, with the lines of an address left as they are', () => {
    const p = paragraphsIn(LETTER);
    assert.equal(p.length, 11);
    assert.equal(p[1], 'Frau\nMina Hartwell\nAhornweg 7\n12049 Berlin');
    assert.match(p[5]!, /^Ihre Kaltmiete .* Das sind 89,50 EUR mehr\.$/);
    assert.deepEqual(partsOf(p).flat(), p.map((_, i) => i), 'each once and in order');
  });
  it('joins the lines only the edge of the page broke, and a word cut in two', () => {
    const text = 'die \u00fcbliche Miete ist in den letzten Jahren gestiegen. Wir bitten Sie daher, der Miet-\nerh\u00f6hung zuzustimmen, die wir Ihnen in diesem Schreiben erl\u00e4utern und mit drei Wohnungen im\nselben Haus begr\u00fcnden, Netto- und Bruttomiete.\n\n1. Miete bisher: 1.285,00 EUR\n2. Miete neu: 1.374,50 EUR\n\n-------------\n\nMit freundlichen Gr\u00fc\u00dfen\nKatrin Vossberg';
    assert.deepEqual(paragraphsIn(text), ['die \u00fcbliche Miete ist in den letzten Jahren gestiegen. Wir bitten Sie daher, der Mieterh\u00f6hung zuzustimmen, die wir Ihnen in diesem Schreiben erl\u00e4utern und mit drei Wohnungen im selben Haus begr\u00fcnden, Netto- und Bruttomiete.', '1. Miete bisher: 1.285,00 EUR\n2. Miete neu: 1.374,50 EUR', 'Mit freundlichen Gr\u00fc\u00dfen\nKatrin Vossberg']);
  });
  it('cuts a page without a single blank line after its sentences, in letters that need no spaces too, and loses nothing', () => {
    for (const s of ['Das ist ein Satz mit einigen Worten darin. ', '\u3053\u308c\u306f\u6587\u7ae0\u3067\u3059\u3002']) {
      const text = s.repeat(150).trim(), p = paragraphsIn(text);
      assert.ok(p.length > 1 && p.every((x) => x.length <= 900), String(p.map((x) => x.length)));
      assert.equal(p.join('').replace(/\s/g, ''), text.replace(/\s/g, ''));
      assert.ok(p.every((x) => /[.\u3002]$/.test(x)), 'each ends with a sentence');
    }
  });
  it('takes no more of a paper than this page has room for, and says how much it left out', () => {
    const paper = paperOn(file(Array.from({ length: 90 }, () => LONG.split('\n\n')[0]).join('\n\n')));
    assert.equal(paper.parts.length, MOST_PARTS);
    assert.equal(paper.paragraphs.length + paper.more, 90);
    assert.ok(paper.more > 0);
    assert.equal(paperOn(file(LETTER)).more, 0);
  });
  it('finds the paragraphs in an answer by their numbers, whatever a model puts around them', () => {
    assert.deepEqual([...saidIn('Sure!\n=== 1 ===\nDear Ms Hartwell,\n\n**=== 2 ===**\nThe rent\ngoes up.\n=== 4 === on the same line\n=== 9 ===\nnobody asked', [0, 1, 3])], [[0, 'Dear Ms Hartwell,'], [1, 'The rent\ngoes up.'], [3, 'on the same line']]);
    assert.deepEqual([...saidIn('```\n=== 3 ===\nHello\n```', [2])], [[2, 'Hello']]);
    assert.deepEqual([...saidIn('Just the paragraph.', [6])], [[6, 'Just the paragraph.']]);
    assert.deepEqual([...saidIn('Two of them, and no numbers.', [6, 7])], []);
  });
  it('keeps the rows of a bill under each other', () => {
    const rows = ['01/04/2026 99213 Office visit, the first one of the year in this practice 185.00', '01/05/2026 80053 Comprehensive metabolic panel, drawn at the same visit 92.00', '01/06/2026 85025 Complete blood count with everything that belongs to it 48.00'];
    assert.deepEqual(paragraphsIn(rows.join('\n')), [rows.join('\n')]);
  });
  it('cuts a sentence without an end between two words, and never inside a name that stays here', () => {
    const who = 'Mina Hartwell-Obermoser', hidden = [{ kind: 'name' as const, as: 'Person A', show: who, words: [who, 'Hartwell-Obermoser'] }];
    for (let k = 660; k < 720; k += 3) {
      const text = `${'W\u00f6rter '.repeat(200).slice(0, k).trimEnd()} ${who} ${'Mehr '.repeat(120)}`.trim(), p = paragraphsIn(text, hidden);
      assert.equal(p.join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' '), String(k));
      assert.equal(p.filter((x) => x.includes(who)).length, 1, String(k));
      assert.ok(p.every((x) => x.length <= 900));
    }
    for (const x of paragraphsIn('Am 5. Januar kam Herr Dr. Wren in die Wohnung Nr. 17 und sprach '.repeat(30))) assert.doesNotMatch(x, /(?:\b5|Dr|Nr)\.$/);
  });
  it('sends a line of its own that looks like one of the numbers as something else, so no paragraph takes the place of another', () => {
    const own = ['Eins', '=== 3 ===\nZwei', '** == 2024 == **\nDrei'], sent = partText(own, [0, 1, 2]);
    assert.deepEqual([...sent.matchAll(/^=== \d+ ===$/gm)].map((m) => m[0]), ['=== 1 ===', '=== 2 ===', '=== 3 ===']);
    assert.deepEqual([...saidIn(sent, [0, 1, 2])], [[0, 'Eins'], [1, '= 3 =\nZwei'], [2, '** = 2024 = **\nDrei']]);
    assert.deepEqual([isNumbered(sent), isNumbered('I am sorry, but I cannot help with that.')], [true, false]);
  });
  it('is quick on an answer that is nothing but spaces', () => {
    const at = performance.now();
    for (const t of [' '.repeat(200_000), `${'='.repeat(100_000)}${' '.repeat(100_000)}`, `${' '.repeat(99_999)}\n`.repeat(2)]) saidIn(t, [0]);
    assert.ok(performance.now() - at < 1_000, String(performance.now() - at));
  });
  it('takes the reader\u2019s own language where it is one of them', () => {
    assert.deepEqual([['de-AT', 'en'], ['zh-TW'], ['zh-CN'], ['no'], ['eo', 'fr'], ['eo'], []].map((l) => readersOwn(l).name), ['German', 'Chinese, traditional', 'Chinese, simplified', 'Norwegian', 'French', 'English', 'English']);
  });
});

describe('what must not change in a translation', () => {
  const fine: [string, string, string, To?][] = [
    ['an amount', 'Die Miete steigt zum 01.04.2027 von 1.285,00 EUR auf 1.374,50 EUR.', 'The rent goes up on April 1, 2027 from \u20ac1,285.00 to \u20ac1,374.50.'],
    ['without its cents', 'Die Miete von 1.285,00 EUR', 'The rent of \u20ac1,285'],
    ['French thousands', '\u00e0 1\u202f015,40 \u20ac au 1er mars 2027', 'to \u20ac1,015.40 on March 1, 2027'],
    ['a day without its year', 'bis zum 28.02. zur\u00fcck', 'back by February 28'],
    ['a time of day', 'um 14:30 Uhr, von 9 bis 17 Uhr', 'at 2:30 pm, from 9 am to 5 pm'],
    ['a range and a telephone', 'Seite 10-12, Tel. 030 / 5557 2210', 'Pages 10\u201312, phone 030 / 5557 2210'],
    ['a small number as a word', '3 Zimmer, 78 m\u00b2', 'three rooms, 78 m\u00b2'],
    ['a number of millions', 'ein Umsatz von 2,5 Mio. EUR', 'sales of \u20ac2.5 million'],
    ['clauses', 'nach \u00a7 558 BGB, Ziffer 3.2 des Vertrags', 'under \u00a7 558 BGB, section 3.2 of the contract'],
    ['a year of two digits', 'vom 3.11.24', 'of November 3, 2024'],
    ['Spanish', 'vence el 15 de abril de 2027', 'ends on April 15, 2027'],
    ['Japanese', '2027\u5e744\u67081\u65e5\u3088\u308a\u5bb6\u8cc3\u306f12\u4e075,000\u5186\u30013\u6708\u672b\u307e\u3067', 'From April 1, 2027 the rent is 125,000 yen, until the end of March'],
    ['hundreds of millions', '1.5\u5104\u5186\u306e\u5951\u7d04', 'a contract worth 150 million yen'],
    ['Arabic digits', '\u0661\u0662\u0663\u0664\u066b\u0665', '1,234.5'],
    ['Thai years', '\u0e27\u0e31\u0e19\u0e17\u0e35\u0e48 5 \u0e40\u0e21\u0e29\u0e32\u0e22\u0e19 2570', 'April 5, 2027'],
    ['into German', 'The rent is $1,374.50 from April 1, 2027.', 'Die Miete betr\u00e4gt ab dem 1. April 2027 1.374,50 $.', into('German')],
    ['into Hindi', 'Rs 1,20,000 on April 5, 2027', '5 \u0905\u092a\u094d\u0930\u0948\u0932 2027 \u0915\u094b 1,20,000 \u0930\u0941\u092a\u092f\u0947', into('Hindi')],
    ['a verb that is a month', 'Section 12 may be ended', 'Abschnitt 12 kann enden', into('German')],
    ['an address', 'Company A\nLindenstra\u00dfe 14, 10969 Berlin', 'Company A\nLindenstra\u00dfe 14, 10969 Berlin'],
    ['a time in the evening', 'um 17:45 Uhr', 'at 5:45 p.m.'],
    ['the same the other way', 'at 5:45 p.m.', 'um 17:45 Uhr', into('German')],
    ['a full hour of the evening', 'um 8 Uhr abends', '\u00e0 20:00', into('French')],
    ['square metres in words', '75 m\u00b2', '75 square meters'],
    ['a half', '3\u00bd Zimmer', '3.5 rooms'],
    ['Korean money in two parts', '3\uc5b5 5,000\ub9cc \uc6d0', '350 million won'],
    ['Japanese money in two parts', '3\u51045000\u4e07\u5186', '350 million yen'],
    ['millions into Chinese', '150 million yen', '1.5\u4ebf\u65e5\u5143', into('Chinese, simplified')],
    ['Korean thousands of ten thousands', '5\ucc9c\ub9cc \uc6d0', '50 million won'],
    ['Spanish thousands', '15 mil euros', '15,000 euros'],
    ['a Spanish billion', '5 mil millones de euros', '5 billion euros'],
    ['a German one', '5 Milliarden EUR', '5 billion euros'],
    ['a German Billion', '1,5 Billionen EUR', '1.5 trillion euros'],
    ['millions with a Russian ending', '5 Millionen Menschen', '5 \u043c\u0438\u043b\u043b\u0438\u043e\u043d\u0430\u043c\u0438 \u043b\u044e\u0434\u0435\u0439', into('Russian')],
    ['millions written onto the next word', '5 million baht', '5 \u0e25\u0e49\u0e32\u0e19\u0e1a\u0e32\u0e17', into('Thai')],
    ['a date with dots', 'by January 4, 2027', 'bis zum 04.01.2027', into('German')],
    ['a date with strokes, which may be read either way', 'zum 01.04.2027', 'by 04/01/2027'],
    ['two days of one month', '1. und 15. Januar', 'January 1 and 15'],
    ['a day and as many weeks', 'am 4. Januar 2027 und in 4 Wochen', 'on January 4, 2027 and in four weeks'],
    ['a Japanese date with dots', '2027\u5e744\u67081\u65e5\u3088\u308a', 'ab dem 01.04.2027', into('German')],
    ['a Korean one', 'by January 4, 2027', '2027\ub144 1\uc6d4 4\uc77c\uae4c\uc9c0', into('Korean')],
    ['a range in words', '3-5 Tage', 'three to five days'],
    ['a floor and rooms', '3. Stock, 2 Zimmer', 'third floor, two rooms'],
    ['one month as a month', '1 Monat', 'a month'],
    ['numbers as words in French', '2 Monate und 3 Wochen', 'deux mois et trois semaines', into('French')],
    ['a German word with one in it', '3 months', 'eine dreimonatige Frist', into('German')],
  ];
  for (const [what, from, to, lang] of fine) it(`finds ${what}`, () => assert.deepEqual(lookedAt(from, to, lang ?? ENGLISH), []));
  const wrong: [string, string, string, RegExp, To?][] = [
    ['two digits that changed places', 'auf 1.374,50 EUR.', 'to \u20ac1,347.50.', /^1\.374,50 is not in the translation; 1,347\.50 is in the translation and not in the original$/],
    ['a day read the American way', 'zum 04.01.2027', 'by April 1, 2027', /^04\.01\.2027 is January 4, 2027, and that day is not in the translation$/],
    ['another month', 'am 1. M\u00e4rz 2027', 'on May 1, 2027', /^1\. M\u00e4rz is in March, and the translation has no March in it$/],
    ['a month that only the verb "may" has', 'Sie d\u00fcrfen k\u00fcndigen, zum 31.05.2027.', 'You may end it, on March 31, 2027.', /^31\.05\.2027 is May 31, 2027/],
    ['a deadline a week longer', 'innerhalb von 2 Wochen', 'within 3 weeks', /^2 is not in the translation$/],
    ['the same in another language', 'within 2 weeks', 'innerhalb von 3 Wochen', /^2 is not in the translation$/, into('German')],
    ['an amount nobody wrote', 'Die Miete steigt.', 'The rent goes up by \u20ac89.50.', /^89\.50 is in the translation and not in the original$/],
    ['a sentence that came back as it was', 'Bitte unterschreiben Sie das beiliegende Formular.', 'Bitte unterschreiben Sie das beiliegende Formular.', /^it came back the way it was$/],
    ['most of a paragraph gone', `Bitte unterschreiben Sie das Formular. ${'Wenn wir nichts von Ihnen h\u00f6ren, gehen wir vor Gericht. '.repeat(4)}`, 'Please sign the form.', /much shorter than the original/],
    ['a decimal point that is gone', '12,50 EUR', 'EUR 125', /^12,50 is not in the translation; 125 is in the translation and not in the original$/],
    ['another place for it', '1.374,50 EUR', '13,745 euros', /^1\.374,50 is not in the translation/],
    ['ten times the interest', '1,5 % Zinsen', '15 % interest', /^1,5 is not in the translation$/],
    ['ten times the dose beside millilitres', '50 mg und 5 Milliliter', '500 mg and 5 millilitres', /^50 is not in the translation; 500 is/],
    ['ten times the milligrams', '20 Milligramm', '200 milligrams', /^20 is not in the translation/],
    ['a tenth of an amount beside millions', '3.000 EUR von 5 Millionen', '300 euros of 5 million', /^3\.000 is not in the translation/],
    ['an amount beside miles', 'R$ 2.500,00 a 5 miles', 'R$ 25,000 at 5 miles', /^2\.500,00 is not in the translation/],
    ['ten times the millions', '5 Millionen EUR', '50 million euros', /^5 Millionen is not in the translation; 50 million is/],
    ['millions of billions', '5 Milliarden', '5 million', /^5 Milliarden is not in the translation$/],
    ['millions that became plain', '5 Millionen', '5 euros', /^5 Millionen is not in the translation$/],
    ['six months where a third party is named', 'innerhalb von 3 Monaten an Dritte', 'within six months to a third party', /^3 is not in the translation$/],
    ['six months for one', '1 Monat', 'a period of six months', /^1 is not in the translation$/],
    ['twice as many months in German', 'dans 3 mois', 'in sechs Monaten', /^3 is not in the translation$/, into('German')],
    ['months without their number', 'dans 3 mois', 'in Monaten', /^3 is not in the translation$/, into('German')],
    ['one of two threes', '3 Zimmer und 3 Monate', 'three rooms and six months', /^3 is there twice in the original and once in the translation$/],
    ['a number another language would have in digits', '3 Monate', '\u0448\u0435\u0441\u0442\u044c \u043c\u0435\u0441\u044f\u0446\u0435\u0432', /^3, in digits, is not in the translation$/, into('Russian')],
    ['day and month the other way round', 'zum 04.01.2027', 'op 01.04.2027', /^04\.01\.2027 is January 4, 2027, and that day is not in the translation$/, into('Dutch')],
    ['the same from a month by its name', 'by January 4, 2027', 'bis zum 01.04.2027', /^January 4 is in January, and the translation has no January in it$/, into('German')],
    ['the same into English with dots', 'zum 01.04.2027', 'by 04.01.2027', /^01\.04\.2027 is April 1, 2027/],
    ['a day later', 'by January 5, 2027', 'bis zum 6. Januar 2027', /^5 is not in the translation$/, into('German')],
    ['half an hour earlier', 'um 17:45 Uhr', 'at 5:15 p.m.', /^17:45 is not in the translation; 5:15 is/],
  ];
  for (const [what, from, to, says, lang] of wrong) it(`marks ${what}`, () => assert.match(lookedAt(from, to, lang ?? ENGLISH).join('; '), says));
  it('knows the months of all its languages, and tells each from the next one', () => {
    for (const l of LANGUAGES) for (let m = 0; m < 12; m++) {
      const as = (x: number) => new Intl.DateTimeFormat(l.code, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(2027, x % 12, 17))), from = `bis zum 17.${String(m + 1).padStart(2, '0')}.2027`;
      assert.deepEqual(lookedAt(from, `x ${as(m)} x`, l), [], `${l.name} ${m + 1}`);
      assert.equal(lookedAt(from, `x ${as(m + 1)} x`, l).length, 1, `${l.name} ${m + 1} as the next`);
    }
  });
  it('misses a name that was taken out and never came back, and not one that did', () => {
    const { hidden } = file(LETTER);
    assert.deepEqual(lookedAt('Bei Fragen erreichen Sie Herrn Oberl\u00e4nder.', 'If you have questions, call the office.', ENGLISH, hidden), ['Oberl\u00e4nder is not in the translation']);
    // An address is one thing that is gone, and none of its numbers is another.
    const page = paperOn(file(LETTER, LETTER_NAME)), lost = lookedAt(page.paragraphs[1]!, 'Ms.\nMina Hartwell', ENGLISH, page.hidden);
    assert.deepEqual(lost, ['Ahornweg 7, 12049 Berlin is not in the translation']);
    assert.deepEqual(lookedAt('Bei Fragen erreichen Sie Herrn Oberl\u00e4nder.', 'If you have questions, call Mr Oberl\u00e4nder.', ENGLISH, hidden), []);
    assert.equal(asWritten('Sehr geehrte Frau Hartwell,', 'Dear Ms Mina Hartwell,', staying(hidden)), 'Dear Ms Hartwell,', 'a name goes back the way that line has it');
    assert.equal(asWritten('Frau\nMina Hartwell', 'Ms\nMina Hartwell', staying(hidden)), 'Ms\nMina Hartwell');
  });
  it('is quick on a page of nothing but numbers', () => {
    const t = '1.234,50 am 01.02.2027 '.repeat(400), at = performance.now();
    lookedAt(t, t, ENGLISH);
    lookedAt('1'.repeat(20_000), '1.'.repeat(10_000), ENGLISH);
    assert.ok(performance.now() - at < 3_000, String(performance.now() - at));
  });
});

describe('a paper on its way', () => {
  it('goes part by part to the larger model, with stand-ins and the language it is wanted in', async () => {
    const s = site((w) => shout(w)), paper = paperOn(file(LETTER, LETTER_NAME)), r = await send(s, paper);
    assert.equal(r.stopped, null);
    assert.equal(s.asked.length, paper.parts.length);
    assert.deepEqual([...new Set(s.to)], [WRITES_WELL]);
    assert.equal(r.said.size, paper.paragraphs.length);
    assert.ok(Object.values(r.parts).every((h) => h.is === 'done'));
    assert.ok(r.seen > paper.parts.length, 'it is on the page while it is being written');
    for (const a of s.asked) {
      assert.ok(a.system.startsWith(TRANSLATES('English')), a.system);
      assert.match(a.system, /stand-ins such as Company A put in their place/);
      assert.match(a.words, /^Translate this into English\.\n\n/);
      // It is written down and not worked out: a model that drafts all of it in its head first has no room left for it.
      assert.equal((JSON.parse(a.request) as { reasoning_effort?: string }).reasoning_effort, 'low');
      assert.doesNotMatch(a.request, /Hartwell|Steinlach|Vossberg|Oberl|Ahornweg|Lindenstra|4471|5550|Mieterh\u00f6hung\.pdf/);
    }
    for (const b of s.bodies) assert.doesNotMatch(b, /Hartwell|Miete|English/);
    assert.match(r.said.get(4)!, /Frau Hartwell,$/);
    assert.match(r.said.get(10)!, /Katrin Vossberg\nHausverwaltung Steinlach GmbH$/);
    for (const [i, t] of r.said) assert.deepEqual(lookedAt(paper.paragraphs[i]!, t, ENGLISH, paper.hidden).filter((n) => !/the way it was/.test(n)), [], t);
  });
  it('asks once more for the paragraphs an answer left out, and for nothing else', async () => {
    const paper = paperOn(file(LONG)), s = site((w, _by, nth) => shout(w, (n) => nth === 0 && n === 2)), r = await send(s, paper);
    assert.deepEqual([r.stopped, r.said.size, r.again], [null, 12, []]);
    const last = s.asked[1]!.words;
    assert.match(last, /=== 2 ===/);
    assert.equal(last.match(/^=== \d+ ===$/gm)!.length, 1);
  });
  it('does not take the end of an answer that ran out of room for a whole paragraph', async () => {
    const paper = paperOn(file(LONG)), first = paper.parts[0]!;
    const s = site((w) => shout(w), { cut: 1_000 }), r = await send(s, paper), numbers = (k: number) => s.asked[k]!.words.match(/^=== \d+ ===$/gm)!.map((m) => Number(/\d+/.exec(m)![0]) - 1);
    assert.ok(first.length > 1);
    assert.deepEqual(numbers(0), first);
    assert.deepEqual(numbers(1), [first.at(-1)], 'the ones before it stand, and it is asked for by itself');
    // Every answer here says it used all it had, so those never come.
    assert.equal(r.said.size, paper.paragraphs.length - paper.parts.length);
    assert.equal(r.parts[0]!.is, 'missed');
    assert.equal(r.parts[0]!.why, `Alder left out paragraph ${first.at(-1)! + 1}.`);
  });
  it('asks whoever is there when nobody has the larger model', async () => {
    const s = site((w) => shout(w), { has: (m) => m === null }), r = await send(s, paperOn(file(LETTER)));
    assert.equal(r.stopped, null);
    assert.equal(r.said.size, 11);
    assert.deepEqual([...new Set(s.to)], [WRITES_WELL, null]);
  });
  it('stops at once when the site says that this was enough, and goes on later with what is missing', async () => {
    const no = 'Five questions per ten minutes from one address.', paper = paperOn(file(LONG));
    assert.ok(paper.parts.length > 2);
    let left = 2;
    const s = site((w) => (left-- > 0 ? shout(w) : { status: 429, error: no })), first = await send(s, paper);
    assert.equal(first.stopped, no);
    assert.equal(first.said.size, paper.parts[0]!.length + paper.parts[1]!.length);
    left = 99;
    const then = await send(s, paper, ENGLISH, first.said);
    assert.deepEqual([then.stopped, then.said.size, s.asked.length], [null, 12, paper.parts.length], 'no part was paid for twice');
  });
  const out = (text: string) => { const p = paperOn({ name: 'x', text }); return p.parts.map((w) => veil(partOf(p, w, ENGLISH).text, staying(p.hidden))).join('\n'); };
  it('keeps a name here that the page broke over two lines, and an account number, a street and an address on the internet', () => {
    const line = 'Diese Zeile ist so lang wie jede andere Zeile auf dieser Seite des Schreibens hier.', sent = out([line, 'Bitte \u00fcberweisen Sie den Betrag auf das Konto mit der Nummer IBAN DE89 3704', '0044 0532 0130 00, und nennen Sie dabei bitte Ihren Namen und Ihre Wohnung.', 'Die Wohnung liegt im ersten Stock des Hauses mit der Anschrift Ahornweg', '17, 12049 Berlin, und geh\u00f6rt seit dem letzten Jahr der Frau Mina', 'Obermoser-Kratzki, die Sie jederzeit unter der Adresse mina@steinlach-', 'verwaltung.de erreichen. Wir haben dar\u00fcber auch schon mit der Frau Krumm-', 'bein gesprochen, die Ihnen gern weiterhilft und sich dar\u00fcber freut.'].join('\n'));
    assert.doesNotMatch(sent, /DE89|0532|Ahornweg|12049|Mina|Kratzki|steinlach|Krumm|bein gespr/);
    assert.match(sent, /IBAN \[number 1\], .* Anschrift \[address 1\], .* der Frau Person A, .* Adresse \[email 1\] erreichen\. .* der Frau Person B gesprochen/);
  });
  it('keeps the names here that stand in the charges of a bill', () => {
    const sent = out(['FENNEL ROW CLINIC', 'Statement of services', 'Patient: Mina Hartwell', '', '01/04/2026 99213 Office visit, Dr. Miriam Castellano 185.00', '01/05/2026 80053 Metabolic panel 92.00', '01/05/2026 85025 Blood count 48.00', '01/06/2026 99350 Home visit 14 Alder Street, call 415-555-0134 240.00', '01/07/2026 A0428 Transport for Mina Hartwell 310.00', '', 'Total charges 875.00', 'Amount due 875.00'].join('\n'));
    assert.doesNotMatch(sent, /Castellano|Alder|555-0134|Hartwell/);
    assert.match(sent, /^01\/06\/2026 99350 Home visit \[address 1\], call \[phone 1\] 240\.00$/m);
  });
  it('says so when one paragraph came without its number, which may be a model that will not', async () => {
    const paper = paperOn(file('Bitte unterschreiben Sie das Formular.')), bare: number[] = [], s = site(() => 'I am sorry, but I cannot help with that request.');
    let said: ReadonlyMap<number, string> = new Map();
    assert.equal(await fillPaper(paper, ENGLISH, said, { said: (x) => { said = x; }, on: () => undefined, paid: () => undefined, bare: (i) => bare.push(i) }, s.get, { pauseMs: 5 }), null);
    assert.deepEqual([bare, said.size], [[0], 1]);
  });
  it('is copied with the original where a paragraph is not there yet', () => {
    const paper = paperOn(file('Eins ist hier.\n\nZwei ist da.'));
    assert.equal(textOf(paper, new Map([[1, 'Two is there.']])), 'Eins ist hier.\n\nTwo is there.');
    assert.equal(asRead('eins\r\nzwei\f\u0007drei'), 'eins\nzwei\n\ndrei');
  });
  it('shows what one part is made of before anything goes', () => {
    const paper = paperOn(file(LETTER)), p = partOf(paper, [4, 9], ENGLISH);
    assert.equal(p.into, 'English');
    assert.equal(p.text, partText(paper.paragraphs, [4, 9]));
    assert.match(veil(p.text, staying(p.hidden)), /^=== 5 ===\nSehr geehrte Frau Person A,\n\n=== 10 ===\nBei Fragen erreichen Sie Herrn Person B .* unter \[phone 1\]\.$/);
  });
});

describe('names in letters of other languages', () => {
  const found = (t: string) => findPrivate(t).map((f) => f.show);
  it('reads the head and the end of a German letter', () => {
    const t = 'Hausverwaltung Steinlach GmbH\nLindenstra\u00dfe 14, 10969 Berlin\nTel. 030 / 5557 2210\n\nHerrn\nXaver Pfeiffenberger\nAm Alten Weg 7a\n12049 Berlin\n\nVertragsnummer 4471-0082\nGeburtsdatum: 12.03.1988\n\nMit freundlichen Gr\u00fc\u00dfen\n\ni. A. Odilia Krummbein';
    assert.deepEqual(found(t), ['Hausverwaltung Steinlach GmbH', 'Lindenstra\u00dfe 14, 10969 Berlin', '030 / 5557 2210', 'Xaver Pfeiffenberger', 'Am Alten Weg 7a\n12049 Berlin', '4471-0082', '12.03.1988', 'Odilia Krummbein']);
  });
  it('and of a French, a Spanish, an Italian and a Dutch one', () => {
    assert.deepEqual(found('Madame Claire Duvivier\n12 rue des Tilleuls\n75011 Paris\n\nN\u00b0 de client : 88214-B\nn\u00e9e le 3 mars 1971\n\nCordialement,\nJulien Marchetti'), ['Claire Duvivier', '12 rue des Tilleuls\n75011 Paris', '88214-B', '3 mars 1971', 'Julien Marchetti']);
    assert.deepEqual(found('Estimada Sra. Quintanilla:\nSu contrato n.\u00ba 5521/27 vence el 15 de abril de 2027.\nCalle Mayor 21, 28013 Madrid\nAtentamente,\nIgnacio Belmonte'), ['Quintanilla', '5521/27', 'Calle Mayor 21, 28013 Madrid', 'Ignacio Belmonte']);
    assert.deepEqual(found('Gentile Signora Bellandi,\nil canone in Via Roma 12, 20121 Milano. Codice fiscale BLLGLI80A41F205X\nCordiali saluti\nFiorenza Dattoli'), ['Bellandi', 'Via Roma 12, 20121 Milano', 'BLLGLI80A41F205X', 'Fiorenza Dattoli']);
    assert.deepEqual(found('Geachte mevrouw Van Heemstra,\nUw huur voor Prinsengracht 263, 1016 GV Amsterdam.\nMet vriendelijke groet,\nJoost Verschuren'), ['Van Heemstra', 'Prinsengracht 263, 1016 GV Amsterdam', 'Joost Verschuren']);
  });
  it('takes a telephone number whatever amount stands behind it, and the number a state gives somebody', () => {
    assert.deepEqual(found('Home visit, call 415-555-0134 240.00'), ['415-555-0134']);
    assert.deepEqual(['NIE X1234567L', 'dni 12345678Z', 'BSN 123456789', 'CPF 123.456.789-09'].map(found), [['X1234567L'], ['12345678Z'], ['123456789'], ['123.456.789-09']]);
  });
  it('knows a name that begins with a small word', () => {
    assert.deepEqual(found('Sehr geehrter Herr von Arnim, Frau von der Heide kommt.'), ['von Arnim', 'von der Heide']);
  });
  it('takes nobody for a street, a season or a greeting to everybody', () => {
    for (const t of ['Das war nie 2023 und nie 118273.', 'In Spring 2027 we open.', 'Liebe Kunden, liebe Kolleginnen,', 'Estimado Cliente,', 'Via Zoom 3 pm.', '12 place settings', 'Broadway 12 is a show.', 'Engineering 101']) assert.deepEqual(found(t), [], t);
  });
  it('is quick on a page built to be slow', () => {
    const n = 40_000, at = performance.now();
    for (const t of ['contract nr ' + '1'.repeat(n), 'A.'.repeat(n / 2), 'Via Roma '.repeat(n / 9), 'Frau ' + 'von '.repeat(n / 4), 'tel ' + '0 '.repeat(n / 2), 'Mit freundlichen Gr\u00fc\u00dfen\n'.repeat(n / 24), 'Weg 12 '.repeat(n / 7)]) findPrivate(t);
    assert.ok(performance.now() - at < 4_000, String(performance.now() - at));
  });
});

describe('a paper no computer gets all of', () => {
  const LETTERS = Array.from({ length: 8 }, (_, i) => `Absatz ${i + 1}. ${'Hier steht ein Satz, der etwas sagt. '.repeat(2 + (i % 3)).trim()}`).join('\n\n');
  const shared = (text = LETTERS) => cutInto(paperOn(file(text)), SHARED_IN);
  async function share(s: ReturnType<typeof site>, paper: Paper, sent: SentTo = new Map(), have: ReadonlyMap<number, string> = new Map()) {
    const between = await whoShares(s.get as unknown as typeof fetch), name = new Map(between.map((w) => [w.address, w.name]));
    let said = have;
    const parts: Record<number, Heard> = {}, stopped = await fillPaper(paper, ENGLISH, have, { said: (x) => { said = x; }, on: (k, h) => { parts[k] = h; }, paid: () => undefined }, s.get as unknown as typeof fetch, { share: { between, sent }, pauseMs: 5 });
    const who = (k: number) => (sent.get(k) ?? []).map((a) => name.get(a)!);
    /** What each of them has read, out of their own hands and not out of the page's. */
    const read = (by: string) => [...new Set(s.asked.filter((x) => x.by === by).flatMap((x) => [...x.words.matchAll(/^=== (\d+) ===$/gm)].map((m) => Number(m[1]) - 1)))].sort((a, b) => a - b);
    return { said, parts, stopped, sent, who, read };
  }
  const three = ['Alder', 'Birch', 'Cedar'];
  it('goes in at least four parts, which one answer would have had room for', () => {
    const paper = paperOn(file(LETTERS)), cut = shared();
    assert.deepEqual([paper.parts.length, cut.parts.length >= SHARED_IN, cut.parts.flat()], [1, true, paper.paragraphs.map((_, i) => i)]);
    assert.deepEqual(cutInto(cut, 1), paper, 'and back again');
    assert.equal(cutInto(paperOn(file('Nur ein Satz.')), SHARED_IN).parts.length, 1);
    const letter = cutInto(paperOn({ name: LETTER_NAME, text: LETTER }), SHARED_IN), long = paperOn(file(Array.from({ length: 4 }, () => LONG).join('\n\n')));
    assert.ok(letter.parts.length >= 3 && letter.parts.length <= AT_ONCE, `the letter on the page goes at once, in ${letter.parts.length}`);
    assert.ok(long.parts.length > AT_ONCE);
    assert.deepEqual(cutInto(long, SHARED_IN), long, 'a long one is in parts already');
    assert.deepEqual([1, 2, 4, 5].map(mostEach), [1, 1, 2, 3]);
  });
  it('is written by several, each of whom reads its own parts and none more than half of them', async () => {
    const s = site((w) => shout(w), { names: three }), paper = shared(), r = await share(s, paper);
    assert.equal(r.stopped, null);
    assert.equal(r.said.size, paper.paragraphs.length);
    assert.deepEqual(three.flatMap(r.read).sort((a, b) => a - b), paper.paragraphs.map((_, i) => i), 'each paragraph was read once, by one of them');
    for (const n of three) assert.ok(r.read(n).length > 0 && paper.parts.filter((p) => p.some((i) => r.read(n).includes(i))).length <= mostEach(paper.parts.length), n);
    const shares = sharesOf(paper, r.sent);
    assert.ok(Math.abs(shares.reduce((n, x) => n + x.share, 0) - 1) < 1e-9 && shares.every((x) => x.share < 0.7));
    assert.deepEqual([shares.length, shares.reduce((n, x) => n + x.parts, 0)], [3, paper.parts.length]);
    assert.ok(s.to.every((m) => /^muse-of-/.test(m ?? '')), 'each is asked for the model it was named with');
  });
  it('goes on with the next one when one is off, and that one was sent nothing', async () => {
    const s = site((w) => shout(w), { names: three, off: ['Birch'] }), paper = shared(), r = await share(s, paper);
    assert.deepEqual([r.stopped, r.said.size, r.read('Birch')], [null, paper.paragraphs.length, []]);
    assert.ok([...r.sent.keys()].every((k) => !r.who(k).includes('Birch')));
  });
  it('counts a part for whoever was sent it, answer or not, and leaves one open before anybody gets more than half', async () => {
    const s = site((w) => shout(w), { names: ['Alder', 'Birch'], mute: ['Birch'] }), paper = shared(), r = await share(s, paper), most = mostEach(paper.parts.length);
    const parts = (n: string) => paper.parts.filter((p) => p.some((i) => r.read(n).includes(i))).length;
    assert.ok(parts('Alder') <= most && parts('Birch') <= most, `${parts('Alder')} and ${parts('Birch')} of ${paper.parts.length}`);
    assert.equal(r.said.size, paper.parts.filter((_, k) => r.who(k).includes('Alder')).flat().length);
    assert.ok(Object.values(r.parts).filter((h) => h.is === 'missed').every((h) => /Each gets half of the paper at most/.test(h.why)) && Object.values(r.parts).some((h) => h.is === 'missed'));
  });
  it('calls a computer once more that missed the call for its next part, before that part is left open', async () => {
    const paper = shared(), once = site((w) => shout(w), { names: ['Alder', 'Birch'], deaf: { Alder: 3 } }), r = await share(once, paper);
    assert.deepEqual([r.stopped, r.said.size], [null, paper.paragraphs.length]);
    for (const n of ['Alder', 'Birch']) assert.ok(paper.parts.filter((p) => p.some((i) => r.read(n).includes(i))).length <= mostEach(paper.parts.length), n);
    const gone = site((w) => shout(w), { names: ['Alder', 'Birch'], deaf: { Alder: 99 } }), left = await share(gone, paper);
    assert.equal(left.said.size, paper.parts.filter((_, k) => left.sent.has(k)).flat().length);
    assert.ok(left.read('Birch').length > 0 && paper.parts.filter((p) => p.some((i) => left.read('Birch').includes(i))).length <= mostEach(paper.parts.length), 'and nobody is given more than half because of it');
    assert.match(Object.values(left.parts).find((h) => h.is === 'missed')!.why, /^No computer that may still take this part answered/);
  });
  it('asks for a paragraph that was left out where the rest of that part went, and for another language too', async () => {
    let skip = true;
    const s = site((w) => { const t = shout(w, (n) => skip && n === 1); if (/^=== 1 ===/m.test(w)) skip = false; return t; }, { names: three }), paper = shared(), r = await share(s, paper);
    assert.deepEqual([r.stopped, r.said.size], [null, paper.paragraphs.length]);
    const before = new Map([...r.sent].map(([k, to]) => [k, [...to]]));
    assert.ok([...before.values()].every((to) => to.length === 1));
    const again = await share(s, paper, r.sent);
    assert.equal(again.said.size, paper.paragraphs.length);
    assert.deepEqual(new Map(again.sent), before, 'each part went to the one that had read it');
  });
  it('keeps showing who was sent a part after that one is gone, in the same place', () => {
    const w = (address: string, model = 'm') => ({ address, name: address, model, outside: true }), sent: SentTo = new Map([[0, ['a']], [1, ['b']]]);
    assert.deepEqual(shownWith([w('a'), w('b'), w('c')], [w('d'), w('b', 'another')], sent), [w('a'), w('b', 'another'), w('d')]);
    assert.deepEqual(shownWith([], [w('d')], new Map()), [w('d')]);
  });
  it('stops for all of it when the site pays for no more', async () => {
    const s = site((w, _, nth) => (nth ? { status: 429, error: 'Five questions per ten minutes from one address.' } : shout(w)), { names: three }), r = await share(s, shared());
    assert.match(r.stopped ?? '', /^Five questions/);
    assert.equal(r.sent.size, 2, 'the second one was on its way');
  });
  it('is offered one computer of each owner that writes more than a small one, with its best model', async () => {
    const model = (id: string, more = {}) => ({ id, price: { input: 60_000, output: 300_000 }, context: 131_072, ...more }), wire = { key: 'k', sig: 's' };
    const node = (name: string, endpoint: string, models: unknown[], more = {}) => ({ address: name, account: { endpoint, registeredAt: 1, nodeKey: Keypair.generate().publicKey }, manifest: { name, models }, wire, ...more });
    const all = [
      node('Seed', 'https://seed.example', [model('llama-3.3-70b'), model(WRITES_WELL), model('qwen3-235b')]), node('Cellar', 'https://cellar.example:7400', [model('qwen3-14b'), model('qwen3.6-35b-a3b'), model('bge-m3', { kind: 'embedding' })]),
      node('Cellar two', 'https://cellar.example:7401', [model('qwen3-14b')]), node('Attic', 'http://127.0.0.1:1', [model('llama3.2-3b')]), node('Shed', 'http://127.0.0.1:2', [model('qwen2.5-0.5b-instruct')]),
      node('Porch', 'http://127.0.0.1:3', [model('qwen3-14b', { context: 2_048 })]), node('Barn', 'http://127.0.0.1:4', [model('qwen3-14b')], { upstream: 'down' }), node('Loft', 'http://127.0.0.1:5', [model('phi-of-no-size')]),
    ];
    const read: string[] = [], d = { registry: { usable: () => all }, router: { trips: [] } } as unknown as Passer, t = { fetchNode: async (u: string) => { read.push(u); return Response.json(wire); } } as unknown as Tools;
    const o = { team: ['Seed'], nowMs: Date.now(), coolingUntil: () => 0, first: WRITES_WELL };
    assert.deepEqual((await writers(d, t, o)).map((w) => [w.name, w.model, w.outside]), [['Cellar', 'qwen3.6-35b-a3b', true], ['Attic', 'llama3.2-3b', true], ['Loft', 'phi-of-no-size', true], ['Seed', WRITES_WELL, false]]);
    assert.ok(!read.some((u) => /:2\/|:3\/|:4\//.test(u)), 'nobody who cannot take a part was asked for a key');
    assert.deepEqual((await writers(d, t, { ...o, coolingUntil: (a) => (a === 'Cellar' ? Date.now() + 9_000 : 0) })).map((w) => w.name), ['Cellar two', 'Attic', 'Loft', 'Seed']);
    const off = { fetchNode: async (u: string) => { if (u.startsWith('https://cellar.example:7400')) throw new Error('off'); return Response.json(wire); } } as unknown as Tools;
    assert.deepEqual((await writers(d, off, o)).map((w) => w.name), ['Cellar two', 'Attic', 'Loft', 'Seed'], 'one that is listed and off leaves its place to the other');
    const lately = { ...d, router: { trips: [{ provider: 'Attic', ttftMs: null }, { provider: 'Cellar two', ttftMs: 900 }] } } as unknown as Passer;
    assert.deepEqual((await writers(lately, t, o)).map((w) => w.name), ['Cellar two', 'Attic', 'Loft', 'Seed'], 'who wrote something here lately goes before who is only listed');
    const two = { ...d, router: { trips: [{ provider: 'Attic', ttftMs: 700 }, { provider: 'Seed', ttftMs: 900 }, { provider: 'Loft', ttftMs: null }] } } as unknown as Passer;
    assert.deepEqual((await writers(two, t, o)).map((w) => w.name), ['Attic', 'Seed'], 'with two of those, nobody is tried out on a letter');
  });
  it('offers those who are reached through another one beside it, one for each address they dialed in from', async () => {
    const model = (id: string, more = {}) => ({ id, price: { input: 60_000, output: 300_000 }, context: 4_096, ...more }), at = new Map<string, string | null>();
    const node = (name: string, from: string | null | undefined, id = 'llama3.2-3b') => {
      const k = Keypair.generate().publicKey, endpoint = from === undefined ? 'https://front.example' : `https://front.example/n/${k.toBase58()}`;
      if (from !== undefined) at.set(endpoint, from);
      return { address: name, account: { endpoint, registeredAt: 1, nodeKey: k }, manifest: { name, models: [model(id)] }, wire: {} };
    };
    const t = { fetchNode: async (u: string) => Response.json({ key: 'k', sig: 's' }, { headers: at.get(u.replace(/\/v1\/wire$/, '')) ? { 'x-orrery-from': at.get(u.replace(/\/v1\/wire$/, ''))! } : {} }) } as unknown as Tools;
    const who = async (...all: ReturnType<typeof node>[]) => (await writers({ registry: { usable: () => all }, router: { trips: [] } } as unknown as Passer, t, { team: ['Front'], nowMs: Date.now(), coolingUntil: () => 0, first: WRITES_WELL })).map((w) => w.name);
    const front = node('Front', undefined, WRITES_WELL);
    assert.deepEqual(await who(front, node('Attic', 'mark-of-one-'), node('Barn', 'mark-of-two-')), ['Attic', 'Barn', 'Front']);
    assert.deepEqual(await who(front, node('Attic', 'mark-of-one-'), node('Barn', 'mark-of-one-')), ['Attic', 'Front'], 'two under one roof');
    assert.deepEqual(await who(front, node('Attic', null), node('Barn', null)), ['Attic', 'Front'], 'a carrier that does not say');
  });
});

describe('the page', () => {
  const box = src('components/TranslateBox.tsx'), page = src('app/translate/page.tsx');
  it('sends nothing but what lib/asksealed seals, and keeps nothing', () => {
    for (const f of ['lib/translate.ts', 'lib/translated.ts', 'data/letter.ts']) assert.doesNotMatch(src(f), /fetch\(|localStorage|sessionStorage|sendBeacon/, f);
    assert.doesNotMatch(box, /localStorage|sessionStorage|sendBeacon|FormData/);
    assert.deepEqual(box.match(/fetch\([^)]*\)/g), ['fetch(url, init)']);
  });
  it('says what the check cannot tell, and shows what the computer reads', () => {
    assert.match(page, /not that a sentence means the same/);
    assert.match(box, /See what it reads/);
    assert.match(box, /It can miss one, so look before you send\./);
    assert.match(box, /others \? NOT_LATIN/, 'and that it knows no names in other letters');
  });
  it('offers to split only what nobody has all of yet, and sends nothing when there is one computer', () => {
    assert.match(box, /role="switch" checked=\{split\} disabled=\{busy \|\| opening \|\| went \|\| !!readBy \|\| asOne\}/);
    assert.match(box, /if \(!between \|\| between\.length < 2\) \{ setBusy\(false\); return; \}/);
    assert.match(box, /else if \(h\.is === 'reading'\) setWent\(true\);/, 'one that was never sent can still be split');
    assert.equal(box.match(/setSent\(new Map\(\)\)/g)?.length, 1, 'only another paper makes it forget who was sent what');
    assert.match(box, /if \(f\.photo\) setSplit\(false\);/);
    assert.match(page, /two under two names would still get both shares/, 'and the page says what it cannot tell');
  });
  it('sends nothing of the paper before while another one is opening', () => {
    assert.match(box, /if \(busy \|\| opening \|\| !paper \|\| !left\) return;/);
    assert.match(box, /if \(mine !== latest\.current\) return;/);
  });
});
