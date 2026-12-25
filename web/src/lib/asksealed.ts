// The browser's half of a question on this site: seal it to the node that will answer, hand the box to the site, open
// what comes back. The words are in the clear in two places only, this page and that node.
import { isLong, withFile, type Attached } from './attach.ts';
import { LEFT_OUT } from './closest.ts';
import { ORRERY_FACTS } from './facts.ts';
import { eachLine, type LiveEvent } from './live.ts';
import { PRESS_OUT } from './newcomers.ts';
import type { SealTo } from './passon.ts';

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;
/** What was said before this question, and the one computer that heard it. It lives in the visitor's tab and goes back
 * out only inside the seal, to that computer. */
export type Turn = { q: string; a: string; file?: Attached | null };
export type Past = { node: string; turns: Turn[] };
type Chunk = { choices?: { delta?: { content?: string | null } }[] };

/** The words in one opened frame: a chunk of the answer, or a list of them from a node that keeps an even beat. */
export function wordsOf(frame: string): string {
  const j = JSON.parse(frame) as Chunk | Chunk[];
  return (Array.isArray(j) ? j : [j]).flatMap((c) => (c.choices ?? []).map((x) => x.delta?.content ?? '')).join('');
}

const ABOUT_A_FILE = 'Answer plainly in under 150 words, from the text that comes with the question. When the answer is not in it, say so.', IN_PARTS = ` The text is the parts of a longer file closest to the question; ${LEFT_OUT} stands where something was left out.`;
const sizeOf = (request: unknown) => new TextEncoder().encode(JSON.stringify(request)).length;
/** One site's wallet asks for everybody who comes: a word made here for this tab tells the node whose prompts are whose, so
 * that it never tells one visitor what another had it read. It goes inside the box and names nobody. */
const APART = crypto.randomUUID().slice(0, 13);
const requestFor = (model: string, turns: Turn[], file: Attached | null, asked: string) => ({
  model, stream: true, max_tokens: PRESS_OUT, apart: APART,
  messages: [{ role: 'system', content: file || turns.some((t) => t.file) ? `${ABOUT_A_FILE}${file && isLong(file) ? IN_PARTS : ''}` : ORRERY_FACTS }, ...turns.flatMap((t) => [{ role: 'user', content: withFile(t.q, t.file) }, { role: 'assistant', content: t.a }]), { role: 'user', content: asked }],
});

/** The question with as many of the last turns as fit in a box of this size, and the one that brought a file whatever
 * else has to go. A file too long for one box is looked through again for each question, so it is the newest question that
 * brings its parts. Every box of a size is as long as every other, so neither the site nor anyone on the way can tell a
 * tenth question from a first by its length. */
export function requestFitting(bytes: number, model: string, question: string, before: Turn[], added?: Attached | null): ReturnType<typeof requestFor> {
  const long = before.find((t) => t.file && isLong(t.file))?.file, file = added ?? long ?? null;
  // Looking through a long file takes a moment, so it is done once, whatever has to go below.
  const asked = withFile(question, file, long ? `${before.at(-1)!.q} ${question}` : question);
  let kept: Turn[] = long ? before.map((t) => ({ q: t.q, a: t.a })) : before, request = requestFor(model, kept, file, asked);
  const over = () => sizeOf(request) - bytes, without = (t: Turn) => { request = requestFor(model, (kept = kept.filter((x) => x !== t)), file, asked); };
  for (let old; over() > 0 && (old = kept.slice(0, long ? -1 : undefined).find((t) => !t.file)); ) without(old);
  // A long file and a long answer about it: the end of that answer goes before any of the file does.
  const last = kept.at(-1), much = over();
  if (much > 0 && last) {
    if (last.a.length > much) request = requestFor(model, [...kept.slice(0, -1), { ...last, a: last.a.slice(0, -much) }], file, asked);
    else if (!last.file) without(last);
  }
  return request;
}

/** Asks one question and tells `on` what happens as it happens, the way the site's own stream does. When a node does not
 * answer, the question is sealed again, to the next one. Throws what the visitor should read when nobody did.
 * With `past`, it is a follow-up: it goes to the computer that heard the rest, and to no other one when that is off.
 * With `file`, the question and the file leave together in the larger box, to a model that has room for both. */
export async function askSealed(question: string, model: string | null, on: (e: LiveEvent) => void, get: Fetch, past?: Past, file?: Attached | null): Promise<void> {
  const post = (body: unknown) => get('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const said = async (r: Response) => ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Something went wrong (${r.status}).`;
  const long = !!file || !!past?.turns.some((t) => t.file), { sealTo, QUESTION_BYTES, LONG_BYTES } = await import('./sealbox.ts'), bytes = long ? LONG_BYTES : QUESTION_BYTES;
  const listed = await (past ? post({ to: model, node: past.node }) : long ? post({ to: model, bytes }) : post({ to: model }));
  if (!listed.ok) throw new Error(await said(listed));
  const { nodes } = (await listed.json()) as { nodes: SealTo[] };
  let failed = past ? 'The computer that heard the rest is not answering right now.' : 'No node that takes a sealed question is up right now. Try again in a minute.';
  for (const [i, n] of nodes.entries()) {
    const request = requestFitting(bytes, n.model, question, past?.turns ?? [], file);
    // Three bytes to a token: a model with less room would read the end of the file and never say so.
    if (long && n.context && sizeOf(request) > (n.context - PRESS_OUT) * 3) {
      failed = `${n.name} has no room for all of it.`;
      continue;
    }
    on({ t: 'asking', name: n.name, address: n.address, model: n.model, outside: n.outside });
    let seal: Awaited<ReturnType<typeof sealTo>>;
    try {
      seal = await sealTo(n, request, bytes);
    } catch (e) {
      failed = (e as Error).message;
      continue;
    }
    on({ t: 'reading' });
    // A node with nobody after it is waited for as long as it may take to read a question of this size.
    const r = await post({ sealed: { to: n.address, model: n.model, epk: seal.epk, box: seal.box }, ...(!past && i < nodes.length - 1 ? { more: true } : {}) });
    if (!r.ok || !r.body) throw new Error(await said(r));
    let words = '', paid: LiveEvent | null = null, broke = false;
    await eachLine(r.body, async (line) => {
      const e = JSON.parse(line) as LiveEvent;
      if (e.t === 'box') {
        const d = wordsOf(await seal.open(e.d));
        words += d;
        if (d) on({ t: 'text', d });
      } else if (e.t === 'paid') paid = e;
      else if (e.t === 'error') { failed = e.error; broke = true; }
      else if (e.t !== 'reading') on(e);
    });
    if (paid && words.trim()) return on(paid);
    if (paid) failed = 'The model spent its whole budget thinking and never answered. Ask again, or pick another model.';
    else if (!broke) failed = 'The answer broke off. Ask again.';
  }
  throw new Error(past ? `${failed} A follow-up goes to no other computer, so nothing else was asked.` : failed);
}
