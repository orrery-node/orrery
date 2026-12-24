/** Where the reader is between the stops of a scroll-drawn picture: 0 at the first, 1 when the second one's middle is at
 * `line` (a height in the window), 1.5 halfway to the third. */
export function stopAt(items: HTMLElement[], line: number): number {
  const mids = items.map((i) => { const b = i.getBoundingClientRect(); return b.top + b.height / 2; });
  if (mids[0] >= line || window.scrollY < 4) return 0;
  for (let i = 1; i < mids.length; i++) if (mids[i] >= line) return i - (mids[i] - line) / (mids[i] - mids[i - 1]);
  return mids.length - 1;
}
