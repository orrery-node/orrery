// A node's streamed answer and the bill that comes after it, as text that nobody sealed or that was opened already.

export type AnswerRecord = { requestId: string; model: string; inputTokens: number; outputTokens: number; cost: string };
export type ReadAnswer = { answer: string; record: AnswerRecord | null; off: number };

/** A node's streamed answer, read whole: the words, and the usage record it bills (the event named orrery). A paced
 * node sends several chunks to a frame as a list. */
export function readAnswer(sse: string): ReadAnswer {
  let answer = '';
  let record: AnswerRecord | null = null;
  let off = 0;
  for (const block of sse.split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const event = lines.find((l) => l.startsWith('event:'))?.slice(6).trim() ?? 'message';
    const data = lines.filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
    if (!data || data === '[DONE]') continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      continue;
    }
    if (event === 'orrery') {
      const y = parsed as Partial<AnswerRecord> & { cost?: unknown; off?: unknown };
      if (typeof y.requestId === 'string' && typeof y.model === 'string' && Number.isFinite(y.inputTokens) && Number.isFinite(y.outputTokens) && /^\d+$/.test(String(y.cost))) {
        record = { requestId: y.requestId, model: y.model, inputTokens: Number(y.inputTokens), outputTokens: Number(y.outputTokens), cost: String(y.cost) };
        off = typeof y.off === 'number' && y.off > 0 ? Math.min(10_000, Math.floor(y.off)) : 0;
      }
      continue;
    }
    for (const chunk of Array.isArray(parsed) ? parsed : [parsed]) {
      const c = (chunk as { choices?: { delta?: { content?: unknown } }[] }).choices?.[0]?.delta?.content;
      if (typeof c === 'string') answer += c;
    }
  }
  return { answer, record, off };
}
