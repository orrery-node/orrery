// The pictures that came through this site lately, as it saw them. It can't open one, so what hangs on the wall is the
// fingerprint of each: SHA-256 of the sealed picture, a square for every bit. The box itself isn't kept, and no time, no
// address and no name stands with a fingerprint. The sealed picture is not shown as it is: whoever seals one chooses its
// bytes, and with them could draw on the wall. Nobody chooses a fingerprint.
import type { LiveEvent } from './live.ts';

/** As many as fill three rows of eight, with a place left open. */
export const HUNG = 23;
/** A sealed line shorter than this is no picture. */
const LEAST = 4_096;
/** Said in the browser that had a picture drawn, with its fingerprint. */
export const DREW = 'orrery:drew';

/** SHA-256 of a sealed picture as it travels, in hex. The browser that opens it finds the same one. */
export async function fingerprint(sealed: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sealed)));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export class Wall {
  private all: string[] = [];
  /** The newest first. */
  get hung(): readonly string[] { return this.all; }
  hang(mark: string): void { this.all = [mark, ...this.all.filter((m) => m !== mark)].slice(0, HUNG); }
}

/** Watches one sealed picture go by: `say` passes everything on as it came, and `mark` is the fingerprint of the longest
 * line, which is the one with the picture in it. Null when nothing came that is long enough. */
export function goingBy(on: (e: LiveEvent) => void): { say: (e: LiveEvent) => void; mark: () => Promise<string | null> } {
  let longest = '';
  return {
    say: (e) => { if (e.t === 'box' && e.d.length > longest.length) longest = e.d; on(e); },
    mark: async () => (longest.length < LEAST ? null : fingerprint(longest)),
  };
}

/** Sixteen rows of sixteen, drawn as one path in a box of 16 by 16: a square where the bit is set. Squares that touch in a
 * row are one piece. */
export function squares(mark: string): string {
  let d = '';
  for (let y = 0; y < 16; y++) {
    const row = parseInt(mark.slice(y * 4, y * 4 + 4), 16);
    for (let x = 0; x < 16; x++) {
      if (!((row >> (15 - x)) & 1)) continue;
      let w = 1;
      while (x + w < 16 && (row >> (15 - x - w)) & 1) w += 1;
      d += `M${x} ${y}h${w}v1h-${w}z`;
      x += w;
    }
  }
  return d;
}

/** A fingerprint and nothing else: what came over the network is drawn only when it is one. */
export const isMark = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
