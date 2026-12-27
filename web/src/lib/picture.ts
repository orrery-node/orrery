// One question and what each model said to it, laid out as a picture. It is drawn in the browser of whoever asked and goes
// nowhere from there: the site could not be handed it without being handed the question. Which computer answered, when, and
// what it was paid are left out.
import { said } from './said.ts';
import { listOf, pieces, staying, veil, type Hidden } from './veil.ts';

export type Answer = { model: string; text: string };
export type Line = { x: number; y: number; text: string; size: number; weight: 400 | 500; color: string; right?: boolean };
export type Picture = { width: number; height: number; lines: Line[]; rules: { x: number; y: number; width: number }[] };
/** How wide a piece of text is at a size. */
export type Measure = (text: string, size: number, weight: 400 | 500) => number;

const STANDS = /((?<![\p{L}\p{N}])(?:Person|Company) [A-Z]{1,2}(?![\p{Script=Latin}\p{N}])|\[[a-z]+ \d+\])/u, STAND = new RegExp(`^${STANDS.source}$`, 'u');
export const WIDE = 1600, LOW = 900, TALL = 1600;
export const FONT = (size: number, weight: number, family: string) => `${weight} ${size}px ${family}`;
const EDGE = 88, GAP = 64, WHITE = '#f7f7f7', GREEN = '#14f195', GRAY = '#9c9c9c';
const QUESTION = [76, 64, 54, 44, 36], ANSWER = [42, 38, 34, 31, 28, 25], ALONE = [58, 52, 47];

/** Text in lines no wider than `width`. A word that is wider than that by itself is cut where it has to be. */
export function wrap(text: string, width: number, wide: (t: string) => number): string[] {
  const out: string[] = [];
  for (const part of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    let line = '';
    for (const word of part.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (wide(next) <= width) { line = next; continue; }
      if (line) out.push(line);
      line = '';
      for (const c of word) {
        if (line && wide(line + c) > width) { out.push(line); line = ''; }
        line += c;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

/** The first `most` lines, and three dots where the rest was. */
export function cut(lines: string[], most: number, width: number, wide: (t: string) => number): string[] {
  if (lines.length <= most) return lines;
  let last = lines[most - 1];
  while (last && wide(`${last}\u2026`) > width) last = last.slice(0, -1);
  return [...lines.slice(0, most - 1), `${last.replace(/[\s.,;:!?-]+$/, '')}\u2026`];
}

export function picture(question: string, answers: readonly Answer[], measure: Measure, where: string, name: string): Picture {
  const inner = WIDE - 2 * EDGE, across = answers.length === 4 ? 2 : Math.max(1, Math.min(3, answers.length)), col = (inner - (across - 1) * GAP) / across;
  const asks = QUESTION.map((size) => ({ size, lines: wrap(question, inner, (t) => measure(t, size, 500)) }));
  const ask = asks.find((a) => a.lines.length <= 3) ?? asks.at(-1)!, top = cut(ask.lines, 6, inner, (t) => measure(t, ask.size, 500));
  const texts = answers.map((a) => said(a.text).map((r) => r.text).join(''));
  const begin = EDGE + top.length * Math.round(ask.size * 1.12) + 56, rows = Math.max(1, Math.ceil(answers.length / across)), foot = 104, head = 92, under = 52;
  const step = (size: number) => Math.round(size * 1.42);
  const sizes = [...(answers.length === 1 ? ALONE : []), ...ANSWER].map((size) => {
    const cells = texts.map((t) => wrap(t, col, (s) => measure(s, size, 400)));
    return { size, cells, height: Array.from({ length: rows }, (_, r) => Math.max(0, ...cells.slice(r * across, (r + 1) * across).map((c) => c.length)) * step(size) + head + under).reduce((a, b) => a + b, 0) };
  });
  const fit = sizes.find((s) => begin + s.height + foot <= LOW + 200) ?? sizes.find((s) => begin + s.height + foot <= TALL) ?? sizes.at(-1)!;
  const room = Math.max(1, Math.floor(((TALL - foot - begin) / rows - head - under) / step(fit.size)));
  const cells = begin + fit.height + foot <= TALL ? fit.cells : fit.cells.map((c) => cut(c, room, col, (t) => measure(t, fit.size, 400)));
  const lines: Line[] = top.map((text, i) => ({ x: EDGE, y: EDGE + (i + 0.82) * Math.round(ask.size * 1.12), text, size: ask.size, weight: 500, color: WHITE }));
  const rules: Picture['rules'] = [];
  let y = begin;
  for (let r = 0; r < rows; r++) {
    const row = cells.slice(r * across, (r + 1) * across);
    row.forEach((c, i) => {
      const x = EDGE + i * (col + GAP), model = answers[r * across + i].model;
      rules.push({ x, y, width: col });
      lines.push({ x, y: y + 50, text: cut(wrap(model, col, (t) => measure(t, 28, 500)), 1, col, (t) => measure(t, 28, 500))[0] ?? '', size: 28, weight: 500, color: GREEN });
      c.forEach((text, n) => lines.push({ x, y: y + head + (n + 0.72) * step(fit.size), text, size: fit.size, weight: 400, color: WHITE }));
    });
    y += Math.max(0, ...row.map((c) => c.length)) * step(fit.size) + head + under;
  }
  const height = Math.min(TALL, Math.max(LOW, Math.ceil(y + foot)));
  const from = cut(wrap(where, inner - 220, (t) => measure(t, 26, 400)), 1, inner - 220, (t) => measure(t, 26, 400))[0] ?? '';
  lines.push({ x: EDGE, y: height - 56, text: from, size: 26, weight: 400, color: GRAY }, { x: WIDE - EDGE, y: height - 56, text: name, size: 32, weight: 500, color: WHITE, right: true });
  return { width: WIDE, height, lines, rules };
}

/** Whether the names that stayed in the browser are in what a picture would show. */
export const names = (question: string, text: string, hidden: Hidden[] | undefined): Hidden[] => {
  const in_ = new Set(pieces(`${question}\n${text}`, staying(hidden)).filter((p) => typeof p !== 'string'));
  return staying(hidden).filter((h) => in_.has(h));
};
/** One answer as a picture. It is made to be passed on, so where names stayed in the browser it shows the stand-ins that
 * the computer read, unless whoever asked wants the real ones in it. */
export function onePicture(question: string, answer: Answer, hidden: Hidden[] | undefined, real = false): { question: string; answers: Answer[]; where: string } {
  const here = staying(hidden), shown = names(question, answer.text, hidden), one = shown.find((h) => h.kind === 'name') ?? shown[0], put = (s: string) => (real ? s : veil(s, here)), kept = listOf(here);
  return {
    question: put(question),
    answers: [{ model: answer.model, text: put(answer.text) }],
    where: !here.length ? 'Asked with no account at orrerynode.com/try' : real && one ? `The AI read ${one.as} for ${one.show}. orrerynode.com/try` : `${kept[0].toUpperCase()}${kept.slice(1)} stayed in the browser. orrerynode.com/try`,
  };
}

/** Puts it on a canvas. */
export function paint(on: CanvasRenderingContext2D, p: Picture, family: string): void {
  on.fillStyle = '#000';
  on.fillRect(0, 0, p.width, p.height);
  on.fillStyle = '#2e2e2e';
  for (const r of p.rules) on.fillRect(r.x, r.y, r.width, 2);
  on.textBaseline = 'alphabetic';
  for (const l of p.lines) {
    on.font = FONT(l.size, l.weight, family);
    on.fillStyle = l.color;
    on.textAlign = l.right ? 'right' : 'left';
    if (l.right || l.color !== WHITE) { on.fillText(l.text, l.x, l.y); continue; }
    // A stand-in is green, as it is on the page.
    let x = l.x;
    for (const part of l.text.split(STANDS)) {
      on.fillStyle = STAND.test(part) ? GREEN : l.color;
      on.fillText(part, x, l.y);
      x += on.measureText(part).width;
    }
  }
}
