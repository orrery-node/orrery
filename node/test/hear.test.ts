// A question said out loud where the browser can't write it down: made small, sealed, heard by one computer, and back as words.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { estimateInputTokens, SOUND_CHARS_PER_TOKEN } from '../src/pricing.ts';
import { encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type SealedBox } from '../src/seal.ts';
import { heardOf, MOST_SECONDS, RATE, records, requestOf, spoke, tape, wavOf, WRITE_DOWN, writeDown, type Taped } from '../../web/src/lib/hear.ts';
import { NotNow } from '../../web/src/lib/notnow.ts';
import { charsOf, PHOTO_BYTES } from '../../web/src/lib/sealbox.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
/** Somebody who says a word every half second, in a room that hums a little. */
const talking = (seconds: number, loud = 0.2, hum = 0.002) => Float32Array.from({ length: seconds * RATE }, (_, i) => Math.sin(i * 0.9) * hum + (Math.floor((i / RATE) * 4) % 2 ? Math.sin((i / RATE) * 180 * 2 * Math.PI) * loud : 0));

/** The site with some computers behind it that listen. */
function site(says: (by: string) => string | { status: number; error: string } | 'breaks off', names = ['Alder', 'Birch']) {
  const nodes = names.map((name) => ({ name, address: Keypair.generate().publicKey.toBase58(), key: Keypair.generate(), wire: { ...newEnclaveKey(), mlkem: mlkemKey() } }));
  const lists: unknown[] = [], boxes: number[] = [], heard: { by: string; request: ReturnType<typeof requestOf> }[] = [];
  const get = async (_: string, init: { body: string }): Promise<Response> => {
    const b = JSON.parse(init.body) as { sealed?: { to: string; box: string } & Record<string, string> };
    if (!b.sealed) {
      lists.push(b);
      return Response.json({ nodes: nodes.map((n) => ({ address: n.address, name: n.name, model: 'mimo-v2.6-flash', outside: n.name !== 'Alder', context: 1_000_000, node: hex(n.key.publicKey.toBytes()), key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), mlkem: Buffer.from(n.wire.mlkem.ek).toString('base64'), mlkemSig: hex(signerOf(n.key)(mlkemMessage(n.wire.publicKey, n.wire.mlkem.ek))) })) });
    }
    boxes.push(b.sealed.box.length);
    const n = nodes.find((x) => x.address === b.sealed!.to)!, opened = openRequest(n.wire, b.sealed as unknown as SealedBox), said = says(n.name);
    if (typeof said === 'object') return Response.json({ error: said.error }, { status: said.status });
    heard.push({ by: n.name, request: JSON.parse(opened.plaintext.toString('utf8')) as ReturnType<typeof requestOf> });
    const box = (d: string) => encrypt(opened.key, padFrame(JSON.stringify({ choices: [{ delta: { content: d } }] }))).toString('base64');
    const lines = said === 'breaks off' ? [{ t: 'box', d: box('My landl') }, { t: 'error', error: `${n.name} broke off.`, went: true }] : [{ t: 'box', d: box(said.slice(0, 4)) }, { t: 'box', d: box(said.slice(4)) }, { t: 'paid' }];
    return new Response(lines.map((e) => `${JSON.stringify(e)}\n`).join(''));
  };
  return { get, lists, boxes, heard };
}

describe('a recording, before it goes', () => {
  it('is a WAV of one channel, a byte for each of sixteen thousand samples a second', () => {
    const w = wavOf(talking(2)), v = new DataView(w.buffer);
    assert.equal(Buffer.from(w.subarray(0, 4)).toString() + Buffer.from(w.subarray(8, 16)).toString() + Buffer.from(w.subarray(36, 40)).toString(), 'RIFFWAVEfmt data');
    assert.deepEqual([v.getUint32(4, true), v.getUint16(20, true), v.getUint16(22, true), v.getUint32(24, true), v.getUint32(28, true), v.getUint16(32, true), v.getUint16(34, true), v.getUint32(40, true)], [w.length - 8, 1, 1, RATE, RATE, 1, 8, 2 * RATE]);
    assert.equal(w.length, 44 + 2 * RATE);
  });

  it('is as loud as it gets, whether somebody whispered or shouted', () => {
    for (const loud of [0.03, 0.9]) {
      const w = wavOf(talking(1, loud, 0)).subarray(44);
      assert.ok(Math.max(...w) > 235 && Math.max(...w) <= 255 && Math.min(...w) < 21, `${loud}: ${Math.min(...w)} to ${Math.max(...w)}`);
    }
    assert.ok(Math.max(...wavOf(new Float32Array(RATE)).subarray(44)) <= 129, 'silence stays silent');
  });

  it('fits the box a photo goes in at its longest, and what is longer is left off', () => {
    const wav = Buffer.from(wavOf(talking(MOST_SECONDS + 9))).toString('base64'), longest = JSON.stringify(requestOf('mimo-v2.6-flash', wav));
    assert.equal(Buffer.from(wav, 'base64').length, 44 + MOST_SECONDS * RATE);
    assert.ok(longest.length <= PHOTO_BYTES && PHOTO_BYTES - longest.length < 16_384, `${longest.length} of ${PHOTO_BYTES}`);
  });

  it('does not go at all when nobody spoke', async () => {
    for (const s of [new Float32Array(3 * RATE), talking(3, 0), Float32Array.from({ length: 3 * RATE }, () => (Math.random() - 0.5) * 0.006), new Float32Array(100)]) assert.equal(spoke(s), false);
    for (const s of [talking(3), talking(1, 0.03), talking(20, 0.1, 0.01)]) assert.equal(spoke(s), true);
    const s = site(() => 'Thank you for watching.');
    await assert.rejects(writeDown(new Float32Array(3 * RATE), () => undefined, s.get), /Nothing was heard, so nothing was sent\./);
    assert.deepEqual([s.lists, s.boxes], [[], []]);
  });

  it('is written down word for word, and not answered', () => {
    for (const rule of [/word for word/, /in the language it is said in/, /Do not answer it/, /do not translate it/, /If nobody speaks/]) assert.match(WRITE_DOWN, rule);
    assert.equal(requestOf('m', 'x').reasoning_effort, 'none');
  });

  it('counts for a node by how long it can be, and not as half a million letters', () => {
    const wav = Buffer.from(wavOf(talking(MOST_SECONDS))).toString('base64'), n = estimateInputTokens(requestOf('m', wav));
    assert.ok(n > wav.length / SOUND_CHARS_PER_TOKEN && n < wav.length / SOUND_CHARS_PER_TOKEN + 200, String(n));
    assert.ok(n < 17_000, 'within what the site pays for');
    // The least room speech takes is about 1,000 characters a second, and models read up to 30 tokens in that.
    assert.ok(1_000 / SOUND_CHARS_PER_TOKEN >= 30);
    assert.equal(estimateInputTokens({ messages: [{ role: 'user', content: 'input_audio' }] }), estimateInputTokens({ messages: [{ role: 'user', content: 'input_radio' }] }), 'the word alone is a word');
  });
});

describe('who hears it', () => {
  it('is one computer that listens, and the words come back in boxes', async () => {
    const s = site(() => 'My landlord wants $340 more.'), seen: string[] = [];
    const got = await writeDown(talking(3), (e) => seen.push(`${e.name}: ${e.text}`), s.get);
    assert.deepEqual(got, { text: 'My landlord wants $340 more.', by: 'Alder', outside: false, had: ['Alder'] });
    assert.deepEqual(s.lists, [{ to: null, bytes: PHOTO_BYTES, sound: true }]);
    assert.deepEqual(seen, ['Alder: ', 'Alder: My l', 'Alder: My landlord wants $340 more.'], 'as they are written');
    const [{ request }] = s.heard, part = request.messages[0]!.content[1] as { type: string; input_audio: { data: string; format: string } };
    assert.deepEqual([part.type, part.input_audio.format, Buffer.from(part.input_audio.data, 'base64').length], ['input_audio', 'wav', 44 + 3 * RATE]);
  });

  it('can\u2019t be told from a longer one by its size, or from a photo', async () => {
    const s = site(() => 'Yes.');
    for (const seconds of [1, 9, 24]) await writeDown(talking(seconds), () => undefined, s.get);
    assert.deepEqual([...new Set(s.boxes)], [charsOf(PHOTO_BYTES)]);
  });

  it('is named with every other one that had it, when the first broke off', async () => {
    const got = await writeDown(talking(2), () => undefined, site((by) => (by === 'Alder' ? 'breaks off' : 'Is he allowed to?')).get);
    assert.deepEqual([got.text, got.by, got.outside, got.had], ['Is he allowed to?', 'Birch', true, ['Alder', 'Birch']], 'and what the first one wrote is not in it');
  });

  it('is nobody any more once somebody stops it', async () => {
    const s = site(() => 'Yes.'), stop = new AbortController();
    stop.abort();
    await assert.rejects(writeDown(talking(2), () => undefined, s.get, stop.signal), { name: 'AbortError' });
    assert.deepEqual([s.lists.length, s.boxes.length], [0, 0]);
  });

  it('says so when there is none, when it heard no words, and when it is asked too often', async () => {
    await assert.rejects(writeDown(talking(2), () => undefined, site(() => '', []).get), /No computer that can listen is up right now/);
    await assert.rejects(writeDown(talking(2), () => undefined, site(() => '\u2014').get), /Alder heard no words in that/);
    await assert.rejects(writeDown(talking(2), () => undefined, site(() => ({ status: 429, error: 'That is as often as this site writes down what somebody says.' })).get), /as often as this site writes down/);
  });

  it('gives the words back as one line, without the marks some models put around them', () => {
    for (const [said, is] of [['"Is he allowed to?"', 'Is he allowed to?'], ['\u201cS\u00ed.\u201d', 'S\u00ed.'], [' one\n two ', 'one two'], ['-', ''], ['\u2014', ''], ['...', ''], ['He said "no" to me', 'He said "no" to me'], ['"No" and "yes"', '"No" and "yes"']] as const) assert.equal(heardOf(said), is, said);
  });
});

describe('the microphone', () => {
  type Track = { stop(): void };
  /** A browser with a microphone, and what happened to it. */
  const browser = (mic: 'yes' | Error = 'yes', decodes = true) => {
    const did: string[] = [];
    class Recorder { state = 'inactive'; mimeType = 'audio/mp4'; ondataavailable: ((e: { data: Blob }) => void) | null = null; onstop: (() => void) | null = null; onerror: (() => void) | null = null;
      start() { this.state = 'recording'; did.push('records'); }
      stop() { this.state = 'inactive'; did.push('stops'); this.ondataavailable?.({ data: new Blob(['sound']) }); this.onstop?.(); } }
    class Offline { constructor(_: number, __: number, public rate: number) {} async decodeAudioData(b: ArrayBuffer) { if (!decodes) throw new Error('no'); did.push(`${b.byteLength} bytes at ${this.rate}`); return { getChannelData: () => talking(30) }; } }
    const track: Track = { stop: () => did.push('off') };
    return { did, w: { navigator: { mediaDevices: { getUserMedia: async () => { if (mic !== 'yes') throw mic; did.push('open'); return { getTracks: () => [track] }; } } }, MediaRecorder: Recorder, OfflineAudioContext: Offline } };
  };
  const run = (w: unknown, then: (t: ReturnType<typeof tape>) => void, most?: number) => new Promise<Taped>((end) => { const t = tape(w, { open: () => setTimeout(() => then(t)), end }, most); });

  it('is off before anything else is done with what was said', async () => {
    const b = browser(), got = await run(b.w, (t) => t.stop());
    assert.deepEqual(b.did, ['open', 'records', 'stops', 'off', `5 bytes at ${RATE}`]);
    assert.ok(got.why === 'done' && got.samples.length === MOST_SECONDS * RATE, 'and no longer than it may be');
  });

  it('goes off by itself when a recording is as long as it can be', async () => {
    const got = await run(browser().w, () => undefined, 0.05);
    assert.equal(got.why, 'long');
  });

  it('goes off without a word when somebody types or leaves, also before it was open', async () => {
    const b = browser(); let ended = 0;
    await new Promise<void>((go) => { const t = tape(b.w, { open: () => setTimeout(() => { t.drop(); go(); }), end: () => { ended++; } }); });
    const c = browser(); tape(c.w, { open: () => { ended++; }, end: () => { ended++; } }).drop();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(ended, 0);
    assert.ok(b.did.includes('off') && !b.did.some((d) => d.includes('bytes')), b.did.join());
    assert.deepEqual(c.did, ['open', 'off'], 'the yes came too late');
  });

  it('says which of the usual things went wrong', async () => {
    const named = (name: string) => Object.assign(new Error(''), { name });
    assert.equal((await run(browser(named('NotAllowedError')).w, () => undefined)).why, 'refused');
    assert.equal((await run(browser(named('NotFoundError')).w, () => undefined)).why, 'no-mic');
    assert.equal((await run(browser('yes', false).w, (t) => t.stop())).why, 'failed');
    assert.deepEqual([records(browser().w), records({ navigator: {} }), records({ ...browser().w, MediaRecorder: undefined })], [true, false, false]);
  });
});

describe('the page', () => {
  const mic = src('components/useMic.tsx'), tapes = src('components/useTape.ts');
  it('says who would hear it, and waits for a yes, before the microphone goes on', () => {
    assert.match(mic, /in a box only that computer opens, and it hears your voice\./);
    assert.match(mic, /\{far\.name\}, a computer \{far\.outside \? 'somebody else runs' : 'we run'\}, can\./);
    assert.match(mic, /const other = \(\) => \(hasAgreed\(\) \? record\(\) : setAt\('far'\)\);/);
    assert.equal((mic + tapes).match(/tape\.start\(\)|\{record\}|record\(\)/g)?.length, 3, 'from the yes, and from the button after one');
    assert.match(tapes, /heard you and wrote this down\./, 'and says so again afterwards');
  });

  it('never asks by itself: the words wait in the field', () => {
    assert.match(tapes, /Read it through, then press Ask\./);
    assert.doesNotMatch(mic + tapes, /\bask\(|requestSubmit|\.submit\(/);
  });

  it('writes it down on the device wherever that can be done', () => {
    assert.ok(mic.indexOf('if (!earOf(window)) return other();') > 0 && mic.indexOf('return way ? other() : setSays(CANT);') > mic.indexOf('await hears(window'));
  });

  it('keeps no recording', () => {
    for (const f of ['lib/hear.ts', 'lib/asklarge.ts', 'components/useMic.tsx', 'components/useTape.ts']) assert.doesNotMatch(src(f), /localStorage|sessionStorage|indexedDB|createObjectURL/, f);
  });
});

describe('a computer that turns recordings away', () => {
  it('is tried with a sound of the site\u2019s own, and offered no more of them until it takes one', async () => {
    const asked: unknown[] = [], n = new NotNow(async (l) => { asked.push(l); }, () => undefined, () => 1_000);
    n.turnedAway('A', 'mimo-v2.6-flash', false, false, true);
    assert.deepEqual(asked, [{ address: 'A', model: 'mimo-v2.6-flash', sound: true }]);
    assert.equal(n.deaf('A', 'mimo-v2.6-flash'), false, 'what somebody sealed decides nothing');
    n.heard({ address: 'A', model: 'mimo-v2.6-flash', sound: true }, { ok: false, byModel: true });
    assert.deepEqual([n.deaf('A', 'mimo-v2.6-flash'), n.blind('A', 'mimo-v2.6-flash'), n.off('A', 'mimo-v2.6-flash')], [true, false, false], 'it still answers what is typed');
    n.heard({ address: 'A', model: 'mimo-v2.6-flash', sound: true }, { ok: true });
    assert.equal(n.deaf('A', 'mimo-v2.6-flash'), false);
  });
});

describe('what the site counts', () => {
  const route = src('app/api/try/route.ts');
  it('has a count of its own for what is said, and none of the five questions goes for it', () => {
    assert.match(route, /const voice = isPicture\(s\) && listens\(s\.model\);/);
    assert.match(route, /cost = pass !== undefined \|\| voice \? 0 :/);
    assert.match(route, /voice && spoken\.length >= ASKS\.said \? /);
    assert.match(route, /if \(voice\) said\.get\(ip\)\?\.pop\(\);\s+else if \(pass === undefined\)/, 'one that brought no words is not counted');
    assert.match(route, /if \(voice && tapes >= TAPES_AT_ONCE\) return json\(503,/);
    assert.match(route, /if \(file\) files -= 1; if \(voice\) tapes -= 1;/);
  });
  it('tells a page who would listen, and nothing when nobody does', () => {
    assert.match(route, /\.\.\.\(hears \? \{ hears \} : \{\}\)/);
    assert.match(src('components/TryBox.tsx'), /const mic = useMic\(own, setOwn, \{ far: status\?\.hears, [^;]*, micMore = useMic\(more, setMore, \{ far: status\?\.hears, /);
  });
});
