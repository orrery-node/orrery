// The record a router keeps with --record (record.ts): what a line holds, and what the check of one says once somebody was
// at the file.
import assert from 'node:assert/strict';
import { createPublicKey, verify as edVerify } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { checked, gathering, isRecord, recorder } from '../src/record.ts';
import { step, summary, type Broken, type Found, type Kept } from '../src/recorded.ts';
import { hashesOf, holds, linesOf, signAnswer, type Call, type Said, type Verify } from '../src/signed.ts';

const check: Verify = (key, message, sig) => edVerify(null, message, createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), key]), format: 'der', type: 'spki' }), sig);
const dir = mkdtempSync(join(tmpdir(), 'record-')), at = (name: string) => join(dir, name);
const computer = (name: string) => { const kp = Keypair.generate(); return { kp, by: { name, address: Keypair.generate().publicKey.toBase58() }, node: kp.publicKey.toBuffer().toString('hex') }; };
type Computer = ReturnType<typeof computer>;
const sign = async (c: Computer, messages: Said[], answer: string, calls: Call[] = []) => signAnswer({ key: c.kp.publicKey.toBytes(), sign: signerOf(c.kp) }, 'muse', await hashesOf(messages), answer, undefined, calls);
const read = async (file: string, ...who: Computer[]) => {
  const out: (Found | Broken)[] = [];
  for await (const f of checked(file, async (a) => { const c = who.find((x) => x.by.address === a); return c ? { key: c.node } : null; }, check)) out.push(f);
  return out;
};
const states = async (file: string, ...who: Computer[]) => (await read(file, ...who)).map((f) => f.state);
const lines = (file: string) => readFileSync(file, 'utf8').trimEnd().split('\n').map((l) => JSON.parse(l) as Kept & { id?: string; message?: Said });

/** An agent that is asked to tidy up, and three steps of what a model told it. */
async function agentRun(name: string) {
  const mac = computer('Porch Mac'), file = at(name), said: string[] = [], r = recorder(file, check, (l) => said.push(l));
  const talk: Said[] = [{ role: 'system', content: 'You tidy up.' }, { role: 'user', content: 'Clean the build folder.' }];
  const rm: Call = { name: 'bash', arguments: '{"command":"rm -rf dist"}' }, ls: Call = { name: 'bash', arguments: '{"command":"ls"}' };
  const tools = [{ type: 'function', function: { name: 'bash' } }, { type: 'function', function: { name: 'read' } }];
  const go = async (answer: string, calls: Call[], more: Said[]) => {
    await r.add({ by: mac.by, node: mac.node, model: 'muse', messages: [...talk], tools, answer, calls, signed: await sign(mac, talk, answer, calls), paid: '0.000214' });
    talk.push({ role: 'assistant', content: answer, tool_calls: calls } as Said, ...more);
  };
  await go('First a look.', [ls], [{ role: 'tool', content: 'dist src' }]);
  await go('', [rm], [{ role: 'tool', content: '' }]);
  await go('Done.', [], []);
  return { mac, file, r, said, talk };
}
const edit = (file: string, from: string | RegExp, to: string) => { const t = readFileSync(file, 'utf8'), out = t.replace(from, to); assert.notEqual(out, t); writeFileSync(file, out); };

describe('a signature under an answer that has tools run', () => {
  it('covers each call and its order, and no words can pass for one', async () => {
    const c = computer('Porch'), ask: Said[] = [{ role: 'user', content: 'Tidy up.' }], calls = [{ name: 'bash', arguments: '{"command":"ls"}' }, { name: 'read', arguments: '{"path":"a"}' }];
    const s = await sign(c, ask, 'So.', calls), fits = (answer: string, k: Call[]) => holds(s, 'muse', answer, check, k);
    assert.equal(await fits('So.', calls), true);
    for (const [answer, k] of [['So.', []], ['', calls], ['So.', calls.slice(0, 1)], ['So.', [...calls].reverse()], ['So.', [{ ...calls[0]!, arguments: '{"command":"rm -rf /"}' }, calls[1]!]], ['So.', [{ ...calls[0]!, name: 'sh' }, calls[1]!]]] as [string, Call[]][]) assert.equal(await fits(answer, k), false, JSON.stringify([answer, k]));
    const asWords = JSON.stringify(['So.', ...calls.map((x) => [x.name, x.arguments])]);
    assert.equal(await holds(s, 'muse', asWords, check), false);
    assert.match(new TextDecoder().decode(await linesOf('muse', s, 'So.', calls)), /^orrery\/calls\/1\nmuse\n/);
    assert.match(new TextDecoder().decode(await linesOf('muse', s, 'So.')), /^orrery\/answer\/1\nmuse\n/, 'words alone are signed as before');
  });

  it('is of the calls as they come together from a stream, in pieces and mixed', () => {
    const g = gathering();
    assert.equal(g.empty, true);
    for (const delta of [{ content: 'So' }, { content: '.' }, { tool_calls: [{ index: 1, function: { name: 'read', arguments: '' } }] }, { tool_calls: [{ index: 0, id: 'x', function: { name: 'bash', arguments: '{"comm' } }] }, { tool_calls: [{ index: 1, function: { arguments: '{}' } }, { index: 0, function: { arguments: 'and":"ls"}' } }] }, { content: null }, {}]) g.take({ choices: [{ index: 0, delta }] });
    assert.deepEqual([g.text, g.calls, g.empty, g.several], ['So.', [{ name: 'bash', arguments: '{"command":"ls"}' }, { name: 'read', arguments: '{}' }], false, false]);
    g.take({ choices: [{ index: 1, delta: { content: 'Or.' } }] });
    assert.equal(g.several, true);
  });
});

describe('the record of a router', () => {
  it('has every message once and every answer with the messages it was for', async () => {
    const { mac, file, r, said } = await agentRun('agent.jsonl'), all = lines(file), answers = all.filter((l) => l.sent);
    assert.equal(all.filter((l) => l.id).length, 6, 'two to begin with, and two after each of the first two steps');
    assert.deepEqual(answers.map((a) => a.sent.length), [2, 4, 6]);
    assert.deepEqual(answers[2]!.sent.slice(0, 4), answers[1]!.sent);
    assert.deepEqual([answers[1]!.by, answers[1]!.model, answers[1]!.offered, answers[1]!.calls, answers[1]!.paid], [mac.by, 'muse', ['bash', 'read'], [{ name: 'bash', arguments: '{"command":"rm -rf dist"}' }], '0.000214']);
    assert.deepEqual([r.answers, r.lost, said], [3, 0, []]);
    if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600, 'nobody else on this computer reads it');
    assert.equal(isRecord(file), true);
    assert.deepEqual(await states(file, mac), ['held', 'held', 'held']);
    // Started again, a router goes on in the same file.
    const again = recorder(file, check, () => undefined), ask: Said[] = [{ role: 'user', content: 'Clean the build folder.' }];
    await again.add({ by: mac.by, node: mac.node, model: 'muse', messages: ask, answer: 'Again?', signed: await sign(mac, ask, 'Again?'), paid: null });
    assert.deepEqual(await states(file, mac), ['held', 'held', 'held', 'held']);
  });

  it('shows a word, a command or a question that was changed, and names the line', async () => {
    for (const [from, to, line] of [['First a look.', 'First a drink.', 0], ['rm -rf dist', 'rm -rf src', 1], ['"name":"bash","arguments":"{\\"command\\":\\"rm', '"name":"zsh","arguments":"{\\"command\\":\\"rm', 1], ['"model":"muse","sent"', '"model":"opus","sent"', 0]] as [string, string, number][]) {
      const { mac, file } = await agentRun(`changed-${line}-${to.length}.jsonl`), whole = readFileSync(file, 'utf8').split('\n'), nth = whole.map((l, i) => (l.includes('"sent"') ? i : -1)).filter((i) => i >= 0)[line]!;
      assert.ok(whole[nth]!.includes(from), from);
      whole[nth] = whole[nth]!.replace(from, to);
      writeFileSync(file, whole.join('\n'));
      const found = await read(file, mac);
      assert.deepEqual(found.map((f) => f.state), [0, 1, 2].map((i) => (i === line ? 'changed' : 'held')), to);
      assert.match(summary('agent.jsonl', found).join('\n'), new RegExp(`^2 are exactly what the computer signed, along with everything that was sent to it\\.\\n1 was changed after it was signed \\(line ${nth + 1}\\)\\.$`, 'm'));
    }
    // What the model was told is part of it: every answer after that message is not what was signed.
    const { mac, file } = await agentRun('asked.jsonl');
    edit(file, 'You tidy up.', 'You delete everything.');
    assert.deepEqual(await states(file, mac), ['changed', 'changed', 'changed']);
    const second = await agentRun('taken.jsonl');
    writeFileSync(second.file, readFileSync(second.file, 'utf8').split('\n').filter((l) => !l.includes('dist src')).join('\n'));
    const part = await read(second.file, second.mac);
    assert.deepEqual(part.map((f) => f.state), ['held', 'part', 'part']);
    assert.match(summary('x', part).join('\n'), /2 are what was signed, but something that went with them is not in this file/);
  });

  it('says whose key it is by the listing on Solana, and not by the name in the file', async () => {
    const { mac, file } = await agentRun('whose.jsonl');
    assert.deepEqual(await states(file), ['gone', 'gone', 'gone']);
    assert.deepEqual(await states(file, { ...mac, node: computer('Else').node }), ['other', 'other', 'other']);
    const unread: string[] = [];
    let asked = 0;
    for await (const f of checked(file, async () => { asked++; throw new Error('no RPC'); }, check)) unread.push(f.state);
    assert.deepEqual([unread, asked], [['unread', 'unread', 'unread'], 1], 'Solana is asked once for a computer');
    // Another computer's name over a real signature.
    const other = computer('Big Name');
    edit(file, mac.by.address, other.by.address);
    assert.deepEqual(await states(file, mac, other), ['other', 'held', 'held']);
  });

  it('has no signature that does not fit, and says so when an answer came without one or broke off', async () => {
    const mac = computer('Porch'), file = at('unsigned.jsonl'), said: string[] = [], r = recorder(file, check, (l) => said.push(l)), ask: Said[] = [{ role: 'user', content: 'Well?' }], base = { by: mac.by, node: mac.node, model: 'muse', messages: ask, paid: '0.000100' };
    await r.add({ ...base, answer: 'Yes.', signed: undefined });
    await r.add({ ...base, answer: 'Yes.', signed: await sign(mac, ask, 'No.') });
    await r.add({ ...base, answer: 'Yes.', signed: await sign(computer('Else'), ask, 'Yes.') });
    await r.add({ ...base, answer: 'Yes.', signed: await sign(mac, [{ role: 'user', content: 'Something else' }], 'Yes.') });
    await r.add({ ...base, answer: 'Ye', signed: undefined, cut: true, paid: null, for: 'alice' });
    const found = await read(file, mac);
    assert.deepEqual(found.map((f) => f.state), ['none', 'none', 'none', 'none', 'none']);
    assert.equal(said.length, 3);
    assert.match(said[0]!, /the signature under an answer from Porch does not fit it/);
    const last = lines(file).at(-1)!;
    assert.deepEqual([last.cut, last.paid, last.for, last.signed], [true, null, 'alice', null]);
    assert.match(summary('x', found).join('\n'), /5 are not signed: that computer runs a version before 1\.23\.0, its owner turned signing off, the answer broke off, or the signature did not fit or was taken out \(lines 2, 3, 4, 5 and 6\)\./);
  });

  it('says when an answer could not be written, and writes what is missing with the next one', async () => {
    const mac = computer('Porch'), file = at('full.jsonl'), said: string[] = [], r = recorder(file, check, (l) => said.push(l));
    const add = async (answer: string) => { const ask: Said[] = [{ role: 'user', content: 'Well?' }]; await r.add({ by: mac.by, node: mac.node, model: 'muse', messages: ask, answer, signed: await sign(mac, ask, answer), paid: null }); };
    rmSync(file);
    mkdirSync(file);
    await add('One.');
    assert.match(said.join('\n'), /^this answer is NOT in the record: EISDIR/);
    assert.deepEqual([r.answers, r.lost], [0, 1]);
    rmdirSync(file);
    await add('Two.');
    assert.deepEqual([await states(file, mac), r.answers], [['held'], 1], 'the question is there too');
  });

  it('begins a file that is whole by itself when the one so far was moved away or emptied', async () => {
    for (const how of ['moved', 'emptied', 'another'] as const) {
      const mac = computer('Porch'), file = at(`${how}.jsonl`), r = recorder(file, check, () => undefined), ask: Said[] = [{ role: 'system', content: 'Be short.' }, { role: 'user', content: 'Well?' }];
      const add = async (answer: string) => { await r.add({ by: mac.by, node: mac.node, model: 'muse', messages: [...ask], answer, signed: await sign(mac, ask, answer), paid: null }); ask.push({ role: 'assistant', content: answer }, { role: 'user', content: 'And?' }); };
      await add('One.');
      await add('Two.');
      if (how === 'emptied') truncateSync(file, 0); else renameSync(file, `${file}.old`);
      if (how === 'another') writeFileSync(file, 'x'.repeat(9_000));
      await add('Three.');
      await add('Four.');
      const found = (await read(file, mac)).filter((f) => f.state !== 'broken') as Found[];
      assert.deepEqual(found.map((f) => [f.kept.answer, f.state]), [['Three.', 'held'], ['Four.', 'held']], how);
      if (how !== 'emptied') assert.deepEqual(await states(`${file}.old`, mac), ['held', 'held']);
    }
  });

  it('is no line of a record when a part of it is not what it should be, and the rest is read all the same', async () => {
    const { mac, file } = await agentRun('odd.jsonl'), good = lines(file).find((l) => l.sent)!;
    for (const odd of [{ calls: 'x' }, { calls: [{ name: 'bash' }] }, { calls: [null] }, { calls: null }, { by: { address: mac.by.address, name: { a: 1 } } }, { sent: [1] }, { at: 5 }, { answer: null }]) appendFileSync(file, `${JSON.stringify({ ...good, ...odd })}\n`);
    // Its owner could sign a time no clock has.
    appendFileSync(file, `${JSON.stringify({ ...good, signed: { ...good.signed, at: 9e14 } })}\n`);
    const found = await read(file, mac);
    assert.deepEqual(found.map((f) => f.state), ['held', 'held', 'held', ...Array(8).fill('broken'), 'changed']);
    assert.match(summary('odd', found).join('\n'), /8 lines broke off or were changed/);
  });

  it('goes on below a line that broke off, and says which line can\u2019t be read', async () => {
    const { mac, file } = await agentRun('torn.jsonl'), ask: Said[] = [{ role: 'user', content: 'More?' }];
    truncateSync(file, statSync(file).size - 40);
    const r = recorder(file, check, () => undefined);
    await r.add({ by: mac.by, node: mac.node, model: 'muse', messages: ask, answer: 'No.', signed: await sign(mac, ask, 'No.'), paid: null });
    const found = await read(file, mac);
    assert.deepEqual(found.map((f) => f.state), ['held', 'held', 'broken', 'held']);
    assert.match(summary('x', found).join('\n'), /1 line broke off or was changed, and can't be read \(line 9\)\./);
  });

  it('writes into no file that is something else, and into no folder that is not there', () => {
    writeFileSync(at('notes.txt'), 'my notes\n');
    assert.throws(() => recorder(at('notes.txt'), check, () => undefined), /^Error: notes\.txt is there already and is not a record, so it was left as it is\. Name a new file$/);
    assert.equal(readFileSync(at('notes.txt'), 'utf8'), 'my notes\n');
    assert.throws(() => recorder(at('none/agent.jsonl'), check, () => undefined), /there is no folder .*none to keep the record in/);
    for (const x of [undefined, '', '--port']) assert.throws(() => recorder(x, check, () => undefined), /--record takes the name of the file/);
    writeFileSync(at('empty.jsonl'), '');
    recorder(at('empty.jsonl'), check, () => undefined);
    assert.deepEqual(summary('empty.jsonl', []), ['empty.jsonl has no answer in it yet.']);
  });

  it('is checked by one text on the site and in the command', () => {
    assert.equal(readFileSync('src/recorded.ts', 'utf8'), readFileSync('../web/src/lib/recorded.ts', 'utf8'));
  });

  it('shows one answer with the last thing it was sent, and what it had run', async () => {
    const { mac, file } = await agentRun('one.jsonl'), found = (await read(file, mac)) as Found[], text = step(found[1]!).join('\n');
    assert.match(text, /^Line 6, \d+ \w+ \d{4}, \d\d:\d\d UTC: muse at Porch Mac \(/);
    assert.match(text, /This is exactly what it signed, along with everything that was sent to it\.\n\nWhat a person asked for last:\nClean the build folder\.\n\nThe last of 4 messages it was sent \(tool\):\ndist src\n\nIt had this tool run:\nbash \{"command":"rm -rf dist"\}\n/);
    assert.doesNotMatch(text, /answered:/, 'it said nothing beside it');
    assert.doesNotMatch(step(found[0]!).join('\n'), /What a person asked/, 'there it is the last message itself');
    assert.match(summary('x', found)[0]!, /^x: 3 answers, \d+ \w+ \d{4}, \d\d:\d\d(?: to \d\d:\d\d)? UTC$/);
    const late = found.map((f, i) => ({ ...f, state: 'none' as const, kept: { ...f.kept, signed: null, at: ['2026-12-29T09:02:00Z', '2026-12-29T10:00:00Z', '2026-12-29T17:40:00Z'][i]! } }));
    assert.equal(summary('x', late)[0], 'x: 3 answers, 29 December 2026, 09:02 to 17:40 UTC');
    assert.equal(summary('x', late.map((f, i) => (i === 2 ? { ...f, kept: { ...f.kept, at: '2026-12-31T00:01:00Z' } } : f)))[0], 'x: 3 answers, 29 December 2026, 09:02 UTC to 31 December 2026, 00:01 UTC');
    appendFileSync(file, `${JSON.stringify({ ...found[2]!.kept, answer: 'x'.repeat(10) })}\n`);
    assert.match(step(((await read(file, mac)) as Found[]).at(-1)!).join('\n'), /This was changed after it was signed\.[\s\S]*It is said here to have answered:\nxxxxxxxxxx/);
  });
});
