// What /try shows while an answer is on its way, as it happens: the site sends one JSON object a line, first the node it
// is asking, then the node that took the question, then the words as they arrive, then what was paid.

/** What a question was sealed to, and where: an enclave or the node's own key by this site's router, or that same key
 * by the visitor's browser, before it reached this site. Null when it was not. */
export type Sealing = 'enclave' | 'node' | 'browser' | null;
export type Paid = {
  model: string;
  provider: { address: string; name: string };
  outside: boolean;
  inputTokens: number;
  outputTokens: number;
  cost: string | null;
  ttftMs: number | null;
  totalMs: number;
  sealed: Sealing;
  holderOff: number;
  channel: { address: string; deposit: string; signed: string } | null;
  spentToday: string;
  card: string | null;
};
export type LiveEvent =
  | { t: 'asking'; name: string; address: string; model: string; outside: boolean }
  /** The node is still reading a long question, said while a terminal waits for it. */
  | { t: 'reading' }
  | { t: 'node'; name: string; address: string; outside: boolean; sealed: Sealing; ms: number }
  | { t: 'text'; d: string }
  /** A piece of an answer only the browser that asked can open (lib/sealbox). */
  | { t: 'box'; d: string }
  | ({ t: 'paid' } & Paid)
  | { t: 'error'; error: string };

/** What a visitor can post about an answer: who gave it and what they were paid. The question is not in it, and this site
 * could not put it there. */
export const shareSealed = (p: Pick<Paid, 'provider' | 'cost' | 'outside'>): string =>
  `https://x.com/intent/post?${new URLSearchParams({
    text: `I asked ${p.provider.name}${p.outside ? ', a stranger\u2019s computer,' : ''} a question on @OrreryNode. It was sealed in my browser, so only that computer could read it.${p.cost === null ? '' : ` It was paid $${p.cost} for the answer.`}`,
    url: 'https://orrerynode.com',
  })}`;

/** Reads newline-separated frames from a byte stream and hands each whole line on, waiting for it when it takes time;
 * the last one may come without its newline. */
export async function eachLine(body: ReadableStream<Uint8Array>, line: (l: string) => unknown): Promise<void> {
  const reader = body.getReader(), utf8 = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? utf8.decode() : utf8.decode(value, { stream: true });
    const lines = rest.split('\n');
    rest = lines.pop() ?? '';
    for (const l of lines) if (l.trim()) await line(l.trimEnd());
    if (done) break;
  }
  if (rest.trim()) await line(rest.trimEnd());
}

/** The words in one line of an OpenAI-style stream; an empty string for a line that carries none. Throws what the stream
 * says when it breaks off. */
export function wordsIn(line: string): string {
  if (!line.startsWith('data:')) return '';
  const data = line.slice(5).trim();
  if (!data || data === '[DONE]') return '';
  const j = JSON.parse(data) as { error?: { message?: string }; choices?: { delta?: { content?: string | null } }[] };
  if (j.error) throw new Error(j.error.message ?? 'the answer broke off');
  return (j.choices ?? []).map((c) => c.delta?.content ?? '').join('');
}
