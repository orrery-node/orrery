// The browser's half of a question on this site: seal it to the node that will answer, hand the box to the site, open
// what comes back. The words are in the clear in two places only, this page and that node.
import { ORRERY_FACTS } from './facts.ts';
import { eachLine, type LiveEvent } from './live.ts';
import { PRESS_OUT } from './newcomers.ts';
import type { SealTo } from './passon.ts';

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;
/** What was said before this question, and the one computer that heard it. It lives in the visitor's tab and goes back
 * out only inside the seal, to that computer. */
export type Past = { node: string; turns: { q: string; a: string }[] };
type Chunk = { choices?: { delta?: { content?: string | null } }[] };

/** The words in one opened frame: a chunk of the answer, or a list of them from a node that keeps an even beat. */
export function wordsOf(frame: string): string {
  const j = JSON.parse(frame) as Chunk | Chunk[];
  return (Array.isArray(j) ? j : [j]).flatMap((c) => (c.choices ?? []).map((x) => x.delta?.content ?? '')).join('');
}

const requestFor = (model: string, question: string, turns: Past['turns']) => ({
  model, stream: true, max_tokens: PRESS_OUT,
  messages: [{ role: 'system', content: ORRERY_FACTS }, ...turns.flatMap((t) => [{ role: 'user', content: t.q }, { role: 'assistant', content: t.a }]), { role: 'user', content: question }],
});

/** The question with as many of the last turns as fit in a box of this size. Every box is as long as every other, so
 * neither the site nor anyone on the way can tell a tenth question from a first by its length. */
export function requestFitting(bytes: number, model: string, question: string, turns: Past['turns']): ReturnType<typeof requestFor> {
  let kept = turns, request = requestFor(model, question, kept);
  while (kept.length && new TextEncoder().encode(JSON.stringify(request)).length > bytes) request = requestFor(model, question, (kept = kept.slice(1)));
  return request;
}

/** Asks one question and tells `on` what happens as it happens, the way the site's own stream does. When a node does not
 * answer, the question is sealed again, to the next one. Throws what the visitor should read when nobody did.
 * With `past`, it is a follow-up: it goes to the computer that heard the rest, and to no other one when that is off. */
export async function askSealed(question: string, model: string | null, on: (e: LiveEvent) => void, get: Fetch, past?: Past): Promise<void> {
  const post = (body: unknown) => get('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const said = async (r: Response) => ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Something went wrong (${r.status}).`;
  const [listed, { sealTo, QUESTION_BYTES }] = await Promise.all([past ? post({ to: model, node: past.node }) : post({ to: model }), import('./sealbox.ts')]);
  if (!listed.ok) throw new Error(await said(listed));
  const { nodes } = (await listed.json()) as { nodes: SealTo[] };
  let failed = past ? 'The computer that heard the rest is not answering right now.' : 'No node that takes a sealed question is up right now. Try again in a minute.';
  for (const n of nodes) {
    on({ t: 'asking', name: n.name, address: n.address, model: n.model, outside: n.outside });
    let seal: Awaited<ReturnType<typeof sealTo>>;
    try {
      seal = await sealTo(n, requestFitting(QUESTION_BYTES, n.model, question, past?.turns ?? []));
    } catch (e) {
      failed = (e as Error).message;
      continue;
    }
    const r = await post({ sealed: { to: n.address, model: n.model, epk: seal.epk, box: seal.box } });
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
