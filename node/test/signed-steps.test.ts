// An agent's record on orrerynode.com/signed: read in the browser, step by step.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { ed25519Verify, signerOf } from '../src/keys.ts';
import { recorder } from '../src/record.ts';
import { hashesOf, signAnswer, type Call, type Said } from '../src/signed.ts';
import { remembering, verify } from '../../web/src/lib/signedby.ts';
import { inOneLine, STATE_LINE, stepsIn, stepsShort, talkShort, typed, wordsOf, type Step } from '../../web/src/lib/steps.ts';
import { isRecordText, type Found } from '../../web/src/lib/recorded.ts';
import type { Vouch } from '../../web/src/lib/signedtalk.ts';

const kp = Keypair.generate(), by = { name: 'Porch Mac', address: Keypair.generate().publicKey.toBase58() }, node = kp.publicKey.toBuffer().toString('hex');
const bash = (command: string): Call => ({ name: 'bash', arguments: JSON.stringify({ command }) });
/** A record with so many steps, as a router writes it. */
async function kept(steps: number): Promise<string> {
  const file = join(mkdtempSync(join(tmpdir(), 'steps-')), 'agent.jsonl'), r = recorder(file, ed25519Verify, (l) => assert.fail(l)), talk: Said[] = [{ role: 'user', content: 'Clean up.' }];
  for (let i = 0; i < steps; i++) {
    const calls = i % 2 ? [] : [bash(`rm -rf dist${i}`)], answer = i % 2 ? `Step ${i} is done.` : '';
    await r.add({ by, node, model: 'muse', messages: [...talk], answer, calls, signed: await signAnswer({ key: kp.publicKey.toBytes(), sign: signerOf(kp) }, 'muse', await hashesOf(talk), answer, undefined, calls), paid: '0.000100' });
    talk.push({ role: 'assistant', content: answer }, { role: 'tool', content: `out ${i}` });
  }
  return readFileSync(file, 'utf8');
}
const asked: string[] = [], look = () => remembering(async (a) => { asked.push(a); return a === by.address ? { key: node, name: by.name } : null; });

describe('an agent\u2019s record on the page', () => {
  it('opens step by step, asks for each computer once, and finds the command somebody changed', async () => {
    const text = await kept(4), steps = await stepsIn(text, look(), verify);
    assert.equal(isRecordText(text), true);
    assert.deepEqual([steps.map((s) => s.state), asked], [['held', 'held', 'held', 'held'], [by.address]]);
    assert.deepEqual(stepsShort(steps), { is: 'Every step is what was signed', off: false });
    assert.deepEqual(steps.map((s) => inOneLine((s as Exclude<Step, { state: 'broken' }>).kept)), ['bash: rm -rf dist0', 'Step 1 is done.', 'bash: rm -rf dist2', 'Step 3 is done.']);
    const at = text.split('\n').findIndex((l) => l.includes('"calls"') && l.includes('dist2')), other = await stepsIn(text.replace(/rm -rf dist2/, 'ls'), look(), verify);
    assert.deepEqual([other.filter((s) => s.state === 'changed').map((s) => s.line), stepsShort(other)], [[at + 1], { is: '1 of 4 steps was changed', off: true }]);
    // Windows and mail programs end lines their own way.
    assert.deepEqual((await stepsIn(text.replaceAll('\n', '\r\n'), look(), verify)).map((s) => s.state), ['held', 'held', 'held', 'held']);
  });

  it('calls a computer what its listing does, and not what the file does', async () => {
    const steps = await stepsIn((await kept(2)).replaceAll('"name":"Porch Mac"', '"name":"Big Company"'), look(), verify) as Found[];
    assert.deepEqual(steps.map((s) => [s.state, s.kept.by.name, s.who]), [['held', 'Big Company', 'Porch Mac'], ['held', 'Big Company', 'Porch Mac']]);
    const none = await stepsIn((await kept(2)).replace(/"signed":\{[^}]*\}/g, '"signed":null'), look(), verify) as Found[];
    assert.deepEqual(none.map((s) => [s.state, s.who]), [['none', undefined], ['none', undefined]]);
    assert.match(STATE_LINE.none, /^Not signed, so nobody can say whether it was changed\..* or was taken out\.$/);
    const list = readFileSync('../web/src/components/Steps.tsx', 'utf8');
    assert.match(list, /b\.who \?\? b\.name/);
    assert.match(list, /by its name in this file/);
  });

  it('says of a talk whose question no longer fits that the question may have been changed', () => {
    const of = (...all: [Vouch['state'], Vouch['asked']][]) => { const s = talkShort(all.map(([state, asked]) => ({ vouch: { state, asked } as Vouch }))); return [s.is, s.off]; };
    assert.deepEqual([of(['held', 'all']), of(['held', 'no']), of(['held', 'all'], ['held', 'no']), of(['held', 'question'], ['held', 'all']), of(['changed', 'no'], ['held', 'no']), of(['none', 'no']), of(['held', 'all'], ['none', 'no'])], [
      ['Not a word was changed', false], ['The answer is as signed. The question may not be', true], ['The answers are as signed. A question may not be', true], ['Not a word was changed, but this isn\u2019t all of it', true], ['1 of 2 answers was changed', true], ['Nobody signed this', true], ['1 of 2 answers can be vouched for', true],
    ]);
  });

  it('says how far it is with a long one, and stops when another file is there', async () => {
    const text = await kept(120), heard: number[] = [];
    assert.equal((await stepsIn(text, look(), verify, (n) => { heard.push(n); return true; })).length, 120);
    assert.deepEqual(heard, [50, 100]);
    assert.equal((await stepsIn(text, look(), verify, () => false)).length, 50);
  });

  it('puts it in few words', () => {
    const of = (...states: Step['state'][]) => stepsShort(states.map((state, i) => ({ line: i + 1, state }) as Step));
    assert.deepEqual([of(), of('held'), of('changed'), of('changed', 'changed'), of('held', 'changed', 'changed', 'broken'), of('held', 'broken'), of('broken', 'broken'), of('held', 'none', 'none'), of('none', 'none'), of('other')].map((s) => [s.is, s.off]), [
      ['No step in it yet', true], ['It is what was signed', false], ['The one step here was changed', true], ['Every step here was changed', true], ['2 of 4 steps were changed', true], ['One line can\u2019t be read', true], ['2 lines can\u2019t be read', true], ['1 of 3 steps can be vouched for', true], ['Nobody can vouch for this', true], ['Nobody can vouch for this', true],
    ]);
  });

  it('shows a call the way it would be typed, and what was sent whichever way it is written', () => {
    assert.deepEqual([bash('ls'), { name: 'now', arguments: '{}' }, { name: 'move', arguments: '{"from":"a","to":"b"}' }, { name: 'odd', arguments: '{"cut' }, { name: 'n', arguments: '{"n":3}' }].map(typed), ['bash: ls', 'now', 'move: {"from":"a","to":"b"}', 'odd: {"cut', 'n: {"n":3}']);
    assert.deepEqual([{ content: 'a' }, { content: [{ type: 'text', text: 'a' }, { type: 'image_url' }] }, undefined, { content: null }].map(wordsOf), ['a', 'a\n[image_url]', '[not in this file]', '']);
    assert.match(wordsOf({ content: 'x'.repeat(5_000) }), /^x{4000}\n\[and 1,000 more letters, which the file has\]$/);
  });

  it('is read in the browser: the list asks for nothing and keeps nothing', () => {
    for (const f of ['components/Steps.tsx', 'lib/steps.ts', 'lib/recorded.ts']) assert.doesNotMatch(readFileSync(`../web/src/${f}`, 'utf8'), /\bfetch\(|localStorage|sessionStorage|indexedDB|document\.cookie/, f);
    const proof = readFileSync('../web/src/components/Proof.tsx', 'utf8');
    assert.match(proof, /isRecordText\(await f\.slice\(0, 400\)/, 'known by its first letters, before all of it is read');
    assert.match(readFileSync('../web/src/app/docs/page.tsx', 'utf8'), /id="record"/);
  });
});
