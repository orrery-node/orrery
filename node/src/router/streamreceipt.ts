// The receipt a streamed chat answer can end with. A stream's headers leave before the node is paid, so a client that
// asks for it (`x-orrery-receipt: 1`) gets one SSE comment line before `data: [DONE]` saying who answered and what it
// cost. Readers of the stream skip comment lines, so it changes nothing for a client that does not read it.

export type StreamReceipt = {
  /** The node's name from its manifest, or null when it gives none. */
  node: string | null;
  provider: string;
  model: string;
  /** What this answer paid, in dollars. */
  cost: string;
  /** The build the node states for the model (the same value as x-orrery-weights on an answer that is not streamed). */
  weights?: string;
  ttftMs: number;
  /** Nodes that failed before this one answered, none of them paid. */
  skipped?: number;
  /** Nodes that dropped this stream mid-answer, in order, and how much of the answer each had sent. */
  resumed?: { from: string; chars: number }[];
  /** The enclave the router checked before it sealed the prompt to the node, as x-orrery-enclave says on an answer that
   * is not streamed; none when the answer was not sealed to one. checkedAt is when the router last checked that enclave
   * (x-orrery-enclave-checked): it checks every node again each time it reads the map. */
  enclave?: { kind: string; image: string; key?: string; verdict: string; checkedAt?: string };
  /** The prompt was sealed to the node's own key (x-orrery-wire), when it was not sealed to an enclave. */
  wire?: true;
  /** Where the channel and the voucher for this answer went (x-orrery-payment): inside the sealed body, or in headers
   * that anything in front of the node can read. A stream's headers describe the node it went to first; after a node
   * drops it mid-answer, this describes the node that finished it. */
  payment?: 'inside' | 'headers';
  /** The site that paid for the answer, when it was not this computer's own wallet (`orrery router --paid-by`). */
  paidBy?: string;
  task?: { name: string; spent: string; left: string };
};

const PREFIX = ': orrery ';

export function receiptFrame(r: StreamReceipt): string {
  return `${PREFIX}${JSON.stringify(r)}\n\n`;
}

/** The receipt in one line of a stream, or null when the line is anything else. */
export function readReceipt(line: string): StreamReceipt | null {
  const t = line.trim();
  if (!t.startsWith(PREFIX.trim() + ' ')) return null;
  try {
    const j = JSON.parse(t.slice(PREFIX.length)) as StreamReceipt;
    return j && typeof j === 'object' && typeof j.provider === 'string' && typeof j.model === 'string' && typeof j.cost === 'string' ? j : null;
  } catch {
    return null;
  }
}

export function asksReceipt(v: string | string[] | undefined): boolean {
  return String(Array.isArray(v) ? v[0] : v ?? '').trim() === '1';
}
