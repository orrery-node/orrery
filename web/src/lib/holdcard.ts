/** What a holding of $OREY gets, as a picture to post: the step it reached, drawn as squares, and never the amount. */
import { gets, holds, SQUARES, type Step, type TierNode } from './holding.ts';

type Line = { x: number; y: number; size: number; parts: { text: string; tone: string }[] };
export type HoldCard = { width: number; height: number; squares: { x: number; y: number; lit: boolean; says: string }[]; side: number; lines: Line[]; mark: { x: number; y: number; size: number } };

const WIDTH = 1_600, HEIGHT = 900, EDGE = 88, SIDE = 60, GAP = 12, ROW = 10;
const CLEAR = '#fafafa', QUIET = 'rgba(250, 250, 250, 0.55)', GREEN = '#3ddc97', GROUND = '#0a0a0c', DARK = '#1a1a1d', INK = '#03140b';

/** The highest step a holding has reached, in basis points: of the questions a day or of any node's discount. 0 for none. */
export function reached(steps: readonly Step[], nodes: readonly TierNode[], amount: number, supply: number): number {
  return [...steps.map((s) => s.bp), ...nodes.flatMap((n) => n.tiers.map((t) => t.share))].reduce((top, bp) => (bp > top && holds(amount, supply, bp) ? bp : top), 0);
}

const less = (bp: number) => `${bp / 100}%`;

/** Where everything goes, or null when this much gets nothing yet. */
export function holdCard(steps: readonly Step[], nodes: readonly TierNode[], amount: number, supply: number, ticker: string): HoldCard | null {
  const step = reached(steps, nodes, amount, supply), { asks, off } = gets(steps, nodes, amount, supply);
  if (!asks && !off) return null;
  const all = ROW * SIDE + (ROW - 1) * GAP, left = WIDTH - EDGE - all, top = (HEIGHT - all) / 2, marks = new Map(steps.map((s) => [s.bp, String(s.asks)]));
  return {
    width: WIDTH, height: HEIGHT, side: SIDE,
    squares: Array.from({ length: SQUARES }, (_, i) => ({ x: left + (i % ROW) * (SIDE + GAP), y: top + Math.floor(i / ROW) * (SIDE + GAP), lit: i < step, says: marks.get(i + 1) ?? '' })),
    lines: [
      { x: EDGE, y: top + 48, size: 56, parts: [{ text: 'My ', tone: QUIET }, { text: `$${ticker}`, tone: CLEAR }, { text: ' gets me', tone: QUIET }] },
      { x: EDGE - 10, y: top + 340, size: 300, parts: [{ text: asks ? String(asks) : less(off), tone: GREEN }] },
      { x: EDGE, y: top + 430, size: 48, parts: [{ text: asks ? 'private AI questions a day' : 'less for a private AI answer', tone: CLEAR }] },
      ...(asks && off ? [{ x: EDGE, y: top + 492, size: 34, parts: [{ text: `and up to ${less(off)} less on the rest`, tone: QUIET }] }] : []),
      { x: EDGE + 52, y: top + all - 4, size: 30, parts: [{ text: 'orrerynode.com/holders', tone: CLEAR }] },
    ],
    mark: { x: EDGE + 18, y: top + all - 14, size: 40 },
  };
}

/** What the post beside it says. The amount is not in it either. */
export function holdPost(steps: readonly Step[], nodes: readonly TierNode[], amount: number, supply: number, ticker: string): string {
  const { asks, off } = gets(steps, nodes, amount, supply);
  const what = asks ? `${asks} private AI questions a day${off ? `, and up to ${less(off)} less on the rest` : ''}` : `up to ${less(off)} less for every private AI answer`;
  return `My $${ticker} gets me ${what}.\n\nNothing staked, no account. What does yours get you?\n\norrerynode.com/holders\n\n@OrreryNode`;
}

export const holdFont = (size: number, sans: string) => `500 ${size}px ${sans}`;

export function paintHold(on: CanvasRenderingContext2D, card: HoldCard, sans: string) {
  on.fillStyle = GROUND;
  on.fillRect(0, 0, card.width, card.height);
  on.textBaseline = 'alphabetic';
  for (const { x, y, lit, says } of card.squares) {
    on.fillStyle = lit ? GREEN : DARK;
    on.beginPath();
    on.roundRect(x, y, card.side, card.side, 8);
    on.fill();
    if (!says) continue;
    on.font = holdFont(24, sans);
    on.textAlign = 'center';
    on.fillStyle = lit ? INK : QUIET;
    on.fillText(says, x + card.side / 2, y + card.side / 2 + 9);
  }
  on.textAlign = 'left';
  for (const { x, y, size, parts } of card.lines) {
    on.font = holdFont(size, sans);
    let at = x;
    for (const { text, tone } of parts) {
      on.fillStyle = tone;
      on.fillText(text, at, y);
      at += on.measureText(text).width;
    }
  }
  // The mark: two crossing orbits, a core and the one node that is reached.
  const { x, y, size } = card.mark, u = size / 24, orbit = on.createLinearGradient(x - 10 * u, y + 6 * u, x + 10 * u, y - 6 * u);
  orbit.addColorStop(0, '#9945ff');
  orbit.addColorStop(0.5, '#5f8ff2');
  orbit.addColorStop(1, '#14f195');
  on.strokeStyle = orbit;
  on.lineWidth = 1.3 * u;
  for (const turn of [0, (62 * Math.PI) / 180]) {
    on.beginPath();
    on.ellipse(x, y, 10.2 * u, 4.3 * u, turn, 0, Math.PI * 2);
    on.stroke();
  }
  for (const [dx, dy, r, tone] of [[0, 0, 2.5, '#f2f2ef'], [8.6, -2.3, 1.7, '#14f195']] as const) {
    on.fillStyle = tone;
    on.beginPath();
    on.arc(x + dx * u, y + dy * u, r * u, 0, Math.PI * 2);
    on.fill();
  }
}
