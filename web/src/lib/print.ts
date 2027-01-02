// What any web page can read of a browser without asking, and a fingerprint drawn from it (/fingerprint). Everything here is
// worked out in the browser and goes nowhere. A print is a pattern of ridges with small faults where a ridge ends or splits;
// examiners compare those. Here every trait is one fault, and its place comes from the trait, so the same traits always give
// the same print and a trait that changes moves its own fault.
import { sha256 } from '@noble/hashes/sha2.js';

/** `means` says what it is and how a page gets it; only `value` goes into the print. */
export type Trait = { id: string; name: string; value: string; means?: string };
const bytes = (s: string) => sha256(new TextEncoder().encode(s));
const unit = (b: Uint8Array, i: number) => (b[i] * 256 + b[i + 1]) / 65536;

/** The fault a trait makes: where on the print (0 … 1 across and down, inside the oval) and which way round it turns. */
export type Fault = { x: number; y: number; turn: 1 | -1 };
export function faultOf(t: Trait): Fault {
  const b = bytes(`print/1 ${t.id} ${t.value}`), r = 0.2 + 0.62 * Math.sqrt(unit(b, 0)), a = unit(b, 2) * Math.PI * 2;
  return { x: 0.5 + Math.cos(a) * r * 0.5, y: 0.5 + Math.sin(a) * r * 0.5, turn: b[4] & 1 ? 1 : -1 };
}

/** What a whole print is called, short enough to read out: six letters and digits without the ones that look alike. */
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function codeOf(traits: Trait[]): string {
  const b = bytes(`print/1 ${traits.map((t) => `${t.id}=${t.value}`).join('\n')}`), c = Array.from(b.slice(0, 6), (x) => LETTERS[x % LETTERS.length]).join('');
  return `${c.slice(0, 3)}-${c.slice(3)}`;
}

/** How the ridges run: around a middle that is never quite in the middle, drawn out, leaning and a little uneven. The shape
 * comes from one trait, the graphics chip, so any other trait that changes moves its own fault and nothing else. */
export type Ridges = { cx: number; cy: number; tall: number; lean: number; lines: number; spin: -1 | 0 | 1; faults: Fault[]; at: (x: number, y: number, size: number, which: number) => number };
export function ridgesOf(traits: Trait[]): Ridges {
  const shape = traits.find((t) => t.id === 'gpu') ?? traits[0], b = bytes(`print/1 shape ${shape.value}`);
  return { cx: 0.5 + (unit(b, 0) - 0.5) * 0.14, cy: 0.43 + (unit(b, 2) - 0.5) * 0.12, tall: 1.2 + unit(b, 4) * 0.4, lean: (unit(b, 6) - 0.5) * 0.8, lines: 16.5 + unit(b, 8) * 3.5, spin: ([-1, 0, 1] as const)[b[10] % 3], faults: traits.map(faultOf), at: uneven(b[11] * 256 + b[12] + 1) };
}

/** Smooth unevenness, 0 … 1: skin is soft, ink is thick here and thin there. The same seed gives the same skin. */
function uneven(seed: number) {
  let n = seed; const SIDE = 64, grid = Float32Array.from({ length: SIDE * SIDE }, () => (n = (n * 48271) % 2147483647) / 2147483647);
  const of = (i: number, j: number) => grid[(j & (SIDE - 1)) * SIDE + (i & (SIDE - 1))];
  return (x: number, y: number, size: number, which: number) => {
    const u = x * size + which * 17, v = y * size + which * 29, i = Math.floor(u), j = Math.floor(v), a = u - i, c = v - j, s = a * a * (3 - 2 * a), t = c * c * (3 - 2 * c);
    return (of(i, j) * (1 - s) + of(i + 1, j) * s) * (1 - t) + (of(i, j + 1) * (1 - s) + of(i + 1, j + 1) * s) * t;
  };
}

/** Which way the ridges run at a point: one ridge for every full turn. Around a fault it gains or loses exactly one, which is
 * what a ridge that stops, or splits in two, looks like. */
export function turnAt(r: Ridges, x: number, y: number): number {
  const edge = Math.hypot(x - 0.5, y - 0.5) * 2, sx = x + (r.at(x, y, 5, 2) - 0.5) * 0.035, sy = y + (r.at(x, y, 5, 3) - 0.5) * 0.035;
  const dx = sx - r.cx, dy = (sy - r.cy) * 1.28, c = Math.cos(r.lean * (1 - edge * 0.4)), s = Math.sin(r.lean * (1 - edge * 0.4)), u = dx * c - dy * s, v = (dx * s + dy * c) / r.tall;
  // below the middle the lines open out to the sides, as they do on a finger
  const open = v > 0 ? v * v * 1.5 : 0, d = Math.sqrt(u * u * (1 - Math.min(0.85, open * 2.4)) + v * v + open * 0.16);
  let turn = Math.PI * 4 * r.lines * d + r.spin * Math.atan2(v, u);
  for (const f of r.faults) turn += f.turn * Math.atan2((y - f.y) * 1.28, x - f.x);
  return turn;
}

/** How dark the ink is at one point, 0 … 1. `x` and `y` go from 0 to 1 over the print's box. */
export function inkAt(r: Ridges, x: number, y: number): number {
  const edge = Math.hypot(x - 0.5, y - 0.5) * 2.16 + (r.at(x, y, 7, 1) - 0.5) * 0.14;
  if (edge > 1) return 0;
  const ridge = Math.sin(turnAt(r, x, y)) * 0.5 + 0.5, press = r.at(x, y, 4, 4), thin = 0.34 + press * 0.3 + (r.at(x, y, 60, 5) - 0.5) * 0.34;
  const line = Math.min(1, Math.max(0, (ridge - thin) * 4.2)), pore = 1 - 0.6 * Math.min(1, Math.max(0, (ridge - 0.8) * 8)) * Math.min(1, Math.max(0, (r.at(x, y, 62, 6) - 0.74) * 9)), rim = Math.min(1, Math.max(0, (1 - edge) * 7 + (r.at(x, y, 62, 7) - 0.5) * 1.5));
  return line * pore * rim * (0.74 + (1 - press) * 0.26 + (r.at(x, y, 63, 8) - 0.5) * 0.2);
}

/** Two prints held side by side: what is the same and what moved. */
export type Both = { same: Trait[]; other: Trait[] };

/** The traits of another window, as a link carries them: hashes only, behind the #, where no site gets them. */
export const carried = (traits: Trait[]): string => `p=${traits.map((t) => `${t.id}.${Array.from(bytes(`carried/1 ${t.id} ${t.value}`).slice(0, 4), (x) => x.toString(16).padStart(2, '0')).join('')}`).join('_')}`;
export function fromLink(hash: string, now: Trait[]): Both | null {
  const m = /^#?p=([a-z0-9._]{10,600})$/.exec(hash); if (!m) return null;
  const was = new Map(m[1].split('_').map((x) => x.split('.') as [string, string])), is = new Map(carried(now).slice(2).split('_').map((x) => x.split('.') as [string, string]));
  const both = now.filter((t) => was.has(t.id)); if (both.length < 5) return null;
  return { same: both.filter((t) => was.get(t.id) === is.get(t.id)), other: both.filter((t) => was.get(t.id) !== is.get(t.id)) };
}

/** What to say of two prints held side by side. */
export function compared({ same, other }: Both): { lead: string; is: string; why: string } {
  const all = same.length + other.length, names = other.map((t) => t.name), list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  if (!other.length) return { lead: `${all} of ${all} the same.`, is: 'It\u2019s still you.', why: 'Whatever you did in between, any page that took the first print would know this one.' };
  if (same.length >= all * 0.6) return { lead: `${same.length} of ${all} the same.`, is: 'Close enough for a guess.', why: `Red is what moved: ${list}. The rest is still a good reason to think it\u2019s the same browser.` };
  return { lead: `${same.length} of ${all} the same.`, is: 'That hides you well.', why: `Red is what moved: ${list}. To a page this looks like somebody else\u2019s browser.` };
}
