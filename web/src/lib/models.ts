// A page for every model somebody on the network serves, at /models/<its name>: who serves it, for how much, and a box that
// asks it. Made from the rows /network shows (board.ts), so a model has a page as soon as a node lists it.
import { inOrder, type BoardModel, type BoardRow } from './board.ts';
import { requestCost } from './listings.ts';

/** The models search engines are told of, whose pages also stay while nobody serves them. A node may list any name it
 * likes, so somebody has read these. */
export const KEPT: readonly string[] = ['gpt-oss-120b', 'llama-3.3-70b', 'deepseek-v3', 'qwen3-235b', 'deepseek-v4-flash', 'glm-5.3-flash',
  'glm-5.4', 'kimi-k3.1-pro', 'minimax-m4', 'glm-5.3', 'deepseek-v4.1-flash', 'qwen4-35b-a3b'];

/** Whether a name can stand in an address and in a command somebody copies into a terminal. The node chose it. */
export const plain = (id: string): boolean => /^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,63}$/.test(id);

export const modelPath = (id: string): string => `/models/${encodeURIComponent(id)}`;

/** The name in an address, or null for one no page is made for. */
export function modelIn(param: string): string | null {
  try {
    const id = decodeURIComponent(param);
    return plain(id) ? id : null;
  } catch {
    return null;
  }
}

/** A computer that serves the model now, and its terms for it. */
export type Server = { row: BoardRow; terms: BoardModel };

/** Who serves it now, the one that says its first word soonest first. */
export const serversOf = (rows: readonly BoardRow[], id: string): Server[] =>
  inOrder(rows.filter((r) => r.live), 'fastest', id).map((row) => ({ row, terms: row.models.find((m) => m.id === id)! }));

/** An answer of about 300 words, in tokens, and the short question before it. */
export const AN_ANSWER = { question: 100, answer: 400 };

/** What such an answer costs where it is cheapest, in millionths of a dollar. */
export const answerFrom = (servers: readonly Server[]): number | null =>
  servers.length ? Math.min(...servers.map((s) => requestCost(s.terms, AN_ANSWER.question, AN_ANSWER.answer, 0))) : null;

/** The lines that ask this one model and no other, with nothing set up. */
export const linesFor = (id: string) => ({
  terminal: `npx -y orrery-node ask --paid-by orrerynode.com --model ${id} "How do I ask for a raise?"`,
  python: `# curl -sO https://orrerynode.com/ask.py
from ask import ask

answer = ask("What should I check before I sign a lease?", model="${id}")
print(answer.text, answer.node, answer.cost)`,
});
