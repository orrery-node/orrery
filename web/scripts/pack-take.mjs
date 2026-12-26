// A recorded terminal, small enough for a page: every screen as what changed on it since the one before.
//   node scripts/pack-take.mjs <screens.json> <first mark> <public/takes/name.json>
// screens.json is the whole screen at every change: { cols, rows, marks, frames: [{ at, rows: [[text, colour, bold, reverse]…], cur }] }.
// What comes out starts a moment before <first mark>, in milliseconds, and keeps every change at the time it was made.
import { readFileSync, writeFileSync } from 'node:fs';

const [from, mark, to] = process.argv.slice(2);
const s = JSON.parse(readFileSync(from, 'utf8'));
if (!(mark in s.marks)) throw new Error(`no mark ${mark}: ${Object.keys(s.marks).join(', ')}`);
const zero = s.marks[mark] - 0.3;

/** A line without the blanks a terminal pads it with, unless they are drawn in reverse. */
const line = (runs) => {
  const out = runs.map(([text, colour, bold, reverse]) => (reverse ? [text, colour, bold, 1] : bold ? [text, colour, 1] : colour ? [text, colour] : [text]));
  while (out.length) {
    const last = out[out.length - 1];
    if (last[3]) break;
    last[0] = last[0].replace(/ +$/, '');
    if (last[0]) break;
    out.pop();
  }
  return out;
};

let was = Array.from({ length: s.rows }, () => '[]');
const steps = [];
const before = s.frames.filter((f) => f.at <= zero).at(-1);
for (const f of [...(before ? [{ ...before, at: zero }] : []), ...s.frames.filter((f) => f.at > zero)]) {
  const now = f.rows.map((r) => JSON.stringify(line(r)));
  const changed = now.flatMap((r, y) => (r === was[y] ? [] : [[y, JSON.parse(r)]]));
  steps.push([Math.round((f.at - zero) * 1000), changed, f.cur[2] ? [f.cur[0], f.cur[1]] : 0]);
  was = now;
}
writeFileSync(to, `${JSON.stringify({ cols: s.cols, rows: s.rows, ms: Math.round((s.marks.end - zero) * 1000), steps })}\n`);
console.log(to, steps.length, 'changes', readFileSync(to).length, 'bytes');
