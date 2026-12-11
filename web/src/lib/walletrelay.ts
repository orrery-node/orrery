// Server only. The site's half of asking from any wallet: it picks the node for a model from the node list the site
// already keeps (no read of the chain for it), and carries the page's question to that node and the page's signed
// payment back. It relays only to nodes listed on Solana, never to an address a visitor types, and holds no key: every
// voucher arrives signed by the page.

export type RelayModel = { id: string; price: { input: number; output: number }; holdersOnly?: true; holdersFirstUntil?: string; kind?: string; weights?: unknown };
export type RelayEntry = {
  address: string;
  account: { endpoint: string; authority?: unknown };
  manifest: { name: string; models: RelayModel[]; holder?: { tiers: { share: number; off: number }[] } } | null;
};

export type Picked = {
  address: string;
  name: string;
  endpoint: string;
  model: string;
  price: { input: number; output: number };
  /** What the node takes off for $OREY holders, top tier first (basis points, at a share of the supply). */
  holderTiers: { share: number; off: number }[];
  /** The node keeps this model for wallets that get its holder price, for now or for good. */
  holdersFirst: boolean;
};

const isChat = (m: RelayModel) => m.kind === undefined || m.kind === 'chat';
const listPrice = (m: RelayModel) => m.price.input + m.price.output;

/** The node serving a chat model at the lowest listed price (input and output per million together), by name on a tie. */
export function pickNode(entries: RelayEntry[], model: string): Picked | null {
  const serving = entries
    .flatMap((e) => (e.manifest?.models ?? []).filter((m) => m.id === model && isChat(m)).map((m) => ({ e, m })))
    .sort((a, b) => listPrice(a.m) - listPrice(b.m) || a.e.manifest!.name.localeCompare(b.e.manifest!.name));
  const best = serving[0];
  if (!best) return null;
  return {
    address: best.e.address,
    name: best.e.manifest!.name,
    endpoint: best.e.account.endpoint.replace(/\/$/, ''),
    model,
    price: best.m.price,
    holderTiers: [...(best.e.manifest!.holder?.tiers ?? [])].sort((a, b) => b.off - a.off),
    holdersFirst: !!best.m.holdersOnly || (!!best.m.holdersFirstUntil && Date.parse(best.m.holdersFirstUntil) > Date.now()),
  };
}

/** A node on the site's list, by its address: the only kind the site relays to. */
export function listed(entries: RelayEntry[], address: string): RelayEntry | null {
  return entries.find((e) => e.address === address && !!e.manifest) ?? null;
}

export const isAddress = (s: unknown): s is string => typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
export const isVoucher = (s: unknown): s is string => typeof s === 'string' && /^\d{1,20}\.[0-9a-f]{64}\.[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(s);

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

/** One value read from the chain at most once every keepMs however many visitors ask meanwhile; a failed read is not
 * kept, so the next one tries again. */
export class Kept<T> {
  private held: { at: number; value: Promise<T> } | null = null;
  constructor(private read: () => Promise<T>, private keepMs: number) {}
  get(now = Date.now()): Promise<T> {
    if (this.held && now - this.held.at < this.keepMs) return this.held.value;
    const value = this.read();
    const held = { at: now, value };
    this.held = held;
    value.catch(() => {
      if (this.held === held) this.held = null;
    });
    return value;
  }
}

/** A recent blockhash, read at most once every 20 seconds however many wallets open or close channels meanwhile. */
export class Blockhashes extends Kept<string> {
  constructor(read: () => Promise<string>, keepMs = 20_000) {
    super(read, keepMs);
  }
}

/** The wallet that runs a listed node, from the node list the site already keeps: what a channel's close names. */
export function authorityOf(e: RelayEntry | null): string | null {
  const a = e?.account.authority;
  if (typeof a === 'string') return isAddress(a) ? a : null;
  if (a && typeof (a as { toBase58?: unknown }).toBase58 === 'function') return (a as { toBase58(): string }).toBase58();
  return null;
}

/** A few requests from one address per window: the site carries questions it does not pay for, but it still carries them. */
export function limiter(perWindow: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (ip: string, now = Date.now()): boolean => {
    const mine = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
    if (mine.length >= perWindow) {
      hits.set(ip, mine);
      return false;
    }
    mine.push(now);
    hits.set(ip, mine);
    if (hits.size > 50_000) hits.clear();
    return true;
  };
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;

export type Relayed =
  | { ok: true; answer: string; record: AnswerRecord; off: number }
  | { ok: false; status: number; code: string; message: string; owed?: string; paid?: string };

/** One question to the node, paid through the page's channel: what came back, or what the node said instead. */
export async function relayAsk(fetchFn: Fetch, endpoint: string, channel: string, model: string, prompt: string, maxTokens = 600): Promise<Relayed> {
  const r = await fetchFn(`${endpoint.replace(/\/$/, '')}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-orrery-channel': channel },
    body: JSON.stringify({ model, max_tokens: maxTokens, stream: true, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await r.text();
  if (r.status !== 200) {
    let e: { error?: { code?: string; message?: string; owed?: string; paid?: string } } = {};
    try {
      e = JSON.parse(text);
    } catch {
      e = {};
    }
    return { ok: false, status: r.status, code: e.error?.code ?? 'node_error', message: e.error?.message ?? `the node answered ${r.status}`, ...(e.error?.owed ? { owed: String(e.error.owed) } : {}), ...(e.error?.paid ? { paid: String(e.error.paid) } : {}) };
  }
  const read = readAnswer(text);
  if (!read.record) return { ok: false, status: 502, code: 'no_record', message: 'the node answered without saying what it billed' };
  return { ok: true, answer: read.answer, record: read.record, off: read.off };
}

/** The page's signed payment, handed to the node: what the node now counts as paid and as owed. */
export async function relayVoucher(fetchFn: Fetch, endpoint: string, channel: string, voucher: string): Promise<{ status: number; paid: string | null; owed: string | null }> {
  const r = await fetchFn(`${endpoint.replace(/\/$/, '')}/orrery/voucher`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ channel, voucher }),
    signal: AbortSignal.timeout(15_000),
  });
  let j: { paid?: unknown; owed?: unknown } = {};
  try {
    j = JSON.parse(await r.text());
  } catch {
    j = {};
  }
  return { status: r.status, paid: j.paid === undefined ? null : String(j.paid), owed: j.owed === undefined ? null : String(j.owed) };
}

export type Reply = { status: number; body: Record<string, unknown> };

/** What /api/wallet/ask answers the page: the node's answer with what it billed, what the node said when it refused, or
 * that it did not answer in time. */
export async function askReply(fetchFn: Fetch, node: RelayEntry, channel: string, model: string, prompt: string, maxTokens = 600): Promise<Reply> {
  const name = node.manifest?.name ?? 'The node';
  try {
    const r = await relayAsk(fetchFn, node.account.endpoint, channel, model, prompt, maxTokens);
    if (r.ok) return { status: 200, body: { ...r, node: name } };
    return { status: r.status, body: { error: r.message, code: r.code, ...(r.owed ? { owed: r.owed } : {}), ...(r.paid ? { paid: r.paid } : {}) } };
  } catch {
    return { status: 504, body: { error: `${name} did not answer in time. Nothing is owed for an answer that did not come.` } };
  }
}

/** What /api/wallet/voucher answers the page: what the node now counts as paid and as owed. */
export async function voucherReply(fetchFn: Fetch, node: RelayEntry, channel: string, voucher: string): Promise<Reply> {
  const name = node.manifest?.name ?? 'The node';
  try {
    const r = await relayVoucher(fetchFn, node.account.endpoint, channel, voucher);
    return { status: r.status === 200 ? 200 : 502, body: r };
  } catch {
    return { status: 504, body: { error: `${name} did not take the payment in time; the page sends it again with the next question.` } };
  }
}
