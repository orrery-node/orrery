// Passes for a desk that answers the holders of a token, served by `orrery desk --holders <token>` beside ask.js.
//
// A wallet shows once a day what it holds. This browser then makes a random number for each question, blinds it, and has
// the desk sign it without seeing it. It takes the blinding off here, so the pass that goes with a question says that a
// holder is asking, and not which one. The desk proves that one key signed them all, the same key it names to everybody:
// a desk that signed one visitor's passes with another key, to know them again, is found out before a pass is used.
//
// This is RFC 9497 (VOPRF, ristretto255 with SHA-512) over RFC 9496, without a library, so anybody can read what is done.
// The browser's half comes first and the desk's half after it.
const P = 2n ** 255n - 19n, L = 2n ** 252n + 27742317777372353535851937790883648493n;
const mod = (a, m = P) => { const r = a % m; return r < 0n ? r + m : r; };
const pow = (b, e) => { let r = 1n; for (b = mod(b); e > 0n; e >>= 1n, b = (b * b) % P) if (e & 1n) r = (r * b) % P; return r; };
const inverse = (a, m) => { let [x, y, u, v] = [mod(a, m), m, 1n, 0n]; while (x > 1n) { const q = y / x; [x, y, u, v] = [y - q * x, x, v - q * u, u]; } return mod(u, m); };
const D = mod(-121665n * inverse(121666n, P)), I = pow(2n, (P - 1n) / 4n);
const odd = (a) => (a & 1n) === 1n, abs = (a) => (odd(a) ? P - a : a);

/** The square root of u/v, or of i·u/v when that has none, and which of the two it is. */
function root(u, v) {
  const v3 = mod(v * v * v), r = mod(mod(u * v3) * pow(u * v3 * v3 * v, (P - 5n) / 8n)), seen = mod(v * r * r);
  const right = seen === mod(u), turned = seen === mod(-u), other = seen === mod(-u * I);
  return [right || turned, abs(turned || other ? mod(r * I) : r)];
}
// The standard names the odd one of the first two roots.
const AD1 = P - root(-D - 1n, 1n)[1], INV_AD = root(1n, -1n - D)[1], ONE_D2 = mod(1n - D * D), D1_2 = mod((D - 1n) * (D - 1n));

const ZERO = [0n, 1n, 1n, 0n];
const add = ([x1, y1, z1, t1], [x2, y2, z2, t2]) => {
  const a = mod((y1 - x1) * (y2 - x2)), b = mod((y1 + x1) * (y2 + x2)), c = mod(2n * D * t1 * t2), d = mod(2n * z1 * z2), e = b - a, f = d - c, g = d + c, h = b + a;
  return [mod(e * f), mod(g * h), mod(f * g), mod(e * h)];
};
/** The sum of n·p over all pairs, four bits of every n at a time. */
function sum(pairs) {
  const rows = pairs.map(([p, n]) => { const few = [ZERO]; for (let i = 1; i < 16; i++) few.push(add(few[i - 1], p)); return [few, mod(n, L)]; });
  let out = ZERO;
  for (let at = 252n; at >= 0n; at -= 4n) {
    if (out !== ZERO) for (let i = 0; i < 4; i++) out = add(out, out);
    for (const [few, n] of rows) { const k = Number((n >> at) & 15n); if (k) out = add(out, few[k]); }
  }
  return out;
}

const number = (b) => { let n = 0n; for (let i = b.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(b[i]); return n; };
const bytes = (n) => { const b = new Uint8Array(32); for (let i = 0; i < 32; i++, n >>= 8n) b[i] = Number(n & 255n); return b; };

function encode([x, y, z, t]) {
  const u1 = mod((z + y) * (z - y)), u2 = mod(x * y), inv = root(1n, mod(u1 * u2 * u2))[1], d1 = mod(inv * u1), d2 = mod(inv * u2), zi = mod(d1 * d2 * t);
  const turn = odd(mod(t * zi)), [a, b, d] = turn ? [mod(y * I), mod(x * I), mod(d1 * INV_AD)] : [x, y, d2];
  return bytes(abs(mod(d * (z - (odd(mod(a * zi)) ? mod(-b) : b)))));
}
function decode(b) {
  const s = b.length === 32 ? number(b) : P, ss = mod(s * s), u1 = mod(1n - ss), u2 = mod(1n + ss), u22 = mod(u2 * u2), v = mod(-D * u1 * u1 - u22);
  const [square, inv] = root(1n, mod(v * u22)), dx = mod(inv * u2), x = abs(mod(2n * s * dx)), y = mod(u1 * inv * dx * v), t = mod(x * y);
  if (s >= P || odd(s) || !square || odd(t) || y === 0n || s === 0n) throw new Error('that is not a point');
  return [x, y, 1n, t];
}
/** Half of a hash as a point (Elligator). */
function lift(b) {
  const t = mod(number(b) & (2n ** 255n - 1n)), r = mod(I * t * t), u = mod((r + 1n) * ONE_D2), v = mod((-1n - r * D) * (r + D)), [square, q] = root(u, v);
  const s = square ? q : mod(-abs(mod(q * t))), c = square ? -1n : r, n = mod(c * (r - 1n) * D1_2 - v), w0 = mod(2n * s * v), w1 = mod(n * AD1), w2 = mod(1n - s * s), w3 = mod(1n + s * s);
  return [mod(w0 * w3), mod(w2 * w1), mod(w1 * w3), mod(w0 * w2)];
}

const utf8 = (s) => new TextEncoder().encode(s);
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const u16 = (n) => Uint8Array.of(n >> 8, n & 255);
const framed = (...parts) => join(...parts.flatMap((p) => [u16(p.length), p]));
const sha512 = async (...parts) => new Uint8Array(await crypto.subtle.digest('SHA-512', join(...parts)));
const CONTEXT = join(utf8('OPRFV1-'), Uint8Array.of(1), utf8('-ristretto255-SHA512')), dst = (label) => join(utf8(label), CONTEXT);
/** expand_message_xmd of RFC 9380, for the 64 bytes that are always wanted here. */
async function spread(label, ...message) {
  const tag = dst(label), end = join(tag, Uint8Array.of(tag.length));
  return sha512(await sha512(new Uint8Array(128), ...message, Uint8Array.of(0, 64, 0), end), Uint8Array.of(1), end);
}
const toPoint = async (input) => { const h = await spread('HashToGroup-', input); return add(lift(h.subarray(0, 32)), lift(h.subarray(32))); };
const toScalar = async (...message) => mod(number(await spread('HashToScalar-', ...message)), L);
const random = () => mod(number(crypto.getRandomValues(new Uint8Array(64))), L - 1n) + 1n;
const BASE = [15112221349535400772501151409588531511454012693041857206046113283949847762202n, mod(4n * inverse(5n, P)), 1n, 0n];
BASE[3] = mod(BASE[0] * BASE[1]);

/** What a visitor makes before anything is sent. `input` is the pass to be, and it does not leave yet. */
export async function blind(input = crypto.getRandomValues(new Uint8Array(32)), by = random()) {
  return { input, by, element: encode(sum([[await toPoint(input), by]])) };
}

/** The two sums that stand for a whole list of blinded and signed numbers. */
async function whole(publicKey, given, elements) {
  const seed = await sha512(framed(publicKey, dst('Seed-'))), mine = [], theirs = [];
  for (const [i, g] of given.entries()) {
    const d = await toScalar(framed(seed), u16(i), framed(g, elements[i]), utf8('Composite'));
    mine.push([decode(g), d]);
    theirs.push([decode(elements[i]), d]);
  }
  return [sum(mine), sum(theirs)];
}
const challenge = (publicKey, ...points) => toScalar(framed(publicKey, ...points.map(encode)), utf8('Challenge'));

/** Whether the key named signed every one of these. */
export async function signedByKey(publicKey, given, { elements, proof }) {
  try {
    if (!given.length || given.length !== elements.length || proof.length !== 64) return false;
    const c = number(proof.subarray(0, 32)), e = number(proof.subarray(32));
    if (c >= L || e >= L) return false;
    const [m, z] = await whole(publicKey, given, elements);
    return (await challenge(publicKey, m, z, sum([[BASE, e], [decode(publicKey), c]]), sum([[m, e], [z, c]]))) === c;
  } catch {
    return false;
  }
}

/** Takes the blinding off. Refuses the whole list when it was not signed by the key named for everybody. */
export async function unblind(publicKey, mine, signed) {
  if (!(await signedByKey(publicKey, mine.map((b) => b.element), signed))) throw new Error('These passes were not signed with the key this desk names for today, so they were thrown away.');
  const out = [];
  for (const [i, b] of mine.entries()) out.push({ input: b.input, output: await sha512(framed(b.input, encode(sum([[decode(signed.elements[i]), inverse(b.by, L)]]))), utf8('Finalize')) });
  return out;
}

/** n·p for a number that has to stay here. It goes in as two random halves, so the time it takes says nothing about it. */
const hidden = (p, n) => { const half = random(); return sum([[p, half], [p, n - half]]); };

/** The key for one day, from a secret that stays on the desk. Another day is another key, so a pass ends with its day and
 * nothing has to remember yesterday's. */
export async function dayKey(secret, day) {
  const mac = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const seed = new Uint8Array(await crypto.subtle.sign('HMAC', mac, utf8('orrery/pass/1'))).slice(0, 32), info = utf8(day);
  for (let n = 0; n < 256; n++) {
    const own = mod(number(await spread('DeriveKeyPair', seed, u16(info.length), info, Uint8Array.of(n))), L);
    if (own) return { secret: own, publicKey: encode(hidden(BASE, own)) };
  }
  throw new Error('no key came from that secret');
}

/** Signs blinded numbers without seeing what is in them, and proves that one key signed them all. */
export async function sign(key, given, r = random()) {
  const elements = given.map((g) => encode(hidden(decode(g), key.secret))), [m, z] = await whole(key.publicKey, given, elements);
  const c = await challenge(key.publicKey, m, z, hidden(BASE, r), hidden(m, r));
  return { elements, proof: join(bytes(c), bytes(mod(r - c * key.secret, L))) };
}

/** Whether this key signed this pass. The desk works it out from the pass alone. */
export async function good(key, { input, output }) {
  if (input.length !== 32 || output.length !== 64) return false;
  const want = await sha512(framed(input, encode(hidden(await toPoint(input), key.secret))), utf8('Finalize'));
  return want.reduce((off, x, i) => off | (x ^ output[i]), 0) === 0;
}

const b64 = (b) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));
const unb64 = (s) => Uint8Array.from(atob(String(s)), (c) => c.charCodeAt(0));
const today = (atMs) => new Date(atMs).toISOString().slice(0, 10);
/** Where a desk is: its address with or without a path, as ask() takes it. */
const placeOf = (desk) => new URL(String(desk).endsWith('/') ? desk : `${desk}/`);

/** What the desk at this address says about holders: { open, token, name, tiers, day, key, left }, or null when it has no
 * questions for them. */
export async function holdersAt(desk, get = globalThis.fetch) {
  const r = await get(new URL('api/pass', placeOf(desk)).href), said = r.ok ? await r.json().catch(() => null) : null;
  return said?.open === true && typeof said.key === 'string' && Array.isArray(said.tiers) ? said : null;
}

/** Today's passes for one wallet. `sign` has it sign one line of text, which moves nothing: the name of the desk and the
 * time. `named` is what the desk said before it knew of any wallet; passes signed with another key than the one named
 * there are thrown away. Gives back { day, asks, passes }, or { asks: 0, share } for a wallet that holds too little. */
export async function takePasses(desk, { address, sign: signs }, named, { get = globalThis.fetch, atMs = Date.now() } = {}) {
  const app = new URL(desk).hostname, signature = b64(await signs(utf8(`orrery-holder-check|${app}|${atMs}`))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const said = async (list) => {
    const r = await get(new URL('api/pass', placeOf(desk)).href, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ proof: { wallet: address, app, at: atMs, signature }, ...(list ? { list } : {}) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof j.error === 'string' ? j.error.slice(0, 300) : `The desk answered with status ${r.status}.`);
    return j;
  };
  const first = await said(), asks = Number(first.asks);
  if (!asks) return { asks: 0, share: String(first.share) };
  if (first.had) throw new Error('This wallet has had its questions for today. They are where they were asked for, and new ones come at 00:00 UTC.');
  const mine = await Promise.all(Array.from({ length: Math.min(asks, 1_000) }, () => blind()));
  const got = await said(mine.map((b) => b64(b.element)));
  if (got.day !== named.day) throw new Error('A new day has just begun. Sign once more for its questions.');
  const passes = await unblind(unb64(named.key), mine, { elements: got.elements.map(unb64), proof: unb64(got.proof) });
  return { day: named.day, asks, passes: passes.map((p) => ({ i: b64(p.input), o: b64(p.output) })) };
}

/** The passes kept here for one desk until its day ends. `store` is localStorage or anything like it; without one that
 * works, they last as long as this page. */
export class PassBook {
  #here = null;
  #name;
  #store;
  #now;
  constructor(desk, store = null, now = Date.now) { const at = placeOf(desk); this.#name = `orrery.passes/1 ${at.host}${at.pathname.replace(/\/$/, '')}`; this.#store = store; this.#now = now; }

  held() {
    let k = null;
    try { k = JSON.parse(this.#store?.getItem(this.#name) ?? 'null'); } catch { /* the page has them */ }
    k ??= this.#here;
    return k && k.day === today(this.#now()) && Array.isArray(k.passes) ? k : null;
  }
  keep(k) {
    this.#here = k;
    try { this.#store?.setItem(this.#name, JSON.stringify(k)); } catch { /* the page has them */ }
  }
  /** The next pass, which stays in the book until `spent` says an answer came for it, or that the desk had it before. */
  next() { return this.held()?.passes[0] ?? null; }
  spent(p) {
    const k = this.held();
    if (k) this.keep({ ...k, passes: k.passes.filter((x) => x.i !== p.i) });
  }
}
