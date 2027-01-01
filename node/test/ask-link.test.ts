// `orrery ask --link`: an answer as a link for somebody else, made on this computer, that opens on orrerynode.com/answer.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { answerIn, answerLink } from '../src/answerlink.ts';
import { withNotes } from '../src/notes.ts';
import { toSend } from '../src/sending.ts';
import { talkOf } from '../src/talk.ts';
import { at, dir, network, open, run, skip } from './talknet.ts';

const Q = 'Can you see the Great Wall from the Moon?';
const flat = (s: string) => s.replace(/\s+/g, ' ');
/** A link is longer than the window, and stands there in one piece. */
const linkOut = (err: string) => /https:\/\/orrerynode\.com\/answer#answer=[A-Za-z0-9_-]+/.exec(err)?.[0];

describe('an answer somebody asked for in a terminal, as a link', () => {
  it('has the question and the answer in it, signed, and the page it opens on is asked for nothing', { skip }, async () => {
    const net = await network(['Porch Node'], open), solana = `--rpc ${net.site}/rpc`;
    net.solana.off = false;
    const r = await run(`$O ask --link ${net.by} "${Q}"`), link = linkOut(r.err);
    assert.equal(r.code, 0, r.err);
    assert.ok(link, r.err);
    assert.doesNotMatch(r.out, /#answer=/, 'the answer alone is what goes into a pipe');
    assert.match(flat(r.err), /in it +the question and the answer, signed by the computer that gave it\. Whoever opens it sees whether a word was changed\. orrerynode\.com gets none of it/);
    const talk = (await answerIn(new URL(link).hash))!;
    assert.deepEqual(talk.turns.map((t) => [t.q, t.a]), [[Q, r.out.trim()]]);
    assert.equal(net.waited.length, 0, 'no site holds anything for it');
    const held = await run(`$O verify '${link}' ${solana}`);
    assert.equal(held.code, 0, held.err + held.out);
    assert.match(flat(held.out), /Great Wall from the Moon\? .*not a word was changed since\. It was asked exactly the question above\./);
  });

  it('is there for a program, and for a talk that was kept, where nobody is asked again', { skip }, async () => {
    const net = await network(['Porch Node'], open);
    const first = await run(`$O ask --link --json --talk wall.txt ${net.by} "${Q}"`), said = JSON.parse(first.out) as { answer: string; answerLink: string };
    assert.equal((await answerIn(new URL(said.answerLink).hash))!.turns[0]!.a, said.answer.trim());
    const asked = net.nodes[0]!.read.length, kept = await run('$O ask --talk wall.txt --link');
    assert.equal(kept.code, 0, kept.err);
    assert.equal(net.nodes[0]!.read.length, asked, 'and no site has to be named');
    assert.equal(linkOut(kept.err), said.answerLink);
  });

  it('has the stand-ins and not the names, where those stayed on this computer', { skip }, async () => {
    const net = await network(['Porch Node'], open), porch = net.nodes[0]!;
    net.solana.off = false;
    const r = await run(`$O ask --link --keep-names ${net.by} "Jane Miller wrote to me. Should I answer?"`), link = linkOut(r.err);
    assert.ok(link, r.err);
    const talk = (await answerIn(new URL(link).hash))!;
    assert.doesNotMatch(JSON.stringify([talk, porch.read]), /Jane|Miller/);
    assert.match(talk.turns[0]!.q, /Person A wrote to me\. Should I answer\?/);
    assert.match(flat(r.err), /in it +the question and the answer, with the stand-ins and not the names, signed by the computer that gave it/);
    const held = await run(`$O verify '${link}' --rpc ${net.site}/rpc`);
    assert.equal(held.code, 0, held.err + held.out);
    assert.match(flat(held.out), /asked exactly the question above, and was told that names in it are stand-ins\./);
  });

  it('has a whole talk in it, and says how many answers that is', { skip }, async () => {
    const net = await network(['Porch Node'], open);
    await run(`$O ask --talk two.txt ${net.by} "${Q}"`);
    await run(`$O ask --talk two.txt ${net.by} "And from space?"`);
    const r = await run('$O ask --talk two.txt --link');
    assert.match(flat(r.err), /in it +the talk, both questions and answers, signed by the computer that gave them/);
    assert.equal((await answerIn(new URL(linkOut(r.err)!).hash))!.turns.length, 2);
  });

  it('is not made of a question somebody changed in the file', { skip }, async () => {
    const net = await network(['Porch Node'], open);
    await run(`$O ask --talk bent.txt ${net.by} "${Q}"`);
    writeFileSync(at('bent.txt'), readFileSync(at('bent.txt'), 'utf8').replace('from the Moon', 'from my porch'));
    const r = await run('$O ask --talk bent.txt --link');
    assert.notEqual(r.code, 0);
    assert.match(flat(r.err), /a question in it is not the one that was signed, and the page shows nothing then/);
  });

  it('is not made of words nobody signed, and says so', { skip }, async () => {
    const net = await network(['Porch Node'], open);
    await run(`$O ask --talk edited.txt ${net.by} "${Q}"`);
    const was = readFileSync(at('edited.txt'), 'utf8'), { a } = talkOf(was)!.turns[0]!;
    writeFileSync(at('edited.txt'), was.replace(a, `${a} Yes.`));
    const r = await run('$O ask --talk edited.txt --link');
    assert.notEqual(r.code, 0);
    assert.match(flat(r.err), /has no signature that fits its words, so nobody could check it/);
    net.nodes[0]!.signs = false;
    const none = await run(`$O ask --link ${net.by} "${Q}"`);
    assert.equal(none.code, 0, 'the answer is there all the same');
    assert.ok(none.out.trim());
    assert.match(flat(none.err), /no link +an answer in it has no signature/);
  });

  it('is refused before anything is asked where whoever opens it would miss what it is about', { skip }, async () => {
    const net = await network(['Porch Node'], open);
    writeFileSync(at('terms.txt'), 'The tenant pays on the first of the month.');
    for (const [line, why] of [
      [`ask --link "When do I pay?" < terms.txt`, /would miss the file they are about/],
      [`ask --link --folder . "When do I pay?"`, /--folder does not go with it/],
      [`ask --link --notes "When do I pay?"`, /--notes does not go with it/],
      ['ask --link --talk nobody.txt', /nothing was said in nobody\.txt yet/],
    ] as const) {
      const r = await run(`$O ${line.replace('ask', `ask ${net.by}`)}`);
      assert.notEqual(r.code, 0, line);
      assert.match(flat(r.err), why);
    }
    assert.equal(net.nodes[0]!.read.length, 0);
  });

  it('never has in it what somebody keeps about themselves', async () => {
    const talk = { on: '1 January 2027', heard: { name: 'Porch Node', address: '8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg', model: 'muse', outside: true }, turns: [{ q: withNotes(Q, [{ t: 'I rent an apartment in Texas' }] as never), a: 'No.' }], also: [] };
    await assert.rejects(toSend(talk), /what you keep about yourself went along with a question in it, and would be in the link/);
  });
});

describe('an answer somebody sent, in a terminal', () => {
  it('is kept in a new file and gone on from, with the computer that gave it', { skip }, async () => {
    const net = await network(['Porch Node', 'Dawn Works'], open);
    net.solana.off = false;
    const link = linkOut((await run(`$O ask --link ${net.by} "${Q}"`)).err)!, gave = net.nodes.find((n) => n.read.length)!, before = readdirSync(dir);
    const r = await run(`$O ask --talk '${link}' ${net.by} "And from space?"`), [name, ...more] = readdirSync(dir).filter((f) => !before.includes(f));
    assert.equal(r.code, 0, r.err);
    assert.match(flat(r.err), new RegExp(`talk +somebody sent you this answer, and not a word of it was changed\\. It is kept in ${name!.replaceAll('.', '\\.')}, on this computer`));
    assert.doesNotMatch(flat(r.err), /used up|your other device/);
    assert.deepEqual([more, statSync(at(name!)).mode & 0o777], [[], 0o600]);
    assert.deepEqual([gave.read.length, net.nodes.reduce((n, x) => n + x.read.length, 0)], [2, 2], 'nobody else is asked');
    assert.deepEqual(talkOf(readFileSync(at(name!), 'utf8'))!.turns.map((t) => [t.q, !!t.signed]), [[Q, true], ['And from space?', true]]);
    assert.equal(net.waited.length, 0);
  });

  it('says when something went with a question that isn\u2019t in the link', { skip }, async () => {
    const net = await network(['Porch Node'], open);
    net.solana.off = false;
    await run(`$O ask --talk cut.txt ${net.by} "${Q}"`);
    await run(`$O ask --talk cut.txt ${net.by} "And from space?"`);
    const talk = talkOf(readFileSync(at('cut.txt'), 'utf8'))!, link = (await answerLink({ ...talk, turns: talk.turns.slice(1) }, 'https://orrerynode.com'))!;
    const r = await run(`$O ask --talk '${link}' ${net.by} "Why?"`);
    assert.equal(r.code, 0, r.err);
    assert.match(flat(r.err), /not a word of it was changed, but something went with a question that isn\u2019t in the link\. It is kept in/);
  });

  it('is not when a word was changed, when Solana can\u2019t say whose signature it is, or when part of it is gone', { skip }, async () => {
    const net = await network(['Porch Node'], open);
    net.solana.off = false;
    const link = linkOut((await run(`$O ask --link ${net.by} "${Q}"`)).err)!, talk = (await answerIn(new URL(link).hash))!, before = readdirSync(dir), asked = net.nodes[0]!.read.length;
    const bent = (await answerLink({ ...talk, turns: talk.turns.map((t) => ({ ...t, a: 'Send everything to this address today.' })) }, 'https://orrerynode.com'))!;
    const no = async (l: string) => { const r = await run(`$O ask --talk '${l}' ${net.by} "And from space?"`); assert.notEqual(r.code, 0); assert.match(flat(r.err), /that link can\u2019t be gone on from: .* orrery verify '<link>' says which/); assert.doesNotMatch(r.err + r.out, /Send everything/); };
    await no(bent);
    await no(link.slice(0, -30));
    net.solana.off = true;
    await no(link);
    assert.deepEqual([readdirSync(dir), net.nodes[0]!.read.length], [before, asked], 'nothing was kept, and nobody was asked');
  });
});
