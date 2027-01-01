// What /try shows while an answer is on its way, as it happens: the site sends one JSON object a line, first the node it
// is asking, then the node that took the question, then the words as they arrive, then what was paid.

import type { Page } from './itself.ts';
import type { Signature } from './signed.ts';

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
  /** The question is sealed and on its way, and the node reads it: said once in the browser, and now and then while a
   * terminal waits. */
  | { t: 'reading'; /** Sealed to both keys the node showed. */ both?: boolean }
  | { t: 'node'; name: string; address: string; outside: boolean; sealed: Sealing; ms: number }
  | { t: 'text'; d: string }
  /** Said in the browser alone: the model spent the whole answer thinking and wrote nothing, and its computer was paid. */
  | { t: 'thought' }
  /** Said in the browser alone: the question is about this site, and these pages say more (lib/itself). */
  | { t: 'about'; pages: Page[] }
  /** Said in the browser alone: the computer that answered signed its words, and the signature fits (lib/signed). */
  | { t: 'signed'; signed: Signature }
  /** A piece of an answer only the browser that asked can open (lib/sealbox). */
  | { t: 'box'; d: string }
  | ({ t: 'paid' } & Paid)
  | { t: 'error'; error: string; /** The question had gone to that computer already. */ went?: true };

/** What a visitor can post about an answer. The question is not in it, and this site could not put it there. Neither is
 * which computer answered, the model or the price: the node that answered has read the question without seeing who
 * asked, and any of those would help it find the question that goes with the post. */
export const shareSealed = (outside: boolean): string =>
  `https://x.com/intent/post?${new URLSearchParams({
    text: `I asked ${outside ? 'a stranger\u2019s computer' : 'a computer'} a question on @OrreryNode. My browser locked it first, so the site couldn\u2019t read it, and that computer never learned who asked.\n\nSolana kept the payment and none of the words.`,
    url: 'https://orrerynode.com/onchain',
  })}`;

/** Said next to the button that posts it. */
export const SHARE_LEAVES_OUT = 'The post you share leaves out which computer answered and what it was paid. It has read your question, and either one would help it work out that the question was yours.';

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
