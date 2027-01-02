// orrerynode.com/signed: a saved talk somebody was given, and who signed each answer in it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { hashesOf, signAnswer, type Signature } from '../src/signed.ts';
import { remembering, shownIn } from '../../web/src/lib/signedby.ts';
import type { Listed } from '../../web/src/lib/signedtalk.ts';
import { waxOf } from '../../web/src/lib/steps.ts';
import { talkText } from '../../web/src/lib/talk.ts';
import { SIGNED_TALK } from '../../web/src/data/signed.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
const key = Keypair.generate(), hex = Buffer.from(key.publicKey.toBytes()).toString('hex'), heard = { name: 'Porch Node', address: Keypair.generate().publicKey.toBase58(), model: 'muse', outside: true };
const sign = async (q: string, a: string): Promise<Signature> => ({ ...(await signAnswer({ key: key.publicKey.toBytes(), sign: signerOf(key) }, 'muse', await hashesOf([{ role: 'user', content: q }]), a)), by: heard });

describe('a talk somebody gave you', () => {
  it('is shown answer by answer, and one address is asked for once however often a word is changed', async () => {
    const text = talkText({ on: '30 December 2026', heard, turns: [{ q: 'Is the porch mine?', a: 'Half of it.', signed: await sign('Is the porch mine?', 'Half of it.') }, { q: 'And the roof?', a: 'All of it.' }], also: [] });
    assert.match(text, /^The signature under an answer is from the computer that gave it\. orrerynode\.com\/signed says who that is, and whether a word was changed since\.$/m, 'the file itself says where to look');
    const asked: string[] = [], look = remembering(async (a): Promise<Listed> => { asked.push(a); return { key: hex, name: 'Porch Node' }; });
    assert.deepEqual((await shownIn(text, look))!.map((x) => [x.q, x.vouch.who, x.vouch.state]), [['Is the porch mine?', 'Porch Node', 'held'], ['And the roof?', `the computer at ${heard.address.slice(0, 4)}\u2026${heard.address.slice(-4)}`, 'none']]);
    assert.equal((await shownIn(text.replace('Half of it.', 'None of it.'), look))![0]!.vouch.state, 'changed');
    assert.equal((await shownIn(text, look))![0]!.vouch.state, 'held', 'and back');
    assert.deepEqual(asked, [heard.address]);
    assert.equal(await shownIn('Dear Sir, the porch is mine.', look), null, 'any other file is none');
    await assert.rejects(shownIn(text.replace('=== Answer ===', '=== Said ==='), look), /That talk can\u2019t be opened/);
  });

  it('asks again for a listing that could not be read the last time', async () => {
    let n = 0;
    const text = talkText({ on: '30 December 2026', heard, turns: [{ q: 'Is it?', a: 'It is.', signed: await sign('Is it?', 'It is.') }], also: [] }), look = remembering(async (): Promise<Listed> => { if (!n++) throw new TypeError('offline'); return n === 2 ? undefined : { key: hex }; }), states: string[] = [];
    for (let i = 0; i < 4; i++) states.push((await shownIn(text, look))![0]!.vouch.state);
    assert.deepEqual([states, n], [['unread', 'unread', 'held', 'held'], 3]);
  });

  it('has a seal that is whole only when nothing is off, in pieces when an answer was changed, and cracked when a question was', async () => {
    const text = talkText({ on: '30 December 2026', heard, turns: [{ q: 'Is the porch mine?', a: 'Half of it.', signed: await sign('Is the porch mine?', 'Half of it.') }], also: [] }), look = async (): Promise<Listed> => ({ key: hex, name: 'Porch Node' });
    const seal = async (t: string, l = look) => waxOf(await shownIn(t, l));
    assert.equal(await seal(text), 'whole');
    assert.equal(await seal(text.replace('Half of it.', 'None of it.')), 'broken');
    const asked = text.replace('Is the porch mine?', 'Is the porch yours?');
    assert.equal(await seal(asked), 'cracked', 'the answer is as signed and the question is not');
    assert.equal(await seal(asked.replace('Half of it.', 'None of it.')), 'broken', 'an answer that was changed is the worse of the two');
    assert.equal(await seal(asked, async () => ({ key: 'ff'.repeat(32), name: 'Porch Node' })), 'none', 'a crack is said of an answer that the listed key signed, and of no other');
    assert.equal(await seal(talkText({ on: '30 December 2026', heard, turns: [{ q: 'And the roof?', a: 'All of it.' }], also: [] })), 'none', 'nobody signed it');
    assert.equal(await seal(text, async () => ({ key: 'ff'.repeat(32), name: 'Porch Node' })), 'none', 'another key than the listed one');
    assert.deepEqual([waxOf(null), waxOf([])], ['none', 'none']);
    assert.match(src('components/Proof.tsx'), /<span className="wax" data-is=\{waxOf\(found\)\} aria-hidden="true" \/>/, 'the words beside it say the same');
    const css = src('app/signed/signed.css');
    assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.wax \{\s*transition: none/);
    assert.match(css, /@property --moment \{\s*syntax: '<integer>'/, 'a whole number, so that no step stands between two pictures');
    assert.deepEqual([...css.matchAll(/--moment: (\d+);/g)].map((m) => Number(m[1])), [0, 2, 10], 'whole, cracked and in pieces, of the eleven in the picture');
  });

  it('opens with an answer that really was signed, and says what it cannot tell', async () => {
    const said = JSON.parse(/^\{"at":.*\}$/m.exec(SIGNED_TALK)![0]) as { key: string }, shown = (await shownIn(SIGNED_TALK, async () => ({ key: said.key })))!;
    assert.ok(shown.length >= 1 && shown.every((x) => x.vouch.state === 'held' && x.vouch.asked === 'all'), 'the sample fits its own signature, and is all that was asked');
    assert.doesNotMatch(src('data/signed.ts'), /PLACEHOLDER/, 'the sample is a talk that was had, and not one made here');
    const page = src('app/signed/page.tsx'), part = src('components/Proof.tsx');
    assert.match(page, /A wrong answer carries as good a signature as a right one\./);
    assert.match(page, /doesn&apos;t prove which model really ran/);
    assert.doesNotMatch(part, /\bfetch\b|XMLHttpRequest|localStorage|sessionStorage/, 'the file stays where it is');
    assert.match(part, /look\.current \?\?= remembering\(\)/);
    for (const [from, to] of [['components/SaveTalk.tsx', /run\.signed && <> Whoever you give it to can <Link href="\/signed">/], ['app/check/page.tsx', /<Link href="\/signed">See who signed it<\/Link>/], ['app/docs/page.tsx', /<Link href="\/signed">/]] as const) assert.match(src(from), to);
  });
});
