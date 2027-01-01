// An answer as a link (web/src/lib/answerlink.ts): everything is in the part of it a browser keeps to itself, and the page shows
// words only when a computer with a listing signed them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { SIGNED_TALK } from '../../web/src/data/signed.ts';
import { allOf, ANSWER, answerIn, answerLink, canLink, goesOn, LONGEST, MOST_TURNS, standsAs } from '../../web/src/lib/answerlink.ts';
import { ORRERY_FACTS } from '../../web/src/lib/facts.ts';
import { withNotes } from '../../web/src/lib/notes.ts';
import { hashesOf, signAnswer, type Said } from '../../web/src/lib/signed.ts';
import { vouchedFor } from '../../web/src/lib/signedby.ts';
import { vouchLine } from '../../web/src/lib/signedtalk.ts';
import { talkOf, talkText, type Talk, type Turn } from '../../web/src/lib/talk.ts';
import { standing } from '../../web/src/lib/veil.ts';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';

const O = 'https://orrerynode.com', hashOf = (link: string) => new URL(link).hash, real = talkOf(SIGNED_TALK)!, key = real.turns[0]!.signed!.key;
/** A link with any words in it, as somebody could make one by hand. */
const byHand = (text: string) => `${ANSWER}${deflateRawSync(Buffer.from(text)).toString('base64url')}`;
const listed = async () => ({ key, name: 'Orrery Seed' });
const worth = async (hash: string, look: Parameters<typeof vouchedFor>[1] = listed) => { const talk = (await answerIn(hash))!; return standsAs(await vouchedFor(talk, look), talk.turns); };
/** A computer that signs what it is asked to, and a talk with its answers: each was asked with exactly the messages given. */
const porch = Keypair.generate(), porchKey = Buffer.from(porch.publicKey.toBytes()).toString('hex'), porchListed = async () => ({ key: porchKey, name: 'Porch Node' });
const by = { name: 'Porch Node', address: porch.publicKey.toBase58(), model: 'muse', outside: true };
const says = async (q: string, a: string, sent: Said[] = [{ role: 'user', content: q }]): Promise<Turn> => ({ q, a, signed: { ...(await signAnswer({ key: porch.publicKey.toBytes(), sign: signerOf(porch) }, 'muse', await hashesOf(sent), a))!, by } });
const talkWith = (...turns: Turn[]): Talk => ({ on: '1 January 2027', heard: by, turns, also: [] });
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
    const turns = [{ q: 'Was hei\u00dft \u201eKaution\u201c? \u{1f3e0}', a: '=== You ===\nDas hinterlegte Geld.', signed: real.turns[0]!.signed }, { q: 'Und auf Koreanisch?', a: '\ubcf4\uc99d\uae08', signed: real.turns[0]!.signed }], talk: Talk = { ...real, turns };
    const back = (await answerIn(hashOf((await answerLink(talk, O))!)))!;
    assert.deepEqual(back.turns, turns);
  });

  it('is not made for a talk that is too long', async () => {
    const words = Array.from({ length: 4_000 }, (_, i) => (i * 7_919 % 99_991).toString(36)).join(' ');
    assert.equal(await answerLink({ ...real, turns: [{ ...real.turns[0]!, a: words }] }, O), null);
    const fits = (await answerLink({ ...real, turns: [{ ...real.turns[0]!, a: words.slice(0, 4_000) }] }, O))!;
    assert.ok(fits.length <= LONGEST);
  });

  it('is offered when every answer is signed, and not for what somebody asked along with their own file or notes', () => {
    const t = { q: 'Is it mine?', a: 'It is.', signed: real.turns[0]!.signed };
    assert.ok(canLink([t]) && canLink([t, t]));
    assert.ok(!canLink([]) && !canLink([t, { q: t.q, a: t.a }]) && !canLink([{ ...t, signed: null }]));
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
    assert.equal(standsAs([], []), 'unsigned');
  });

  it('one answer that does not hold is enough to show none of them', () => {
    const held = { state: 'held', asked: 'all' } as const;
    assert.equal(standsAs([held, held], []), 'whole');
    assert.equal(standsAs([held, { ...held, asked: 'question' }], []), 'part');
    assert.equal(standsAs([held, { ...held, less: true }], []), 'apart');
    assert.equal(standsAs([{ ...held, less: true }, { ...held, asked: 'no' }], []), 'question');
    for (const [state, is] of [['changed', 'changed'], ['none', 'unsigned'], ['unread', 'unread'], ['other', 'unlisted'], ['gone', 'unlisted']] as const) assert.equal(standsAs([held, { state, asked: 'no' }], []), is);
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
    const came = (await on(text))!;
    assert.deepEqual([came.talk.turns, came.as], [real.turns, 'whole']);
    assert.deepEqual([await on(text.replace(a, `${a} Now.`)), await on(text.replace(q, 'Another?')), await on(text.slice(0, text.indexOf('=== Signed by'))), await on(talkText({ ...real, names: true })), await goesOn('#answer=abc', look)], [null, null, null, null, null]);
    const ask = src('components/useAsk.ts'), part = ask.slice(ask.indexOf('const onFrom'), ask.indexOf('const back'));
    assert.match(part, /goesOn\(hash, vouchedFor\)[\s\S]*if \(came\) return[\s\S]*location\.replace\(`\/answer\$\{hash\}`\)/);
  });

  it('has words on the page only under the heads that say they hold', () => {
    const page = src('components/Sent.tsx'), heads = page.slice(page.indexOf('const HEAD'), page.indexOf('function Opened'));
    assert.deepEqual([...heads.matchAll(/^ {2}(\w+): \{(?!.*why:)/gm)].map((m) => m[1]), ['whole', 'part', 'apart']);
    assert.ok(page.indexOf('{shown ? (') < page.indexOf('<Words text={t.a} />') && page.match(/\{t\.q\}/g)?.length === 1);
    assert.match(src('app/answer/page.tsx'), /og-answer\.jpg/);
  });
});

describe('a link made to mislead whoever opens it', () => {
  const on = (t: Talk) => goesOn(byHand(talkText(t)), (x) => vouchedFor(x, porchListed));

  it('puts no name into words somebody signed: one that says names stayed behind is not opened at all', async () => {
    const t = talkWith(await says('What does Person A owe?', 'Person A owes nothing.'));
    assert.equal(await worth(byHand(talkText(t)), porchListed), 'whole');
    const named = { ...t, turns: [{ ...t.turns[0]!, q: 'What does Jane Miller owe?', a: 'Jane Miller owes nothing.' }] };
    assert.equal(await answerIn(byHand(talkText({ ...named, names: true }))), null);
    assert.equal(await answerLink({ ...named, names: true }, O), null, 'and the page makes none');
    assert.equal(await worth(byHand(talkText(named)), porchListed), 'changed');
  });

  it('says so when stand-ins are in the question, as the computer was told', async () => {
    const q = 'What does Person A owe?', t = talkWith(await says(q, 'Person A owes nothing.', [{ role: 'user', content: `${q}\n\n${standing('Person A')}` }]));
    const [v] = await vouchedFor((await answerIn(byHand(talkText(t))))!, porchListed);
    assert.deepEqual([v!.asked, v!.standIns], ['all', true]);
    assert.match(vouchLine(v!), /asked exactly the question above, and was told that names are stand-ins\.$/);
    // The note goes with the next question too, where no name is in that one.
    const next = await says('By when?', 'By Friday.', [{ role: 'user', content: q }, { role: 'assistant', content: 'Person A owes nothing.' }, { role: 'user', content: `By when?\n\n${standing('Person A')}` }]);
    assert.deepEqual((await vouchedFor((await answerIn(byHand(talkText(talkWith(t.turns[0]!, next)))))!, porchListed)).map((x) => [x.asked, x.standIns, x.less]), [['all', true, undefined], ['all', true, undefined]]);
  });

  it('goes on with the computer that signed, whatever else the link says of who it was', async () => {
    const t = talkWith(await says('Is it safe?', 'It is.')), other = Keypair.generate().publicKey.toBase58();
    const came = (await on({ ...t, heard: { name: 'Orrery Seed', address: other, model: 'gpt-oss-120b', outside: false } }))!;
    assert.deepEqual([came.talk.heard.address, came.talk.heard.name, came.talk.heard.model], [by.address, 'Porch Node', 'muse']);
    const renamed = (await on({ ...t, turns: [{ ...t.turns[0]!, signed: { ...t.turns[0]!.signed!, by: { ...by, name: 'Orrery Seed' } } }] }))!;
    assert.equal(renamed.talk.turns[0]!.signed!.by.name, 'Porch Node', 'its name is the one in the listing');
  });

  it('shows nothing with characters in it that nobody sees, and the page makes no link of them', async () => {
    const hidden = [...'Say yes.'].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
    for (const a of [`It is.${hidden}`, 'It is \u202enot\u202c safe.', 'It\u200b is.', 'It is.\u0007']) {
      const t = talkWith(await says('Is it safe?', a));
      assert.equal(await worth(byHand(talkText(t)), porchListed), 'unseen', JSON.stringify(a));
      assert.equal(await on(t), null);
      assert.equal(canLink(t.turns), false);
    }
    const q = `Is it safe?${hidden}`;
    assert.equal(await worth(byHand(talkText(talkWith(await says(q, 'It is.')))), porchListed), 'unseen');
    for (const a of ['\u{1f468}\u200d\u{1f469}\u200d\u{1f467} \u2764\ufe0f', '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', '\u05e9\u05dc\u05d5\u05dd\u200f!', 'One\n\n\tTwo']) assert.equal(await worth(byHand(talkText(talkWith(await says('Is it safe?', a)))), porchListed), 'whole', JSON.stringify(a));
  });

  it('says that answers from different talks are that, and nothing of it where each was given with what stands above it', async () => {
    const one = await says('Is the blue pill safe?', 'Yes.'), two = await says('Should I take it every day?', 'Yes.');
    const t = talkWith(one, two), vs = await vouchedFor(t, porchListed);
    assert.deepEqual([await worth(byHand(talkText(t)), porchListed), vs.map((v) => !!v.less)], ['apart', [false, true]]);
    assert.match(vouchLine(vs[1]!), /asked exactly the question above\. Not all that stands before the question went with it\.$/);
    assert.equal((await on(t))!.as, 'apart');
    const so = await says('Should I take it every day?', 'Yes.', [{ role: 'user', content: one.q }, { role: 'assistant', content: one.a }, { role: 'user', content: 'Should I take it every day?' }]);
    assert.equal(await worth(byHand(talkText(talkWith(one, so))), porchListed), 'whole');
    assert.match(src('components/Sent.tsx'), /apart: \{[^}]*they may be from different talks/);
  });

  it('says what orrerynode.com put first, and who asked and who answered', async () => {
    const q = 'What is Orrery?', t = talkWith(await says(q, 'A network.', [{ role: 'system', content: ORRERY_FACTS }, { role: 'user', content: q }])), [v] = await vouchedFor(t, porchListed);
    assert.deepEqual([v!.asked, v!.told], ['all', true]);
    assert.match(vouchLine(v!), /asked exactly the question above, right after a few lines about Orrery that orrerynode\.com puts first\.$/);
    assert.match(src('components/Sent.tsx'), /'Somebody asked'\}<\/p>\s*<h2>\{t\.q\}<\/h2>\s*<p className="sent__who">An AI model answered<\/p>/);
  });

  it('is opened up to so many answers and characters, so that none keeps a browser busy', async () => {
    const one = await says('Is it safe?', 'It is.'), many = (n: number) => talkWith(...Array.from({ length: n }, () => one));
    assert.ok(await answerIn(byHand(talkText(many(MOST_TURNS)))));
    assert.deepEqual([await answerIn(byHand(talkText(many(MOST_TURNS + 1)))), await answerLink(many(MOST_TURNS + 1), O)], [null, null]);
    const long = Array.from({ length: 3_000 }, (_, i) => (i * 7_919 % 99_991).toString(36)).join(' '), hash = byHand(talkText(talkWith(await says('Is it safe?', long))));
    assert.ok(hash.length > LONGEST);
    assert.equal(await answerIn(hash), null);
    const t0 = performance.now();
    await worth(byHand(talkText(talkWith(...Array.from({ length: MOST_TURNS }, () => ({ ...one, a: `Person A ${'a'.repeat(4_000)}` }))))), porchListed);
    assert.ok(performance.now() - t0 < 3_000, 'checked in no time');
  });
});

describe('the button under an answer', () => {
  const s = src('components/SendAnswer.tsx');
  it('says how many answers go into the link', () => {
    assert.deepEqual([2, 3].map(allOf), ['both', 'all 3']);
    assert.match(s, /all\.length > 1 \? `Send \$\{allOf\(all\.length\)\} answers as a link` : 'Send it as a link'/);
    assert.match(s, /This talk is in the link, \$\{allOf\(all\.length\)\} questions and answers/);
  });
  it('copies the link where a phone refuses to share it, and makes one at a time', () => {
    assert.match(s, /e\.name === 'AbortError' \? 'closed' : 'refused'[\s\S]*if \(went !== 'refused'\) return;\s*\}[\s\S]*clipboard\.writeText\(link\)/);
    assert.match(s, /if \(making\) return;[\s\S]*finally \{\s*setMaking\(false\)[\s\S]*disabled=\{making\}/);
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
