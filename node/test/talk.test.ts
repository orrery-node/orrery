// A talk saved as a file by the page, and read back: everything that was said, in words anybody can read.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { attachWords } from '../../web/src/lib/attach.ts';
import { alsoIn, keepBack } from '../../web/src/lib/findprivate.ts';
import type { Paid } from '../../web/src/lib/live.ts';
import { dayOf, isTalk, talkName, talkOf, talkText, type Talk } from '../../web/src/lib/talk.ts';
import { runOfTalk, talkOfRun } from '../../web/src/lib/talkrun.ts';
import { versionsOf } from '../../web/src/lib/twice.ts';

const MAC = '8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg', SEED = '7UHevY47LgbJv9hz4iymecR8FURy27jX55KYb1sxytZS';
const heard = { name: 'N3uroniK Mac', address: MAC, model: 'n3uronik-muse', outside: true };
const talk = (more: Partial<Talk> = {}): Talk => ({ on: '29 December 2026', heard, turns: [{ q: 'Do I tell my boss?', a: 'Not yet.\n\nFirst write down what you want.' }, { q: 'And then?', a: 'Then ask for an hour.' }], also: [], ...more });
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');

describe('a talk in a file', () => {
  it('reads as what it is, and comes back as it was', () => {
    const text = talkText(talk());
    assert.equal(text.split('=== You ===')[0], `A talk with private AI, saved from orrerynode.com on 29 December 2026

orrerynode.com has no copy of this talk. To go on with it, open this file on orrerynode.com/try.

Computer: N3uroniK Mac, which orrerynode.com does not run
Address: ${MAC}
Model: n3uronik-muse

`);
    assert.ok(isTalk(text) && !isTalk('A talk with my boss') && talkOf('Dear Sir') === null);
    assert.deepEqual(talkOf(text), talk());
    const ours = talk({ heard: { name: 'Orrery Seed', address: SEED, model: 'gpt-oss-120b', outside: false } });
    assert.deepEqual(talkOf(talkText(ours)), ours);
  });

  it('comes back from an editor that writes line ends its own way', () => {
    assert.deepEqual(talkOf(`\ufeff${talkText(talk()).replace(/\n/g, '\r\n')}`), talk());
  });

  it('is not taken apart by an answer that looks like one', () => {
    const odd = talk({ turns: [{ q: '=== You ===', a: 'Headings:\n=== Answer ===\n === You ===\n=== The file x, for the browser to read ===\ndone' }] });
    assert.deepEqual(talkOf(talkText(odd)), odd);
  });

  it('has what the other computers said to the first question', () => {
    const t = talk({ also: [{ name: 'Orrery Seed', address: SEED, model: 'gpt-oss-120b', outside: false, text: 'Tell them, carefully.' }, { name: 'A, with B at C', address: MAC, model: 'm', outside: true, text: 'No.' }] });
    assert.deepEqual(talkOf(talkText(t)), t);
  });

  it('is without what somebody took out of it by hand', () => {
    const cut = talkText(talk()).replace(/=== You ===\nAnd then\?[\s\S]*$/, '');
    assert.deepEqual(talkOf(cut)!.turns, [talk().turns[0]]);
    assert.ok(!talkText(talk()).replace('Do I tell my boss?', 'x').includes('boss'), 'nothing is in it twice');
  });

  it('brings the paper along, with the names that stayed here and what stood in for them', () => {
    const lease = keepBack(attachWords('lease.pdf', 'Tenant: Odalys Brennecke, 218 Tarrow Street.\nThe tenant, Odalys Brennecke, pays $1,450 a month.\n=== You ===')), file = alsoIn('What did Marisol Quintero promise?', lease);
    assert.ok(file.hidden!.length > lease.hidden.length && file.hidden!.some((h) => h.words.includes('Odalys Brennecke')));
    const mine = { ...file, hidden: file.hidden!.map((h, i) => (i ? h : { ...h, go: true as const })) }, t = talk({ turns: [{ q: 'What did Marisol Quintero promise?', a: 'Nothing in writing.', file: mine }] });
    assert.deepEqual(talkOf(talkText(t)), t, 'what was sent by hand still goes, the rest still stays');
  });

  it('brings both versions of a contract, compared anew', () => {
    const was = attachWords('old.txt', 'LEASE AGREEMENT\n\n1. Term. The lease runs twelve months.\n\n2. Rent. The tenant pays $1,450 a month.\n\n3. Notice. Sixty days.'), now = attachWords('new.txt', 'LEASE AGREEMENT\n\n1. Term. The lease runs twelve months.\n\n2. Rent. The tenant pays $1,650 a month.\n\n3. Notice. Sixty days.');
    const both = versionsOf(was, now)!;
    assert.ok(both.pair);
    const file = keepBack(both), t = talk({ turns: [{ q: 'What changed?', a: 'The rent.', file }] }), text = talkText(t);
    assert.deepEqual(talkOf(text), t);
    assert.throws(() => talkOf(text.replace('"was":{', '"was":7,"x":{')), /can\u2019t be opened/);
  });

  it('says so when something the page needs was changed, and never takes half of it', () => {
    const text = talkText(talk()), lease = talkText(talk({ turns: [{ q: 'a', a: 'b', file: keepBack(attachWords('lease.pdf', 'Rent is $1,450.')) }] }));
    for (const bad of [
      text.replace(MAC, 'https://elsewhere.example'), text.replace(/Model: .*/, ''), text.replace(/Computer: .*/, 'Computer: '),
      text.replace('=== Answer ===', '=== Answr ==='), text.replace(/=== Answer ===\nThen[\s\S]*$/, ''), text.split('=== You ===')[0]!, text.replace('Do I tell my boss?', ''),
      lease.replace('"text":', '"txt":'), lease.replace('"hidden":[', '"hidden":[7,'), lease.replace('{"name"', '{{"name"'),
    ]) assert.throws(() => talkOf(bad), /^Error: That talk can\u2019t be opened: something in the file was changed that the page needs\.$/, bad.slice(0, 400));
  });

  it('is called after the day and the time, and after nothing that was said', () => {
    const at = new Date(2026, 11, 29, 9, 5);
    assert.deepEqual([talkName(at), dayOf(at)], ['talk-2026-12-29-0905.txt', '29 December 2026']);
  });
});

describe('the page with a talk out of a file', () => {
  const paid: Paid = { model: 'n3uronik-muse', provider: { address: MAC, name: 'N3uroniK Mac' }, outside: true, inputTokens: 900, outputTokens: 40, cost: '0.000598', ttftMs: 1_900, totalMs: 2_300, sealed: 'browser', holderOff: 0, channel: { address: SEED, deposit: '0.5', signed: '0.01' }, spentToday: '0.02', card: 'x' };
  it('has it where it stopped, so the next question goes to the computer that heard it', () => {
    const run = { before: [talk().turns[0]!], also: [], q: 'And then?', file: null, text: 'Then ask for an hour.', paid }, back = runOfTalk(talkOf(talkText(talkOfRun(run, '29 December 2026')))!);
    assert.deepEqual([back.before, back.q, back.text, back.opened], [run.before, run.q, run.text, '29 December 2026']);
    assert.deepEqual([back.paid.provider, back.paid.model, back.paid.outside], [paid.provider, paid.model, true]);
    // What it cost and how long it took were for that day, and are not in the file.
    assert.deepEqual([back.paid.cost, back.paid.channel, back.paid.card], [null, null, null]);
  });

  it('opens one wherever a file can be dropped, keeps its names here, and asks nobody by itself', () => {
    const use = src('components/useAsk.ts'), open = use.slice(use.indexOf('const openTalk'), use.indexOf('/** And one that was left here'));
    assert.match(use, /const addFile = \(f: File\) => void openTalk\(f\)\.then/);
    assert.match(open, /at\.file = talk\.turns\.reduce\(\(x, t\) => alsoIn\(t\.q, x\), at\.file!\.hidden \? at\.file! : keysToo\(employersToo\(keepBack\(at\.file!\)\)\)\);/);
    assert.doesNotMatch(open, /send\(|fetch/);
    for (const p of ['components/TryBox.tsx', 'components/AskBar.tsx']) assert.match(src(p), /<SaveTalk run=/, p);
    assert.doesNotMatch(src('components/SaveTalk.tsx') + src('lib/talk.ts') + src('lib/talkrun.ts'), /fetch\(|localStorage|sessionStorage|sendBeacon/);
  });
});
