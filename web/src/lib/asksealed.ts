// The browser's half of a question on this site: seal it to the node that will answer, hand the box to the site, open
// what comes back. The words are in the clear in two places only, this page and that node.
import { ORRERY_FACTS } from './facts.ts';
import { eachLine, type LiveEvent } from './live.ts';
import { PRESS_OUT } from './newcomers.ts';
import type { SealTo } from './passon.ts';

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;
type Chunk = { choices?: { delta?: { content?: string | null } }[] };

/** The words in one opened frame: a chunk of the answer, or a list of them from a node that keeps an even beat. */
export function wordsOf(frame: string): string {
  const j = JSON.parse(frame) as Chunk | Chunk[];
  return (Array.isArray(j) ? j : [j]).flatMap((c) => (c.choices ?? []).map((x) => x.delta?.content ?? '')).join('');
}

/** Asks one question and tells `on` what happens as it happens, the way the site's own stream does. When a node does not
 * answer, the question is sealed again, to the next one. Throws what the visitor should read when nobody did. */
export async function askSealed(question: string, model: string | null, on: (e: LiveEvent) => void, get: Fetch): Promise<void> {
  const post = (body: unknown) => get('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const said = async (r: Response) => ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Something went wrong (${r.status}).`;
  const [listed, { sealTo }] = await Promise.all([post({ to: model }), import('./sealbox.ts')]);
  if (!listed.ok) throw new Error(await said(listed));
  const { nodes } = (await listed.json()) as { nodes: SealTo[] };
  let failed = 'No node that takes a sealed question is up right now. Try again in a minute.';
  for (const n of nodes) {
    on({ t: 'asking', name: n.name, address: n.address, model: n.model, outside: n.outside });
    let seal: Awaited<ReturnType<typeof sealTo>>;
    try {
      seal = await sealTo(n, { model: n.model, stream: true, max_tokens: PRESS_OUT, messages: [{ role: 'system', content: ORRERY_FACTS }, { role: 'user', content: question }] });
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
      else on(e);
    });
    if (paid && words.trim()) return on(paid);
    if (paid) failed = 'The model spent its whole budget thinking and never answered. Ask again, or pick another model.';
    else if (!broke) failed = 'The answer broke off. Press again.';
  }
  throw new Error(failed);
}
