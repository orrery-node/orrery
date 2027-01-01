// A key on this site's own question pages. The free questions go first. When the site turns one away because they are used
// up, the very same box goes once more with a number of the key that is kept in this browser (lib/keybuy), and the site hands
// it to the desk that sold the key. Nothing is sealed again, and the site can't open it this time either.
//   A number is off the key when its answer has come, and stays on it when none did.
import { goesOut, isOut, keyAtHand, listOfKey, spendOne, type AtHand } from './allowance.ts';
import { isGift } from './gift.ts';
import type { SentPass } from './holderday.ts';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;

/** The larger of the two boxes a question comes in, in characters (LONG_BYTES in lib/sealbox, which the page loads only to seal). */
export const LARGEST_BOX = 21_884;
/** Numbers that turn out to be used are passed over, so many for one question: a terminal with the same key uses them too. */
export const PASSED_OVER = 20;
export const MOSTLY_USED = `${PASSED_OVER} answers of your key in a row were used somewhere else already. Ask again to try others.`;

/** What the site says when a question with that number is being answered right now (BUSY in node/src/ask.ts). */
export const BUSY = 423;
/** How long a number another tab asked with is left to it. No answer takes longer. */
export const THEIRS_MS = 10 * 60_000;
export const ALL_OUT = 'The answers left on your key are all being asked with right now. Try again in a moment.';
/** The model thought until its answer was full. */
export const THOUGHT = 'The model spent the whole answer thinking and wrote nothing, and that used one answer of your key. Ask again, or pick another model.';
/** Said in place of what the site says to somebody whose free questions are over. */
export const GIFT_GONE = 'The answers you were given are used up: somebody else has the same link.';

export class KeyBook {
  private at: { line: string; pass: SentPass } | null = null;
  /** Without a store there is no key: a box on another website uses nobody's. */
  constructor(private store: Store | null, private chance: () => number = Math.random, private now: () => number = Date.now) {}

  held(): AtHand | null {
    return this.store ? keyAtHand(this.store) : null;
  }
  /** Whether the question that is out went with a number of a key. */
  get using(): boolean {
    return this.at !== null;
  }
  /** Its answer has come. What is left of that key. */
  answered(): AtHand | null {
    const at = this.at;
    this.at = null;
    if (!at) return null;
    spendOne(this.store, at.line, at.pass);
    return { line: at.line, left: listOfKey(this.store, at.line)?.length ?? 0, total: Number(at.line.split('-')[1]) };
  }
  /** The question has ended, with an answer or without one: a number that is still out is on the key as before. */
  over(): void {
    if (this.at) goesOut(this.store, this.at.line, this.at.pass, null);
    this.at = null;
  }
  /** `get` asks the way everybody does. `plain` is the way there with nothing put beside the question. */
  through(get: Fetch, plain: Fetch = get): Fetch {
    return async (url, init) => {
      this.over();
      const free = await get(url, init);
      if (free.status !== 429 || !this.held()) return free;
      const body = JSON.parse(init.body) as Record<string, unknown>;
      // A photo and a recording are more than one answer of a key pays for, and the box says by its length what it is.
      if (((body.sealed as { box?: string } | undefined)?.box?.length ?? Infinity) > LARGEST_BOX) return free;
      const busy = new Set<string>(), theirs = (line: string, p: SentPass) => busy.has(p.i) || this.now() - (isOut(this.store, line, p) ?? -Infinity) < THEIRS_MS;
      let gift = false;
      for (let i = 0; i < PASSED_OVER; i++) {
        const key = keyAtHand(this.store, null, (line, l) => l.some((p) => !theirs(line, p)));
        if (!key && this.held()) return Response.json({ error: ALL_OUT }, { status: 409 });
        if (!key) return gift ? Response.json({ error: GIFT_GONE }, { status: 429 }) : free;
        const list = listOfKey(this.store, key.line)!.filter((p) => !theirs(key.line, p)), pass = list[Math.floor(this.chance() * list.length)]!;
        this.at = { line: key.line, pass };
        goesOut(this.store, key.line, pass, this.now());
        const r = await plain(url, { ...init, body: JSON.stringify({ ...body, pass: { i: pass.i, o: pass.o, paid: true } }) });
        if (r.status !== 409 && r.status !== BUSY) return r;
        this.over();
        if (r.status === BUSY) { busy.add(pass.i); continue; }
        spendOne(this.store, key.line, pass);
        gift = isGift(key.line);
      }
      return Response.json({ error: MOSTLY_USED }, { status: 409 });
    };
  }
}
