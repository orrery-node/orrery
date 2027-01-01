// A question said out loud where the browser can't write it down: made small, sealed, heard by one computer, and back as words.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { estimateInputTokens, LEAST_SOUND_TOKENS, SOUND_CHARS_PER_TOKEN, SQUEEZED_CHARS_PER_TOKEN } from '../src/pricing.ts';
import { encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type SealedBox } from '../src/seal.ts';
import { heardOf, MOST_SECONDS, RATE, records, requestOf, spoke, tape, wavOf, WRITE_DOWN, writeDown, type Taped } from '../../web/src/lib/hear.ts';
import { Spoken, SPOKEN_CAP, SPOKEN_EACH } from '../../web/src/lib/free.ts';
import { SOUND_OUT } from '../../web/src/lib/newcomers.ts';
import { NotNow } from '../../web/src/lib/notnow.ts';
import { DAY_CAP, OURS_CAP_UNITS } from '../../web/src/lib/passon.ts';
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
    const b = JSON.parse(init.body) as { node?: string; sealed?: { to: string; box: string } & Record<string, string> };
    if (!b.sealed) {
      lists.push(b);
      return Response.json({ nodes: nodes.filter((n) => !b.node || n.address === b.node).map((n) => ({ address: n.address, name: n.name, model: 'mimo-v2.6-flash', outside: n.name !== 'Alder', context: 1_000_000, node: hex(n.key.publicKey.toBytes()), key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), mlkem: Buffer.from(n.wire.mlkem.ek).toString('base64'), mlkemSig: hex(signerOf(n.key)(mlkemMessage(n.wire.publicKey, n.wire.mlkem.ek))) })) });
    }
    boxes.push(b.sealed.box.length);
    const n = nodes.find((x) => x.address === b.sealed!.to)!, opened = openRequest(n.wire, b.sealed as unknown as SealedBox), said = says(n.name);
    if (typeof said === 'object') return Response.json({ error: said.error }, { status: said.status });
    heard.push({ by: n.name, request: JSON.parse(opened.plaintext.toString('utf8')) as ReturnType<typeof requestOf> });
    const box = (d: string) => encrypt(opened.key, padFrame(JSON.stringify({ choices: [{ delta: { content: d } }] }))).toString('base64');
    const lines = said === 'breaks off' ? [{ t: 'box', d: box('My landl') }, { t: 'error', error: `${n.name} broke off.`, went: true }] : [{ t: 'box', d: box(said.slice(0, 4)) }, { t: 'box', d: box(said.slice(4)) }, { t: 'paid' }];
    return new Response(lines.map((e) => `${JSON.stringify(e)}\n`).join(''));
  };
  const to = (name: string) => ({ address: nodes.find((n) => n.name === name)?.address ?? 'gone', model: 'mimo-v2.6-flash', name, outside: name !== 'Alder' });
  return { get, lists, boxes, heard, to };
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
    /** A room with a fan in it, and what else there is to hear. */
    const room = (fan: number, also: (t: number) => number = () => 0, from = 0) => Float32Array.from({ length: 4 * RATE }, (_, i) => (i < from * RATE ? 0 : (Math.random() - 0.5) * 2 * Math.sqrt(3) * fan + also(i / RATE) * Math.sin(i * 0.07) * Math.SQRT2));
    for (const [what, s] of Object.entries({
      'a loud fan': room(0.05), 'the finger on the button at the end': room(0.002, (t) => (t > 3.85 ? 0.3 : 0)), 'a knock': room(0.002, (t) => (t > 1 && t < 1.05 ? 0.3 : 0)),
      'a recorder that begins with nothing, and then a hum': room(0.006, undefined, 1),
    })) assert.equal(spoke(s), false, what);
    for (const [what, s] of Object.entries({
      'somebody quiet beside a fan': room(0.018, (t) => (Math.floor(t * 4) % 2 ? 0.04 : 0)), 'one word': room(0.002, (t) => (t > 1 && t < 1.4 ? 0.05 : 0)), 'after a recorder that begins with nothing': room(0.004, (t) => (t > 2 && t < 3 ? 0.06 : 0), 1),
      'in a browser that leaves nothing at all between the words': Float32Array.from({ length: 4 * RATE }, (_, i) => (Math.floor(i / 4_000) % 2 ? Math.sin(i * 0.07) * 0.2 : 0)),
    })) assert.equal(spoke(s), true, what);
    const s = site(() => 'Thank you for watching.');
    await assert.rejects(writeDown(new Float32Array(3 * RATE), s.to('Alder'), () => undefined, s.get), /Nothing was heard, so nothing was sent\./);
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
    // The least a second takes is 10,667 characters in a WAV of a telephone line and about 1,000 squeezed, and models read up
    // to 30 tokens in it, some of them never less than half a minute.
    assert.ok(10_667 / SOUND_CHARS_PER_TOKEN >= 30 && 1_000 / SQUEEZED_CHARS_PER_TOKEN >= 30 && LEAST_SOUND_TOKENS >= 900);
    const held = (data: string, format?: string) => estimateInputTokens({ messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data, ...(format ? { format } : {}) } }] }] });
    const words = held('', 'wav') - LEAST_SOUND_TOKENS;
    assert.ok(words > 0 && words < 40);
    for (const [chars, format, is] of [[64_000, 'wav', 2_000], [64_000, 'mp3', 8_000], [64_000, undefined, 8_000], [800, 'mp3', 1_000], [800, 'wav', 1_000]] as const) assert.ok(Math.abs(held('A'.repeat(chars), format) - words - is) <= 4, `${chars} ${format}`);
    assert.equal(estimateInputTokens({ messages: [{ role: 'user', content: 'input_audio' }] }), estimateInputTokens({ messages: [{ role: 'user', content: 'input_radio' }] }), 'the word alone is a word');
  });
});

describe('who hears it', () => {
  it('is the computer somebody said yes to and no other, and the words come back in boxes', async () => {
    const s = site(() => 'My landlord wants $340 more.'), seen: string[] = [], had: string[] = [], to = s.to('Birch');
    const got = await writeDown(talking(3), to, (text) => seen.push(text), s.get, undefined, had);
    assert.deepEqual([got, had], [{ text: 'My landlord wants $340 more.', cut: false }, ['Birch']]);
    assert.deepEqual(s.lists, [{ to: 'mimo-v2.6-flash', node: to.address, bytes: PHOTO_BYTES, sound: true }]);
    assert.deepEqual(s.heard.map((h) => h.by), ['Birch'], 'though Alder is first on the list');
    assert.deepEqual(seen, ['', 'My l', 'My landlord wants $340 more.'], 'as they are written');
    const [{ request }] = s.heard, part = request.messages[0]!.content[1] as { type: string; input_audio: { data: string; format: string } };
    assert.deepEqual([part.type, part.input_audio.format, Buffer.from(part.input_audio.data, 'base64').length], ['input_audio', 'wav', 44 + 3 * RATE]);
  });

  it('can\u2019t be told from a longer one by its size, or from a photo', async () => {
    const s = site(() => 'Yes.');
    for (const seconds of [1, 9, 24]) await writeDown(talking(seconds), s.to('Alder'), () => undefined, s.get);
    assert.deepEqual([...new Set(s.boxes)], [charsOf(PHOTO_BYTES)]);
  });

  it('is nobody else when that one breaks off or is gone by then, and whoever had it is named', async () => {
    const s = site((by) => (by === 'Alder' ? 'breaks off' : 'Is he allowed to?')), had: string[] = [];
    await assert.rejects(writeDown(talking(2), s.to('Alder'), () => undefined, s.get, undefined, had), /Alder broke off\./);
    assert.deepEqual([had, s.boxes.length, s.heard.map((h) => h.by)], [['Alder'], 1, ['Alder']], 'Birch would have taken it');
    const none: string[] = [];
    await assert.rejects(writeDown(talking(2), s.to('Cedar'), () => undefined, s.get, undefined, none), /^Error: Cedar can\u2019t listen any more, so nothing was sent\.$/);
    assert.deepEqual([none, s.boxes.length], [[], 1]);
  });

  it('is nobody any more once somebody stops it', async () => {
    const s = site(() => 'Yes.'), stop = new AbortController();
    stop.abort();
    await assert.rejects(writeDown(talking(2), s.to('Alder'), () => undefined, s.get, stop.signal), { name: 'AbortError' });
    assert.deepEqual([s.lists.length, s.boxes.length], [0, 0]);
  });

  it('says so when it heard no words, and when it is asked too often', async () => {
    const quiet = site(() => '\u2014'), often = site(() => ({ status: 429, error: 'That is as often as this site writes down what somebody says.' })), had: string[] = [];
    assert.deepEqual(await writeDown(talking(2), quiet.to('Alder'), () => undefined, quiet.get), { text: '', cut: false });
    await assert.rejects(writeDown(talking(2), often.to('Alder'), () => undefined, often.get, undefined, had), /as often as this site writes down/);
    assert.deepEqual(had, [], 'and then nobody had it');
  });

  it('gives the words back as one line, without the marks some models put around them', () => {
    for (const [said, is] of [['"Is he allowed to?"', 'Is he allowed to?'], ['\u201cS\u00ed.\u201d', 'S\u00ed.'], [' one\n two ', 'one two'], ['-', ''], ['\u2014', ''], ['...', ''], ['He said "no" to me', 'He said "no" to me'], ['"No" and "yes"', '"No" and "yes"']] as const) assert.equal(heardOf(said), is, said);
  });
});

describe('the microphone', () => {
  type Track = { stop(): void };
  /** A browser with a microphone, and what happened to it. */
  const browser = (mic: 'yes' | Error = 'yes', decodes = true) => {
    const did: string[] = [], made: { stop(): void }[] = [];
    class Recorder { state = 'inactive'; mimeType = 'audio/mp4'; ondataavailable: ((e: { data: Blob }) => void) | null = null; onstop: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor() { made.push(this); }
      start() { this.state = 'recording'; did.push('records'); }
      stop() { this.state = 'inactive'; did.push('stops'); this.ondataavailable?.({ data: new Blob(['sound']) }); this.onstop?.(); } }
    class Offline { constructor(_: number, __: number, public rate: number) {} async decodeAudioData(b: ArrayBuffer) { if (!decodes) throw new Error('no'); did.push(`${b.byteLength} bytes at ${this.rate}`); return { getChannelData: () => talking(30) }; } }
    const track: Track = { stop: () => did.push('off') };
    return { did, /** The browser ends it, not the page. */ pull: () => made[0]!.stop(), w: { navigator: { mediaDevices: { getUserMedia: async () => { if (mic !== 'yes') throw mic; did.push('open'); return { getTracks: () => [track] }; } } }, MediaRecorder: Recorder, OfflineAudioContext: Offline } };
  };
  const run = (w: unknown, then: (t: ReturnType<typeof tape>) => void, most?: number) => new Promise<Taped>((end) => { const t = tape(w, { open: () => setTimeout(() => then(t)), end }, most); });

  it('is off before anything else is done with what was said', async () => {
    const b = browser(), got = await run(b.w, (t) => t.stop());
    assert.deepEqual(b.did, ['open', 'records', 'stops', 'off', `5 bytes at ${RATE}`]);
    assert.ok(got.why === 'done' && got.samples.length === MOST_SECONDS * RATE, 'and no longer than it may be');
  });

  it('keeps nothing when somebody takes it back in the browser\u2019s own menu, or pulls it out', async () => {
    const b = browser(), got = await run(b.w, () => b.pull());
    assert.deepEqual([got, b.did], [{ why: 'cut' }, ['open', 'records', 'stops', 'off']], 'nobody pressed stop, so it is not even looked at');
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
    assert.match(mic, /It goes to that computer and to no other of the network, in a box only that one opens, and it hears your voice\./);
    assert.match(mic, /\{who\.name\}, a computer \{who\.outside \? 'somebody else runs' : 'we run'\}, can write down what you say\./);
    assert.match(mic, /\{who\.outside \? '' : ' So does the host that runs the model for us, one that is listed as storing nothing\.'\}/, 'ours is not the only one that hears it');
    assert.match(mic, /if \(by && tape\.agreed\(by\)\) return record\(by\);\s+if \(!by\) \{[^]*?\n    \}\n    \/\/[^\n]+\n    setWho\(by\);\s+setAt\('far'\);/, 'and one that had to be looked for is asked about, whoever it is');
    assert.equal(mic.match(/tape\.start\(|\brecord\(/g)?.length, 3, 'after a yes from before, from the yes itself, and from nowhere else');
    assert.match(mic, /if \(at !== 'idle' \|\| tape\.at !== 'idle'\) line\.current\?\.scrollIntoView\(\{ block: 'nearest' \}\)/, 'where a phone would have it below the screen');
    assert.match(mic, /Listening\. What you say goes to \{tape\.to\}\./, 'and it says so for as long as it is on');
    assert.match(tapes, /\$\{by\.name\} heard you and wrote \$\{cut \? 'the beginning of it' : 'this'\} down\./, 'and says so again afterwards');
  });

  it('holds a yes for the computer it was said to, and asks again when another one would listen', () => {
    assert.match(tapes, /const start = \(by: Listener\) => \{[^\n]*\n[^\n]*\n    agreed = by\.address;/);
    assert.match(tapes, /agreed: \(l: Listener\) => agreed === l\.address,/);
    assert.match(tapes, /await writeDown\(got\.samples, by, /);
    assert.match(mic, /const giveUp = \(\) => \{ known = null; gaveUp = true; tape\.forget\(\); \};/, 'also when it was the browser that listened until now');
    assert.match(mic, /\{way && <button [^\n]*onClick=\{\(\) => \{ button\.current\?\.focus\(\); tape\.forget\(\); void other\(\); \}\}>Another way</, 'also when the last one could not do it');
  });

  it('keeps the button when a computer could not do it, and finds out who can at the next press', () => {
    assert.match(tapes, /if \(!line && why !== QUIET\) setNow\(null\);\n          over\(/, 'the one that failed is not offered again as if nothing had been, and a quiet room or a lost connection is not its doing');
    assert.match(tapes, /if \(far\) ever\.current = true;/);
    assert.match(mic, /if \(!by\) \{\s+setAt\('finding'\);[^]*?by = await tape\.look\(\)[^]*?if \(left\(was\)\) return;\s+if \(!by\) return setSays\(lost \? NO_LINE : NOBODY\);/);
    assert.match(mic, /at === 'finding' \? <p>Looking for a computer that can listen\.<\/p>/);
    assert.equal(tapes.match(/fetch\('\/api\/try\?still=1', \{ signal: AbortSignal\.timeout\(8_000\) \}\)/g)?.length, 1, 'and nothing is asked before that press');
  });

  it('goes back to the browser itself for whoever would rather have that', () => {
    assert.match(mic, /\{can && gaveUp && <button [^\n]*gaveUp = false; known = null; [^\n]*void device\(\); \}\}>Try my browser again<\/button>\}/);
  });

  it('shows the way to stop for as long as the microphone is on, whoever can listen by then', () => {
    assert.match(mic, /way = \(tape\.can && tape\.ever\) \|\| tape\.at !== 'idle';/);
    assert.match(mic, /if \(tape\.at === 'writing'\) return tape\.never\(\);/, 'and also while it is being written down');
    assert.match(tapes, /on\.current = \{ stop: \(\) => \{ writing\(\); t\.stop\(\); \}/, 'it says that it is off at the press, and not once the recording has been read');
    assert.match(tapes, /if \(performance\.now\(\) - off\.current < TAP_MS\) return;/, 'a second tap does not throw it away');
    assert.match(tapes, /const drop = \(\) => \{ if \(!through\.current\) on\.current\?\.drop\(\); \};/, 'nor does looking at another tab right after it');
  });

  it('says that somebody may have heard it, when nothing came of it', () => {
    assert.match(tapes, /const heard = had\.length \? ` \$\{by\.name\} may have heard you\.` : '', pressed = /);
    assert.match(tapes, /over\(heard \? `That was stopped\.\$\{heard\}` : pressed \? STOPPED : null\)/);
  });

  it('never asks by itself: the words wait in the field', () => {
    assert.match(tapes, /Read it through, then press Ask\./);
    assert.doesNotMatch(mic + tapes, /\bask\(|requestSubmit|\.submit\(/);
  });

  it('writes it down on the device wherever that can be done', () => {
    assert.match(mic, /return earOf\(window\) && !\(gaveUp && way\) \? device\(\) : other\(\);/);
    assert.ok(mic.indexOf('return !way ? setSays(CANT) : late ? undefined : other();') > mic.indexOf('await hears(window'));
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
    assert.match(route, /cost = pass !== undefined \|\| voice \|\| drawn \? 0 :/);
    assert.match(route, /: voice \? allowSaid\(ip\) : drawn \? allowDrawn\(ip\) : !cost \? null : allow\(ip, cost\);/);
    assert.match(route, /if \(mine\.length >= ASKS\.said\) return /);
    assert.match(route, /if \(voice\) unsaid\(ip\);\s+else if \(drawn\) pictures\.back\(ip\);\s+else if \(pass === undefined\)/, 'one that brought no words is not counted');
    assert.match(route, /if \(voice && tapes\.length >= TAPES_AT_ONCE\) return json\(503,/);
    assert.match(route, /if \(voice && tapes\.filter\(\(x\) => x === who\.visitor\)\.length >= 2\) return json\(503,/);
    assert.match(route, /if \(file\) files -= 1; if \(voice\) tapes\.splice\(tapes\.indexOf\(ip\), 1\);/);
  });
  it('holds what goes wrong with recordings against recordings, and nobody is kept from typing for it', () => {
    assert.match(route, /held = voice \? `\$\{ip\} said` : drawn \? `\$\{ip\} drew` : ip,/);
    for (const x of [/misses\.get\(held\)/, /past\.get\(held\)/, /misses\.set\(held, /, /past\.set\(held, /]) assert.match(route, x);
    assert.doesNotMatch(route, /(misses|past)\.(get|set)\(ip\b/);
    assert.match(route, /if \(voice && \(box \|\| pass !== undefined\)\) return json\(400,/, 'a website\u2019s box and a pass have nothing to do with one');
  });
  it('counts one that cost as much as ten as ten, and says what is left to do in words about recordings', () => {
    assert.match(route, /if \(how === 'long'\) \{ said\.set\(ip, Array\.from\(\{ length: ASKS\.said \}, \(\) => Date\.now\(\)\)\); how = 'answered'; \}/);
    assert.match(route, /voice \? 'This address asked for more than the page does\. You can still type\.' :/);
    assert.match(route, /voice \? 'Too many recordings from one address went unanswered\. Try again in ten minutes, or type it\.' :/);
  });
  it('gives them a part of the day\u2019s money and no more, since nobody can see what is in the box', () => {
    let units = 0n;
    const noon = Date.UTC(2026, 11, 30, 12), spoken = new Spoken(() => noon), purse = spoken.purse({ spent: () => units, cap: DAY_CAP, over: 'the day is spent', paid: (n) => { units += n; } });
    assert.ok(SPOKEN_CAP * 5n <= DAY_CAP && SPOKEN_CAP >= OURS_CAP_UNITS * 4n);
    while (purse.spent() + OURS_CAP_UNITS <= purse.cap) purse.paid(OURS_CAP_UNITS);
    assert.deepEqual([units, spoken.spent()], [SPOKEN_CAP, SPOKEN_CAP]);
    assert.match(purse.over, /^This site has paid for as much writing down as it does in a day\..+You can still type\.$/);
    assert.match(route, /: voice \? spoken\.purse\(everybody, ip\) : page\(req\) \? everybody/);
    assert.match(route, /const hears = spoken\.spent\(\) \+ OURS_CAP_UNITS > SPOKEN_CAP \? null : whoListens\(/, 'and then the page offers nobody');
  });
  it('gives one address a fifth of that at most, and all of them a new day', () => {
    let at = Date.UTC(2026, 11, 30, 23, 59);
    const spoken = new Spoken(() => at), all = { spent: () => 0n, cap: DAY_CAP, over: '', paid: () => undefined };
    spoken.purse(all, 'one').paid(15_000n);
    spoken.purse(all, 'one').paid(6_000n);
    spoken.purse(all, 'two').paid(1_000n);
    assert.deepEqual([spoken.of('one') >= SPOKEN_EACH, spoken.of('two'), spoken.of('three'), spoken.spent()], [true, 1_000n, 0n, 22_000n]);
    at += 120_000;
    assert.deepEqual([spoken.of('one'), spoken.spent()], [0n, 0n]);
    assert.match(route, /if \(spoken\.of\(ip\) >= SPOKEN_EACH\) return 'This address has had its part of today\\u2019s writing down\./);
    // Two boxes at once of the dearest kind, begun just before that, and most of the day's money is still there for others.
    assert.ok(SPOKEN_EACH + OURS_CAP_UNITS * 2n < SPOKEN_CAP * 7n / 10n);
  });
  it('waits half a minute for it at most, and its words fit what is asked for', () => {
    assert.equal(requestOf('m', 'x').max_tokens, SOUND_OUT);
    assert.match(route, /\.\.\.\(more === true \|\| voice \? \{ mostMs: IN_LINE_MS \} : \{\}\)/, 'and it stands in no line for long');
  });
  it('tells a page who would listen, and nothing when nobody does', () => {
    assert.match(route, /\.\.\.\(hears \? \{ hears \} : \{\}\)/);
    assert.match(src('components/TryBox.tsx'), /const mic = useMic\(own, setOwn, \{ far: status\?\.hears, [^;]*, micMore = useMic\(more, setMore, \{ far: status\?\.hears, /);
  });
});
