// Prices are USDC base units (6 decimals) per million tokens, so $0.60 per million is 600_000. Both sides compute
// a request's cost with the same integer formula, rounded up to the next base unit.
// A provider may also list cachedInput: the price of input tokens its model server served from a prompt cache (the long
// prefix a coding agent resends every turn). It can only be at or below the input price.
export type Price = { input: number; output: number; cachedInput?: number };

const MILLION = 1_000_000n;
const whole = (n: number) => BigInt(Math.max(0, Math.floor(n)));

export function costOf(p: Price, inputTokens: number, outputTokens: number, cachedTokens = 0): bigint {
  const input = whole(inputTokens);
  const cached = p.cachedInput === undefined ? 0n : whole(Math.min(cachedTokens, inputTokens));
  const raw = (input - cached) * BigInt(p.input) + cached * BigInt(p.cachedInput ?? p.input) + whole(outputTokens) * BigInt(p.output);
  return (raw + MILLION - 1n) / MILLION;
}

/** The most an image inside a prompt is counted as: vision models read a picture as a bounded number of tokens
 * (around a thousand at common sizes, a few thousand at the largest), not as the length of its base64. */
export const IMAGE_INPUT_TOKENS = 8_192;

/** The characters of a recording that count as one token. Models that listen read some 10 to 30 tokens a second, and speech
 * takes about 1,000 characters of base64 a second when it is squeezed as far as it goes, 40,000 when it isn't at all. */
export const SOUND_CHARS_PER_TOKEN = 32;

/** A rough upper bound for a request's prompt before it runs: 4 characters per token over everything the model
 * reads (messages, tool definitions, response schema), with each image or other file sent inline (a data: URI)
 * counted as at most IMAGE_INPUT_TOKENS, so a screenshot does not count as hundreds of thousands of tokens of text,
 * and a recording (`input_audio`) by how long it can be at most. Router and provider compute it the same way. */
export function estimateInputTokens(body: unknown): number {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  const read = b && ('messages' in b || 'tools' in b) ? { m: b.messages, t: b.tools, r: b.response_format } : body;
  let inline = 0;
  const text = JSON.stringify(read ?? '', (k, v) => {
    if (k === 'input_audio' && typeof v?.data === 'string') {
      inline += Math.ceil(v.data.length / SOUND_CHARS_PER_TOKEN);
      return { ...v, data: '' };
    }
    if (typeof v === 'string' && v.length > IMAGE_INPUT_TOKENS * 4 && v.startsWith('data:')) {
      inline += IMAGE_INPUT_TOKENS;
      return '';
    }
    return v;
  });
  return Math.ceil((text ?? '').length / 4) + inline;
}

/** The same upper bound for a question sealed to an enclave behind the node, which neither this estimate nor the node can
 * read: 4 bytes of the box per token, and never more than the model takes. */
export const boxInputTokens = (boxBytes: number, context: number): number => Math.min(Math.ceil(boxBytes / 4), context);

export function usd(units: bigint, digits = 6): string {
  const neg = units < 0n;
  const v = neg ? -units : units;
  const whole = v / 1_000_000n;
  const frac = (v % 1_000_000n).toString().padStart(6, '0').slice(0, digits);
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

export function perMillion(units: number): string {
  return `$${(units / 1_000_000).toFixed(units < 100_000 ? 3 : 2)}/M`;
}
