// Private AI for a web page, served by `orrery desk`. Two lines put it on any page:
//
//   <script type="module" src="https://desk.example.com/ask.js"></script>
//   <orrery-ask></orrery-ask>
//
// or call it from your own code:
//
//   const { ask } = await import('https://desk.example.com/ask.js');
//   const { answer } = await ask('What is a payment channel?', { on: (e) => e.t === 'text' && show(e.d) });
//
// The question is sealed in the visitor's browser, to the key of the computer that will answer it. The desk gets a box of
// one of three sizes and a payment to make. It holds no key that opens the box, and none that opens the answer. This file is served
// as it was written, so anybody can read what the page does with a question before it is sealed.
//
// A desk for the holders of a token takes <orrery-ask holders>. The visitor's wallet signs one line a day, and each question
// then goes with a pass that says a holder is asking and not which one (pass.js, beside this file).

/** The sizes a question leaves in. Whatever was asked is padded to the smallest one that holds it, so its length says which
 * of the three it was and no more. The longer two are for desks that say they carry them. An answer has at most this many
 * tokens, unless the desk pays for more. */
const BOXES = [4_096, 16_384, 65_536], ANSWER_TOKENS = 400;
/** How long the desk may stay silent in the middle of an answer. */
const SILENT_MS = 75_000;

const HOME = import.meta.url.startsWith('http') ? new URL('.', import.meta.url).href : '';
const utf8 = new TextEncoder();
const hex = (s) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
const b64 = (b) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
/** Text from somebody else's computer, without control characters or the marks that turn its direction. */
const plain = (s) => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '');
const isHex = (v, chars) => typeof v === 'string' && v.length === chars && /^[0-9a-f]+$/.test(v);

const algorithms = () => {
  if (!globalThis.crypto?.subtle) throw new Error('A question can only be sealed on a page opened over https.');
  return crypto.subtle;
};
const canSeal = (e) => (e?.name === 'NotSupportedError' || e instanceof TypeError ? new Error('This browser is too old to seal a question. Update it and ask again.') : e);

/** Whether the node's own key signed the key a question is about to be sealed to. */
async function signedByNode({ key, sig, node }) {
  const s = algorithms(), by = await s.importKey('raw', hex(node), 'Ed25519', false, ['verify']);
  return s.verify('Ed25519', by, hex(sig), join(utf8.encode('orrery/wire/1'), hex(key)));
}

/** The second key of a node, or null when it has none or did not sign the one that was given for it. */
async function secondOf({ key, node, mlkem, mlkemSig }) {
  if (typeof mlkem !== 'string' || !isHex(mlkemSig, 128)) return null;
  try {
    const s = algorithms(), ek = unb64(mlkem), by = await s.importKey('raw', hex(node), 'Ed25519', false, ['verify']);
    return ek.length === 1184 && (await s.verify('Ed25519', by, hex(mlkemSig), join(utf8.encode('orrery/wire-mlkem/1'), hex(key), ek))) ? ek : null;
  } catch {
    return null;
  }
}

// SHA-3 and SHAKE, which browsers do not have, for the half of ML-KEM-768 (FIPS 203) that seals. A box kept today then stays
// shut even if X25519 is broken later, by a quantum computer or otherwise: both keys have to be undone to open it.
const WORD = (1n << 64n) - 1n, turn = (v, n) => ((v << n) | (v >> (64n - n))) & WORD;
function keccak(s) {
  for (let round = 0, bit = 1; round < 24; round++) {
    const c = [0, 1, 2, 3, 4].map((x) => s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20]);
    for (let i = 0; i < 25; i++) s[i] ^= c[(i + 4) % 5] ^ turn(c[(i + 1) % 5], 1n);
    for (let t = 1, x = 1, y = 0, held = s[1]; t < 25; t++) {
      [x, y] = [y, (2 * x + 3 * y) % 5];
      [held, s[x + 5 * y]] = [s[x + 5 * y], turn(held, BigInt(((t * (t + 1)) / 2) % 64))];
    }
    for (let y = 0; y < 25; y += 5) {
      const row = s.slice(y, y + 5);
      for (let x = 0; x < 5; x++) s[y + x] = row[x] ^ (row[(x + 1) % 5] ^ WORD) & row[(x + 2) % 5];
    }
    for (let j = 0; j < 7; j++) {
      bit = ((bit << 1) ^ ((bit >> 7) * 0x171)) & 0xff;
      if (bit & 2) s[0] ^= 1n << BigInt((1 << j) - 1);
    }
  }
}
/** Reads in blocks of `rate` bytes and gives as many bytes as asked for. */
function sponge(rate, end, data, bytes) {
  const s = Array(25).fill(0n), padded = new Uint8Array(Math.ceil((data.length + 1) / rate) * rate), out = new Uint8Array(Math.ceil(bytes / rate) * rate);
  padded.set(data);
  padded[data.length] = end;
  padded[padded.length - 1] |= 0x80;
  const read = new DataView(padded.buffer), write = new DataView(out.buffer);
  for (let at = 0; at < padded.length; at += rate) {
    for (let i = 0; i < rate; i += 8) s[i / 8] ^= read.getBigUint64(at + i, true);
    keccak(s);
  }
  for (let at = 0; at < out.length; at += rate) {
    if (at) keccak(s);
    for (let i = 0; i < rate; i += 8) write.setBigUint64(at + i, s[i / 8], true);
  }
  return out.slice(0, bytes);
}

const Q = 3329, power = (e) => { let r = 1; for (let i = 0; i < e; i++) r = (r * 17) % Q; return r; };
const ZETAS = Array.from({ length: 128 }, (_, i) => power(parseInt(i.toString(2).padStart(7, '0').split('').reverse().join(''), 2)));
const numbers = (raw, bits) => { const out = []; let held = 0, n = 0; for (const b of raw) { held |= b << n; for (n += 8; n >= bits; n -= bits) { out.push(held & ((1 << bits) - 1)); held >>= bits; } } return out; };
const packed = (f, bits) => { const out = []; let held = 0, n = 0; for (const x of f) { held |= (Math.floor(((x << bits) + 1664) / Q) & ((1 << bits) - 1)) << n; for (n += bits; n >= 8; n -= 8) { out.push(held & 255); held >>= 8; } } return Uint8Array.from(out); };
const small = (seed) => numbers(sponge(136, 0x1f, seed, 128), 4).map((x) => (x & 1) + ((x >> 1) & 1) - ((x >> 2) & 1) - (x >> 3));
/** 256 numbers below Q, each as likely as the next. */
function even(seed) {
  for (let more = 672; ; more += 168) {
    const out = numbers(sponge(168, 0x1f, seed, more), 12).filter((x) => x < Q);
    if (out.length >= 256) return out.slice(0, 256);
  }
}
function transformed(f) {
  for (let half = 128, i = 1; half > 1; half /= 2) for (let start = 0; start < 256; start += 2 * half, i++) for (let j = start; j < start + half; j++) {
    const t = (ZETAS[i] * f[j + half]) % Q;
    [f[j], f[j + half]] = [(f[j] + t) % Q, (f[j] - t) % Q];
  }
  return f;
}
/** The products of these pairs added up, taken back out of the transform, with the noise on top. */
function sumBack(pairs, noise) {
  const f = Array(256).fill(0);
  for (const [a, b] of pairs) for (let i = 0; i < 256; i += 2) {
    const z = i % 4 ? -ZETAS[64 + (i >> 2)] : ZETAS[64 + (i >> 2)];
    f[i] = (f[i] + a[i] * b[i] + ((a[i + 1] * b[i + 1]) % Q) * z) % Q;
    f[i + 1] = (f[i + 1] + a[i] * b[i + 1] + a[i + 1] * b[i]) % Q;
  }
  for (let half = 2, i = 127; half < 256; half *= 2) for (let start = 0; start < 256; start += 2 * half, i--) for (let j = start; j < start + half; j++) {
    const t = f[j];
    [f[j], f[j + half]] = [(t + f[j + half]) % Q, (ZETAS[i] * (f[j + half] - t)) % Q];
  }
  return f.map((x, i) => (((3303 * x + noise[i]) % Q) + Q) % Q);
}
/** What to send to an ML-KEM key, and the secret that both sides then share. */
export function encapsulate(ek, chance) {
  const t = [0, 384, 768].map((at) => numbers(ek.subarray(at, at + 384), 12));
  if (ek.length !== 1184 || t.some((f) => f.some((x) => x >= Q))) throw new Error('not a key');
  const both = sponge(72, 0x06, join(chance, sponge(136, 0x06, ek, 32)), 64), noise = [0, 1, 2, 3, 4, 5, 6].map((i) => small(join(both.subarray(32), [i])));
  const y = noise.slice(0, 3).map((f) => transformed([...f])), bits = numbers(chance, 1);
  const u = [0, 1, 2].map((i) => sumBack(y.map((f, j) => [even(join(ek.subarray(1152), [i, j])), f]), noise[3 + i]));
  const v = sumBack(y.map((f, i) => [t[i], f]), noise[6].map((e, i) => e + 1665 * bits[i]));
  return { ct: join(...u.map((f) => packed(f, 10)), packed(v, 4)), key: both.slice(0, 32) };
}

/** Seals a request to a node's key, and to its second one when it has shown one: X25519 and ML-KEM-768, HKDF-SHA256,
 * AES-256-GCM. Gives back the box and what opens the answer. */
async function sealTo(key, text, second = null) {
  const s = algorithms(), to = hex(key), once = await s.generateKey('X25519', false, ['deriveBits']);
  const epk = new Uint8Array(await s.exportKey('raw', once.publicKey));
  const shared = await s.deriveBits({ name: 'X25519', public: await s.importKey('raw', to, 'X25519', false, []) }, once.privateKey, 256);
  const more = second && encapsulate(second, crypto.getRandomValues(new Uint8Array(32)));
  const hkdf = await s.importKey('raw', more ? join(new Uint8Array(shared), more.key) : shared, 'HKDF', false, ['deriveKey']);
  const aes = await s.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: more ? join(epk, to, more.ct, second) : join(epk, to), info: utf8.encode(more ? 'orrery/seal/2' : 'orrery/seal/1') }, hkdf, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return {
    epk: b64(epk),
    ...(more ? { kem: b64(more.ct) } : {}),
    box: b64(join(iv, new Uint8Array(await s.encrypt({ name: 'AES-GCM', iv }, aes, text)))),
    open: async (frame) => { const f = unb64(frame); return new TextDecoder().decode(await s.decrypt({ name: 'AES-GCM', iv: f.subarray(0, 12) }, aes, f.subarray(12))); },
  };
}

/** What the desk says it takes: a size of its own making would tell it how long a question is, so only the three count. */
const longestOf = (v) => ({ question: BOXES.filter((b) => b <= v?.question).at(-1) ?? BOXES[0], answer: Number.isSafeInteger(v?.answer) && v.answer > 0 && v.answer <= 1_000_000 ? v.answer : ANSWER_TOKENS });
/** The most bytes of a question a model with this much room is sure to read whole, with an answer after it: three to a token.
 * A model server that gets more may drop the start of it without a word. */
const roomIn = (context) => (Number.isSafeInteger(context) && context > 0 ? Math.max(0, context - ANSWER_TOKENS) * 3 : Infinity);

/** One desk's wallet asks for everybody who comes: a word made here for this tab tells the node whose prompts are whose, so
 * that it never tells one visitor what another had it read. It goes inside the box and names nobody. */
const APART = crypto.randomUUID().slice(0, 13);

/** The question and as many of the last turns as the largest box holds, or as the model has room for, padded to the
 * smallest size that fits. */
function boxed(model, question, turns, instructions, longest, room = Infinity) {
  const sizes = BOXES.filter((b) => b <= longest.question), most = Math.min(sizes.at(-1), room);
  const request = (t) => utf8.encode(JSON.stringify({
    model, stream: true, max_tokens: longest.answer, apart: APART,
    messages: [...(instructions ? [{ role: 'system', content: instructions }] : []), ...t.flatMap((x) => [{ role: 'user', content: x.q }, { role: 'assistant', content: x.a }]), { role: 'user', content: question }],
  }));
  let kept = turns, text = request(kept);
  while (kept.length && text.length > most) text = request(kept = kept.slice(1));
  if (text.length > most) throw new Error('That question is too long to send from here. Shorten it and ask again.');
  const whole = new Uint8Array(sizes.find((b) => text.length <= b)).fill(0x20);
  whole.set(text);
  return { whole, dropped: turns.length - kept.length };
}

/** The words in one opened frame, and why the answer ended when it says so. */
function wordsOf(frame) {
  const j = JSON.parse(frame), all = (Array.isArray(j) ? j : [j]).flatMap((c) => c.choices ?? []);
  return { d: all.map((x) => (typeof x.delta?.content === 'string' ? x.delta.content : '')).join(''), finish: all.map((x) => x.finish_reason).filter((f) => typeof f === 'string').at(-1) ?? null };
}

/** One JSON object a line, as the desk sends them. Gives up on one that has gone silent. */
async function* events(body, silentMs) {
  const reader = body.getReader(), text = new TextDecoder();
  let rest = '';
  try {
    for (;;) {
      let timer;
      const { done, value } = await Promise.race([reader.read(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('The answer stopped coming.')), silentMs); })]).finally(() => clearTimeout(timer));
      const lines = (rest + (done ? text.decode() : text.decode(value, { stream: true }))).split('\n');
      rest = done ? '' : lines.pop();
      for (const l of lines) if (l.trim()) yield JSON.parse(l);
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

/**
 * Asks one question. `on` hears { t: 'asking', name, model, outside } when it goes out and { t: 'text', d } as the words
 * come in. `instructions` say how to answer (who the site is for, how long, in what tone); they travel in the same box and
 * take room in it. Give the `conversation` of the last answer back to ask a follow-up: it goes to the same computer and no
 * other. `turns`, as [{ q, a }], are what was said before when no computer has heard any of it: they go along in the same
 * box, the oldest left out when it is full. A desk that charges for an answer is paid with x402: hand in a `fetch` that
 * pays, as wrapFetchWithPayment of any x402 client makes it, and it signs one payment in USDC on Solana. The desk sends it
 * once the answer has begun. A desk for the holders of a token takes a `pass` with each question: hand in the PassBook of
 * pass.js that holds them.
 * Gives back { answer, model, node: { name, address }, outside, cost, cut, dropped, conversation }.
 */
export async function ask(question, { desk = HOME, model = null, instructions = '', conversation = null, turns: before = [], on = () => {}, signal, silentMs = SILENT_MS, fetch = globalThis.fetch, pass = null } = {}) {
  const at = new URL('api/try', desk.endsWith('/') ? desk : `${desk}/`).href, turns = conversation?.turns ?? before;
  const post = async (body) => {
    let r;
    try {
      r = await fetch(at, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    } catch (e) {
      // A fetch that pays says itself why it did not: over its limit, or not a wallet for this network.
      throw e?.name === 'AbortError' || (fetch !== globalThis.fetch && !(e instanceof TypeError)) ? e : new Error('The desk that pays for answers cannot be reached. Try again in a minute.');
    }
    if (r.ok) return r;
    const said = (await r.json().catch(() => null))?.error;
    throw Object.assign(new Error(typeof said === 'string' && said ? plain(said).slice(0, 300) : `The desk answered with status ${r.status}.`), { status: r.status });
  };
  /** Sends a box, with a pass beside it as long as there are any. One the desk has had already is let go of. `more`: there
   * is another computer to seal it to, so the desk need not wait long for one that is slow to begin. */
  const carried = async (sealed, more) => {
    for (;;) {
      const mine = pass?.next() ?? null;
      try { return [await post({ sealed, ...(more ? { more } : {}), ...(mine ? { pass: mine } : {}) }), mine]; } catch (e) {
        if (!mine || (e.status !== 409 && !(e.status === 423 && pass.busy))) throw e;
        // 423: a question with this one is being answered right now, so it is kept and another one goes.
        if (e.status === 423) pass.busy(mine); else pass.spent(mine);
      }
    }
  };
  question = String(question).trim();
  if (!question) throw new Error('Ask something first.');
  algorithms();
  // Which size this question takes is asked about before it is sealed: the desk names computers with room for it.
  const sizeOf = (t) => boxed(conversation?.model ?? model ?? 'x'.repeat(24), question, t, instructions, { question: BOXES.at(-1), answer: ANSWER_TOKENS }).whole.length, alone = sizeOf([]), bytes = conversation ? alone : sizeOf(turns);
  const { nodes, longest: says } = await (await post(conversation ? { to: conversation.model, node: conversation.node } : { to: model, ...(bytes > BOXES[0] ? { bytes } : {}) })).json(), longest = longestOf(says);
  if (alone > longest.question) throw new Error('That question is too long to send from here. Shorten it and ask again.');
  const targets = (Array.isArray(nodes) ? nodes : []).slice(0, 5)
    .filter((n) => typeof n?.address === 'string' && typeof n.model === 'string' && isHex(n.key, 64) && isHex(n.sig, 128) && isHex(n.node, 64) && (!conversation || n.address === conversation.node));
  let failed = conversation ? 'The computer that heard the rest is not answering right now. A follow-up goes to no other.' : 'No computer that takes sealed questions is up right now. Try again in a minute.';
  for (const [i, n] of targets.entries()) {
    const name = plain(String(n.name ?? '')).trim().slice(0, 40) || `${n.address.slice(0, 4)}\u2026`;
    // The desk hands over the key. This browser believes the signature on it, not the desk.
    if (!(await signedByNode(n).catch((e) => { throw canSeal(e); }))) { failed = `The key given for ${name} is not signed by that computer, so nothing was sent to it.`; continue; }
    let fits;
    try { fits = boxed(n.model, question, turns, instructions, longest, roomIn(n.context)); } catch (e) { failed = e.message; continue; }
    const { whole, dropped } = fits, sealed = await sealTo(n.key, whole, await secondOf(n)).catch((e) => { throw canSeal(e); });
    on({ t: 'asking', name, model: n.model, outside: n.outside === true });
    const [r, used] = await carried({ to: n.address, model: n.model, epk: sealed.epk, ...(sealed.kem ? { kem: sealed.kem } : {}), box: sealed.box }, !conversation && i < targets.length - 1);
    let answer = '', finish = null, paid = null, broke = '';
    try {
      for await (const e of events(r.body, silentMs)) {
        if (e.t === 'box') {
          // A box that does not open is not from the computer this was sealed to: nothing of it is shown.
          const { d, finish: f } = wordsOf(await sealed.open(e.d));
          finish = f ?? finish;
          const words = plain(d);
          answer += words;
          if (words) on({ t: 'text', d: words });
        } else if (e.t === 'paid') paid = e;
        else if (e.t === 'error') broke = plain(String(e.error ?? '')).slice(0, 200);
      }
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      broke = 'The answer broke off.';
    }
    if (paid && used) pass.spent(used);
    if (paid && answer.trim()) {
      return {
        answer: answer.trim(), model: n.model, node: { name, address: n.address }, outside: n.outside === true,
        cost: typeof paid.cost === 'string' && /^\d+(\.\d+)?$/.test(paid.cost) ? paid.cost : null, cut: finish === 'length', dropped,
        conversation: { node: n.address, model: n.model, turns: [...turns.slice(dropped), { q: question, a: answer.trim() }] },
      };
    }
    failed = broke || (paid ? 'The model spent its whole answer thinking and said nothing. Ask again.' : 'The answer broke off.');
    // Words are on the page already: another computer would start over, so the visitor decides. And one question never uses up
    // a second pass, nor is it paid for twice.
    if (answer || (paid && (used || r.headers.get('payment-response')))) break;
  }
  throw new Error(failed);
}

const gap = (c) => c === undefined || /\s/.test(c), word = (c) => c !== undefined && /[\p{L}\p{N}_*]/u.test(c);
/** One line as runs of text. Models put **bold**, *leaning* and `code` in marks; `open`: more of the line is coming, so a
 * mark that has not closed yet already counts and never flashes by. */
function runs(s, open) {
  const out = [], never = new Set();
  let text = '';
  const push = (t, as) => { if (text) out.push({ text }); text = ''; if (t) out.push({ text: t, as }); };
  for (let i = 0; i < s.length;) {
    const mark = s.startsWith('**', i) ? '**' : s[i] === '*' || s[i] === '`' ? s[i] : '', from = i + mark.length, as = mark === '**' ? 'b' : mark === '*' ? 'em' : 'code';
    if (!mark || (mark !== '`' && gap(s[from])) || (mark === '*' && word(s[i - 1]))) { const n = Math.max(1, mark.length); text += s.slice(i, i + n); i += n; continue; }
    let end = never.has(mark) ? -1 : s.indexOf(mark, from);
    while (mark === '*' && end > 0 && (s[end + 1] === '*' || gap(s[end - 1]) || word(s[end + 1]))) end = s.indexOf(mark, s[end + 1] === '*' ? end + 2 : end + 1);
    if (end < 0) never.add(mark);
    if (end > from && !(mark === '**' && gap(s[end - 1]))) { push(s.slice(from, end), as); i = end + mark.length; }
    else if (open && end < 0) { push(s.slice(from), as); i = s.length; }
    else { text += mark; i = from; }
  }
  if (text) out.push({ text });
  return out;
}

/** An answer as runs of { text, as: 'b' | 'em' | 'code' }, to show it the way it was meant. Only text comes out of here:
 * nothing in an answer can become a link or a tag. `live`: it is still coming. */
export function said(answer, live = false) {
  const lines = answer.split('\n'), out = [];
  lines.forEach((l, n) => {
    const last = n === lines.length - 1, head = /^\s{0,3}#{1,6}\s+(.*?)\s*#*$/.exec(l);
    if (head) out.push({ text: head[1].replaceAll('**', ''), as: 'b' });
    else if (lines.length === 1 || !/^\s*([*_-])(\s*\1){2,}\s*$/.test(l)) out.push(...runs(l.replace(/^\s*>\s?/, '').replace(/^(\s*)[*-]\s+(?=\S)/, '$1\u2022 '), live && last));
    if (!last) out.push({ text: '\n' });
  });
  return out.reduce((all, r) => {
    const p = all.at(-1);
    if (p && !p.as && !r.as) p.text += r.text; else if (r.text) all.push({ ...r });
    return all;
  }, []);
}

// The element takes its typeface, size and colour from the page around it. What can be changed from outside: its words, with
// the attributes placeholder, button, label, about, follow-up and payer (your name, in "paid by this site"); its look, with
// the parts form, field, button, answer and about, and --orrery-accent for the button; how it answers, with instructions;
// and with model, which one does. With holders, it is for the holders of the desk's token.
const LOOK = `
:host { display: block; font: inherit; color: inherit; --line: color-mix(in srgb, currentColor 22%, transparent); --quiet: color-mix(in srgb, currentColor 68%, transparent); }
* { box-sizing: border-box; }
form { display: flex; align-items: flex-end; gap: 8px; padding: 8px 8px 8px 16px; border: 1px solid var(--line); border-radius: 14px; }
form:focus-within { border-color: currentColor; }
label { flex: 1; min-width: 0; display: grid; }
label span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
textarea { display: block; width: 100%; min-height: 40px; max-height: 200px; margin: 0; padding: 8px 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: max(16px, 1em); line-height: 24px; resize: none; field-sizing: content; }
textarea::placeholder { color: var(--quiet); opacity: 1; }
button { font: inherit; color: inherit; cursor: pointer; }
button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
button:disabled { cursor: default; opacity: .5; }
.go { flex: none; height: 40px; padding: 0 16px; border: 0; border-radius: 9px; background: var(--orrery-accent, color-mix(in srgb, currentColor 14%, transparent)); font-weight: 500; }
.go:hover:not(:disabled) { background: var(--orrery-accent, color-mix(in srgb, currentColor 22%, transparent)); }
.about { margin: 8px 0 0; font-size: .8125em; line-height: 1.5; color: var(--quiet); text-wrap: pretty; }
.about button { padding: 0; border: 0; background: none; color: inherit; text-decoration: underline; text-underline-offset: 3px; }
.talk { display: grid; gap: 24px; }
.talk:not(:empty) { margin-bottom: 24px; }
.q { margin: 0 0 8px; font-weight: 600; overflow-wrap: anywhere; }
.a { margin: 0; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.a b { font-weight: 600; }
.a code { font-family: ui-monospace, monospace; font-size: .92em; }
.by { margin: 8px 0 0; font-size: .8125em; line-height: 1.5; color: var(--quiet); }
`;

/** The Solana wallets in this browser that can sign a line of text (the Wallet Standard, both ways round). */
function wallets() {
  const found = new Set(), register = (...all) => { for (const w of all) if (w.features?.['standard:connect'] && w.features['solana:signMessage']) found.add(w); return () => {}; };
  const api = Object.freeze({ register }), heard = (e) => { if (typeof e.detail === 'function') e.detail(api); };
  addEventListener('wallet-standard:register-wallet', heard);
  dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }));
  return found;
}

/** What a desk for holders says and gives, for one element on a page. `tell` shows a line under the field. */
async function holderDoor(desk, tell) {
  const { holdersAt, PassBook, takePasses } = await import(new URL('pass.js', HOME).href), here = wallets();
  let store = null;
  try { store = globalThis.localStorage; } catch { /* a page that may keep nothing holds them itself */ }
  const book = new PassBook(desk, store);
  let said = await holdersAt(desk).catch(() => null);
  const button = (textContent, onclick) => Object.assign(document.createElement('button'), { type: 'button', textContent, onclick });
  const offer = () => {
    const held = book.held(), least = said?.tiers[0], most = said?.tiers.at(-1), of = plain(String(said?.name ?? 'the token'));
    if (held?.passes.length) return tell(`${held.passes.length} of ${held.asks} questions left today. Each goes with a pass that says a holder is asking, and not which one.`);
    if (!said) return tell('This desk cannot say right now who may ask. Try again in a minute.');
    if (held) return tell('That was the last of today\u2019s questions. New ones come at 00:00 UTC.');
    if (said.left === false) return tell('This site has paid for as many answers as it does in a day. Come back after 00:00 UTC.');
    tell(`For holders of ${of}: ${least.asks} questions a day from ${least.bp / 100}% of the supply${most === least ? '' : `, ${most.asks} from ${most.bp / 100}%`}. `, button('Show what you hold', () => void open().catch(() => {})));
  };
  const show = async (w) => {
    tell(`Waiting for ${plain(w.name)}. It signs one line of text, and nothing moves.`);
    const { accounts } = await w.features['standard:connect'].connect(), account = accounts[0];
    if (!account) throw new Error('The wallet gave no account.');
    const kept = await takePasses(desk, { address: account.address, sign: async (message) => (await w.features['solana:signMessage'].signMessage({ account, message }))[0].signature }, said);
    if (!kept.asks) throw new Error(`This wallet holds ${plain(kept.share)} of the supply, and ${said.tiers[0].bp / 100}% is where the questions begin.`);
    book.keep(kept);
    offer();
  };
  /** Gets the passes: from the one wallet there is, or from the one the visitor picks. */
  const open = async () => {
    const all = [...here];
    try {
      // Heard again: the day may have changed while the page was open.
      said = (await holdersAt(desk).catch(() => null)) ?? said;
      if (!said || said.left === false || book.held()) return offer();
      if (!all.length) throw new Error('There is no Solana wallet in this browser. Open this page in the browser of your wallet, or add one here.');
      if (all.length === 1) return await show(all[0]);
      await new Promise((done, no) => tell('Which wallet? ', ...all.slice(0, 6).flatMap((w) => [button(plain(w.name).slice(0, 24), () => void show(w).then(done, no)), ' '])));
    } catch (e) {
      tell(`${plain(e?.message ?? 'The wallet did not sign.')} `, button('Try again', () => void open().catch(() => {})));
      throw e;
    }
  };
  return { book, offer, open, asks: () => !!said };
}

if (globalThis.customElements && !customElements.get('orrery-ask')) {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); if (props.part) e.setAttribute('part', props.part); e.append(...kids); return e; };

  customElements.define('orrery-ask', class extends HTMLElement {
    #busy = false;
    #heard = null;
    #root = this.attachShadow({ mode: 'open' });

    connectedCallback() {
      if (this.#root.childNodes.length) return;
      const css = new CSSStyleSheet();
      css.replaceSync(LOOK);
      this.#root.adoptedStyleSheets = [css];
      const word = (name, or) => this.getAttribute(name) ?? or;
      const talk = el('div', { className: 'talk', part: 'answer' });
      talk.setAttribute('aria-live', 'polite');
      const field = el('textarea', { rows: 1, part: 'field', placeholder: word('placeholder', 'Ask anything') });
      const go = el('button', { type: 'submit', className: 'go', part: 'button', textContent: word('button', 'Ask') });
      const about = el('p', { className: 'about', part: 'about' });
      const form = el('form', { part: 'form' }, el('label', {}, el('span', { textContent: word('label', 'Your question') }), field), go);
      const holders = this.hasAttribute('holders') ? holderDoor(word('desk', HOME), (...said) => about.replaceChildren(...said)) : null;
      const first = () => (holders ? void holders.then((h) => h.offer()) : about.replaceChildren(word('about', 'Sealed in this browser before it is sent. The computer that answers can read it, this site\u2019s server cannot.')));
      const again = el('button', { type: 'button', textContent: 'Start over' });
      again.onclick = () => { this.#heard = null; talk.replaceChildren(); field.placeholder = word('placeholder', 'Ask anything'); first(); field.focus(); };
      first();
      field.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } };
      form.onsubmit = async (e) => {
        e.preventDefault();
        const q = field.value.trim();
        if (!q || this.#busy) return void field.focus();
        this.#busy = go.disabled = true;
        const door = await holders;
        // Without a pass the wallet is asked first, and the question stays where it was typed.
        if (door?.asks() && !door.book.next() && !(await door.open().then(() => door.book.next(), () => null))) return void (this.#busy = go.disabled = false);
        const a = el('p', { className: 'a' }), by = el('p', { className: 'by', textContent: 'Sealing your question' });
        const turn = el('div', {}, el('p', { className: 'q', textContent: q }), a, by);
        let who = '', words = '';
        const show = (live) => a.replaceChildren(...said(words, live).map((r) => (r.as ? el(r.as, { textContent: r.text }) : r.text)));
        talk.ariaBusy = 'true';
        talk.append(turn);
        field.value = '';
        try {
          const r = await ask(q, {
            desk: word('desk', HOME), model: word('model', null), instructions: word('instructions', ''), conversation: this.#heard, pass: door?.book ?? null,
            on: (x) => {
              if (x.t === 'asking') { who = x.name; by.textContent = `Sealed, on its way to ${who}`; return; }
              if (!words) by.textContent = `${who} is answering`;
              words += x.d;
              show(true);
            },
          });
          this.#heard = r.conversation;
          words = r.answer;
          show(false);
          by.textContent = `${r.cut ? 'Cut at the length this site pays for. ' : ''}Answered by ${r.node.name}${r.cost ? ` for $${r.cost}` : ''}, paid by ${word('payer', 'this site')}`;
          field.placeholder = word('follow-up', 'Ask a follow-up');
          if (door) door.offer(); else about.replaceChildren('A follow-up goes to the same computer, sealed the same way. ');
          about.append(' ', again);
          this.dispatchEvent(new CustomEvent('orrery-answer', { bubbles: true, composed: true, detail: { model: r.model, node: r.node, cost: r.cost } }));
        } catch (err) {
          by.textContent = err.message;
          // Nothing came of it: the question goes back where it was typed.
          if (!words && !field.value) field.value = q;
        } finally {
          talk.ariaBusy = 'false';
          this.#busy = go.disabled = false;
        }
      };
      this.#root.append(talk, form, about);
    }
  });
}
