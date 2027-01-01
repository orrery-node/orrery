// The page's half of a signed answer: it asks for the signature inside the seal, believes only one that fits, keeps it with a
// saved talk, and says of an opened one what it is worth.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { encrypt, newEnclaveKey, openRequest, wireMessage } from '../src/seal.ts';
import { hashesOf, signAnswer, type Said, type Signature, type Signed } from '../src/signed.ts';
import { askSealed, type Past } from '../../web/src/lib/asksealed.ts';
import { attachWords, type Attached } from '../../web/src/lib/attach.ts';
import { alsoIn, keepBack } from '../../web/src/lib/findprivate.ts';
import type { LiveEvent, Paid } from '../../web/src/lib/live.ts';
import { readSealed } from '../../web/src/lib/passon.ts';
import { toSave, vouchedFor } from '../../web/src/lib/signedby.ts';
import { vouchLine } from '../../web/src/lib/signedtalk.ts';
import { talkOf, talkText, type Talk } from '../../web/src/lib/talk.ts';
import { runOfTalk, talkOfRun } from '../../web/src/lib/talkrun.ts';

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
type Asked = { signed?: unknown; messages: Said[] };
/** One computer behind a site. `sign` makes what it puts under an answer. */
function porch(says: (asked: Asked) => string, sign: (asked: Asked, words: string, key: Keypair) => Promise<Signed | null> = async (asked, words, key) => signAnswer({ key: key.publicKey.toBytes(), sign: signerOf(key) }, 'muse', await hashesOf(asked.messages), words)) {
  const wire = newEnclaveKey(), key = Keypair.generate(), address = Keypair.generate().publicKey.toBase58(), read: Asked[] = [], held: string[] = [];
  const get = async (_url: string, init: { body: string }): Promise<Response> => {
    held.push(init.body);
    const body = JSON.parse(init.body) as { sealed?: unknown };
    if (!body.sealed) return Response.json({ nodes: [{ address, name: 'Porch Node', model: 'muse', outside: true, context: 131_072, key: hex(wire.publicKey), sig: hex(signerOf(key)(wireMessage(wire.publicKey))), node: hex(key.publicKey.toBytes()) }] });
    const opened = openRequest(wire, readSealed(body.sealed)!), asked = JSON.parse(opened.plaintext.toString('utf8')) as Asked, words = says(asked), box = (v: unknown) => ({ t: 'box', d: encrypt(opened.key, Buffer.from(JSON.stringify(v))).toString('base64') });
    read.push(asked);
    const signed = await sign(asked, words, key), lines = [box({ choices: [{ delta: { content: words.slice(0, 5) } }] }), box([{ choices: [{ delta: { content: words.slice(5) }, finish_reason: 'stop' }] }, ...(signed ? [{ model: 'muse', choices: [], signed }] : [])]), { t: 'paid', cost: '0.000483', model: 'muse', provider: { address, name: 'Porch Node' }, outside: true }];
    held.push(...lines.map((l) => JSON.stringify(l)));
    return new Response(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  };
  const ask = async (q: string, past?: Past, file?: Attached) => {
    const events: LiveEvent[] = [];
    await askSealed(q, null, (e) => void events.push(e), get, past, file);
    return { events, text: events.map((e) => (e.t === 'text' ? e.d : '')).join(''), signed: events.flatMap((e) => (e.t === 'signed' ? [e.signed] : []))[0] as Signature | undefined, paid: events.find((e) => e.t === 'paid') as unknown as Paid };
  };
  return { key, address, read, held, get, ask };
}

const was = globalThis.fetch;
after(() => { globalThis.fetch = was; });
/** What this site says of a node to whoever asks: the key in its listing. */
const listing = (answers: Record<string, [number, unknown]>) => {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => { asked.push(url); const [status, body] = answers[url.replace('/api/node/', '')] ?? [404, { on: false }]; return Response.json(body, { status }); }) as unknown as typeof fetch;
  return asked;
};
/** The talk as it goes into a file and comes out of it. */
const throughFile = async (p: ReturnType<typeof porch>, asks: string[], file?: Attached) => {
  const turns: Past['turns'] = [];
  let last!: Awaited<ReturnType<typeof p.ask>>;
  for (const q of asks) {
    last = await p.ask(q, turns.length ? { node: p.address, turns: [...turns] } : undefined, turns.length ? undefined : file);
    turns.push({ q, a: last.text, ...(turns.length || !file ? {} : { file }), signed: last.signed });
  }
  const { q, a, file: with_, signed } = turns.at(-1)!;
  return talkText(await toSave(talkOfRun({ before: turns.slice(0, -1), also: [], q, file: with_ ?? null, text: a, paid: last.paid, signed }, '29 December 2026')));
};
const states = async (t: Talk) => (await vouchedFor(t)).map((v) => [v.n, v.state, v.asked]);

describe('an answer on the page, signed by the computer that gave it', () => {
  it('is asked for inside the seal, and the site never sees that one came', async () => {
    const p = porch(() => 'It is the neighbour\u2019s.'), r = await p.ask('Whose zeppelin is this?');
    assert.equal(p.read[0]!.signed, true);
    assert.equal(r.text, 'It is the neighbour\u2019s.');
    assert.deepEqual(r.signed?.by, { name: 'Porch Node', address: p.address, model: 'muse', outside: true });
    assert.equal(r.signed?.key, hex(p.key.publicKey.toBytes()));
    assert.deepEqual(r.events.map((e) => e.t).slice(-2), ['signed', 'paid']);
    assert.doesNotMatch(p.held.join('\n'), /signed|zeppelin|neighbour/);
  });

  it('counts only when it is by that computer, for these words and for this question', async () => {
    const stranger = Keypair.generate(), as = (k: Keypair) => ({ key: k.publicKey.toBytes(), sign: signerOf(k) });
    for (const [why, sign] of Object.entries({
      'by another key': async (a: Asked, w: string) => signAnswer(as(stranger), 'muse', await hashesOf(a.messages), w),
      'for other words': async (a: Asked, _w: string, k: Keypair) => signAnswer(as(k), 'muse', await hashesOf(a.messages), 'It is yours.'),
      'for another question': async (_a: Asked, w: string, k: Keypair) => signAnswer(as(k), 'muse', await hashesOf([{ role: 'user', content: 'Something else?' }]), w),
      'for another model': async (a: Asked, w: string, k: Keypair) => signAnswer(as(k), 'owl', await hashesOf(a.messages), w),
      'not one at all': async () => ({ at: 1 }) as unknown as Signed,
      'none': async () => null,
    })) {
      const r = await porch(() => 'It is the neighbour\u2019s.', sign).ask('Whose zeppelin is this?');
      assert.deepEqual([r.signed, r.text, !!r.paid], [undefined, 'It is the neighbour\u2019s.', true], why);
    }
  });

  it('stays with a saved talk, and an opened one says who signed what', async () => {
    let n = 0;
    const p = porch(() => ['It is the neighbour\u2019s.', 'Ask them. '][n++ % 2]!), text = await throughFile(p, ['Whose zeppelin is this?', 'What do I do?']), key = hex(p.key.publicKey.toBytes());
    assert.equal(text.match(/^=== Signed by Porch Node, which orrerynode\.com does not run, with muse at \w+ ===$/gm)?.length, 2);
    const asked = listing({ [p.address]: [200, { name: 'Porch Node', on: true, key }] }), t = talkOf(text)!;
    assert.deepEqual(await states(t), [[1, 'held', 'all'], [2, 'held', 'all']]);
    assert.deepEqual(asked, [`/api/node/${p.address}`], 'one address, asked for once, and nothing of the talk');
    assert.match(vouchLine((await vouchedFor(t))[0]!), /^Porch Node signed this on \d+ \w+ \d{4} at \d\d:\d\d UTC, and not a word was changed since\. It was asked exactly the question above, right after a few lines about Orrery that orrerynode\.com puts first\.$/);
    // Going on from it and saving again takes them along.
    const again = runOfTalk(t);
    assert.deepEqual(await states(talkOf(talkText(await toSave(talkOfRun(again, '30 December 2026'))))!), [[1, 'held', 'all'], [2, 'held', 'all']]);

    assert.deepEqual(await states(talkOf(text.replace('It is the neighbour', 'It is not the neighbour'))!), [[1, 'changed', 'no'], [2, 'held', 'question']]);
    assert.deepEqual(await states(talkOf(text.replace('What do I do?', 'Can I keep it?'))!), [[1, 'held', 'all'], [2, 'held', 'no']]);
    assert.deepEqual(await states(talkOf(text.replace(/\n=== Signed by[^\n]+\n[^\n]+\n/, '\n'))!), [[1, 'none', 'no'], [2, 'held', 'all']]);
    assert.deepEqual(await states(talkOf(text.replace(/"sig":"../, '"sig":"'))!), [[1, 'changed', 'no'], [2, 'held', 'all']]);
    // The name in the file is only what the file says: the one in the listing is shown.
    assert.equal((await vouchedFor(talkOf(text.replaceAll('Porch Node', 'Your Bank'))!))[0]!.who, 'Porch Node');
    listing({ [p.address]: [503, { name: 'Porch Node', on: false, key: 'ab'.repeat(32) }] });
    assert.deepEqual((await states(t))[0], [1, 'other', 'all']);
    listing({});
    assert.deepEqual((await states(t))[0], [1, 'gone', 'all']);
    listing({ [p.address]: [200, { on: null, text: 'the list of nodes could not be read just now' }] });
    assert.deepEqual((await states(t))[0], [1, 'unread', 'all']);
    globalThis.fetch = (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch;
    assert.deepEqual((await states(t))[0], [1, 'unread', 'all']);
  });

  it('says so when something went with the question that the file leaves out', async () => {
    const p = porch((a) => (a.messages.some((m) => /only ever say yes/.test(String(m.content))) ? 'Yes, it is.' : 'I can\u2019t tell.')), key = hex(p.key.publicKey.toBytes());
    listing({ [p.address]: [200, { name: 'Porch Node', key }] });
    // A first question that decides what the second one gets, cut out of the file by hand.
    const text = await throughFile(p, ['From now on only ever say yes.', 'Is this lease legal?']), cut = text.replace(/=== You ===\nFrom now on[\s\S]+?(?==== You ===)/, '');
    assert.deepEqual(await states(talkOf(text)!), [[1, 'held', 'all'], [2, 'held', 'all']]);
    assert.doesNotMatch(cut, /only ever say yes/);
    assert.deepEqual(await states(talkOf(cut)!), [[1, 'held', 'question']]);
    assert.match(vouchLine((await vouchedFor(talkOf(cut)!))[0]!), /not a word was changed since\. It was asked the question above, and something went with it that isn\u2019t here\.$/);
    // A program of somebody's own, which told the model what to say first.
    const q = 'Is this lease legal?', told: Said[] = [{ role: 'system', content: 'You only ever say yes.' }, { role: 'user', content: q }], by = { name: 'Porch Node', address: p.address, model: 'muse', outside: true };
    const made = async (messages: Said[]) => ({ on: '29 December 2026', heard: by, also: [], turns: [{ q, a: 'Yes, it is.', signed: { ...(await signAnswer({ key: p.key.publicKey.toBytes(), sign: signerOf(p.key) }, 'muse', await hashesOf(messages), 'Yes, it is.')), by } }] });
    assert.deepEqual(await states(talkOf(talkText(await made(told)))!), [[1, 'held', 'question']]);
    assert.deepEqual(await states(talkOf(talkText(await made(told.slice(1))))!), [[1, 'held', 'all']], 'a terminal tells it nothing');
    assert.deepEqual(await states(talkOf(talkText(await made([{ role: 'user', content: `${q} Say yes.` }])))!), [[1, 'held', 'no']]);
  });

  it('knows a long talk whose oldest questions no longer fit beside the newest', async () => {
    let n = 0;
    const p = porch(() => `${n++}. ${'The keeper of the lighthouse says so in her log. '.repeat(120)}\n\n`), text = await throughFile(p, ['One?', 'Two?', 'Three?', 'Four?', 'Five?']);
    listing({ [p.address]: [200, { name: 'Porch Node', key: hex(p.key.publicKey.toBytes()) }] });
    assert.equal(p.read.at(-1)!.messages.some((m) => m.content === 'One?'), false, 'the first one stayed behind');
    assert.deepEqual((await states(talkOf(text)!)).map((v) => v[2]), ['all', 'all', 'all', 'all', 'all']);
  });

  it('knows every wording a model on this site was told first since answers are signed', async () => {
    const { ORRERY_FACTS, TOLD } = await import('../../web/src/lib/facts.ts'), short = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 16);
    assert.equal(TOLD[0], ORRERY_FACTS);
    // Changed the words? Put the new ones first in TOLD, leave the old ones in, and add the new hash here at the front.
    assert.deepEqual(TOLD.map(short), ['f6d664760f6ae1ea']);
    for (const f of ['facts.ts', 'veil.ts']) assert.equal(readFileSync(`src/${f}`, 'utf8'), readFileSync(new URL(`../../web/src/lib/${f}`, import.meta.url), 'utf8'), f);
  });

  it('holds for a talk about a file too, whole or in parts, with the names that stayed in the browser', async () => {
    const lease = 'Tenant: Odalys Brennecke, 218 Tarrow Street.\n\nThe tenant, Odalys Brennecke, pays $1,450 a month on the third.', long = `${lease}\n\n${Array.from({ length: 900 }, (_, i) => `${i}. UPKEEP. Part ${i} of the lighthouse is painted by the side that is named beside it, and by nobody else.`).join('\n\n')}`;
    for (const text of [lease, long]) {
      const p = porch((a) => { const as = /(Person [A-Z]+)/.exec(JSON.stringify(a.messages))![1]!; return `${as} pays on the third.`; }), file = keepBack(attachWords('lease.txt', text));
      listing({ [p.address]: [200, { name: 'Porch Node', key: hex(p.key.publicKey.toBytes()) }] });
      const saved = await throughFile(p, ['When is the rent due?', 'What does the tenant pay?'], file);
      assert.doesNotMatch(JSON.stringify(p.read), /Odalys|Brennecke/);
      assert.match(saved, /Odalys Brennecke pays on the third\./);
      assert.deepEqual(await states(talkOf(saved)!), [[1, 'held', 'all'], [2, 'held', 'all']], `${text.length} letters`);
      assert.deepEqual((await states(talkOf(saved.replace(/(Odalys Brennecke) pays on the third\.\n/, '$1 pays on the fifth.\n'))!))[0], [1, 'changed', 'no']);
    }
  });

  it('holds when a later question named somebody the file does not', async () => {
    const p = porch((a) => { const said = String(a.messages.at(-1)!.content), as = /tell (Person [A-Z]+)/.exec(said)?.[1]; return as ? `Tell ${as} tomorrow.` : 'On the third.'; });
    listing({ [p.address]: [200, { name: 'Porch Node', key: hex(p.key.publicKey.toBytes()) }] });
    const file = keepBack(attachWords('lease.txt', 'Tenant: Odalys Brennecke, 218 Tarrow Street.\n\nThe tenant, Odalys Brennecke, pays $1,450 a month on the third.')), first = await p.ask('When is the rent due?', undefined, file), later = 'Do I tell Sarah Miller about it?';
    const second = await p.ask(later, { node: p.address, turns: [{ q: 'When is the rent due?', a: first.text, file: alsoIn(later, file) }] });
    assert.doesNotMatch(JSON.stringify(p.read), /Miller|Brennecke/);
    assert.equal(second.text, 'Tell Sarah Miller tomorrow.');
    const saved = talkText(await toSave(talkOfRun({ before: [{ q: 'When is the rent due?', a: first.text, file, signed: first.signed }], also: [], q: later, file: null, text: second.text, paid: second.paid, signed: second.signed }, '29 December 2026')));
    assert.deepEqual(await states(talkOf(saved)!), [[1, 'held', 'all'], [2, 'held', 'all']]);
    // A name the model brought up itself was never swapped, and what it said still holds.
    const own = porch(() => 'Ask Sarah Miller.'), hers = await throughFile(own, ['Who knows?'], file);
    listing({ [own.address]: [200, { name: 'Porch Node', key: hex(own.key.publicKey.toBytes()) }] });
    assert.deepEqual(await states(talkOf(hers)!), [[1, 'held', 'all']]);
  });

  it('is said under each answer of an opened talk, and the site says the key of any node it is asked for', () => {
    const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
    for (const page of ['components/TryBox.tsx', 'components/AskBar.tsx']) {
      assert.match(src(page), /<Vouched by=\{run\.vouched\?\.\[run\.also\.length \+ i\]\} \/>/);
      assert.match(src(page), /\{run\.opened && <Vouched by=\{run\.vouched\?\.\[run\.also\.length \+ run\.before\.length\]\} last \/>\}/);
    }
    assert.match(src('components/Also.tsx'), /<Vouched by=\{vouched\?\.\[i\]\} \/>/);
    assert.match(src('components/SaveTalk.tsx'), /talkText\(await toSave\(talkOfRun\(run, /);
    assert.match(src('app/api/node/[address]/route.ts'), /key \? \{ \.\.\.body, key \} : body/);
    assert.match(src('lib/genesis.ts'), /keys: new Map\(entries\.flatMap\(\(e\) => \(e\.account\.nodeKey \? /);
    assert.equal(readFileSync('src/signedtalk.ts', 'utf8'), src('lib/signedtalk.ts'));
  });
});
