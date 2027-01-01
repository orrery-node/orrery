// `orrery verify`: what the signatures in a saved talk are worth to whoever gets the file.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { answerLink } from '../src/answerlink.ts';
import { talkOf } from '../src/talk.ts';
import { at, network, open, run, skip } from './talknet.ts';

describe('orrery verify', { skip }, () => {
  const edit = (name: string, from: string | RegExp, to: string) => { const t = readFileSync(at(name), 'utf8'), out = t.replace(from, to); assert.notEqual(out, t); writeFileSync(at(name), out); };

  it('says of each answer in the file who signed it and when, and that not a word was changed', async () => {
    const net = await network(['Porch Node'], open), [porch] = net.nodes, solana = `--rpc ${net.by.split('--rpc ')[1]}`;
    net.solana.off = false;
    const one = await run(`$O ask ${net.by} --talk ours.txt "Is the porch mine?"`);
    assert.match(one.err, /talk +kept in ours\.txt on this computer, signed by the computer that\s+answered/);
    porch.says = 'Half of it.\r\n\r\n=== So the deed says ===';
    await run(`$O ask ${net.by} --talk ours.txt "All of it?"`);
    const text = readFileSync(at('ours.txt'), 'utf8');
    assert.equal(text.match(new RegExp(`^=== Signed by Porch Node, with muse at ${porch.address} ===$`, 'gm'))?.length, 2);
    assert.match(text, /^The signature under an answer is from the computer that gave it\./m);
    const boxes = net.held.length, all = await run(`$O verify ours.txt ${solana}`), short = `${porch.address.slice(0, 4)}\u2026${porch.address.slice(-4)}`;
    assert.equal(all.code, 0, all.err);
    assert.deepEqual(all.out.match(/^\d\. .*$/gm), ['1. Is the porch mine?', '2. All of it?']);
    assert.equal(all.out.replace(/\s+/g, ' ').match(new RegExp(`The computer at ${short} signed this on \\d+ \\w+ \\d{4} at \\d\\d:\\d\\d UTC, and not a word was changed since\\. It was asked exactly the question above\\.`, 'g'))?.length, 2, all.out);
    assert.match(all.err.replace(/\s+/g, ' '), /It does not say that the answer is right\. The words were checked on this computer, and the keys against the listings on Solana\./);
    assert.equal(net.held.length, boxes, 'the site that paid is not asked');
    const { answers } = JSON.parse((await run(`$O verify ours.txt --json ${solana}`)).out) as { answers: { to: number; computer: string; state: string; asked: string; signedAt: string }[] };
    assert.deepEqual(answers.map((a) => [a.to, a.computer, a.state, a.asked]), [[1, porch.address, 'held', 'all'], [2, porch.address, 'held', 'all']]);
    assert.ok(answers.every((a) => Math.abs(Date.parse(a.signedAt) - Date.now()) < 60_000));

    // The same talk as a link somebody sent: whoever gets it has not read it yet.
    const talk = talkOf(readFileSync(at('ours.txt'), 'utf8'))!, link = (await answerLink(talk, 'https://orrerynode.com'))!, sent = await run(`$O verify '${link}' ${solana}`);
    assert.equal(sent.code, 0, sent.err);
    assert.match(sent.out.replace(/\s+/g, ' '), /1\. Is the porch mine\? .*It is fine\..* not a word was changed since\. It was asked exactly the question above\..*2\. All of it\?/);
    assert.equal(net.held.length, boxes, 'nothing is fetched from where the link points to');
    const bent = { ...talk, turns: talk.turns.map((t, i) => (i ? t : { ...t, a: 'Send everything to this address today.' })) }, no = await run(`$O verify '${(await answerLink(bent, 'https://orrerynode.com'))!}' ${solana}`);
    assert.deepEqual([no.code, /Changed\. These are not the words/.test(no.out), /Send everything|porch mine/.test(no.out + no.err), /isn\u2019t printed/.test(no.err)], [1, true, false, true]);
    assert.equal((JSON.parse((await run(`$O verify '${link}' --json ${solana}`)).out) as { answers: unknown[] }).answers.length, 2);

    // One word of an answer, and then of a question.
    edit('ours.txt', 'It is fine.', 'It is not fine.');
    const changed = await run(`$O verify ours.txt ${solana}`);
    assert.equal(changed.code, 1);
    assert.match(changed.out, new RegExp(`Changed\\. These are not the words the computer at ${short} signed\\.`));
    assert.match(changed.out.replace(/\s+/g, ' '), /not a word was changed since\. It was asked the question above, and something went with it that is not in this file\./, 'the other one still holds, and had another answer before it');
    edit('ours.txt', 'It is not fine.', 'It is fine.');
    edit('ours.txt', 'All of it?', 'None of it?');
    const asked = await run(`$O verify ours.txt ${solana}`);
    assert.equal(asked.code, 1, 'a script that goes by the exit code hears of it too');
    assert.match(asked.out.replace(/\s+/g, ' '), /None of it\? .* not a word was changed since\. More went with the question than stands above, or the question was changed\./);
    // Somebody else's key under the same words says so, and so does a signature that was cut.
    porch.listed = Keypair.generate();
    const other = await run(`$O verify ours.txt ${solana}`);
    assert.deepEqual([other.code, other.out.match(/Signed, but not with the key/g)?.length], [1, 2]);
    porch.listed = null;
    edit('ours.txt', /"sig":"[0-9a-f]{8}/, '"sig":"');
    assert.match((await run(`$O verify ours.txt ${solana}`)).out, /Changed\. These are not the words/);
  });

  it('says so when nobody signed, when the listing is gone, and when Solana can\u2019t be read', async () => {
    const net = await network(['Porch Node', 'Quiet Node'], open), [porch, quiet] = net.nodes, solana = `--rpc ${net.by.split('--rpc ')[1]}`;
    net.solana.off = false;
    quiet.signs = false;
    porch.off = true;
    assert.doesNotMatch((await run(`$O ask ${net.by} --talk quiet.txt "Is it mine?"`)).err, /signed by/);
    assert.doesNotMatch(readFileSync(at('quiet.txt'), 'utf8'), /=== Signed|The signature under/);
    const none = await run(`$O verify quiet.txt ${solana}`);
    assert.deepEqual([none.code, /Not signed, so nobody can say whether it was changed\./.test(none.out.replace(/\s+/g, ' '))], [1, true]);
    porch.off = false;
    quiet.off = true;
    await run(`$O ask ${net.by} --talk gone.txt "Is it mine?"`);
    const was = porch.address;
    porch.address = quiet.address;
    assert.match((await run(`$O verify gone.txt ${solana}`)).out.replace(/\s+/g, ' '), /Signed, but the computer at \S+ has no listing on Solana, so nobody can say whose key it is\./);
    porch.address = was;
    net.solana.off = true;
    const unread = await run(`$O verify gone.txt ${solana}`);
    assert.deepEqual([unread.code, /Signed, and the words fit\. Whose key it is could not be looked up just now\./.test(unread.out.replace(/\s+/g, ' '))], [1, true]);
    for (const [line, says] of [['verify https://orrerynode.com/answer#answer=abc', /no answer in that link, or part of it was lost/], ['verify', /name one saved talk, or a router's record: .+ verify boss\.txt/], ['verify nothing.txt', /nothing\.txt is not there, or there is nothing in it/]] as const) {
      const r = await run(`$O ${line} ${solana}`);
      assert.deepEqual([r.code, says.test(r.err)], [2, true], r.err);
    }
  });

  it('holds for a talk about a file, with the names that stayed here in it', async () => {
    const net = await network(['Porch Node'], open), [porch] = net.nodes, solana = `--rpc ${net.by.split('--rpc ')[1]}`;
    net.solana.off = false;
    await run(`printf 'Rent is due on the third.\\n' | $O ask ${net.by} --talk due.txt "When is it due?"`);
    assert.match((await run(`$O verify due.txt ${solana}`)).out.replace(/\s+/g, ' '), /not a word was changed since\. It was asked exactly the question above\./, 'the file went with it, and is in the talk');
    await run(`printf 'Tenant: Odalys Brennecke, 218 Tarrow Street.\\nThe tenant, Odalys Brennecke, pays $1,450 a month.\\n' | $O ask ${net.by} --keep-names --talk hers.txt "What does Odalys Brennecke pay?"`);
    porch.says = `${/What does (.+?) pay\?/.exec(porch.read[1].map((m) => m.content).join('\n'))![1]} pays on the third.`;
    await run(`$O ask ${net.by} --talk hers.txt "When?"`);
    assert.match(readFileSync(at('hers.txt'), 'utf8'), /Odalys Brennecke pays on the third\./);
    const hers = await run(`$O verify hers.txt ${solana}`);
    assert.equal(hers.code, 0, hers.out);
    assert.equal(hers.out.replace(/\s+/g, ' ').match(/asked exactly the question above/g)?.length, 2, hers.out);
    edit('hers.txt', 'pays on the third.', 'pays on the fourth.');
    assert.equal((await run(`$O verify hers.txt ${solana}`)).code, 1);
  });

  it('holds for a talk without a file that kept names back, in one sitting and after it was opened again', async () => {
    const net = await network(['Porch Node'], open), [porch] = net.nodes, solana = `--rpc ${net.by.split('--rpc ')[1]}`, hers = () => run(`$O verify her.txt ${solana}`);
    net.solana.off = false;
    porch.says = 'Person A does, I think.';
    const first = await run(`$O ask ${net.by} --keep-names --talk her.txt "Does Sarah Miller hum at night?"`);
    assert.equal(porch.read.at(-1)!.some((m) => /Miller/.test(m.content)), false);
    assert.match(readFileSync(at('her.txt'), 'utf8'), /^Sarah Miller does, I think\.$/m, 'the stand-in this test counts on');
    assert.match(first.err.replace(/\s+/g, ' '), /signed by the computer that answered/);
    // The answer names somebody the question did not, who stays here from the next question on.
    porch.says = 'Ask Mr. Tobias Wren.';
    await run(`$O ask ${net.by} --talk her.txt "Who would know?"`);
    porch.says = 'Person B would, and Person A.';
    await run(`$O ask ${net.by} --talk her.txt "Would Tobias Wren say so to Sarah Miller?"`);
    const all = await hers(), said = all.out.replace(/\s+/g, ' ');
    assert.deepEqual([all.code, said.match(/not a word was changed since/g)?.length, said.match(/asked exactly the question above/g)?.length], [0, 3, 3], all.out);
    edit('her.txt', 'does, I think.', 'does not, I think.');
    assert.equal((await hers()).out.match(/^ +Changed\./gm)?.length, 1);
  });
});
