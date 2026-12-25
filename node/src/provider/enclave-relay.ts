// What a node says when the enclave behind it turns a question away. The node cannot read why: when the enclave sealed
// its reason, the reason goes on, still sealed, to whoever asked, and the operator is told only what the status says.
import type { EnclaveAnswer } from './enclave-source.ts';
import type { RefusalKind } from './refusal.ts';

export const DAY_MS = 86_400_000;
export const TOOLS_NOT_SOLD = 'a question of this wallet used a paid tool inside the enclave, which this node does not sell; it answers this wallet again in a day';
export const toolsLine = (name: string) => `a question used a paid tool inside ${name}, which no model price covers: its wallet is turned away for a day`;

const SEALED_REASON_BYTES = 16_384;

/** Questions a wallet left before their answers came. Nothing is owed for an answer nobody waited for, but the enclave
 * charges this node for every question it passed on, so a wallet that keeps leaving is turned away for a day. What it may
 * leave open is ten cents, and as much again as it has paid here. */
export class LeftOpen {
  private by = new Map<string, { units: bigint; until: number }>();
  constructor(private readonly slack = 100_000n) {}
  /** `units`: the most the question it left could have cost, in USDC units. */
  left(payer: string, units: bigint, now = Date.now()): void {
    this.by = new Map([...this.by].filter(([, v]) => v.until > now));
    this.by.set(payer, { units: (this.by.get(payer)?.units ?? 0n) + units, until: now + DAY_MS });
  }
  /** What it left open today, when that is more than it may; null when it is not. */
  tooMuch(payer: string, paid: bigint, now = Date.now()): bigint | null {
    const v = this.by.get(payer);
    return v && v.until > now && v.units > this.slack + paid ? v.units : null;
  }
}
export const leftUnpaid = (dollars: string) => `this wallet left questions worth up to $${dollars} before their answers came, and this node pays for each one it passes on; it answers this wallet again in a day`;

async function readUpTo(body: AsyncIterable<Buffer>, most: number): Promise<Buffer | null> {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const p of body) {
    n += p.length;
    if (n > most) return null;
    parts.push(Buffer.from(p));
  }
  return Buffer.concat(parts);
}

export type EnclaveRefusal = { status: number; code: string; message: string; log: string; kind?: RefusalKind; sealed?: { nonce: string; status: number; data: string } };

export async function enclaveRefusal(a: Pick<EnclaveAnswer, 'status' | 'nonce' | 'stale' | 'body' | 'drop'> | null, name: string, model: string): Promise<EnclaveRefusal> {
  if (!a) return { status: 503, code: 'busy', message: `${name} did not answer`, log: `${name} did not answer a ${model} question; its router asks the next node`, kind: 'busy' };
  if (a.stale) {
    a.drop();
    return { status: 409, code: 'enclave_key', message: `this question was sealed to a key ${name} no longer holds; read /v1/enclave again and seal to the key it names`, log: `a ${model} question was sealed to a key ${name} no longer holds: its router reads the papers again` };
  }
  if (a.status === 200) {
    a.drop();
    return { status: 502, code: 'enclave_open', message: `${name} answered without sealing it, so the answer was not passed on`, log: `${name} answered a ${model} question without sealing it; dropped unread`, kind: 'other' };
  }
  if (a.status === 401 || a.status === 402 || a.status === 403) {
    a.drop();
    return { status: 503, code: 'busy', message: `this node cannot ask ${name} just now`, log: `${name} refused this node's key or its balance (${a.status}): check the key in enclaved.apiKeyEnv and the credit on that account`, kind: 'key' };
  }
  if (a.status === 429 || a.status >= 500) {
    a.drop();
    return { status: 503, code: 'busy', message: `${name} had no room for one more`, log: `${name} is busy (${a.status}) and turned a ${model} question away`, kind: 'busy' };
  }
  const data = a.nonce ? await readUpTo(a.body, SEALED_REASON_BYTES).catch(() => null) : (a.drop(), null);
  return {
    status: 400, code: 'enclave_refused', message: `${name} refused the question (${a.status})${data ? '; its reason is sealed to you' : ''}`, log: `${name} refused a ${model} question (${a.status}); ${data ? 'its reason went back sealed, unread here' : 'it gave no reason'}`, kind: 'other',
    ...(data && a.nonce ? { sealed: { nonce: a.nonce, status: a.status, data: data.toString('base64') } } : {}),
  };
}
