/** A picture that turns, halfway, into what this site was handed for it, for whoever wants to show both. The words are not on
 * it, and neither is the key the box was sealed with: the letters alone open nothing, for anybody. */
export type Cell = { /** Column and row. */ i: number; j: number; letter: string; /** 0 at the edge and 1 at the far side, where a letter has nothing of the picture left. */ far: number };
export type Card = {
  width: number; height: number; picture: { w: number; h: number }; cols: number; rows: number; cells: Cell[];
  says: { x: number; y: number; parts: { text: string; tone: string }[] }[];
};

const EDGE = 40, UNDER = 92, CLEAR = '#fafafa', QUIET = 'rgba(250, 250, 250, 0.55)', GREEN = '#3ddc97', GROUND = '#0a0a0c', GREY = 112;
export const LETTER = 20, LINE = 21, SAYS = 24;
/** Where the picture ends, and how wide the ragged edge is, as shares of the width. */
const TURNS = 0.5, RAGGED = 0.07;

/** Where everything goes. The picture fills the card and its right half is written over, letter by letter, in the order this
 * site was handed them. `letter` is how wide one of them is. */
export function cardOf(of: { width: number; height: number; box: string; model: string }, letter: number): Card {
  const shape = of.width / of.height, width = shape > 1.2 ? 1_600 : shape > 0.8 ? 1_200 : 900, h = Math.round(width / shape);
  const cols = Math.ceil(width / letter), rows = Math.ceil(h / LINE), cells: Cell[] = [];
  for (let j = 0, at = 0; j < rows && at < of.box.length; j++) {
    for (let i = 0; i < cols && at < of.box.length; i++) {
      const past = (i / cols - TURNS) / RAGGED, l = of.box[at];
      // Which letters stand out into the picture is up to the letters, so that no two pictures have the same edge.
      if (past + ((l.charCodeAt(0) * 7 + i * 13 + j * 29) % 17) / 17 < 0.5) continue;
      cells.push({ i, j, letter: l, far: Math.min(1, Math.max(0, (i / cols - TURNS) / (1 - TURNS))) });
      at++;
    }
  }
  const y = h + 56, half = width * (TURNS + RAGGED / 2);
  return {
    width, height: h + UNDER, picture: { w: width, h }, cols, rows, cells,
    says: [
      { x: EDGE, y, parts: [{ text: 'What I see', tone: CLEAR }, ...(width > 1_000 ? [{ text: `  drawn by ${of.model}`, tone: QUIET }] : [])] },
      { x: half, y, parts: [{ text: 'What ', tone: CLEAR }, { text: `orrerynode.com${width > 1_000 ? '/draw' : ''}`, tone: GREEN }, { text: ' saw', tone: CLEAR }] },
    ],
  };
}

/** The colour of a letter: the light of the picture under it near the edge, and the same grey as all others further on. */
export function inkOf(under: readonly [number, number, number], far: number): string {
  const keep = (1 - far) ** 1.1;
  return `rgb(${under.map((v) => Math.min(255, Math.round((v * 1.5 + 26) * keep + GREY * (1 - keep)))).join(', ')})`;
}

/** Draws the card. Everything in it is already in this tab. `small` is an empty canvas, for the picture at one dot a letter. */
export function paintCard(on: CanvasRenderingContext2D, small: CanvasRenderingContext2D, card: Card, img: CanvasImageSource, sans: string, mono: string) {
  const { picture: p, cols, rows } = card, w = p.w / cols, h = p.h / rows;
  on.fillStyle = GROUND;
  on.fillRect(0, 0, card.width, card.height);
  on.drawImage(img, 0, 0, p.w, p.h);
  small.imageSmoothingQuality = 'high';
  small.drawImage(img, 0, 0, cols, rows);
  const dots = small.getImageData(0, 0, cols, rows).data;
  on.font = `500 ${LETTER}px ${mono}`;
  on.textAlign = 'center';
  on.textBaseline = 'middle';
  for (const c of card.cells) {
    const x = Math.floor(c.i * w), y = Math.floor(c.j * h), o = (c.j * cols + c.i) * 4;
    on.fillStyle = GROUND;
    on.fillRect(x, y, Math.ceil((c.i + 1) * w) - x, Math.ceil((c.j + 1) * h) - y);
    on.fillStyle = inkOf([dots[o], dots[o + 1], dots[o + 2]], c.far);
    on.fillText(c.letter, (c.i + 0.5) * w, (c.j + 0.5) * h);
  }
  on.textAlign = 'left';
  on.textBaseline = 'alphabetic';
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
