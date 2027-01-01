/** A picture and what this site was handed for it, side by side, for whoever wants to show both. The words are not on it,
 * and neither is the key the box was sealed with: the letters alone open nothing, for anybody. */
export type Rect = { x: number; y: number; w: number; h: number };
export type Card = { width: number; height: number; picture: Rect; wall: Rect; rows: string[]; says: { x: number; y: number; parts: { text: string; tone: string }[] }[] };

const WIDE = 1_600, EDGE = 40, GAP = 16, UNDER = 100, CLEAR = '#fafafa', QUIET = 'rgba(250, 250, 250, 0.55)', GREEN = '#3ddc97';
export const LETTER = 15, LINE = 22, SAYS = 24;

/** Where everything goes. The picture keeps its shape and the wall takes what is left of the width. `letter` is how wide
 * one letter of the wall is. */
export function cardOf(of: { width: number; height: number; box: string; model: string }, letter: number): Card {
  const shape = of.width / of.height, tall = shape > 1.5 ? 660 : 760, w = Math.round(Math.min(tall * shape, WIDE - 2 * EDGE - GAP - 280));
  const picture = { x: EDGE, y: EDGE, w, h: Math.round(w / shape) }, wall = { x: EDGE + w + GAP, y: EDGE, w: WIDE - 2 * EDGE - GAP - w, h: picture.h };
  const across = Math.floor((wall.w + 0.5) / letter), down = Math.floor(wall.h / LINE), rows: string[] = [];
  for (let i = 0; i < down && (i + 1) * across <= of.box.length; i++) rows.push(of.box.slice(i * across, (i + 1) * across));
  const under = EDGE + picture.h + 58;
  return {
    width: WIDE, height: picture.h + EDGE + UNDER, picture, wall, rows,
    says: [
      { x: picture.x, y: under, parts: [{ text: 'What I see', tone: CLEAR }, ...(w > 560 ? [{ text: `  drawn by ${of.model}`, tone: QUIET }] : [])] },
      { x: wall.x, y: under, parts: [{ text: 'What ', tone: CLEAR }, { text: `orrerynode.com${wall.w > 400 ? '/draw' : ''}`, tone: GREEN }, { text: ' saw', tone: CLEAR }] },
    ],
  };
}

/** Draws the card. Everything in it is already in this tab. */
export function paintCard(on: CanvasRenderingContext2D, card: Card, img: CanvasImageSource, sans: string, mono: string) {
  const { picture: p, wall } = card;
  on.fillStyle = '#0a0a0c';
  on.fillRect(0, 0, card.width, card.height);
  on.drawImage(img, p.x, p.y, p.w, p.h);
  on.textBaseline = 'alphabetic';
  on.font = `400 ${LETTER}px ${mono}`;
  on.fillStyle = 'rgba(250, 250, 250, 0.62)';
  const spare = (wall.h - card.rows.length * LINE) / 2;
  card.rows.forEach((r, i) => on.fillText(r, wall.x, wall.y + spare + i * LINE + LETTER + 1));
  on.font = `500 ${SAYS}px ${sans}`;
  for (const { x, y, parts } of card.says) {
    let at = x;
    for (const { text, tone } of parts) {
      on.fillStyle = tone;
      on.fillText(text, at, y);
      at += on.measureText(text).width;
    }
  }
}
