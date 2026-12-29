import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { ANSWER_TOKENS, askSite, BOX_BYTES, boxed, byWords, deskAt, forTerminal, inWords, noOther, plain, readTargets, type AskEvent, type Get, type Picks, type Turn } from '../src/ask.ts';
import { readSealed as deskReads } from '../src/desk/carry.ts';
import { signerOf } from '../src/keys.ts';
import { encrypt, newEnclaveKey, openRequest, wireMessage } from '../src/seal.ts';
import { PRESS_OUT } from '../../web/src/lib/newcomers.ts';
import { readSealed } from '../../web/src/lib/passon.ts';
import { QUESTION_BYTES } from '../../web/src/lib/sealbox.ts';

/** What was sealed, less the word that says which of a wallet's askers this is: a random one, always there. */
const asWritten = (asked: object): object => {
  const { apart, ...rest } = asked as { apart?: unknown };
  assert.match(String(apart), /^[\w-]{12,18}$/);
  return rest;
};

const QUESTION = 'Whose zeppelin is parked on my porch?';
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');

type How = { says?: string[]; silent?: boolean; forged?: boolean; off?: boolean; finish?: string; cost?: string | null };
/** A node somebody runs: its listing, its keys, and what it read once a box was opened. */
function node(name: string, how: How = {}) {
  const wire = newEnclaveKey(), key = Keypair.generate(), address = Keypair.generate().publicKey.toBase58();
  return { how, wire, key, address, name, read: [] as { model: string; max_tokens: number; messages: { role: string; content: string }[] }[] };
}
type Node = ReturnType<typeof node>;

/** A site that pays: what it lists, and the boxes it carries, up to `most` bytes when it is somebody's `orrery desk`. `held` is all it ever had in its hands. */
function site(nodes: Node[], change: (t: Record<string, unknown>, n: Node) => Record<string, unknown> = (t) => t, most?: number) {
  const held: string[] = [];
  const get: Get = async (_url, init) => {
    held.push(init.body);
    const body = JSON.parse(init.body) as { to?: string | null; node?: string; sealed?: unknown };
    if ('to' in body) {
      const listed = nodes.filter((n) => !body.node || n.address === body.node);
      return Response.json({ nodes: listed.map((n) => change({ address: n.address, name: n.name, model: 'muse', outside: true, key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), node: hex(n.key.publicKey.toBytes()) }, n)) });
    }
    const s = readSealed(body.sealed) ?? (most ? deskReads(body.sealed, most) : null);
    if (!s) return Response.json({ error: 'That is not a sealed question.' }, { status: 400 });
    const n = nodes.find((x) => x.address === s.to)!;
    const lines: string[] = [], say = (e: unknown) => { lines.push(`${JSON.stringify(e)}\n`); held.push(JSON.stringify(e)); };
    if (n.how.off) say({ t: 'error', error: `${n.name} did not answer.` });
    else {
      const opened = openRequest(n.wire, s);
      n.read.push(JSON.parse(opened.plaintext.toString('utf8')));
      const box = (v: unknown) => encrypt(n.how.forged ? newEnclaveKey().secret : opened.key, Buffer.from(JSON.stringify(v))).toString('base64');
      say({ t: 'node', name: n.name, address: n.address, outside: true, sealed: 'browser', ms: 4 });
      const says = n.how.says ?? ['It is ', 'the neighbour\u2019s.'];
      say({ t: 'box', d: box({ choices: [{ delta: { role: 'assistant', content: says[0] ?? '' } }] }) });
      if (!n.how.silent) {
        say({ t: 'box', d: box([...says.slice(1).map((content) => ({ choices: [{ delta: { content } }] })), { choices: [{ delta: {}, finish_reason: n.how.finish ?? 'stop' }] }]) });
        say({ t: 'paid', cost: n.how.cost === undefined ? '0.000483' : n.how.cost, inputTokens: 21, outputTokens: 9 });
      }
    }
    // Cut in two somewhere inside a line, as a connection does.
    const all = Buffer.from(lines.join(''));
    return new Response(new ReadableStream<Uint8Array>({
      start(out) { out.enqueue(all.subarray(0, 50)); out.enqueue(all.subarray(50)); if (!n.how.silent) out.close(); },
    }));
  };
  return { get, held };
}
const chain = (nodes: Node[]) => async (address: string) => nodes.find((n) => n.address === address)?.key.publicKey.toBytes() ?? null;
async function ask(s: { get: Get }, listedKey: (a: string) => Promise<Uint8Array | null>, o: { question?: string; attached?: string | Picks; note?: string; model?: string; past?: { node: string; turns: Turn[] }; answered?: string[]; silentMs?: number; chainMs?: number } = {}) {
  const events: AskEvent[] = [];
  const r = await askSite({ site: deskAt('pays.example'), question: QUESTION, ...o, listedKey, get: s.get, on: (e) => events.push(e) }).then((answer) => ({ answer, error: '' }), (e: Error) => ({ answer: null, error: e.message }));
  return { ...r, events, shown: events.map((e) => (e.t === 'text' ? e.d : '')).join('') };
}

describe('orrery ask, when a site pays', () => {
  it('seals a box the site carries, of the one size it takes, and asks for no more than it pays for', () => {
    assert.equal(BOX_BYTES, QUESTION_BYTES);
    assert.ok(ANSWER_TOKENS <= PRESS_OUT, 'what is asked for of a site that does not say is never more than this one pays for');
    const sizes = new Set(['?', QUESTION, '\u{1F511}'.repeat(300), '"'.repeat(900)].map((q) => boxed('muse', q).text.length));
    assert.deepEqual([...sizes], [BOX_BYTES]);
    assert.throws(() => boxed('muse', 'x'.repeat(5000)), /^Error: that is 1,030 bytes more than the 4,096 one sealed box holds\. Your own router takes a question of any length$/);
  });

  it('brings the answer back, and the site never holds a word of either', async () => {
    const n = node('Porch Node'), s = site([n]);
    const r = await ask(s, chain([n]));
    assert.equal(r.error, '');
    assert.deepEqual(r.answer, { answer: 'It is the neighbour\u2019s.', model: 'muse', node: { name: 'Porch Node', address: n.address }, outside: true, onChain: true, cost: '0.000483', inputTokens: 21, outputTokens: 9, cut: false, answerTokens: 400, dropped: 0 });
    assert.equal(r.shown, 'It is the neighbour\u2019s.');
    assert.deepEqual(r.events[0], { t: 'asking', name: 'Porch Node', model: 'muse', outside: true, onChain: true });
    assert.deepEqual(n.read.map(asWritten), [{ model: 'muse', stream: true, max_tokens: 400, signed: true, messages: [{ role: 'user', content: QUESTION }] }]);
    assert.doesNotMatch(s.held.join('\n'), /zeppelin|neighbour/i);
  });

  it('sends nothing to a key the node did not sign, nor to one that is not in its listing on Solana', async () => {
    const real = node('Porch Node'), other = node('Porch Node');
    const unsigned = site([real], (t) => ({ ...t, key: hex(other.wire.publicKey) }));
    assert.match((await ask(unsigned, chain([real]))).error, /^the key given for Porch Node is not signed by that node, so nothing was sent to it$/);
    // A site that would read the question itself: the node's name and address, with a key pair of its own under them.
    const swapped = site([real], (t) => ({ ...t, key: hex(other.wire.publicKey), sig: hex(signerOf(other.key)(wireMessage(other.wire.publicKey))), node: hex(other.key.publicKey.toBytes()) }));
    assert.match((await ask(swapped, chain([real]))).error, /^the key given for Porch Node is not the one in its listing on Solana, so nothing was sent to it$/);
    assert.match((await ask(site([real]), chain([]))).error, /^Porch Node has no listing on Solana, so nothing was sent to it$/);
    for (const s of [unsigned, swapped]) assert.deepEqual(s.held, ['{"to":null}'], 'no box left this computer');
  });

  it('asks the next node when one gives a wrong key or does not answer', async () => {
    const off = node('Off Node', { off: true }), good = node('Good Node'), s = site([off, good]);
    const r = await ask(s, chain([off, good]));
    assert.equal(r.answer?.node.name, 'Good Node');
    assert.deepEqual(r.events.flatMap((e) => (e.t === 'asking' ? [e.name] : [])), ['Off Node', 'Good Node']);
    assert.equal((await ask(site([off]), chain([off]))).error, 'Off Node did not answer');
  });

  it('says so when Solana could not be read, and still seals to the key the node signed', async () => {
    const n = node('Porch Node');
    const refused = await ask(site([n]), async () => { throw new Error('429'); });
    assert.equal(refused.answer?.onChain, false);
    const hanging = await ask(site([n]), () => new Promise<null>(() => {}), { chainMs: 20 });
    assert.equal(hanging.answer?.onChain, false);
    assert.deepEqual(hanging.events[0], { t: 'asking', name: 'Porch Node', model: 'muse', outside: true, onChain: false });
  });

  it('takes of a file that is too long the parts closest to the question, as much as the site carries and the model has room for', async () => {
    const attached = Array.from({ length: 2_000 }, (_, i) => (i === 1_200 ? `${i}. PETS. One pelican may live in the lighthouse.` : `${i}. UPKEEP. Part ${i} of the lighthouse is painted by the side that is named beside it, and by nobody else.`)).join('\n\n');
    for (const [longest, context, room] of [[16_384, undefined, 16_384], [undefined, undefined, 4_096], [65_536, undefined, 65_536], [16_384, 3_000, 7_800]] as const) {
      const n = node('Porch Node'), s = site([n], (t) => ({ ...t, ...(context ? { context } : {}) }), longest), wants: unknown[] = [];
      const get: Get = async (url, init) => {
        const r = await s.get(url, init), body = JSON.parse(init.body) as Record<string, unknown>;
        if (!('to' in body)) return r;
        wants.push(body.bytes);
        return Response.json({ ...(await r.json() as object), ...(longest ? { longest: { question: longest, answer: 400 } } : {}) });
      };
      const r = await ask({ get }, chain([n]), { question: 'May I keep a pelican?', attached });
      assert.equal(r.answer?.answer, 'It is the neighbour\u2019s.', `${r.error} (${longest}, ${context})`);
      const said = r.events[0], read = n.read[0].messages[0].content;
      const bytes = Buffer.byteLength(JSON.stringify(n.read[0]));
      assert.ok(bytes <= room && bytes > room * 0.9, `${bytes} bytes for a room of ${room}`);
      assert.ok(read.startsWith('May I keep a pelican?\n\nThis is about a longer file.') && read.includes('1200. PETS') && read.includes('[\u2026]'));
      assert.match(said.t === 'asking' ? said.parts ?? '' : '', new RegExp(`^[\\d,]+ of ${attached.split(/\s+/).length.toLocaleString('en-US')} words$`));
      assert.deepEqual(wants, longest === 65_536 ? [65_536] : [65_536, longest], 'the site is asked again for nodes with room for what it carries');
    }
    // A file that is shorter than the largest box and does not fit in it with everything around it.
    for (const bytes of [65_300, 65_480, 65_530]) {
      const n = node('Porch Node'), r = await ask(site([n], (t) => t, 16_384), chain([n]), { question: 'May I keep a pelican?', attached: attached.slice(-bytes) });
      assert.equal(r.answer?.answer, 'It is the neighbour\u2019s.', `${bytes} bytes: ${r.error}`);
    }
    const n = node('Porch Node'), short = await ask(site([n]), chain([n]), { question: 'How many?', attached: 'one porch, one zeppelin' });
    assert.deepEqual([n.read[0].messages[0].content, 'parts' in short.events[0]], ['How many?\n\none porch, one zeppelin', false]);
    // What is said to the model about the file is not looked for in it.
    const told = node('Porch Node'), r = await ask(site([told], (t) => t, 16_384), chain([told]), { question: 'May I keep a pelican?', note: '(Clause 7 matters.)', attached });
    assert.equal(r.error, '');
    assert.ok(told.read[0].messages[0].content.startsWith('May I keep a pelican?\n\n(Clause 7 matters.)\n\nThis is about a longer file.') && told.read[0].messages[0].content.includes('1200. PETS'));
  });

  it('leaves it to whoever has the files to pick the parts, and says how much room there is', async () => {
    const parts = 'The pelican is on page 7. '.repeat(1_000), told = (s: { get: Get }, longest?: number): { get: Get } => ({ get: async (url, init) => { const r = await s.get(url, init); return longest && 'to' in JSON.parse(init.body) ? Response.json({ ...(await r.json() as object), longest: { question: longest, answer: 400 } }) : r; } });
    for (const [longest, context, most] of [[16_384, undefined, 12_000], [undefined, undefined, 4_096], [16_384, 3_000, 7_800]] as const) {
      const n = node('Porch Node'), s = site([n], (t) => ({ ...t, ...(context ? { context } : {}) }), longest), asked: number[] = [];
      const r = await ask(told(s, longest), chain([n]), { question: 'Where is the pelican?', note: 'Answer from the parts.', attached: (bytes: number) => { asked.push(bytes); return parts.slice(0, bytes); } });
      assert.equal(r.error, '');
      const read = n.read[0].messages[0].content;
      assert.ok(read.startsWith('Where is the pelican?\n\nAnswer from the parts.\n\nThe pelican is on page 7.') && read.endsWith(parts.slice(0, asked.at(-1)).slice(-40)), read.slice(0, 90));
      assert.ok(asked.at(-1)! <= most && asked.at(-1)! > most * (longest && !context ? 0.99 : 0.75) && Buffer.byteLength(JSON.stringify(n.read[0])) <= (context ? most : longest ?? 4_096), `${asked}`);
      assert.ok(!('parts' in r.events[0]));
    }
    // What was said last stays in, and the parts take the rest.
    const n = node('Porch Node'), a = 'In the bath. '.repeat(400), r = await ask(told(site([n], (t) => t, 16_384), 16_384), chain([n]), { question: 'And now?', model: 'muse', past: { node: n.address, turns: [{ q: 'Where is it?', a }] }, attached: (bytes: number) => parts.slice(0, bytes) });
    assert.equal(r.error, '');
    assert.deepEqual(n.read[0].messages.slice(0, 2).map((m) => m.content), ['Where is it?', a]);
    const small = node('Tiny Node');
    assert.match((await ask(told(site([small], (t) => ({ ...t, context: 450 }), 16_384), 16_384), chain([small]), { question: 'Where is the pelican?', attached: () => parts })).error, /Tiny Node was not asked: muse there has no room for anything beside the question/);
  });

  it('takes a follow-up to the computer that heard the rest, with the rest inside the box, and to no other one', async () => {
    const heard = node('Porch Node'), other = node('Other Node'), s = site([other, heard]);
    const past = { node: heard.address, turns: [{ q: QUESTION, a: 'It is the neighbour\u2019s.' }] };
    const r = await ask(s, chain([heard, other]), { question: 'Can I sell it?', model: 'muse', past });
    assert.equal(r.answer?.node.address, heard.address);
    assert.deepEqual(heard.read[0].messages.map((m) => m.content), [QUESTION, 'It is the neighbour\u2019s.', 'Can I sell it?']);
    assert.equal(other.read.length, 0);
    assert.equal(s.held[0], `{"to":"muse","node":"${heard.address}"}`);
    // A site that answers with another computer instead: it does not get to hear the conversation.
    const moved = site([other], (t) => t), pushy: Get = (url, init) => moved.get(url, { ...init, body: init.body.replace(/,"node":"[^"]+"/, '') });
    const gone = await ask({ get: pushy }, chain([heard, other]), { question: 'Can I sell it?', model: 'muse', past });
    assert.equal(gone.error, 'the computer that heard the rest is not answering right now. A follow-up goes to no other computer, so nothing else was asked');
    assert.equal(other.read.length, 0);
    const long = Array.from({ length: 9 }, (_, i) => ({ q: `question ${i}`, a: 'word '.repeat(150) }));
    const kept = boxed('muse', 'And now?', long);
    assert.equal(kept.text.length, BOX_BYTES);
    assert.ok(kept.dropped > 0 && kept.dropped < 9);
    assert.match(kept.text.toString('utf8'), /question 8.*And now\?/s);
  });

  it('asks the same question of a computer that has not answered it, whatever the site names', async () => {
    const first = node('Porch Node'), other = node('Other Node'), s = site([first, other]);
    const one = await ask(s, chain([first, other])), two = await ask(s, chain([first, other]), { answered: [one.answer!.node.address] });
    assert.deepEqual([one.answer?.node.name, two.answer?.node.name], ['Porch Node', 'Other Node']);
    assert.deepEqual([first, other].map((n) => n.read.map((m) => m.messages.map((x) => x.content))), [[[QUESTION]], [[QUESTION]]], 'each read the question once, and nothing of the other answer');
    assert.equal(s.held.filter((h) => h.startsWith('{"to"')).at(-1), `{"to":null,"not":["${first.address}"]}`);
    // This site names both each time. The one that has answered is sent nothing.
    const none = await ask(s, chain([first, other]), { answered: [first.address, other.address] });
    assert.equal(none.error, 'no other computer that takes a sealed question is up right now');
    assert.deepEqual([first.read.length, other.read.length], [1, 1]);
  });

  it('hands no conversation to another computer', () => {
    const said = { q: QUESTION, a: 'It is the neighbour\u2019s.' };
    assert.equal(noOther({ site: true, turns: [said] }), null);
    assert.match(noOther({ site: true, turns: [said, said] }) ?? '', /^only the computer that answered has heard this conversation, and it is not handed to another one\. /);
    assert.equal(noOther({ site: true, turns: [] }), 'ask something first');
    assert.match(noOther({ site: false, turns: [said] }) ?? '', /^your own router picks a computer for every question\. /);
  });

  it('shows nothing a stranger could steer a terminal with', async () => {
    const n = node('Porch\u001b[31m\u202eNode\u0007', { says: ['\u001b]0;owned\u0007Hello', '\r\nthere\u009b2J\tyou'] }), r = await ask(site([n]), chain([n]));
    assert.equal(r.answer?.answer, ']0;ownedHello\nthere2J\tyou');
    assert.equal(r.answer?.node.name, 'Porch[31m Node');
    assert.equal(plain('a\u0000b\u001bc\nd\te\u007f'), 'abc\nd\te');
  });

  it('breaks an answer between words in a terminal, however it arrives, and leaves code and long links whole', () => {
    const lines = (text: string, columns: number, step: number) => {
      let out = '';
      const page = byWords(columns, (s) => (out += s));
      for (let i = 0; i < text.length; i += step) page.add(text.slice(i, i + step));
      page.end();
      return out.split('\n');
    };
    const said = 'The loop will attempt to access an index equal to the array length, causing an error when it reads the price of nothing.';
    for (const step of [1, 3, 7, 500]) {
      const got = lines(said, 40, step);
      assert.ok(got.length > 2 && got.every((l) => l.length <= 40), got.join('|'));
      assert.equal(got.join(' '), said);
      assert.deepEqual(lines('one two\n\n- three', 80, step), ['one two', '', '- three']);
      const code = '```js\nfor (let i = 0; i <= items.length; i++) sum += items[i].price;\n  return  sum;\n```';
      assert.deepEqual(lines(`${code}\nsix words that do not fit here`, 20, step), [...code.split('\n'), 'six words that do', 'not fit here']);
      const link = `https://pages.example/${'a'.repeat(60)}`;
      assert.deepEqual(lines(`see ${link} now`, 30, step), ['see', `${link} now`]);
      // Letters two columns wide: Korean breaks at its spaces, Chinese has none and breaks where the line ends.
      assert.deepEqual(lines('\uc5f0\ubd09\uc744 \uc62c\ub824 \ub2ec\ub77c\uace0', 12, step), ['\uc5f0\ubd09\uc744 \uc62c\ub824', '\ub2ec\ub77c\uace0']);
      assert.deepEqual(lines('\u4f60\u597d\u4e16\u754c\u548c\u5e73', 8, step), ['\u4f60\u597d\u4e16\u754c', '\u548c\u5e73']);
    }
    // Shown as it streams: only the word that has not ended is held back.
    let out = '';
    byWords(80, (s) => (out += s)).add('Shown as it str');
    assert.equal(out, 'Shown as it');
  });

  it('shows the bold words of an answer in bold in a terminal, and every mark that is not one as it was written', () => {
    const shown = (text: string, step: number, bold = true, columns = 80) => {
      let out = '';
      const page = forTerminal(columns, (s) => (out += s), bold);
      for (let i = 0; i < text.length; i += step) page.add(text.slice(i, i + step));
      page.end();
      return out.replaceAll('\u001b[1m', '<').replaceAll('\u001b[22m', '>');
    };
    for (const step of [1, 2, 3, 500]) {
      assert.equal(shown('Two months.\n\n**Clause 32. LEAVING EARLY.**\n- **Fee**: $3,720 (**due now**), a **b**', step), 'Two months.\n\n<Clause 32. LEAVING EARLY.>\n- <Fee>: $3,720 (<due now>), a <b>');
      for (const raw of ['2**8 is 256 and 3**2 is 9', 'def f(*args, **kwargs) takes them\n**not closed\nnor ** this ** one', 'Write `**bold**` for bold', '```py\ng(**a, **b)\n**x**\n```', '* one\n* *two*\n***\n****', '**', '*'])
        assert.equal(shown(raw, step), raw, `${step}: ${raw}`);
      assert.equal(shown('**Fee**: `**raw**`', step, false), '**Fee**: `**raw**`', 'a terminal without them');
      const long = shown(`It says **${'word '.repeat(12)}end** here`, step, true, 30).split('\n');
      assert.ok(long.length > 2 && long.every((l) => l.replace(/[<>]/g, '').length <= 30), long.join('|'));
      assert.equal(shown(`**${'x'.repeat(300)}**`, step), `**${'x'.repeat(300)}**`, 'nothing is held back for long');
    }
    let out = '';
    const page = forTerminal(80, (s) => (out += s), true);
    page.add('It costs **two mon');
    assert.equal(out, 'It costs', 'the words before the mark are there already');
    page.add('\u0001ths** now ');
    assert.equal(out, 'It costs \u001b[1mtwo months\u001b[22m now');
  });

  it('breaks what a command says between words, and leaves a line made for copying whole', () => {
    const wallet = 'FyoqvWxyCwmhcMQsQdZ6u837LLJ4YghenR9f55DqukK1', line = `  npx -y orrery-node ask --paid-by http://127.0.0.1:7400 "What is a payment channel?"`;
    const said = inWords(`your desk is open. It pays from ${wallet}: up to $0.01 an answer\n\nAsk it from a terminal:\n${line}\n`, 50).split('\n');
    assert.deepEqual(said, ['your desk is open. It pays from', `${wallet}: up`, 'to $0.01 an answer', '', 'Ask it from a terminal:', line, '']);
  });

  it('stops at a piece that is not from the node it sealed to, at silence, and at what a site refuses', async () => {
    const forged = node('Porch Node', { forged: true }), f = await ask(site([forged]), chain([forged]));
    assert.equal(f.error, 'a piece of the answer did not open with this question\u2019s key, so the rest was not read');
    assert.equal(f.shown, '');
    const silent = node('Porch Node', { silent: true });
    assert.equal((await ask(site([silent]), chain([silent]), { silentMs: 30 })).error, 'pays.example went silent in the middle of the answer');
    const says = (r: Response) => ask({ get: async () => r }, chain([]));
    assert.equal((await says(Response.json({ error: 'Five questions per ten minutes from one address.' }, { status: 429 }))).error, 'pays.example: Five questions per ten minutes from one address.');
    assert.equal((await says(new Response('<html>', { status: 404 }))).error, 'pays.example answered with status 404, so it may not be a site that takes questions');
    assert.equal((await says(new Response('<html>'))).error, 'no node that takes a sealed question is up right now. Try again in a minute');
    assert.equal((await ask({ get: async () => { throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }); } }, chain([]))).error, 'pays.example did not answer (ENOTFOUND)');
  });

  it('knows an answer that stopped at what the site pays for, and a bill that comes with the next one', async () => {
    const cut = node('Porch Node', { finish: 'length', cost: null }), r = await ask(site([cut]), chain([cut]));
    assert.equal(r.answer?.cut, true);
    assert.equal(r.answer?.cost, null);
  });

  it('takes a site by its name, over https, and passes over nodes that are not one', () => {
    assert.equal(deskAt('orrerynode.com').href, 'https://orrerynode.com/api/try');
    assert.equal(deskAt('http://127.0.0.1:4391').href, 'http://127.0.0.1:4391/api/try');
    assert.throws(() => deskAt('http://example.com'), /--paid-by takes an https address/);
    assert.throws(() => deskAt(undefined), /--paid-by takes the site that pays for the answer, as in --paid-by example\.com/);
    for (const j of [null, {}, { nodes: 'x' }, { nodes: [null, {}, { address: '../../x', model: 'm', key: 'zz' }] }]) assert.deepEqual(readTargets(j), []);
  });
});

describe('the command', () => {
  const open: Server[] = [];
  after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } });
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url)), tsx = import.meta.resolve('tsx');
  /** The command in a shell, as it is typed. `$O` is orrery. */
  const run = (line: string) => new Promise<{ out: string; err: string; code: number | null }>((done) => {
    const p = spawn('/bin/sh', ['-c', line.replaceAll('$O', `"${process.execPath}" --import "${tsx}" "${cli}"`)], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ORRERY_HOME: '/nonexistent', NO_COLOR: '1' } });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => done({ out, err, code }));
  });
  /** The site above on a port of this computer, and a Solana that cannot be read. */
  const serve = async (get: Get) => {
    const s = createServer((req, res) => {
      if (req.url !== '/api/try') return void res.writeHead(500).end();
      let body = '';
      req.on('data', (d) => (body += d)).on('end', async () => {
        const r = await get('', { method: 'POST', headers: {}, body });
        res.writeHead(r.status, { 'content-type': 'application/json' }).end(Buffer.from(await r.arrayBuffer()));
      });
    });
    open.push(s);
    await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
    return `127.0.0.1:${(s.address() as AddressInfo).port}`;
  };

  it('prints the answer alone, and who gave it and what it cost beside it', { skip: process.platform === 'win32' }, async () => {
    const n = node('Porch Node'), at = await serve(site([n]).get), by = `--paid-by http://${at} --rpc http://${at}/rpc`;
    const [r, piped, json] = await Promise.all([
      run(`$O ask ${by} "${QUESTION}"`), run(`echo "one porch, one zeppelin" | $O ask ${by} "Count them."`), run(`$O ask --json ${by} Hello there`),
    ]);
    assert.equal(r.out, 'It is the neighbour\u2019s.\n');
    assert.equal(r.err, [
      `  asking    Porch Node, a computer ${at} does not run`, '  sealed    on this computer. Solana could not be read to check the key', '', '',
      `  paid      $0.000483 by ${at}. It carried a box it could not open`, '',
    ].join('\n'));
    assert.equal(r.code, 0);
    assert.deepEqual(n.read.map((x) => x.messages[0].content).sort(), ['Count them.\n\none porch, one zeppelin', 'Hello there', QUESTION].sort());
    assert.equal(piped.out, 'It is the neighbour\u2019s.\n');
    assert.equal(json.err, '');
    assert.deepEqual([JSON.parse(json.out).answer, JSON.parse(json.out).paidBy], ['It is the neighbour\u2019s.', at]);
  });

  it('reads a PDF that is piped in, and says why when it can\u2019t', { skip: process.platform === 'win32' }, async () => {
    const n = node('Porch Node'), at = await serve(site([n]).get), by = `--paid-by http://${at} --rpc http://${at}/rpc`, paper = (f: string) => fileURLToPath(new URL(`./fixtures/papers/${f}`, import.meta.url));
    const [pdf, word, scan] = await Promise.all([run(`$O ask ${by} "What if I pay late?" < "${paper('chrome.pdf')}"`), run(`$O ask ${by} "What if I pay late?" < "${paper('word.docx')}"`), run(`printf '%%PDF-1.7 nothing' | $O ask ${by} "What if I pay late?"`)]);
    for (const r of [pdf, word]) assert.deepEqual([r.out, r.code], ['It is the neighbour\u2019s.\n', 0], r.err);
    assert.equal(n.read.length, 2);
    for (const x of n.read) assert.match(x.messages[0].content, /^What if I pay late\?\n\nRESIDENTIAL LEASE[\s\S]*a charge of \$75/);
    assert.deepEqual([scan.out, scan.code], ['', 1]);
    assert.match(scan.err, /that file .+\. Save its words as text first/);
  });

  it('shows the lines of a contract people read too late before it asks, and with --look asks nobody', { skip: process.platform === 'win32' }, async () => {
    const n = node('Porch Node'), at = await serve(site([n]).get), by = `--paid-by http://${at} --rpc http://${at}/rpc`, offer = fileURLToPath(new URL('../../web/public/samples/job-offer.pdf', import.meta.url));
    const [asked, json, look, names, none, bare] = await Promise.all([
      run(`$O ask ${by} "What do I pay back?" < "${offer}"`), run(`$O ask ${by} --json "What do I pay back?" < "${offer}"`), run(`$O ask --look < "${offer}"`), run(`$O ask --keep-names --look "Hi" < "${offer}"`),
      run('echo "an ordinary note" | $O ask --look'), run('$O ask --look "Hi"'),
    ]);
    assert.deepEqual([asked.out, asked.code], ['It is the neighbour\u2019s.\n', 0], asked.err);
    assert.match(asked.err, /^ {2}contract {2}10 lines people tend to read too late, found on this computer\n\n {2}Money to give back\n {4}4\.3 {3}If the Employee[\s\S]*\n\n {2}asking {4}Porch Node/);
    const found = JSON.parse(json.out).contract as { kind: string; clause: string | null; line: string }[];
    assert.equal(json.err, '');
    assert.equal(found.length, 10);
    assert.ok(found.some((c) => c.kind === 'Money to give back' && c.clause && /signing payment/i.test(c.line)), JSON.stringify(found));
    assert.equal(look.code, 0, look.err);
    for (const c of found) assert.ok(look.out.replace(/\s+/g, ' ').includes(c.line.replace(/\s+/g, ' ')), c.line);
    assert.match(look.err, /Nothing was sent\. It can miss one, so read the rest too\./);
    assert.match(names.out, /^Hi\n\n/, 'with --keep-names it is the words as they would go, as before');
    for (const r of [none, bare]) assert.ok(r.code === 1 && !r.out && /--look goes with --keep-names: [^\n]*With a contract, a bank statement, a lab report or a hospital bill piped in/.test(r.err), r.err);
    assert.equal(n.read.length, 2, 'the two that asked');
    for (const x of n.read) assert.match(x.messages[0].content, /Lines picked out of all of it:\n4\.3 If the Employee[\s\S]*\n\nThe parts closest to the question:\n/, 'five pages do not fit the smallest box, and the lines go with what does');
  });

  it('shows what was changed since the version before, and the node gets it on top of the newer one', { skip: process.platform === 'win32' }, async () => {
    const n = node('Porch Node'), at = await serve(site([n]).get), by = `--paid-by http://${at} --rpc http://${at}/rpc`, file = (f: string) => fileURLToPath(new URL(`../../web/public/samples/${f}`, import.meta.url)), was = file('job-offer.pdf'), now = file('job-offer-back.pdf');
    const [asked, json, look, same, other, gone, bare] = await Promise.all([
      run(`$O ask ${by} --was "${was}" --keep-names < "${now}"`), run(`$O ask ${by} --json --was "${was}" "Which is worst?" < "${now}"`), run(`$O ask --look --was "${was}" < "${now}"`), run(`$O ask --look --was "${was}" < "${was}"`),
      run(`$O ask --look --was package.json < "${now}"`), run(`$O ask --look --was nowhere.pdf < "${now}"`), run(`$O ask --was "${was}" "Hi"`),
    ]);
    assert.deepEqual([asked.out, asked.code], ['It is the neighbour\u2019s.\n', 0], asked.err);
    assert.match(asked.err, /^ {2}contract {2}6 clauses are different from job-offer\.pdf, found on this computer\n\n {4}changed {4}4\.3 {3}\u2026 If the Employee resigns for any reason before\s+\[-eighteen-\]\s+\{\+thirty-six\+\}/);
    const list = JSON.parse(json.out).changes as { how: string; clause: string; was: string | null; now: string | null }[];
    assert.equal(json.err, '');
    assert.deepEqual(list.map((c) => `${c.how} ${c.clause}`), ['changed 4.3', 'changed 6.2', 'new 11.3', 'gone 12.4', 'changed 14.1', 'changed 15.1']);
    assert.ok(/before eighteen months/.test(list[0].was!) && /before thirty-six months/.test(list[0].now!) && list[2].was === null && list[3].now === null, JSON.stringify(list[0]));
    assert.match(look.out, /^ {2}changed {4}4\.3 /);
    assert.match(look.err, /65 clauses say the same words in both\. Compared on this computer, word by word\. Nothing was sent\./);
    assert.deepEqual([same.out, same.code], ['', 0]);
    assert.match(same.err, /^Nothing was changed\. 70 clauses say/);
    for (const [r, why] of [[other, /package\.json and the file in the pipe do not look like two versions of one contract/], [gone, /nowhere\.pdf could not be opened/], [bare, /--was names the version before, and the newer one goes in a pipe/]] as const) assert.ok(r.code === 1 && !r.out && why.test(r.err), r.err);
    assert.equal(n.read.length, 2, 'the two that asked');
    const words = n.read.map((x) => x.messages[0].content as string), mine = words.find((w) => w.includes('What did they change, and what does it mean for me?'))!;
    for (const w of words) assert.match(w, /This contract was sent a second time with changes\. 6 clauses are different from the version before:\n- Clause 4\.3 was changed\.\n {2}Before: [^\n]*eighteen months[^\n]*\n {2}Now: [^\n]*thirty-six months/);
    assert.ok(mine && !/Marlow|Fenwick/.test(mine), 'with --keep-names no name of either version goes');
  });

  it('finds what goes out by itself in a bank statement, and with no question of yours sends that list and no line of it', { skip: process.platform === 'win32' }, async () => {
    const n = node('Porch Node'), at = await serve(site([n]).get), by = `--paid-by http://${at} --rpc http://${at}/rpc`, csv = fileURLToPath(new URL('../../web/public/samples/bank-statement.csv', import.meta.url));
    const [asked, own, json, look] = await Promise.all([
      run(`$O ask ${by} < "${csv}"`), run(`$O ask ${by} --keep-names "How much went to the hotel?" < "${csv}"`), run(`$O ask ${by} --json < "${csv}"`), run(`$O ask --look < "${csv}"`),
    ]);
    assert.deepEqual([asked.out, asked.code], ['It is the neighbour\u2019s.\n', 0], asked.err);
    assert.match(asked.err, /^ {2}found {5}9 charges come back, \$6,277\.80 a year, found on this computer\n\n {4}MEALCRATE WEEKLY BOX +\$64\.50 every week +\$3,354\.00 a year\n[\s\S]*\n\n {2}sends {5}what could be cancelled, and none of the lines of the statement\n {2}asking {4}Porch Node/);
    assert.match(look.out, /^ {2}MEALCRATE WEEKLY BOX /);
    assert.match(look.err, /^\n9 charges come back, \$6,277\.80 a year\. Found in 317 lines on this computer, by dates and amounts\. Nothing was sent\./);
    const found = JSON.parse(json.out).statement;
    assert.equal(json.err, '');
    assert.deepEqual([found.lines, found.from, found.to, found.aYear, found.comesBack.length, found.stopped[0].who], [317, '2026-05-01', '2026-12-20', 6277.8, 9, 'PIXELFORGE STUDIO']);
    assert.deepEqual(found.comesBack.find((c: { who: string }) => c.who === 'STREAMLY.COM'), { who: 'STREAMLY.COM', amount: 18.99, every: 'month', was: 15.49, since: '2026-09-12', aYear: 227.88, last: '2026-12-12' });
    const words = n.read.map((x) => x.messages[0].content as string), mine = words.find((w) => w.startsWith('How much went to the hotel?'))!, lists = words.filter((w) => w.startsWith('What could I cancel?\n\nA bank or card statement from 1 May 2026 to 20 Dec 2026, 317 lines.'));
    assert.deepEqual([n.read.length, lists.length], [3, 2]);
    for (const w of lists) assert.ok(!/\d\d\/\d\d\/2026/.test(w), 'none of its lines');
    assert.match(mine, /STREAMLY\.COM: \$18\.99 every month, up from \$15\.49/);
    assert.ok(!/Kowalski/i.test(mine) && /ZELLE TO Person A/.test(mine), 'somebody money was sent to stays here');
  });

  it('reads a lab report here, and sends its results with any question and no other line of it', { skip: process.platform === 'win32' }, async () => {
    const n = node('Porch Node'), at = await serve(site([n]).get), by = `--paid-by http://${at} --rpc http://${at}/rpc`, pdf = fileURLToPath(new URL('../../web/public/samples/blood-results.pdf', import.meta.url));
    const [asked, own, json, look] = await Promise.all([
      run(`$O ask ${by} < "${pdf}"`), run(`$O ask ${by} "Who is my doctor?" < "${pdf}"`), run(`$O ask ${by} --json < "${pdf}"`), run(`$O ask --look < "${pdf}"`),
    ]);
    assert.deepEqual([asked.out, asked.code], ['It is the neighbour\u2019s.\n', 0], asked.err);
    assert.match(asked.err, /^ {2}found {5}10 of 41 results are outside the range, found on this computer\n\n {4}Hemoglobin +11\.2 g\/dL +below 11\.7\u201315\.5\n {6}what carries oxygen in the blood\n[\s\S]*\n\n {2}sends {5}the tests, numbers and ranges\. No other line of it goes\n {2}asking {4}Porch Node/);
    assert.match(look.out, /^ {2}Hemoglobin +11\.2 g\/dL/);
    assert.match(look.err, /^\n10 of 41 results are outside the range\. Each number was held against the range printed beside it, on this computer\. Nothing was sent\. It can miss a test/);
    const found = JSON.parse(json.out).labs;
    assert.equal(json.err, '');
    assert.equal(found.length, 41);
    assert.deepEqual(found.find((t: { test: string }) => t.test === 'Ferritin'), { test: 'Ferritin', value: '7', unit: 'ng/mL', range: '16\u2013154', against: 'below' });
    const words = n.read.map((x) => x.messages[0].content as string);
    assert.equal(words.length, 3);
    assert.equal(words.filter((w) => w.startsWith('What do these results mean, in plain words?\n\nResults from a lab report, 41 in all')).length, 2);
    for (const w of words) assert.ok(/- Ferritin: 7 ng\/mL, below 16\u2013154\n/.test(w) && !/Ashdown|Imogen|Wren|Fennel|1989|2026|4471|555/.test(w), 'without a flag that asks for it');
  });

  it('reads a hospital bill here, and sends what is worth asking about or, with your own question, its charges', { skip: process.platform === 'win32' }, async () => {
    const n = node('Porch Node'), at = await serve(site([n]).get), by = `--paid-by http://${at} --rpc http://${at}/rpc`, pdf = fileURLToPath(new URL('../../web/public/samples/hospital-bill.pdf', import.meta.url));
    const [asked, own, json, look] = await Promise.all([
      run(`$O ask ${by} < "${pdf}"`), run(`$O ask ${by} "When was I there?" < "${pdf}"`), run(`$O ask ${by} --json < "${pdf}"`), run(`$O ask --look < "${pdf}"`),
    ]);
    assert.deepEqual([asked.out, asked.code], ['It is the neighbour\u2019s.\n', 0], asked.err);
    assert.match(asked.err, /^ {2}found {5}\$9,606\.00 of \$30,424\.00 is worth a question, found on this computer\n\n {4}\$5,860\.00 {2}CT ABDOMEN PELVIS W\/ CONTRAST\n {15}there twice on the same day, \$5,860\.00 each\n[\s\S]*\n\n {2}sends {5}what is worth asking about, and no other line of the bill\n {2}asking {4}Porch Node/);
    assert.match(own.err, /\n {2}sends {5}the charges, codes and sums\. No other line of the bill goes\n/);
    assert.match(look.out, /^ {2}\$5,860\.00 {2}CT ABDOMEN/);
    assert.match(look.err, /^\n\$9,606\.00 of \$30,424\.00 is worth a question\. Found on this computer by dates, codes and sums\. Nothing was sent\. That something is in this list doesn't make it wrong, and it can miss a line\.\n$/);
    const found = JSON.parse(json.out).bill;
    assert.deepEqual([json.err, found.sum, found.worth, found.lines, found.ask.length], ['', 30424, 9606, 28, 8]);
    assert.deepEqual(found.ask[1], { charge: 'ROOM AND BOARD SEMI-PRIVATE', code: null, about: 2980, why: '3 days billed at $2,980.00 each, and you stayed 2 nights' });
    const words = n.read.map((x) => x.messages[0].content as string), short = words.filter((w) => w.startsWith('What should I ask the billing office about?\n\nAn itemized medical bill, 28 lines'));
    assert.deepEqual([words.length, short.length], [3, 2]);
    for (const w of short) assert.doesNotMatch(w, /TROPONIN/);
    assert.match(words.find((w) => w.startsWith('When was I there?'))!, /- day 1, TROPONIN I \(84484\): \$318\.00/);
    for (const w of words) assert.doesNotMatch(w, /Rosalind|Achterberg|Harrow|7730|118254|1984|2026/, 'without a flag that asks for it');
  });

  it('says what to do when there is no router, no question, or an enclave was asked for', { skip: process.platform === 'win32' }, async () => {
    const [none, empty, enclave] = await Promise.all([run('$O ask --router http://127.0.0.1:9 "Hi"'), run('$O ask'), run('$O ask --private --paid-by pays.example "Hi"')]);
    assert.match(none.err, /no router answers at http:\/\/127\.0\.0\.1:9\. Start yours with .*, or let a site pay for the answer: .* ask --paid-by orrerynode\.com "<question>"/);
    assert.match(empty.err, /usage: .* ask "<question>" \[--paid-by <site>\]/);
    assert.match(enclave.err, /--private needs your own router/);
    for (const r of [none, empty, enclave]) assert.deepEqual([r.out, r.code], ['', 1]);
  });
});
