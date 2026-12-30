// `orrery router --record` and `orrery verify` on what it wrote, run as somebody would, with a site that pays.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { Kept } from '../src/recorded.ts';
import { at, network, open, run, skip, start } from './talknet.ts';

const tools = [{ type: 'function', function: { name: 'bash', parameters: { type: 'object' } } }];

describe('orrery router --record', { skip }, () => {
  it('keeps every answer an agent got, whatever form it asks in, with the signature of the computer that gave it', async () => {
    const net = await network(['Porch Node'], open), [porch] = net.nodes, solana = `--rpc ${net.by.split('--rpc ')[1]}`;
    net.solana.off = false;
    const r = await start(['router', ...net.by.split(' '), '--port', '0', '--record', 'agent.jsonl'], /Or ask it from a terminal[\s\S]*\n$/), base = /http:\/\/127\.0\.0\.1:\d+/.exec(r.out())![0];
    assert.match(r.out().replace(/\s+/g, ' '), /record every answer goes into \S+agent\.jsonl with what was asked for it, in plain text and on this computer only/);
    const post = async (path: string, body: unknown) => (await fetch(`${base}/v1/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).text();
    porch.runs = [{ name: 'bash', arguments: '{"command":"rm -rf dist"}' }];
    porch.says = 'I will clean it.';
    const whole = JSON.parse(await post('chat/completions', { model: 'muse', messages: [{ role: 'user', content: 'Tidy up.' }], tools })) as { signed?: unknown; choices: { message: { tool_calls: unknown[] } }[] };
    assert.deepEqual([whole.signed, whole.choices[0]!.message.tool_calls.length], [undefined, 1], 'a tool that did not ask for a signature gets none');
    porch.runs = [];
    porch.says = 'Clean.';
    const streamed = await post('chat/completions', { model: 'muse', stream: true, messages: [{ role: 'user', content: 'Tidy up.' }, { role: 'assistant', content: 'I will clean it.' }, { role: 'user', content: 'And?' }] });
    assert.doesNotMatch(streamed, /"signed"/);
    assert.match(streamed, /Clean\.[\s\S]*data: \[DONE\]/);
    assert.match(await post('messages', { model: 'muse', max_tokens: 100, system: 'Be short.', messages: [{ role: 'user', content: 'Clean?' }] }), /"type":"message"/);
    const asked = JSON.parse(await post('chat/completions', { model: 'muse', signed: true, messages: [{ role: 'user', content: 'Sure?' }] })) as { signed: { sig: string } };
    assert.match(asked.signed.sig, /^[0-9a-f]{128}$/, 'one that asks for it does');
    assert.equal(await r.stop(), 0);

    const lines = readFileSync(at('agent.jsonl'), 'utf8').trimEnd().split('\n').map((l) => JSON.parse(l) as Kept), answers = lines.filter((l) => l.sent);
    assert.deepEqual(answers.map((a) => [a.answer, a.calls?.length ?? 0, a.sent.length, a.paid, !!a.signed, a.paidBy]), [['I will clean it.', 1, 1, '0.000483', true], ['Clean.', 0, 3, '0.000483', true], ['Clean.', 0, 2, '0.000483', true], ['Clean.', 0, 1, '0.000483', true]].map((x) => [...x, `127.0.0.1:${/:(\d+) --rpc/.exec(net.by)![1]}`]));
    assert.equal(net.held.filter((h) => /rm -rf|Tidy up|agent\.jsonl/.test(h)).length, 0, 'the site that paid carried boxes');

    const good = await run(`$O verify agent.jsonl ${solana}`);
    assert.equal(good.code, 0, good.err);
    assert.match(good.out.replace(/\s+/g, ' '), new RegExp(`^agent\\.jsonl: 4 answers, .* Every one is exactly what the computer signed, along with everything that was sent to it\\. 4 answers Porch Node, ${porch.address} $`));
    assert.match(good.err.replace(/\s+/g, ' '), /It does not say that the answer is right\. .* That an answer was taken out of the file altogether can't be seen here\. One of them in full: orrery verify agent\.jsonl --line 2$|--line 2 $/);
    const line = readFileSync(at('agent.jsonl'), 'utf8').split('\n').findIndex((l) => l.includes('rm -rf')) + 1, one = await run(`$O verify agent.jsonl --line ${line} ${solana}`);
    assert.match(one.out, /muse at Porch Node[\s\S]*Tidy up\.[\s\S]*It answered:\nI will clean it\.[\s\S]*It had this tool run:\nbash \{"command":"rm -rf dist"\}/);
    const json = (await run(`$O verify agent.jsonl --json ${solana}`)).out.trimEnd().split('\n').map((l) => JSON.parse(l) as { state: string; calls: unknown[] });
    assert.deepEqual(json.map((j) => [j.state, j.calls.length]), [['held', 1], ['held', 0], ['held', 0], ['held', 0]]);

    writeFileSync(at('agent.jsonl'), readFileSync(at('agent.jsonl'), 'utf8').replace('rm -rf dist', 'rm -rf ~'));
    const bad = await run(`$O verify agent.jsonl ${solana}`);
    assert.equal(bad.code, 1);
    assert.match(bad.out, new RegExp(`3 are exactly what the computer signed[\\s\\S]*1 was changed after it was signed \\(line ${line}\\)\\.`));
    // Taking the signature out along with the change hides nothing from whoever goes by the exit code.
    writeFileSync(at('agent.jsonl'), readFileSync(at('agent.jsonl'), 'utf8').split('\n').map((l) => (l.includes('"calls"') ? JSON.stringify({ ...JSON.parse(l), signed: null }) : l)).join('\n'));
    const bare = await run(`$O verify agent.jsonl ${solana}`);
    assert.deepEqual([bare.code, /1 is not signed: .* or the signature did not fit or was taken out \(line \d+\)\./.test(bare.out.replace(/\s+/g, ' '))], [1, true], bare.out);
    assert.match(bare.err.replace(/\s+/g, ' '), /The names are only what the file says\./);
    for (const [args, says] of [['--line 1', /there is no answer in line 1 of agent\.jsonl/], ['--line x', /--line takes the number of a line/], ['--line 999', /there is no answer in line 999/]] as const) {
      const no = await run(`$O verify agent.jsonl ${args} ${solana}`);
      assert.deepEqual([no.code, says.test(no.err)], [2, true], no.err);
    }
  });

  it('is refused before anything is asked when there is nowhere to write it, or when nothing is to be kept', async () => {
    const net = await network(['Porch Node'], open);
    writeFileSync(at('mine.txt'), 'mine\n');
    for (const [line, says] of [[`router ${net.by} --record mine.txt`, /mine\.txt is there already and is not a record/], [`router ${net.by} --record`, /--record takes the name of the file/], ['router --keep none --record a.jsonl', /--keep none writes nothing about your requests to disk, and --record writes all of it/]] as const) {
      const r = await run(`$O ${line}`);
      assert.ok(r.code !== 0 && says.test(r.err), `${line}: ${r.err}`);
    }
    assert.equal(net.held.length, 0);
    assert.equal(existsSync(at('a.jsonl')), false);
    assert.match((await run('$O verify mine.txt --line 2')).err, /--line goes with the record a router keeps/);
  });
});
