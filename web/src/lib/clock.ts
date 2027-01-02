// A day and a time of day, as the messenger of a phone writes them, on one line of numbers. There is no time zone in them, so
// none is taken: a quarter past ten is a quarter past ten.
export type When = { y: number; m: number; d: number };
/** From a day and [before or after noon in Korean, hour, minute, a or p]. Null where no clock shows that. */
export function at12({ y, m, d }: When, [half, hour, minute, ap]: readonly (string | undefined)[]): number | null {
  const h = Number(hour), min = Number(minute), late = half?.startsWith('\uc624\ud6c4') || ap?.toLowerCase() === 'p', early = half?.startsWith('\uc624\uc804') || ap?.toLowerCase() === 'a';
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && h <= 24 && min < 60 && y > 1990 && y < 2100) || ((late || early) && h > 12)) return null;
  return Date.UTC(y, m - 1, d, late ? (h % 12) + 12 : early ? h % 12 : h, min);
}
