// The picture somebody can post of what they told an AI: how much and when, and not one word of it.
import type { Told } from './history.ts';

export const WIDE = 1600, TALL = 900;
const n = (x: number) => x.toLocaleString('en-US');
export const span = (t: Told): string => {
  const m = t.months.length;
  return m < 2 ? 'One month' : m < 18 ? `${n(m)} months` : `${n(Math.round(m / 12))} years`;
};
/** The lines on it, for whoever looks without seeing it, and for the test that nothing else is. */
export const cardSays = (t: Told, from: string): string[] => [`${span(t)} of ${from},`, 'counted in my browser.', n(t.words), 'words I typed', `${n(t.talks)} talks on ${n(t.days)} days. ${n(t.night)} messages between midnight and five.`, 'Nothing was sent to anybody. orrerynode.com/history'];

export function paintTold(on: CanvasRenderingContext2D, t: Told, from: string, sans: string): void {
  const [a, b, big, unit, line, foot] = cardSays(t, from), at = (text: string, x: number, y: number, size: number, color: string, tight = -0.03) => {
    on.font = `500 ${size}px ${sans}`;
    on.letterSpacing = `${(size * tight).toFixed(1)}px`;
    on.fillStyle = color;
    on.fillText(text, x, y);
  };
  on.fillStyle = '#0a0a0c';
  on.fillRect(0, 0, WIDE, TALL);
  at(a, 96, 158, 68, '#8f8f99');
  at(b, 96, 236, 68, '#f4f4f6');
  const most = Math.max(...t.months.map((m) => m.said), 1), gap = t.months.length > 60 ? 2 : 6, w = (WIDE - 192 + gap) / t.months.length - gap;
  t.months.forEach((m, i) => {
    const h = m.said ? Math.max(4, (m.said / most) * 210) : 2;
    on.fillStyle = m.said === most ? '#3ddc97' : m.said ? '#3a3a42' : '#1d1d22';
    on.fillRect(96 + i * (w + gap), 560 - h, w, h);
  });
  at(big, 90, 738, 156, '#f4f4f6', -0.045);
  const wide = on.measureText(big).width;
  at(unit, 90 + wide + 28, 738, 44, '#8f8f99', -0.02);
  at(line, 96, 800, 30, '#8f8f99', -0.01);
  at(foot, 96, 846, 30, '#f4f4f6', -0.01);
}
