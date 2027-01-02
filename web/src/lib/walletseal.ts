// The browser's half of a question somebody pays for from their own wallet. It is sealed here to the key of the node their
// channel pays, and the answer and its bill are opened here. The site carries both and can read neither.
import { PRESS_OUT, thinksLong } from './newcomers.ts';
import type { SealTo } from './passon.ts';
import { readAnswer } from './readanswer.ts';
import type { Post, Saved } from './walletflow.ts';

type Said = { status: number; body: Record<string, unknown> };
const sizeOf = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

/** A stream of boxes as the node wrote it before it sealed them. */
export async function opened(frames: string, open: (box: string) => Promise<string>): Promise<string> {
  const out: string[] = [];
  for (const line of frames.split(/\r?\n/)) {
    const data = line.startsWith('data:') ? line.slice(5).trim() : null;
    out.push(data === null || !data || data === '[DONE]' ? line : `data: ${await open(data)}`);
  }
  return out.join('\n');
}

/** Asks the node a page's channel pays. Hands back its answer and what it billed, or what was said instead. */
export async function askSealedTo(post: Post, s: Pick<Saved, 'channel' | 'node' | 'model'>, prompt: string): Promise<Said> {
  // Loaded with every question, so that what a browser asks for says nothing of this one.
  const [{ walletSaid }, { LONG_BYTES, QUESTION_BYTES, sealTo }] = await Promise.all([import('./walletkey.ts'), import('./sealbox.ts')]);
  const no = walletSaid([prompt]);
  if (no) return { status: 400, body: { error: no.message } };
  const request = { model: s.model, stream: true, max_tokens: PRESS_OUT, ...(thinksLong(s.model) ? { reasoning_effort: 'low' } : {}), messages: [{ role: 'user', content: prompt }] }, bytes = sizeOf(request) > QUESTION_BYTES ? LONG_BYTES : QUESTION_BYTES;
  const given = await post('/api/wallet/key', { node: s.node.address, model: s.model }), to = given.body.to as SealTo | undefined;
  if (!to || to.address !== s.node.address) return { status: 503, body: { error: typeof given.body.error === 'string' ? given.body.error : `${s.node.name} gave no key to seal your question with, so nothing was sent. Try again in a minute.` } };
  let seal: Awaited<ReturnType<typeof sealTo>>;
  try {
    seal = await sealTo(to, request, bytes);
  } catch (e) {
    return { status: 400, body: { error: (e as Error).message } };
  }
  const r = await post('/api/wallet/ask', { channel: s.channel, node: s.node.address, model: s.model, sealed: { to: s.node.address, model: s.model, epk: seal.epk, ...(seal.kem ? { kem: seal.kem } : {}), box: seal.box } });
  if (r.status !== 200) return r;
  try {
    const { answer, record, off } = readAnswer(await opened(String(r.body.frames ?? ''), (b) => seal.open(b)));
    return { status: 200, body: { answer, record, off, node: r.body.node } };
  } catch {
    return { status: 502, body: { error: `What ${s.node.name} sent back could not be opened, so the page paid nothing for it.`, code: 'not_opened' } };
  }
}
