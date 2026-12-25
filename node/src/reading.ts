// A model reads all of a prompt before it says its first word. For a question that takes a moment. For a file, or for what a
// coding agent sends with every step, a computer at home reads for a minute or more, and a router that hangs up after twenty
// seconds never hears it. So the wait for the first word goes by the length of the prompt, on both ends of the line; while
// it lasts the router looks now and then whether the node is still there, and nobody reads on for somebody who has left.
import type { ModelKind } from './manifest.ts';

/** The wait for the first word of a short request, and the longest there is: past five minutes fetch itself gives up. */
export const WORD_MS = 20_000, MOST_MS = 240_000;
/** What one token of a prompt may take. llama3.2:3b in Ollama read 1,050 tokens in 22 seconds and 4,138 in 124 on a small
 * virtual Mac, and in 28 and 155 on four cores of a Linux machine without a graphics card. */
const TOKEN_MS = 40;
/** A picture is drawn whole before anything of it is sent. */
const PICTURE_MS = 180_000;

/** How long a node may take to the first word of an answer to a prompt this long. */
export function firstWordMs(tokens: number, kind: ModelKind | 'chat' = 'chat'): number {
  return kind === 'image' ? PICTURE_MS : Math.min(MOST_MS, WORD_MS + Math.round(tokens * TOKEN_MS));
}

/** How long an answer may take that comes in one piece: its first word is its last, so its length counts and not the prompt's. */
export const WHOLE_MS = MOST_MS;

/** Whoever asked closed the connection before the first word: nothing is owed, and no node did anything wrong. */
export class AskerLeft extends Error {}

/** Asks, and waits up to `mostMs` for the answer to begin. From `firstMs` on it looks whether the node is still `there`, so
 * a computer that was switched off does not hold a request for minutes. `left` ends the wait at once. */
export async function whileItReads<T = Response>(ask: (signal: AbortSignal) => Promise<T>, o: { mostMs: number; there?: () => Promise<boolean>; left?: AbortSignal; firstMs?: number; everyMs?: number }): Promise<T> {
  if (o.left?.aborted) throw o.left.reason;
  const ctl = new AbortController(), t0 = Date.now(), { firstMs = WORD_MS, everyMs = 15_000 } = o;
  const waited = () => Date.now() - t0, there = () => (o.there ? o.there().catch(() => false) : Promise.resolve(true));
  const leave = () => ctl.abort(o.left!.reason);
  let timer: NodeJS.Timeout | undefined, over = false;
  const look = async () => {
    if (waited() >= o.mostMs) return ctl.abort(new Error(`timeout after ${o.mostMs}ms`));
    if (!(await there()) && !over && !(await there()) && !over) return ctl.abort(new Error(`it was gone while it read the prompt, timeout after ${waited()}ms`));
    if (!over) timer = setTimeout(() => void look(), Math.max(0, Math.min(everyMs, o.mostMs - waited())));
  };
  timer = setTimeout(() => void look(), Math.min(firstMs, o.mostMs));
  o.left?.addEventListener('abort', leave, { once: true });
  try {
    return await ask(ctl.signal);
  } finally {
    over = true;
    clearTimeout(timer);
    o.left?.removeEventListener('abort', leave);
  }
}
