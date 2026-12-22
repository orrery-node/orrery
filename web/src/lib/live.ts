// What /try shows while an answer is on its way, as it happens: the site sends one JSON object a line, first the node it
// is asking, then the node that took the question, then the words as they arrive, then what was paid.

export type Paid = {
  model: string;
  provider: { address: string; name: string };
  outside: boolean;
  inputTokens: number;
  outputTokens: number;
  cost: string | null;
  ttftMs: number | null;
  totalMs: number;
  sealed: 'enclave' | 'node' | null;
  holderOff: number;
  channel: { address: string; deposit: string; signed: string } | null;
  spentToday: string;
  card: string | null;
};
export type LiveEvent =
  | { t: 'asking'; name: string; address: string; model: string; outside: boolean }
  | { t: 'node'; name: string; address: string; outside: boolean; sealed: 'enclave' | 'node' | null; ms: number }
  | { t: 'text'; d: string }
  | ({ t: 'paid' } & Paid)
  | { t: 'error'; error: string };

/** Reads newline-separated frames from a byte stream and hands each whole line on; the last one may come without its newline. */
export async function eachLine(body: ReadableStream<Uint8Array>, line: (l: string) => void): Promise<void> {
  const reader = body.getReader(), utf8 = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? utf8.decode() : utf8.decode(value, { stream: true });
    const lines = rest.split('\n');
    rest = lines.pop() ?? '';
    for (const l of lines) if (l.trim()) line(l.trimEnd());
    if (done) break;
  }
  if (rest.trim()) line(rest.trimEnd());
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
