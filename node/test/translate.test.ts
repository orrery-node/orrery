// orrerynode.com/translate: a paper goes out in parts, each a sealed question of its own, and stands beside its translation
// with every number, date and name looked up again. The computers are stand-ins that open and seal with a node's code.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type SealedBox } from '../src/seal.ts';
import { LETTER, LETTER_NAME } from '../../web/src/data/letter.ts';
import { findPrivate, keepBack } from '../../web/src/lib/findprivate.ts';
import { LONG_BYTES } from '../../web/src/lib/sealbox.ts';
import { asWritten, ENGLISH, LANGUAGES, lookedAt, MOST_PARTS, paragraphsIn, partsOf, partText, readersOwn, saidIn, TRANSLATES, type To } from '../../web/src/lib/translate.ts';
import { fillPaper, paperFrom, partOf, WRITES_WELL, type Heard, type Paper } from '../../web/src/lib/translated.ts';
import { staying, veil } from '../../web/src/lib/veil.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const into = (name: string): To => LANGUAGES.find((l) => l.name === name)!;

/** The site with some computers behind it. `say` is what a model writes about the request it was handed, or a refusal, and
 * `cut` how many tokens it says it wrote. */
function site(say: (asked: string, by: string, nth: number) => string | { status: number; error: string }, o: { names?: string[]; has?: (model: string | null) => boolean; cut?: number } = {}) {
  const nodes = (o.names ?? ['Alder', 'Birch']).map((name) => ({ name, address: Keypair.generate().publicKey.toBase58(), key: Keypair.generate(), wire: { ...newEnclaveKey(), mlkem: mlkemKey() } }));
  const asked: { by: string; words: string; system: string; request: string }[] = [], bodies: string[] = [], to: (string | null)[] = [];
  const get = async (_: string, init: { body: string }): Promise<Response> => {
    bodies.push(init.body);
    const b = JSON.parse(init.body) as { to?: string | null; not?: string[]; bytes?: number; sealed?: { to: string; box: string } & Record<string, string> };
    if (!b.sealed) {
      assert.equal(b.bytes, LONG_BYTES, 'a paper goes in the larger box');
      to.push(b.to ?? null);
      const up = o.has && !o.has(b.to ?? null) ? [] : nodes;
      return Response.json({ nodes: up.filter((n) => !b.not?.includes(n.address)).map((n) => ({ address: n.address, name: n.name, model: b.to ?? 'muse', outside: true, context: 32_000, node: hex(n.key.publicKey.toBytes()), key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), mlkem: n.wire.mlkem.ek.toString('base64'), mlkemSig: hex(signerOf(n.key)(mlkemMessage(n.wire.publicKey, n.wire.mlkem.ek))) })) });
    }
    const n = nodes.find((x) => x.address === b.sealed!.to)!, opened = openRequest(n.wire, b.sealed as unknown as SealedBox), request = JSON.parse(opened.plaintext.toString('utf8')) as { messages: { role: string; content: string }[] };
    const words = request.messages.at(-1)!.content, said = say(words, n.name, asked.length);
    if (typeof said !== 'string') return Response.json({ error: said.error }, { status: said.status });
    asked.push({ by: n.name, words, system: request.messages[0]!.content, request: JSON.stringify(request) });
    const box = (d: string) => encrypt(opened.key, padFrame(JSON.stringify({ choices: [{ delta: { content: d } }] }))).toString('base64'), third = Math.ceil(said.length / 3) || 1;
    const paid = { t: 'paid', model: 'muse', provider: { address: n.address, name: n.name }, outside: true, inputTokens: 300, outputTokens: o.cut ?? 40, cost: '0.000400', ttftMs: 5, totalMs: 9, sealed: 'browser', holderOff: 0, channel: null, spentToday: '0.01', card: null };
    return new Response([{ t: 'node', name: n.name, address: n.address, outside: true, sealed: 'browser', ms: 5 }, ...[0, 1, 2].map((k) => ({ t: 'box', d: box(said.slice(k * third, (k + 1) * third)) })), paid].map((e) => `${JSON.stringify(e)}\n`).join(''));
  };
  return { get, asked, bodies, to };
}
const file = (text: string, name = 'letter.txt') => keepBack({ name, text });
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
    const paper = paperFrom(file(Array.from({ length: 90 }, () => LONG.split('\n\n')[0]).join('\n\n')));
    assert.equal(paper.parts.length, MOST_PARTS);
    assert.equal(paper.paragraphs.length + paper.more, 90);
    assert.ok(paper.more > 0);
    assert.equal(paperFrom(file(LETTER)).more, 0);
  });
  it('finds the paragraphs in an answer by their numbers, whatever a model puts around them', () => {
    assert.deepEqual([...saidIn('Sure!\n=== 1 ===\nDear Ms Hartwell,\n\n**=== 2 ===**\nThe rent\ngoes up.\n=== 4 === on the same line\n=== 9 ===\nnobody asked', [0, 1, 3])], [[0, 'Dear Ms Hartwell,'], [1, 'The rent\ngoes up.'], [3, 'on the same line']]);
    assert.deepEqual([...saidIn('```\n=== 3 ===\nHello\n```', [2])], [[2, 'Hello']]);
    assert.deepEqual([...saidIn('Just the paragraph.', [6])], [[6, 'Just the paragraph.']]);
    assert.deepEqual([...saidIn('Two of them, and no numbers.', [6, 7])], []);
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
    const page = paperFrom(file(LETTER, LETTER_NAME)), lost = lookedAt(page.paragraphs[1]!, 'Ms.\nMina Hartwell', ENGLISH, page.hidden);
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
    const s = site((w) => shout(w)), paper = paperFrom(file(LETTER, LETTER_NAME)), r = await send(s, paper);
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
    const paper = paperFrom(file(LONG)), s = site((w, _by, nth) => shout(w, (n) => nth === 0 && n === 2)), r = await send(s, paper);
    assert.deepEqual([r.stopped, r.said.size, r.again], [null, 12, []]);
    const last = s.asked[1]!.words;
    assert.match(last, /=== 2 ===/);
    assert.equal(last.match(/^=== \d+ ===$/gm)!.length, 1);
  });
  it('does not take the end of an answer that ran out of room for a whole paragraph', async () => {
    const paper = paperFrom(file(LONG)), first = paper.parts[0]!;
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
    const s = site((w) => shout(w), { has: (m) => m === null }), r = await send(s, paperFrom(file(LETTER)));
    assert.equal(r.stopped, null);
    assert.equal(r.said.size, 11);
    assert.deepEqual([...new Set(s.to)], [WRITES_WELL, null]);
  });
  it('stops at once when the site says that this was enough, and goes on later with what is missing', async () => {
    const no = 'Five questions per ten minutes from one address.', paper = paperFrom(file(LONG));
    assert.ok(paper.parts.length > 2);
    let left = 2;
    const s = site((w) => (left-- > 0 ? shout(w) : { status: 429, error: no })), first = await send(s, paper);
    assert.equal(first.stopped, no);
    assert.equal(first.said.size, paper.parts[0]!.length + paper.parts[1]!.length);
    left = 99;
    const then = await send(s, paper, ENGLISH, first.said);
    assert.deepEqual([then.stopped, then.said.size, s.asked.length], [null, 12, paper.parts.length], 'no part was paid for twice');
  });
  it('shows what one part is made of before anything goes', () => {
    const paper = paperFrom(file(LETTER)), p = partOf(paper, [4, 9], ENGLISH);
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
  it('knows a name that begins with a small word', () => {
    assert.deepEqual(found('Sehr geehrter Herr von Arnim, Frau von der Heide kommt.'), ['von Arnim', 'von der Heide']);
  });
  it('takes nobody for a street, a season or a greeting to everybody', () => {
    for (const t of ['In Spring 2027 we open.', 'Liebe Kunden, liebe Kolleginnen,', 'Estimado Cliente,', 'Via Zoom 3 pm.', '12 place settings', 'Broadway 12 is a show.', 'Engineering 101']) assert.deepEqual(found(t), [], t);
  });
  it('is quick on a page built to be slow', () => {
    const n = 40_000, at = performance.now();
    for (const t of ['contract nr ' + '1'.repeat(n), 'A.'.repeat(n / 2), 'Via Roma '.repeat(n / 9), 'Frau ' + 'von '.repeat(n / 4), 'tel ' + '0 '.repeat(n / 2), 'Mit freundlichen Gr\u00fc\u00dfen\n'.repeat(n / 24), 'Weg 12 '.repeat(n / 7)]) findPrivate(t);
    assert.ok(performance.now() - at < 4_000, String(performance.now() - at));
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
  });
});
