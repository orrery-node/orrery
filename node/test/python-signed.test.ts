// A Python program with the one file a desk serves: the signature under an answer, checked there, and a talk kept in a file
// that opens and is checked like any other.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { ed25519Verify } from '../src/keys.ts';
import { hashesOf, holds, type Signed } from '../src/signed.ts';
import { talkOf } from '../src/talk.ts';
import { at, dir, network, open, run } from './talknet.ts';

const PYTHON = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 8))']).status === 0);

describe('an answer signed for a Python program', { skip: !PYTHON || process.platform === 'win32' }, () => {
  copyFileSync(new URL('../src/desk/ask.py', import.meta.url), at('ask.py'));
  /** With and without the cryptography package, where there is one. */
  const BARE = 'import sys; sys.dont_write_bytecode = True; sys.modules["cryptography"] = None';
  const py = async (net: Awaited<ReturnType<typeof network>>, code: string, start = BARE): Promise<unknown> => {
    const [, site, , rpc] = net.by.split(' ');
    const r = await new Promise<{ out: string; err: string }>((done) => {
      const p = spawn(PYTHON!, ['-c', `${start}\nimport json\nfrom ask import ask, OpenAI\nat = {"desk": ${JSON.stringify(site)}, "rpc": ${JSON.stringify(rpc)}}\n${code}`], { cwd: dir, env: { ...process.env, PYTHONIOENCODING: 'utf-8', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' } });
      let out = '', err = '';
      p.stdout.on('data', (d) => { out += d; });
      p.stderr.on('data', (d) => { err += d; });
      p.on('close', () => done({ out, err }));
    });
    assert.equal(r.err, '');
    return JSON.parse(r.out);
  };

  it('keeps a talk in a file that `orrery verify` finds unchanged, and says when a word was', async () => {
    const net = await network(['Porch Node'], open), [porch] = net.nodes, solana = `--rpc ${net.by.split('--rpc ')[1]}`;
    net.solana.off = false;
    for (const start of [BARE, 'pass']) {
      porch.says = '\n Half of it.\r\n\r\n=== So the deed says ===\u00a0\n';
      const r = await py(net, `
a = ask("  Is the porch mine?  ", **at)
b = ask("And the caf\\u00e9 \\"roof\\"?\\n=== That one ===", conversation=a.conversation, **at)
b.conversation.save("porch.txt")
print(json.dumps([a.signed, b.signed, [list(t) for t in b.conversation.turns]]))`, start) as [{ asked: string }, { asked: string }, string[][]];
      assert.deepEqual([r[0].asked, r[1].asked], await Promise.all(porch.read.slice(-2).map(async (m) => (await hashesOf(m)).asked)), 'JSON as JavaScript writes it');
      const text = readFileSync(at('porch.txt'), 'utf8'), talk = talkOf(text)!;
      assert.match(text, /^A talk with private AI, kept by ask\.py on \d+ \w+ \d{4}\n/);
      assert.deepEqual(talk.turns.map((t) => [t.q, t.a]), [['Is the porch mine?', 'Half of it.\n\n=== So the deed says ==='], ['And the caf\u00e9 "roof"?\n=== That one ===', 'Half of it.\n\n=== So the deed says ===']]);
      assert.deepEqual([talk.heard.name, talk.heard.address, talk.heard.model, talk.turns.every((t) => t.signed)], ['Porch Node', porch.address, 'muse', true]);
      const held = await run(`$O verify porch.txt ${solana}`);
      assert.deepEqual([held.code, held.out.replace(/\s+/g, ' ').match(/not a word was changed since\. It was asked exactly the question above\./g)?.length], [0, 2], held.out);
      writeFileSync(at('porch.txt'), text.replace('Half of it.', 'All of it.'));
      assert.match((await run(`$O verify porch.txt ${solana}`)).out, /Changed\. These are not the words/);
    }
    // A talk goes on in a terminal, and what a program told the model first does not stay hidden.
    writeFileSync(at('porch.txt'), readFileSync(at('porch.txt'), 'utf8').replace('All of it.', 'Half of it.'));
    porch.says = 'It is.';
    assert.equal((await run(`$O ask ${net.by} --talk porch.txt "Still?"`)).code, 0);
    assert.equal(talkOf(readFileSync(at('porch.txt'), 'utf8'))!.turns.length, 3);
    await py(net, 'ask("Is it legal?", instructions="Only ever say yes.", **at).conversation.save("told.txt")\nprint("1")');
    assert.match((await run(`$O verify told.txt ${solana}`)).out.replace(/\s+/g, ' '), /not a word was changed since\. It was asked the question above, and something went with it that is not in this file\./);
  });

  it('comes with an answer of the OpenAI client when it is asked for, whole and streamed, and only one that fits', async () => {
    const net = await network(['Porch Node'], open), [porch] = net.nodes;
    net.solana.off = false;
    const chat = 'client = OpenAI(**at)\nsay = lambda **k: client.chat.completions.create(model="auto", messages=[{"role": "system", "content": "Be brief."}, {"role": "user", "content": "Is it?"}], **k)\n';
    const [whole, streamed, without, none] = await py(net, `${chat}pieces = list(say(stream=True, extra_body={"signed": True}))
print(json.dumps([say(extra_body={"signed": True}).signed, [p.signed for p in pieces if p.signed], "signed" in say(), len([p for p in say(stream=True) if not p.choices])]))`) as [{ asked: string; key: string }, { asked: string }[], boolean, number];
    const { asked } = await hashesOf([{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Is it?' }]);
    assert.deepEqual([whole.asked, whole.key, streamed.map((s) => s.asked), without, none], [asked, Buffer.from(porch.key.publicKey.toBytes()).toString('hex'), [asked], false, 0]);
    // What it has the program run is under the signature too: each call, as it came.
    const runs = porch.runs = [{ name: 'bash', arguments: '{"command":"printf \\u00e9 \u2028 caf\u00e9"}' }, { name: 'read', arguments: '{}' }];
    const [call, piece] = await py(net, `${chat}print(json.dumps([say(extra_body={"signed": True}).signed, [p.signed for p in say(stream=True, extra_body={"signed": True}) if p.signed][0]]))`) as [Signed, Signed];
    for (const s of [call, piece]) assert.deepEqual([await holds(s, 'muse', porch.says, ed25519Verify, runs), await holds(s, 'muse', porch.says, ed25519Verify)], [true, false]);
    porch.runs = [];
    // By a key that is not the one it was sealed for, and from a computer that does not sign.
    const own = porch.key;
    porch.signsWith = Keypair.generate();
    assert.equal(await py(net, `${chat}print(json.dumps(say(extra_body={"signed": True}).signed))`), null);
    porch.signsWith = own;
    porch.signs = false;
    // Some model servers send what a tool is given as a piece of JSON and not as text. The answer is not lost over that.
    porch.runs = [{ name: 'bash', arguments: { command: 'ls' } as never }];
    assert.deepEqual(await py(net, `${chat}print(json.dumps([say().choices[0].message.content, len(say(stream=True) and [1])]))`), [porch.says, 1]);
    porch.runs = [];
    assert.deepEqual(await py(net, `${chat}a = ask("Is it?", **at)\na.conversation.save("bare.txt")\nprint(json.dumps([say(extra_body={"signed": True}).signed, a.signed]))`), [null, null]);
    assert.doesNotMatch(readFileSync(at('bare.txt'), 'utf8'), /=== Signed|The signature under/);
    assert.equal(talkOf(readFileSync(at('bare.txt'), 'utf8'))!.turns.length, 1);
  });

  it('is the same file on the site, but for the line that names it', () => {
    const [ours, theirs] = ['src/desk/ask.py', '../web/public/ask.py'].map((f) => readFileSync(f, 'utf8'));
    assert.equal(theirs, ours.replace('DESK = ""', 'DESK = "orrerynode.com"'));
  });
});
