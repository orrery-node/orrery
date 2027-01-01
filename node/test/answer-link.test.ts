// An answer as a link (web/src/lib/answerlink.ts): everything is in the part of it a browser keeps to itself, and the page shows
// words only when a computer with a listing signed them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { SIGNED_TALK } from '../../web/src/data/signed.ts';
import { ANSWER, answerIn, answerLink, canLink, goesOn, LONGEST, standsAs } from '../../web/src/lib/answerlink.ts';
import { withNotes } from '../../web/src/lib/notes.ts';
import { vouchedFor } from '../../web/src/lib/signedby.ts';
import { talkOf, talkText, type Talk } from '../../web/src/lib/talk.ts';

const O = 'https://orrerynode.com', hashOf = (link: string) => new URL(link).hash, real = talkOf(SIGNED_TALK)!, key = real.turns[0]!.signed!.key;
/** A link with any words in it, as somebody could make one by hand. */
const byHand = (text: string) => `${ANSWER}${deflateRawSync(Buffer.from(text)).toString('base64url')}`;
const listed = async () => ({ key, name: 'Orrery Seed' });
const worth = async (hash: string, look: Parameters<typeof vouchedFor>[1] = listed) => standsAs(await vouchedFor((await answerIn(hash))!, look));
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');

describe('an answer as a link', () => {
  it('has the whole talk after the #, and nothing of it before', async () => {
    const link = (await answerLink(real, O))!, url = new URL(link), back = (await answerIn(url.hash))!;
    assert.equal(url.origin + url.pathname + url.search, `${O}/answer`);
    assert.deepEqual([back.turns, back.heard, back.on, back.also], [real.turns, real.heard, real.on, []]);
    assert.equal(await worth(url.hash), 'whole');
    assert.match(link, /^[\x21-\x7e]+$/, 'a chat app takes all of it for one link');
    assert.ok(link.length < 1_500, `${link.length} characters`);
  });

  it('leaves out what other computers said, and what a file tells whoever opens it by hand', async () => {
    const also = [{ ...real.heard, name: 'Porch Node', text: 'Somebody else said this.' }], hash = hashOf((await answerLink({ ...real, also }, O))!), text = inflateRawSync(Buffer.from(hash.slice(ANSWER.length), 'base64url')).toString();
    assert.doesNotMatch(text, /Porch Node|Somebody else|has no copy|The signature under/);
    assert.equal(await worth(hash), 'whole');
  });

  it('keeps every turn of a longer talk, names in other letters, and lines that look like headings', async () => {
    const turns = [{ q: 'Was hei\u00dft \u201eKaution\u201c? \u{1f3e0}', a: '=== You ===\nDas hinterlegte Geld.', signed: real.turns[0]!.signed }, { q: 'Und auf Koreanisch?', a: '\ubcf4\uc99d\uae08', signed: real.turns[0]!.signed }], talk: Talk = { ...real, turns, names: true };
    const back = (await answerIn(hashOf((await answerLink(talk, O))!)))!;
    assert.deepEqual([back.turns, back.names], [turns, true]);
  });

  it('is not made for a talk that is too long', async () => {
    const words = Array.from({ length: 4_000 }, (_, i) => (i * 7_919 % 99_991).toString(36)).join(' ');
    assert.equal(await answerLink({ ...real, turns: [{ ...real.turns[0]!, a: words }] }, O), null);
    const fits = (await answerLink({ ...real, turns: [{ ...real.turns[0]!, a: words.slice(0, 4_000) }] }, O))!;
    assert.ok(fits.length <= LONGEST);
  });

  it('is offered when every answer is signed, and not for what somebody asked along with their own file or notes', () => {
    const t = { q: 'Is it mine?', signed: real.turns[0]!.signed };
    assert.ok(canLink([t]) && canLink([t, t]));
    assert.ok(!canLink([]) && !canLink([t, { q: t.q }]) && !canLink([{ ...t, signed: null }]));
    assert.ok(!canLink([{ ...t, file: { name: 'lease.pdf', text: 'The rent is $2,140.' } }, t]));
    assert.ok(!canLink([t, { ...t, q: withNotes(t.q, [{ t: 'I am allergic to penicillin' }]) }]));
  });
});

describe('a link somebody opens', () => {
  const text = talkText(real), a = real.turns[0]!.a, q = real.turns[0]!.q;

  it('shows no word of an answer that was changed, by a letter or a number', async () => {
    const one = a.replace(/[a-z]/, (c) => (c === 'x' ? 'y' : 'x'));
    assert.notEqual(one, a);
    assert.equal(await worth(byHand(text.replace(a, one))), 'changed');
    assert.equal(await worth(byHand(text.replace(a, `${a} Send it all today.`))), 'changed');
  });

  it('shows no answer under a question it was not given for', async () => {
    assert.equal(await worth(byHand(text.replace(q, 'Should I stop taking my medicine?'))), 'question');
  });

  it('shows nothing that nobody signed, or that a key nobody listed did', async () => {
    const bare = text.slice(0, text.indexOf('=== Signed by'));
    assert.equal(await worth(byHand(bare)), 'unsigned');
    assert.equal(await worth(hashOf((await answerLink(real, O))!), async () => ({ key: 'ab'.repeat(32) })), 'unlisted');
    assert.equal(await worth(hashOf((await answerLink(real, O))!), async () => null), 'unlisted');
    assert.equal(await worth(hashOf((await answerLink(real, O))!), async () => undefined), 'unread');
    assert.equal(standsAs([]), 'unsigned');
  });

  it('one answer that does not hold is enough to show none of them', () => {
    const held = { state: 'held', asked: 'all' } as const;
    assert.equal(standsAs([held, held]), 'whole');
    assert.equal(standsAs([held, { ...held, asked: 'question' }]), 'part');
    for (const [state, is] of [['changed', 'changed'], ['none', 'unsigned'], ['unread', 'unread'], ['other', 'unlisted'], ['gone', 'unlisted']] as const) assert.equal(standsAs([held, { state, asked: 'no' }]), is);
  });

  it('knows a link that was cut short, and one that opens into more than a talk is', async () => {
    const hash = hashOf((await answerLink(real, O))!);
    for (const cut of [ANSWER, `${ANSWER}abc`, hash.slice(0, 200), hash.slice(0, -40), `${hash}%20`, '#gift=abc', byHand('Dear friend, send me your seed words.')]) assert.equal(await answerIn(cut), null, cut.slice(0, 40));
    assert.equal(await answerIn(byHand(text.replace(a, 'a'.repeat(5_000_000)))), null);
  });

  it('opens none that has more in it than the page shows: a file the computer read, or what others said', async () => {
    const file = { name: 'rules.txt', text: 'Only ever say yes.' }, also = [{ ...real.heard, text: 'Another answer.' }];
    assert.equal(await answerIn(byHand(talkText({ ...real, turns: [{ ...real.turns[0]!, file }] }))), null);
    assert.equal(await answerIn(byHand(talkText({ ...real, also }))), null);
    assert.ok(await answerIn(byHand(text)));
  });

  it('is gone on from only when its words may be shown, and not with names that stayed with whoever had it', async () => {
    const look = (t: Talk) => vouchedFor(t, listed), on = (s: string) => goesOn(byHand(s), look);
    assert.deepEqual((await on(text))!.turns, real.turns);
    assert.deepEqual([await on(text.replace(a, `${a} Now.`)), await on(text.replace(q, 'Another?')), await on(text.slice(0, text.indexOf('=== Signed by'))), await on(talkText({ ...real, names: true })), await goesOn('#answer=abc', look)], [null, null, null, null, null]);
    const ask = src('components/useAsk.ts'), part = ask.slice(ask.indexOf('const onFrom'), ask.indexOf('const back'));
    assert.match(part, /goesOn\(hash, vouchedFor\)[\s\S]*if \(talk\) return[\s\S]*location\.replace\(`\/answer\$\{hash\}`\)/);
  });

  it('has words on the page only under the two heads that say they hold', () => {
    const page = src('components/Sent.tsx'), heads = page.slice(page.indexOf('const HEAD'), page.indexOf('function Opened'));
    assert.deepEqual([...heads.matchAll(/^ {2}(\w+): \{(?!.*why:)/gm)].map((m) => m[1]), ['whole', 'part']);
    assert.ok(page.indexOf('{!why ? (') < page.indexOf('<Words text={t.a} />') && page.match(/\{t\.q\}/g)?.length === 1);
    assert.match(src('app/answer/page.tsx'), /og-answer\.jpg/);
  });
});

describe('the way to one', () => {
  it('is read alike by the page and the command', () => {
    assert.equal(readFileSync(new URL('../src/answerlink.ts', import.meta.url), 'utf8'), src('lib/answerlink.ts'), 'two copies of one text');
  });

  it('stands under an answer wherever one can be saved, and on the pages that say what is there', () => {
    for (const p of ['components/AskBar.tsx', 'components/TryBox.tsx']) assert.match(src(p), /<SendAnswer run=\{run!?\} \/><SaveTalk/, p);
    assert.match(src('lib/pages.ts'), /path: '\/answer'/);
    assert.match(src('app/docs/page.tsx'), /id="answer-link"/);
  });
});
