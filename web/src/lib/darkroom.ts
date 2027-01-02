// What the machine on /dark is told (components/DarkRoom.tsx, components/planet-machine.ts). Nothing here draws.

export type Seat = { address: string; name: string };
/** The arms from the largest planet to the smallest: the computers that answer now take them in this order. */
export const SEATS = [4, 2, 1, 3, 0] as const;
export type Stage = 'day' | 'night' | 'asking' | 'inside' | 'answered';

/** The arm of the computer that has the question. One that answers and has no planet yet gets the largest. */
export const armOf = (seats: readonly Seat[], address: string): number => SEATS[Math.max(0, seats.slice(0, SEATS.length).findIndex((s) => s.address === address))]!;

/** Who sits on an arm. While somebody has the question, that one's name is on its planet whoever else was there. */
export const nameOn = (seats: readonly Seat[], arm: number, who: Seat | null): string => (who && armOf(seats, who.address) === arm ? who.name : seats[SEATS.indexOf(arm as 0)]?.name ?? '');

/** The sentence under the title, true for as many computers as answer at this moment. */
export function planetsSay(n: number): string {
  if (n >= SEATS.length) return 'Every planet here is a computer that answers questions right now, and none of them can see who asks.';
  if (n > 1) return `${['', '', 'Two', 'Three', 'Four'][n]} of these planets are computers that answer questions right now, and none of them can see who asks.`;
  return n === 1 ? 'One of these planets is a computer that answers questions right now, and it can\u2019t see who asks.' : 'Each planet is a seat for a computer that answers questions and can\u2019t see who asks.';
}

export type Spot = { x: number; y: number; r: number; shown: boolean };
/** The size of a letter and a line of a name tag, in pixels: 12px of the mono face. */
const LETTER = 7.25, LINE = 16, ROOM = 12;
/** Where the name tags go, each above its planet and inside the picture. The nearest planet has its name first, and a name that
 * would lie on another name or on another planet stays away until there is room for it. */
export function tagsAt(spots: readonly Spot[], names: readonly string[], width: number): { x: number; y: number; on: boolean }[] {
  const put: { l: number; r: number; t: number; b: number }[] = [], at = spots.map(() => ({ x: 0, y: 0, on: false }));
  spots.map((s, i) => ({ s, i })).sort((a, b) => b.s.r - a.s.r).forEach(({ s, i }) => {
    const half = ((names[i] ?? '').length * LETTER) / 2, x = Math.min(Math.max(s.x, half + ROOM), Math.max(half + ROOM, width - half - ROOM)), y = s.y - s.r - ROOM - LINE;
    const box = { l: x - half, r: x + half, t: y, b: y + LINE };
    const onName = put.some((p) => box.l < p.r + ROOM && box.r > p.l - ROOM && box.t < p.b && box.b > p.t);
    const onPlanet = spots.some((o, j) => j !== i && o.shown && Math.hypot(o.x - Math.min(Math.max(o.x, box.l), box.r), o.y - Math.min(Math.max(o.y, box.t), box.b)) < o.r);
    const on = half > 0 && s.shown && !onName && !(onPlanet && put.length > 0);
    at[i] = { x, y, on };
    if (on) put.push(box);
  });
  return at;
}

/** What the room shows. The bead is `there` once it has rolled as far as the planet; the first word of an answer does not wait for it. */
export function stageOf(o: { lit: boolean; asked: boolean; answering: boolean; there: boolean; words: boolean }): Stage {
  if (o.lit) return 'day';
  if (!o.asked) return 'night';
  return o.words ? 'answered' : o.answering || o.there ? 'inside' : 'asking';
}

/** The same direction as `want`, as few radians away from `now` as can be: an arm never goes the long way round. */
export const nearest = (now: number, want: number): number => want + Math.round((now - want) / (Math.PI * 2)) * Math.PI * 2;

/** Where the arms go when one of them gets the question: that one to the front on the right, the others behind, in the order in
 * which they stand now, so that no planet passes through another's place on the way. */
export function makeRoom(now: readonly number[], arm: number): number[] {
  const turn = Math.PI * 2, back = [3.75, 4.37, 4.99, 5.61], from = (a: number) => (((a - back[0]! + 0.9) % turn) + turn) % turn;
  const others = now.map((_, i) => i).filter((i) => i !== arm).sort((a, b) => from(now[a]!) - from(now[b]!));
  return now.map((a, i) => nearest(a, i === arm ? 0.12 : back[others.indexOf(i)]!));
}
