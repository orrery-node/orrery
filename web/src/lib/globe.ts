// The glass globe on /key. Fifty beads fit in it, and they stand for what is left of the key in this browser.
//   All its pictures are in one file, and everybody is sent the whole of it: a picture for each number would tell this site, with
// the request for it, how many answers a key has left. Which one is shown is decided in the browser.
export const BEADS = 50, FILE = '/globe/beads.mp4', FPS = 30;
/** How many answers one bead stands for: one in the smallest key, more in the bigger ones. */
export const eachBead = (answers: number): number => Math.max(1, Math.ceil(answers / BEADS));
/** A bead stays for as long as any of its answers is left. */
export const beadsFor = (left: number, answers: number): number => Math.min(BEADS, Math.max(0, Math.ceil(left / eachBead(answers))));
/** Where in the file the globe has that many beads in it, in seconds: the middle of its frame. */
export const pile = (beads: number): number => (beads + 0.5) / FPS;
/** From here to its end they fall in. */
export const FALL = pile(BEADS + 1);
