// The pure half of components/Eyes.tsx: where each byte of the file sits on its page, and who can read it at a place in
// the scroll. node/test/agents-page.test.ts reads it.
import { CLAUSE, FILE } from './agents.ts';

const GAP = 0.55;
export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const ease = (x: number) => { const v = clamp(x); return v * v * (3 - 2 * v); };
const clauseLine = FILE.slice(0, FILE.indexOf(CLAUSE)).split('\n').length - 1;

type Dot = { col: number; row: number; key: boolean; blank: boolean };
type Row = { text: string; row: number; key: boolean };

/** The file on a page `cols` wide, wrapped between words. */
export function lay(cols: number): { dots: Dot[]; rows: Row[]; tall: number; key: number } {
  const dots: Dot[] = [], rows: Row[] = [];
  let row = 0, sum = 0, n = 0;
  FILE.replace(/\n$/, '').split('\n').forEach((line, li) => {
    const key = li === clauseLine;
    let text = '';
    const put = () => { rows.push({ text, row, key }); if (key) { sum += row; n++; } };
    for (const word of line.split(/(?<= )/)) {
      if (text.length + word.trimEnd().length > cols) { put(); row++; text = ''; }
      for (const ch of word) dots.push({ col: text.length, row, key, blank: ch === ' ' }), (text += ch);
    }
    dots.push({ col: text.length, row, key, blank: true });
    if (text) put();
    row += line ? 1 : GAP;
  });
  return { dots, rows, tall: row, key: sum / Math.max(1, n) };
}

/** How the file looks at a place in the scroll: readable (to you, then to the node), shut in the box, or dots. */
export function eyesAt(p: number): { you: number; node: number; lit: number; shut: (late: number) => number } {
  const you = 1 - ease((p - 0.4) / 0.3);
  const node = ease((p - 2.74) / 0.18) * (1 - ease((p - 3.4) / 0.25));
  return { you, node, lit: ease((p - 2.86) / 0.2), shut: (late) => ease((p - 1.28 - late * 0.2) / 0.34) * (1 - ease((p - 2.18 - late * 0.2) / 0.34)) };
}
