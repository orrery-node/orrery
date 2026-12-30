// A QR code for the terminal, so a phone wallet can be pointed at an address instead of someone copying it. Byte mode,
// error correction L, versions 1 to 9: up to 230 bytes, more than a Solana Pay address with an amount takes.

/** Codewords in all, and error-correction codewords per block with the number of blocks, by version, at level L. */
const SIZES: [total: number, ecc: number, blocks: number][] = [
  [26, 7, 1], [44, 10, 1], [70, 15, 1], [100, 20, 1], [134, 26, 1], [172, 18, 2], [196, 20, 2], [242, 24, 2], [292, 30, 2],
];
/** Where the centres of the alignment squares are, by version. */
const ALIGN: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** The Reed-Solomon codewords that follow a block of data. */
function ecc(data: number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rest = new Array<number>(n).fill(0);
  for (const d of data) {
    const lead = d ^ rest.shift()!;
    rest.push(0);
    if (lead) for (let i = 0; i < n; i++) rest[i] ^= mul(gen[i + 1], lead);
  }
  return rest;
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** How hard a pattern is to read, by the four rules of the standard: the mask with the least is used. */
function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0, dark = 0;
  const lines = [...m, ...m.map((_, c) => m.map((row) => row[c]))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && line[i] === line[i - 1]) run++;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
    const s = line.map((d) => (d ? '1' : '0')).join('');
    for (let i = 0; i + 11 <= n; i++) if (s.startsWith('10111010000', i) || s.startsWith('00001011101', i)) score += 40;
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (m[r][c]) dark++;
    if (r + 1 < n && c + 1 < n && m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) score += 3;
  }
  return score + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
}

/** The remainder of `value` by a BCH generator: the check bits of the format and version fields. */
function bch(value: number, gen: number, bits: number): number {
  let v = value << bits;
  const top = 31 - Math.clz32(gen);
  for (let i = 31 - Math.clz32(v || 1); i >= top; i = 31 - Math.clz32(v || 1)) v ^= gen << (i - top);
  return (value << bits) | v;
}

/** The squares of the code, dark ones true, without the empty border a reader needs around it. */
export function qr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const version = SIZES.findIndex(([total, e, b]) => bytes.length + 2 <= total - e * b) + 1;
  if (!version) throw new Error(`${bytes.length} bytes are more than this QR code holds`);
  const [total, eccLen, blocks] = SIZES[version - 1];
  const room = total - eccLen * blocks;
  // Mode 0100 (bytes), the length in 8 bits, the bytes, then padding: half a byte off all along.
  const bits = [4, bytes.length >> 4, bytes.length & 15, ...bytes.flatMap((b) => [b >> 4, b & 15]), 0];
  const data = Array.from({ length: bits.length / 2 }, (_, i) => (bits[2 * i] << 4) | bits[2 * i + 1]);
  for (let pad = 0xec; data.length < room; pad ^= 0xec ^ 0x11) data.push(pad);
  // Every version here has blocks of one length, so they interleave evenly.
  const per = room / blocks;
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * per, (i + 1) * per));
  const checks = parts.map((p) => ecc(p, eccLen));
  const words = [...Array.from({ length: per }, (_, i) => parts.map((p) => p[i])).flat(), ...Array.from({ length: eccLen }, (_, i) => checks.map((p) => p[i])).flat()];

  const n = 17 + 4 * version;
  const m = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const fixed = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const set = (r: number, c: number, on: boolean) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = on; fixed[r][c] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [r0, c0] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) {
    const d = Math.max(Math.abs(r), Math.abs(c));
    set(r0 + r, c0 + c, d !== 2 && d !== 4);
  }
  const at = ALIGN[version - 1], last = at.length - 1;
  at.forEach((r0, i) => at.forEach((c0, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }));
  const format = (mask: number) => {
    const f = bch((1 << 3) | mask, 0x537, 10) ^ 0x5412;
    const bit = (i: number) => ((f >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(i, 8, bit(i));
    set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
    for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) set(8, n - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) set(n - 15 + i, 8, bit(i));
    set(n - 8, 8, true);
  };
  format(0);
  if (version >= 7) {
    const v = bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) { const on = ((v >> i) & 1) === 1, a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, on); set(b, a, on); }
  }
  // Up and down in columns two wide, from the right, stepping over the timing column.
  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < n; v++) for (let j = 0; j < 2; j++) {
      const c = right - j, r = ((right + 1) & 2) === 0 ? n - 1 - v : v;
      if (fixed[r][c]) continue;
      m[r][c] = k < words.length * 8 && ((words[k >> 3] >> (7 - (k & 7))) & 1) === 1;
      k++;
    }
  }
  let best: boolean[][] = m, least = Infinity;
  MASKS.forEach((mask, i) => {
    format(i);
    const tried = m.map((row, r) => row.map((on, c) => (fixed[r][c] ? on : on !== mask(r, c))));
    const p = penalty(tried);
    if (p < least) { least = p; best = tried; }
  });
  return best;
}

/** The code as text for a terminal, two rows of squares to a line, black on white whatever the terminal's own colours,
 * with the border a reader needs. */
export function qrText(text: string): string {
  const code = qr(text), n = code.length, edge = 2;
  const dark = (r: number, c: number) => code[r]?.[c] ?? false;
  const lines: string[] = [];
  for (let r = -edge; r < n + edge; r += 2) {
    let line = '';
    for (let c = -edge; c < n + edge; c++) line += dark(r, c) ? (dark(r + 1, c) ? '\u2588' : '\u2580') : dark(r + 1, c) ? '\u2584' : ' ';
    lines.push(`\x1b[38;5;16;48;5;231m${line}\x1b[0m`);
  }
  return lines.join('\n');
}
