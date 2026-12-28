// A check an app can ask for with a chat request (`x-orrery-check: 1`): the answer comes back held against everything the
// app sent with it, and says which quotes, clause numbers, amounts of money and dates in it need a second look, by the same
// code as `orrery check` (check.ts). It runs in the router, where the answer is opened, and asks no model. What the model said
// earlier in the conversation is not held against: a number it made up there would back itself.
import { hold, type Held, type Kind } from '../check.ts';
import { sseFrame } from '../sse.ts';

/** Why an answer comes back without a check: it has no words, nothing written was sent, one of the two is too long to look
 * through while an app waits, several answers were asked for at once, or it was not asked on /v1/chat/completions. */
export type CheckNone = 'no-text' | 'nothing-sent' | 'too-long' | 'several-answers' | 'chat-only';
/** `at`: where in the answer it stands, first to last letter. `there`: what the source has where a quote differs from it. */
export type SecondLook = { kind: Kind; said: string; says: string; there?: string; at: [number, number][] };
/** `unread`: parts of the request that are no text, like a picture, so nothing in the answer was looked up in them. */
export type AnswerCheck = { looked_up: number; second_look: SecondLook[]; unread?: number } | { none: CheckNone };

/** The longest request and answer looked through, in letters: past them an app would wait on the check. */
export const MOST_SENT = 1_000_000, MOST_ANSWER = 100_000;
const PLACE = 'in what you sent';

export const asksCheck = (v: string | string[] | undefined): boolean => String(Array.isArray(v) ? v[0] : v ?? '').trim() === '1';

/** Everything written in the messages but the model's own words, and how many parts of them are no text. */
export function sentWith(messages: unknown): { text: string; unread: number } {
  const said: string[] = [];
  let unread = 0;
  for (const m of (Array.isArray(messages) ? messages : []) as { role?: unknown; content?: unknown }[]) {
    if (!m || typeof m !== 'object' || m.role === 'assistant') continue;
    if (typeof m.content === 'string') said.push(m.content);
    else if (Array.isArray(m.content)) {
      for (const p of m.content as { text?: unknown }[]) {
        if (typeof p?.text === 'string') said.push(p.text);
        else unread++;
      }
    }
  }
  return { text: said.filter((s) => s.trim()).join('\n\n'), unread };
}

const second = (h: Held): SecondLook => ({ kind: h.kind, said: h.said, says: h.says, ...(h.file ? { there: h.file.map((w) => w.say).join(' ') } : {}), at: h.at });

/** `several`: more than one answer came back, and one check cannot say which of them it is about. */
export function answerCheck(answer: string, body: Record<string, unknown>, several = false, today = new Date()): AnswerCheck {
  if (several) return { none: 'several-answers' };
  if (!answer.trim()) return { none: 'no-text' };
  const { text, unread } = sentWith(body.messages);
  if (!text) return { none: 'nothing-sent' };
  if (text.length > MOST_SENT || answer.length > MOST_ANSWER) return { none: 'too-long' };
  const held = hold(answer, text, PLACE, text, today);
  return { looked_up: held.length, second_look: held.filter((h) => !h.holds).map(second), ...(unread ? { unread } : {}) };
}

/** What an answer sent whole says in its headers; the check itself is in the answer, under `orrery.check`. */
export const checkHeaders = (c: AnswerCheck): Record<string, string> => ('none' in c ? { 'x-orrery-check-none': c.none } : { 'x-orrery-check': `looked-up=${c.looked_up}; second-look=${c.second_look.length}` });

/** The check at the end of a streamed answer: a chunk with no choices, as the one that carries the usage is. */
export const checkFrame = (c: AnswerCheck, of: { id: string; created: number; model: string }): string =>
  sseFrame(JSON.stringify({ id: of.id, object: 'chat.completion.chunk', created: of.created, model: of.model, choices: [], orrery: { check: c } }));

/** The same in the router's log, which keeps no words of an answer. Nothing when nothing needs one. */
export const checkLine = (c: AnswerCheck): string | null => ('none' in c || !c.second_look.length ? null : `check: ${c.second_look.length} of ${c.looked_up} thing${c.looked_up === 1 ? '' : 's'} looked up in this answer need${c.second_look.length === 1 ? 's' : ''} a second look`);

/** An answer that comes from a server which knows nothing of this, passed on with its check: put into the answer when it came
 * whole, and before [DONE] when it is streamed. What is no chat answer goes on as it came. */
export async function* withCheck(from: AsyncIterable<Uint8Array>, streamed: boolean, body: Record<string, unknown>, heard: (c: AnswerCheck) => void): AsyncGenerator<string> {
  const read = new TextDecoder(), of = { id: '', created: 0, model: String(body.model ?? '') };
  let rest = '', text = '', done = false;
  const check = (): AnswerCheck => {
    const c = answerCheck(text, body, Number(body.n) > 1);
    heard(c);
    return c;
  };
  type Said = { id?: string; created?: number; model?: string; choices?: { delta?: { content?: unknown }; message?: { content?: unknown } }[] };
  const line = (l: string): string => {
    const data = l.startsWith('data:') ? l.slice(5).trim() : '';
    if (data === '[DONE]' && !done) {
      done = true;
      return checkFrame(check(), of) + l;
    }
    try {
      const j = JSON.parse(data) as Said;
      of.id ||= j.id ?? '';
      of.created ||= j.created ?? 0;
      of.model = j.model ?? of.model;
      for (const c of j.choices ?? []) if (typeof c.delta?.content === 'string') text += c.delta.content;
    } catch { /* a comment, an empty line or no JSON: passed on */ }
    return l;
  };
  for await (const part of from) {
    rest += read.decode(part, { stream: true });
    if (!streamed) continue;
    const lines = rest.split('\n');
    rest = lines.pop()!;
    if (lines.length) yield `${lines.map(line).join('\n')}\n`;
  }
  rest += read.decode();
  if (streamed) {
    if (rest) yield line(rest);
    // A server that ends its stream without saying so.
    if (!done && text) yield checkFrame(check(), of);
    return;
  }
  try {
    const j = JSON.parse(rest) as Said;
    const said = j.choices?.[0]?.message?.content;
    if (!j.choices) throw new Error('no chat answer');
    text = typeof said === 'string' ? said : '';
    yield JSON.stringify({ ...j, orrery: { check: check() } });
  } catch {
    yield rest;
  }
}
