/** A terminal that was recorded as it was used (public/takes, written by scripts/pack-take.mjs). */
export type Run = [text: string, colour?: string | null, bold?: number, reverse?: number];
export type Line = Run[];
/** When, which lines are now what, and where the cursor stands (0 while it is hidden). */
export type Step = [ms: number, lines: [number, Line][], cursor: [number, number] | 0];
export type Recorded = { cols: number; rows: number; ms: number; steps: Step[] };
export type Screen = { ms: number; lines: Line[]; cursor: [number, number] | 0 };

/** Every screen in turn. A line that did not change is the same array as before, so it need not be drawn again. */
export function screens(t: Recorded): Screen[] {
  let lines: Line[] = Array.from({ length: t.rows }, () => []);
  return t.steps.map(([ms, changed, cursor]) => {
    if (changed.length) {
      lines = [...lines];
      for (const [y, line] of changed) lines[y] = line;
    }
    return { ms, lines, cursor };
  });
}

/** The screen that is up `ms` after the start: the last one drawn by then. */
export function screenAt(all: Screen[], ms: number): number {
  let lo = 0, hi = all.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (all[mid].ms <= ms) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export const clock = (ms: number): string => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

/** What a terminal calls its colours, in the ones of this site. A colour of six digits is a program's own. */
const COLOURS: Record<string, string> = { green: 'green', brightgreen: 'green', brown: 'gold', yellow: 'gold', brightyellow: 'gold', red: 'red', brightred: 'red', cyan: 'cyan', brightcyan: 'cyan', blue: 'blue', brightblue: 'blue', magenta: 'violet', brightmagenta: 'violet', black: 'dim', brightblack: 'dim' };
export const colourOf = (c: string | null | undefined): string | undefined => (c ? COLOURS[c] : undefined);

/** The recordings on /try and /uses: the file, what is on it, and who answered. Each is shown with the command it uses. */
export const TAKES = {
  terminal: { file: 'lease', title: 'A whole lease, one question', by: 'N3uroniK Mac', day: 'December 25' },
  python: { file: 'python', title: 'A letter to the boss, made calm', by: 'N3uroniK Mac', day: 'December 25' },
  javascript: { file: 'javascript', title: 'Should I send this at 2 am?', by: 'N3uroniK Mac', day: 'December 27' },
  log: { file: 'log', title: 'A shop that stopped at midnight', by: 'N3uroniK Mac', day: 'December 26' },
  sql: { file: 'sql', title: 'Who owes the clinic money', by: 'N3uroniK Mac', day: 'December 26' },
  review: { file: 'review', title: 'Three steps at once', by: 'N3uroniK Mac', day: 'December 26' },
} as const;
