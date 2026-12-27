// The words in a PDF or a Word file, read on the computer of whoever asks, so a contract can be asked about the way it
// came. It gives what selecting all of the text and copying it would. Loaded only when there is such a file, and it sends
// nothing anywhere. Each function throws the end of a sentence that starts with the file's name.
// The site's page and the orrery command read files alike: web/src/lib/papers.ts and node/src/papers.ts are one text.

/** A stream that unpacks to more than this is no contract, and neither is this much text. */
const MOST_BYTES = 24_000_000, MOST_TEXT = 1_100_000;

async function unpack(b: Uint8Array, how: 'deflate' | 'deflate-raw'): Promise<Uint8Array> {
  const d = new DecompressionStream(how), w = d.writable.getWriter(), r = d.readable.getReader(), parts: Uint8Array[] = [];
  w.write(b as Uint8Array<ArrayBuffer>).catch(() => undefined);
  w.close().catch(() => undefined);
  let n = 0;
  // A stream with a byte too many or too few still gives what came out before that.
  try {
    for (let p = await r.read(); !p.done && n < MOST_BYTES; p = await r.read()) { parts.push(p.value); n += p.value.length; }
  } catch { /* keep the parts */ }
  r.cancel().catch(() => undefined);
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Every byte as the character of the same number. TextDecoder's latin1 is windows-1252 and would change some. */
function raw(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 32_768) s += String.fromCharCode(...b.subarray(i, i + 32_768));
  return s;
}

// ---- PDF

/** A string in the file, by its bytes. */
class Str { constructor(readonly s: string) {} }
class Ref { constructor(readonly n: number) {} }
class Op { constructor(readonly op: string) {} }
type Dict = Map<string, Value>;
class Stream { constructor(readonly dict: Dict, readonly at: number) {} }
/** Names keep their slash, so they are told from everything else. */
type Value = null | boolean | number | string | Str | Ref | Op | Stream | Value[] | Dict;

const ESCAPED: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
const fromHex = (h: string): string => (h.length % 2 ? `${h}0` : h).replace(/../g, (x) => String.fromCharCode(parseInt(x, 16)));

class Reader {
  constructor(readonly s: string, public at = 0) {}

  private take(re: RegExp): RegExpExecArray | null {
    re.lastIndex = this.at;
    const m = re.exec(this.s);
    if (m) this.at = re.lastIndex;
    return m;
  }

  gap(): void { this.take(/(?:[\0\t\n\f\r ]+|%[^\r\n]*)*/y); }

  /** The next value, or undefined at the end. */
  next(): Value | undefined {
    this.gap();
    const c = this.s[this.at];
    if (c === undefined) return undefined;
    if (c === '/') return this.take(/\/[^\0\t\n\f\r ()<>[\]{}/%]*/y)![0].replace(/#([0-9a-f]{2})/gi, (_, h: string) => fromHex(h));
    if (c === '(') return this.words();
    if (this.s.startsWith('<<', this.at)) {
      this.at += 2;
      const items = this.until('>>'), d: Dict = new Map();
      for (let i = 0; i + 1 < items.length; i += 2) if (typeof items[i] === 'string') d.set(items[i] as string, items[i + 1]);
      return d;
    }
    if (c === '<') return new Str(fromHex(this.take(/<([^>]*)>?/y)![1].replace(/[^0-9a-f]/gi, '')));
    if (c === '[') { this.at++; return this.until(']'); }
    const ref = this.take(/(\d+)[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R(?![^\0\t\n\f\r ()<>[\]{}/%])/y);
    if (ref) return new Ref(Number(ref[1]));
    const n = this.take(/[+-]*(?:\d+\.?\d*|\.\d+)/y);
    if (n) return Number(n[0].replace(/^[+-]*(?=[+-])/, '')) || 0;
    const word = this.take(/>>|[^\0\t\n\f\r ()<>[\]{}/%]+/y)?.[0] ?? this.s[this.at++];
    return word === 'true' ? true : word === 'false' ? false : word === 'null' ? null : new Op(word);
  }

  private until(end: string): Value[] {
    const out: Value[] = [];
    for (let v = this.next(); v !== undefined && !(v instanceof Op && v.op === end); v = this.next()) {
      // The list was never closed: what follows is not in it.
      if (v instanceof Op && /^(endobj|stream|obj)$/.test(v.op)) break;
      out.push(v);
    }
    return out;
  }

  private words(): Str {
    let out = '', deep = 1;
    for (this.at++; this.at < this.s.length; this.at++) {
      const c = this.s[this.at];
      if (c === '\\') {
        const octal = /^[0-7]{1,3}/.exec(this.s.slice(this.at + 1, this.at + 4))?.[0], e = this.s[this.at + 1];
        if (octal) { out += String.fromCharCode(parseInt(octal, 8) & 255); this.at += octal.length; continue; }
        this.at++;
        if (e === '\r' && this.s[this.at + 1] === '\n') this.at++;
        else if (e !== '\r' && e !== '\n') out += ESCAPED[e] ?? e ?? '';
        continue;
      }
      if (c === '(') deep++;
      if (c === ')' && !--deep) { this.at++; break; }
      out += c;
    }
    return new Str(out);
  }
}

type Font = { wide: boolean; text(code: number): string; width(code: number): number };
type Matrix = [number, number, number, number, number, number];
const by = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const matrixOf = (v: Value[]): Matrix | null => (v.length === 6 && v.every((x) => typeof x === 'number') ? (v as Matrix) : null);

/** The letters whose name is not themselves, as fonts from TeX and older programs list them. */
const NAMED: Record<string, string> = Object.fromEntries((
  'space: |exclam:!|quotedbl:"|numbersign:#|dollar:$|percent:%|ampersand:&|quotesingle:\'|quoteright:\u2019|quoteleft:\u2018|parenleft:(|parenright:)|asterisk:*|plus:+|comma:,|hyphen:-|minus:\u2212|period:.|slash:/|zero:0|one:1|two:2|three:3|four:4|five:5|six:6|seven:7|eight:8|nine:9|'
  + 'colon::|semicolon:;|less:<|equal:=|greater:>|question:?|at:@|bracketleft:[|backslash:\\|bracketright:]|asciicircum:^|underscore:_|grave:`|braceleft:{|bar:\u007c|braceright:}|asciitilde:~|bullet:\u2022|endash:\u2013|emdash:\u2014|quotedblleft:\u201c|quotedblright:\u201d|quotesinglbase:\u201a|quotedblbase:\u201e|'
  + 'ellipsis:\u2026|fi:fi|fl:fl|ff:ff|ffi:ffi|ffl:ffl|section:\u00a7|paragraph:\u00b6|copyright:\u00a9|registered:\u00ae|trademark:\u2122|degree:\u00b0|sterling:\u00a3|yen:\u00a5|cent:\u00a2|Euro:\u20ac|germandbls:\u00df|ae:\u00e6|AE:\u00c6|oe:\u0153|OE:\u0152|oslash:\u00f8|Oslash:\u00d8|dotlessi:\u0131|lslash:\u0142|Lslash:\u0141|'
  + 'periodcentered:\u00b7|multiply:\u00d7|divide:\u00f7|onehalf:\u00bd|onequarter:\u00bc|threequarters:\u00be|guillemotleft:\u00ab|guillemotright:\u00bb|exclamdown:\u00a1|questiondown:\u00bf|nbspace: |checkmark:\u2713'
).split('|').map((p) => [p.slice(0, p.indexOf(':', 1)), p.slice(p.indexOf(':', 1) + 1)]));
const ACCENTS: Record<string, string> = { grave: '\u0300', acute: '\u0301', circumflex: '\u0302', tilde: '\u0303', dieresis: '\u0308', ring: '\u030a', cedilla: '\u0327', caron: '\u030c', macron: '\u0304', ogonek: '\u0328' };
const LOST = '\ufffd';
function named(name: string): string {
  const n = name.split('.')[0], uni = /^(?:uni|u)([0-9A-F]{4,6})$/.exec(n), accent = /^([A-Za-z])([a-z]+)$/.exec(n);
  return n.length === 1 ? n : NAMED[n] ?? (uni ? String.fromCodePoint(Math.min(parseInt(uni[1], 16), 0x10ffff)) : accent && ACCENTS[accent[2]] ? (accent[1] + ACCENTS[accent[2]]).normalize('NFC') : LOST);
}
/** Where the encoding a font has when it names none differs from ASCII. */
const STANDARD: Record<number, string> = { 39: '\u2019', 96: '\u2018', 161: '\u00a1', 162: '\u00a2', 163: '\u00a3', 165: '\u00a5', 167: '\u00a7', 169: '\'', 170: '\u201c', 171: '\u00ab', 174: 'fi', 175: 'fl', 177: '\u2013', 180: '\u00b7', 182: '\u00b6', 183: '\u2022', 184: '\u201a', 185: '\u201e', 186: '\u201d', 187: '\u00bb', 188: '\u2026', 191: '\u00bf', 208: '\u2014', 225: '\u00c6', 233: '\u00d8', 241: '\u00e6', 245: '\u0131', 249: '\u00f8', 250: '\u0153', 251: '\u00df' };

const codeOf = (s: string): number => [...s].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
const utf16 = (s: string): string => { let out = ''; for (let i = 0; i + 1 < s.length; i += 2) out += String.fromCharCode(s.charCodeAt(i) * 256 + s.charCodeAt(i + 1)); return out; };

/** The table a font carries for copying its text: which letters each code stands for. */
function lettersOf(cmap: string): Map<number, string> {
  const r = new Reader(cmap), out = new Map<number, string>();
  let held: Value[] = [];
  for (let v = r.next(); v !== undefined; v = r.next()) {
    if (!(v instanceof Op)) { held.push(v); continue; }
    if (v.op === 'endbfchar') {
      for (let i = 0; i + 1 < held.length; i += 2) if (held[i] instanceof Str && held[i + 1] instanceof Str) out.set(codeOf((held[i] as Str).s), utf16((held[i + 1] as Str).s));
    } else if (v.op === 'endbfrange') {
      for (let i = 0; i + 2 < held.length; i += 3) {
        const [lo, hi, to] = held.slice(i, i + 3);
        if (!(lo instanceof Str) || !(hi instanceof Str)) continue;
        const from = codeOf(lo.s), last = Math.min(codeOf(hi.s), from + 65_535);
        for (let c = from; c <= last; c++) {
          if (Array.isArray(to)) { const one = to[c - from]; if (one instanceof Str) out.set(c, utf16(one.s)); continue; }
          if (!(to instanceof Str)) break;
          const t = utf16(to.s);
          out.set(c, t.slice(0, -1) + String.fromCharCode(t.charCodeAt(t.length - 1) + c - from));
        }
      }
    }
    held = [];
  }
  return out;
}

class Pdf {
  private where = new Map<number, number>();
  private kept = new Map<number, Value>();
  private fonts = new Map<Value, Font>();
  readonly s: string;
  /** What has been read, in pieces: looking at the end of one long string again and again would take the time. */
  private pieces: string[] = [];
  private last = '';
  long = 0;
  images = 0;
  /** Where the last letter ended, which way its line runs, and how large it was. */
  private end: { x: number; y: number } | null = null;
  /** How far apart the lines have been on this page: a paragraph begins where one is further down than that. */
  private step = 0;

  constructor(readonly bytes: Uint8Array) { this.s = raw(bytes); }

  private put(t: string): void { if (t) { this.pieces.push(t); this.last = t.at(-1)!; this.long += t.length; } }
  get text(): string { return this.pieces.join(''); }

  /** Finds every object, the ones packed inside others included. Later in the file is newer. */
  async find(): Promise<void> {
    for (const m of this.s.matchAll(/(\d+)[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+obj(?![a-z])/g)) {
      const n = Number(m[1]), at = m.index + m[0].length;
      this.where.set(n, at);
      this.kept.delete(n);
      if (!/^[^>]*\/ObjStm/.test(this.s.slice(at, at + 600).replace(/<<|>>/g, ' '))) continue;
      const pack = this.get(new Ref(n));
      if (!(pack instanceof Stream)) continue;
      const text = raw(await this.data(pack)), head = new Reader(text), first = this.number(pack.dict.get('/First')), count = Math.min(this.number(pack.dict.get('/N')), 100_000);
      for (let i = 0; i < count; i++) {
        const id = head.next(), off = head.next();
        if (typeof id !== 'number' || typeof off !== 'number') break;
        this.where.delete(id);
        this.kept.set(id, new Reader(text, first + off).next() ?? null);
      }
    }
  }

  get(v: Value | undefined): Value {
    for (let i = 0; v instanceof Ref && i < 20; i++) {
      const n = v.n, at = this.where.get(n);
      if (!this.kept.has(n) && at !== undefined) {
        const r = new Reader(this.s, at);
        let o = r.next() ?? null;
        r.gap();
        if (o instanceof Map && this.s.startsWith('stream', r.at)) o = new Stream(o, r.at + (this.s.startsWith('\r\n', r.at + 6) ? 8 : 7));
        this.kept.set(n, o);
      }
      v = this.kept.get(n) ?? null;
    }
    return v instanceof Ref ? null : v ?? null;
  }
  private number(v: Value | undefined, or = 0): number { const n = this.get(v); return typeof n === 'number' ? n : or; }
  private dict(v: Value | undefined): Dict { const d = this.get(v); return d instanceof Map ? d : d instanceof Stream ? d.dict : new Map(); }
  private list(v: Value | undefined): Value[] { const a = this.get(v); return Array.isArray(a) ? a : a === null ? [] : [a]; }

  /** What a stream holds, unpacked. Nothing for a picture, or a packing that text is not in. */
  async data(st: Stream): Promise<Uint8Array> {
    const said = this.number(st.dict.get('/Length'), -1), fits = said >= 0 && /^[\0\t\n\f\r ]*endstream/.test(this.s.slice(st.at + said, st.at + said + 24));
    const end = fits ? st.at + said : this.s.indexOf('endstream', st.at);
    let b = this.bytes.subarray(st.at, end < 0 ? this.bytes.length : end);
    for (const f of this.list(st.dict.get('/Filter') ?? st.dict.get('/F'))) {
      if (f === '/FlateDecode' || f === '/Fl') b = await unpack(b, 'deflate');
      else if (f === '/ASCIIHexDecode' || f === '/AHx') b = Uint8Array.from(fromHex(raw(b).split('>')[0].replace(/[^0-9a-f]/gi, '')), (c) => c.charCodeAt(0));
      else if (f === '/ASCII85Decode' || f === '/A85') b = ascii85(raw(b));
      else return new Uint8Array();
    }
    return b;
  }

  pages(): Dict[] {
    const out: Dict[] = [], seen = new Set<Value>();
    const walk = (v: Value, from: Value | undefined) => {
      const d = this.dict(v);
      if (seen.has(d) || out.length >= 2_000) return;
      seen.add(d);
      const res = d.get('/Resources') ?? from;
      if (d.has('/Kids')) for (const k of this.list(d.get('/Kids'))) walk(k, res);
      else if (d.size) out.push(new Map(res === undefined ? d : [...d, ['/Resources', res]]));
    };
    const above = (d: Dict, deep = 0): Value | undefined => (deep > 30 || !d.size ? undefined : d.get('/Resources') ?? above(this.dict(d.get('/Parent')), deep + 1));
    const root = [...this.s.matchAll(/\/Root[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R/g)].at(-1);
    if (root) walk(this.dict(new Ref(Number(root[1]))).get('/Pages') ?? null, undefined);
    // A file cut short has no such list. Its pages are still in it.
    if (!out.length) for (const n of new Set([...this.where.keys(), ...this.kept.keys()])) { const d = this.dict(new Ref(n)); if (this.get(d.get('/Type')) === '/Page') walk(d, above(d)); }
    return out;
  }

  private async font(v: Value | undefined): Promise<Font> {
    const d = this.dict(v), had = this.fonts.get(d);
    if (had) return had;
    const wide = this.get(d.get('/Subtype')) === '/Type0', way = this.get(d.get('/ToUnicode')), under = wide ? this.dict(this.list(d.get('/DescendantFonts'))[0]) : d;
    const letters = way instanceof Stream ? lettersOf(raw(await this.data(way))) : new Map<number, string>(), widths = new Map<number, number>();
    const enc = this.get(d.get('/Encoding')), base = enc instanceof Map ? this.get(enc.get('/BaseEncoding')) : enc;
    let usual = this.number(this.dict(under.get('/FontDescriptor')).get('/MissingWidth'), 500), text: (c: number) => string;
    if (wide) {
      usual = this.number(under.get('/DW'), 1000);
      const w = this.list(under.get('/W'));
      for (let i = 0; i < w.length;) {
        const from = this.number(w[i]), next = this.get(w[i + 1]);
        if (Array.isArray(next)) { next.forEach((x, k) => widths.set(from + k, this.number(x))); i += 2; }
        else { for (let c = from; c <= Math.min(this.number(next), from + 65_535); c++) widths.set(c, this.number(w[i + 2])); i += 3; }
      }
      const isText = typeof base === 'string' && /^\/Uni.*-(UCS2|UTF16)-/.test(base);
      text = (c) => letters.get(c) ?? (isText ? String.fromCharCode(c) : LOST);
    } else {
      const first = this.number(d.get('/FirstChar'));
      this.list(d.get('/Widths')).forEach((x, k) => widths.set(first + k, this.number(x)));
      const own = new Map<number, string>(), table = new TextDecoder(base === '/MacRomanEncoding' ? 'macintosh' : 'windows-1252');
      let at = 0;
      for (const x of enc instanceof Map ? this.list(enc.get('/Differences')) : []) { const y = this.get(x); if (typeof y === 'number') at = y; else if (typeof y === 'string') own.set(at++, named(y.slice(1))); }
      const standard = base !== '/WinAnsiEncoding' && base !== '/MacRomanEncoding';
      text = (c) => letters.get(c) ?? own.get(c) ?? (standard ? STANDARD[c] : undefined) ?? (c < 32 ? LOST : table.decode(Uint8Array.of(c)));
      const plain = text;
      text = (c) => plain(c) || LOST;
      // Type 3 fonts measure in a unit of their own.
      const unit = this.get(d.get('/Subtype')) === '/Type3' ? Math.abs(this.number(this.list(d.get('/FontMatrix'))[0], 0.001)) * 1000 : 1;
      if (unit !== 1) for (const [c, w] of widths) widths.set(c, w * unit);
    }
    const f: Font = { wide, text, width: (c) => widths.get(c) ?? usual };
    this.fonts.set(d, f);
    return f;
  }

  /** Follows the pen over one page and writes down the letters, with a space or a new line where it moved on. */
  async read(content: string, resources: Value | undefined, start: Matrix, deep = 0): Promise<void> {
    const r = new Reader(content), res = this.dict(resources), fonts = this.dict(res.get('/Font')), things = this.dict(res.get('/XObject'));
    type State = { m: Matrix; font: Font | null; size: number; letter: number; word: number; scale: number; lead: number; rise: number };
    let st: State = { m: start, font: null, size: 1, letter: 0, word: 0, scale: 1, lead: 0, rise: 0 }, held: Value[] = [];
    let line: Matrix = [1, 0, 0, 1, 0, 0], pen = line;
    const stack: State[] = [], n = (i: number) => (typeof held[i] === 'number' ? (held[i] as number) : 0);
    const down = (x: number, y: number) => { pen = line = by([1, 0, 0, 1, x, y], line); };
    const show = (v: Value | undefined) => {
      if (!(v instanceof Str) || !st.font || !v.s) return;
      const f = st.font, on = by(pen, st.m), long = Math.hypot(on[0], on[1]) || 1, ux = on[0] / long, uy = on[1] / long;
      const em = Math.abs(st.size) * (Math.hypot(on[2], on[3]) || 1) || 1, x = on[4] + st.rise * on[2], y = on[5] + st.rise * on[3];
      if (this.end) {
        const dx = x - this.end.x, dy = y - this.end.y, along = dx * ux + dy * uy, across = Math.abs(dy * ux - dx * uy);
        if (across > em * 0.6 || along < -em * 2) {
          const far = across > (this.step ? this.step * 1.45 : em * 2.2);
          if (!far && across > em * 0.6) this.step = across;
          this.put(far ? '\n\n' : '\n');
        }
        if (across <= em * 0.6 && along > em * 0.17 && !/\s/.test(this.last)) this.put(' ');
      }
      // Some programs write the space between two words as letters set far apart.
      const apart = st.letter > Math.abs(st.size) * 0.17;
      let go = 0;
      for (let i = 0; i < v.s.length; i += f.wide ? 2 : 1) {
        const c = f.wide ? v.s.charCodeAt(i) * 256 + (v.s.charCodeAt(i + 1) || 0) : v.s.charCodeAt(i);
        this.put(apart && i ? ` ${f.text(c)}` : f.text(c));
        go += ((f.width(c) / 1000) * st.size + st.letter + (c === 32 && !f.wide ? st.word : 0)) * st.scale;
      }
      const to = by(by([1, 0, 0, 1, go - st.letter * st.scale, 0], pen), st.m);
      pen = by([1, 0, 0, 1, go, 0], pen);
      this.end = { x: to[4] + st.rise * to[2], y: to[5] + st.rise * to[3] };
    };
    for (let v = r.next(); v !== undefined && this.long < MOST_TEXT; v = r.next()) {
      if (!(v instanceof Op)) { held.push(v); continue; }
      switch (v.op) {
        case 'q': stack.push({ ...st }); break;
        case 'Q': st = stack.pop() ?? st; break;
        case 'cm': { const m = matrixOf(held.slice(-6)); if (m) st.m = by(m, st.m); break; }
        case 'BT': pen = line = [1, 0, 0, 1, 0, 0]; break;
        case 'Tf': st.font = await this.font(fonts.get(String(held[0]))); st.size = n(1); break;
        case 'Tc': st.letter = n(0); break;
        case 'Tw': st.word = n(0); break;
        case 'Tz': st.scale = n(0) / 100; break;
        case 'TL': st.lead = n(0); break;
        case 'Ts': st.rise = n(0); break;
        case 'Td': down(n(0), n(1)); break;
        case 'TD': st.lead = -n(1); down(n(0), n(1)); break;
        case 'Tm': { const m = matrixOf(held.slice(-6)); if (m) pen = line = m; break; }
        case 'T*': down(0, -st.lead); break;
        case 'Tj': show(held[0]); break;
        case '\'': down(0, -st.lead); show(held[0]); break;
        case '"': st.word = n(0); st.letter = n(1); down(0, -st.lead); show(held[2]); break;
        case 'TJ':
          for (const x of Array.isArray(held[0]) ? held[0] : []) {
            if (typeof x === 'number') pen = by([1, 0, 0, 1, (-x / 1000) * st.size * st.scale, 0], pen);
            else show(x);
          }
          break;
        case 'ID': { // a picture written into the page itself
          const end = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
          end.lastIndex = r.at;
          r.at = end.exec(content) ? end.lastIndex : content.length;
          this.images++;
          break;
        }
        case 'Do': {
          const x = this.get(things.get(String(held[0])));
          if (!(x instanceof Stream)) break;
          if (this.get(x.dict.get('/Subtype')) !== '/Form') { this.images++; break; }
          if (deep < 8) await this.read(raw(await this.data(x)), x.dict.get('/Resources') ?? resources, by(matrixOf(this.list(x.dict.get('/Matrix')).map((k) => this.get(k))) ?? [1, 0, 0, 1, 0, 0], st.m), deep + 1);
          break;
        }
      }
      held = [];
    }
  }

  async page(p: Dict): Promise<void> {
    let content = '';
    for (const c of this.list(p.get('/Contents'))) { const st = this.get(c); if (st instanceof Stream) content += `${raw(await this.data(st))}\n`; }
    this.end = null;
    this.step = 0;
    if (this.long) this.put('\n\n');
    await this.read(content, p.get('/Resources'), [1, 0, 0, 1, 0, 0]);
  }
}

function ascii85(s: string): Uint8Array {
  const out: number[] = [];
  let group: number[] = [];
  const put = (g: number[]) => { const v = [...g, 84, 84, 84, 84].slice(0, 5).reduce((n, x) => n * 85 + x, 0); for (let i = 0; i < g.length - 1; i++) out.push(Math.floor(v / 256 ** (3 - i)) % 256); };
  for (const c of s.replace(/^\s*<~/, '')) {
    if (c === '~') break;
    if (c === 'z' && !group.length) { out.push(0, 0, 0, 0); continue; }
    const v = c.charCodeAt(0) - 33;
    if (v < 0 || v > 84) continue;
    group.push(v);
    if (group.length === 5) { put(group); group = []; }
  }
  if (group.length > 1) put(group);
  return Uint8Array.from(out);
}

/** A page draws Hebrew and Arabic from the left, so a line of them comes out backwards, with its numbers and foreign words the right way round. */
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/, PAIRED: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '<': '>', '>': '<', '\u00ab': '\u00bb', '\u00bb': '\u00ab' };
const backwards = (s: string): string => [...s].reverse().join('');
const turned = (line: string): string => (RTL.test(line)
  ? backwards(line).replace(/[^\s\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc()[\]<>\u00ab\u00bb]+(?: +[^\s\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc()[\]<>\u00ab\u00bb]+)*/g, (run) => (/[\p{L}\p{N}]/u.test(run) ? backwards(run) : run)).replace(/[()[\]<>\u00ab\u00bb]/g, (c) => PAIRED[c])
  : line);

/** Text the way a person would paste it: no letters glued into one sign, no marks that are not seen, no empty stretches. */
const tidy = (s: string): string => s.replace(/[\ufb00-\ufb06\ufe70-\ufefc]/g, (c) => c.normalize('NFKC')).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b\ufeff]/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdf = new Pdf(bytes);
  if (/\/Encrypt[\0\t\n\f\r ]*(?:\d+[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R|<<)/.test(pdf.s)) throw new Error('is locked with a password or against copying, so it can\u2019t be read here');
  await pdf.find();
  for (const p of pdf.pages()) {
    await pdf.page(p);
    if (pdf.long >= MOST_TEXT) break;
  }
  const text = tidy(pdf.text.split('\n').map(turned).join('\n')), letters = text.replace(/\s/g, '').length, lost = (text.match(/[\ufffd\ue000-\uf8ff]/g) ?? []).length;
  if (!letters || (letters < 20 && pdf.images)) throw new Error('is a scan, pictures of its pages with no text in them');
  if (lost > letters / 10) throw new Error('doesn\u2019t say which letters it is written in, so it can\u2019t be read here');
  return text;
}

// ---- Word

/** What is in a zip: each file's name, and how to read it. */
function inZip(b: Uint8Array): Map<string, () => Promise<string>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = (at: number) => v.getUint16(at, true), u32 = (at: number) => v.getUint32(at, true), files = new Map<string, () => Promise<string>>();
  let end = b.length - 22;
  while (end >= 0 && u32(end) !== 0x06054b50) end--;
  if (end < 0) return files;
  for (let at = u32(end + 16), i = u16(end + 10); i > 0 && at + 46 <= b.length && u32(at) === 0x02014b50; i--) {
    const long = u16(at + 28), from = u32(at + 42), size = u32(at + 20), packed = u16(at + 10) === 8;
    files.set(raw(b.subarray(at + 46, at + 46 + long)), async () => {
      const data = b.subarray(from + 30 + u16(from + 26) + u16(from + 28)).subarray(0, size);
      return new TextDecoder().decode(packed ? await unpack(data, 'deflate-raw') : data);
    });
    at += 46 + long + u16(at + 30) + u16(at + 32);
  }
  return files;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
const unescape = (s: string): string => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, d?: string, h?: string, n?: string) => (n ? ENTITIES[n] ?? all : String.fromCodePoint(Math.min(d ? Number(d) : parseInt(h!, 16), 0x10ffff))));
const ROMAN: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
function counted(n: number, how: string): string {
  const letter = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.min(Math.ceil(n / 26), 9));
  let left = Math.min(n, 5_000), roman = '';
  for (const [v, r] of ROMAN) while (left >= v) { roman += r; left -= v; }
  return how === 'lowerLetter' ? letter : how === 'upperLetter' ? letter.toUpperCase() : how === 'lowerRoman' ? roman : how === 'upperRoman' ? roman.toUpperCase() : String(n);
}

/** Word counts clauses itself and keeps the numbers out of the text. Without them nobody could be told which clause. */
function numbering(xml: string): (id: string, level: number) => string {
  type Level = { start: number; how: string; as: string };
  const plans = new Map<string, Level[]>(), lists = new Map<string, string>(), at = new Map<string, number[]>();
  const val = (s: string, tag: string) => new RegExp(`<w:${tag}\\b[^>]*w:val="([^"]*)"`).exec(s)?.[1];
  for (const m of xml.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="([^"]+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)) {
    const levels: Level[] = [];
    for (const l of m[2].matchAll(/<w:lvl\b[^>]*w:ilvl="(\d)"[^>]*>([\s\S]*?)<\/w:lvl>/g)) levels[Number(l[1])] = { start: Number(val(l[2], 'start') ?? 1), how: val(l[2], 'numFmt') ?? 'decimal', as: unescape(val(l[2], 'lvlText') ?? '') };
    plans.set(m[1], levels);
  }
  for (const m of xml.matchAll(/<w:num\b[^>]*w:numId="([^"]+)"[^>]*>([\s\S]*?)<\/w:num>/g)) lists.set(m[1], val(m[2], 'abstractNumId') ?? '');
  return (id, level) => {
    const plan = lists.get(id) ?? '', levels = plans.get(plan), own = levels?.[level];
    if (!levels || !own) return '';
    if (own.how === 'bullet') return '- ';
    if (own.how === 'none') return '';
    const count = at.get(plan) ?? at.set(plan, []).get(plan)!;
    for (let i = 0; i < level; i++) count[i] ??= levels[i]?.start ?? 1;
    count[level] = count[level] === undefined ? own.start : count[level] + 1;
    count.length = level + 1;
    return `${own.as.replace(/%(\d)/g, (_, k: string) => counted(count[Number(k) - 1] ?? 1, levels[Number(k) - 1]?.how ?? 'decimal'))} `;
  };
}

export async function wordText(bytes: Uint8Array): Promise<string> {
  // The second copy of a text box, for older programs, and how a paragraph was numbered before somebody changed it.
  const files = inZip(bytes), xml = (await files.get('word/document.xml')?.())?.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>|<w:pPrChange\b[\s\S]*?<\/w:pPrChange>/g, '');
  if (xml === undefined) {
    // An iPhone hands over a WhatsApp chat as a zip: one text, and the pictures if they were asked for.
    const texts = [...files].filter(([name]) => /\.txt$/i.test(name) && !name.startsWith('__MACOSX/'));
    if (texts.length === 1) return (await texts[0][1]()).slice(0, MOST_TEXT).trim();
    throw new Error('isn\u2019t a kind of file that can be read here');
  }
  const number = numbering(await files.get('word/numbering.xml')?.() ?? '');
  let out = '';
  for (const m of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr|noBreakHyphen)\b[^>]*\/>|<w:numPr>([\s\S]*?)<\/w:numPr>|<\/w:p>/g)) {
    if (m[1] !== undefined) out += unescape(m[1]);
    else if (m[2]) out += m[2] === 'tab' ? (/(^|\n)$/.test(out) ? '' : ' ') : m[2] === 'noBreakHyphen' ? '-' : '\n';
    else if (m[3] !== undefined) out += number(/<w:numId\b[^>]*w:val="([^"]*)"/.exec(m[3])?.[1] ?? '', Number(/<w:ilvl\b[^>]*w:val="(\d)"/.exec(m[3])?.[1] ?? 0));
    else out += '\n';
    if (out.length >= MOST_TEXT) break;
  }
  return tidy(out);
}
