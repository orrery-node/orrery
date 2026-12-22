// POST /api/try — one question, answered by a provider on Solana mainnet and paid per answer by the site's router.
// GET  /api/try — whether the demo router is up, how many providers it sees, and what it has spent today.
import { DEMO_MODELS, DEMO_PORT, demo, demoWalletKey, sweepIfDue, warm } from '@/lib/demo';
import { signCard } from '@/lib/card';
import { askNewcomerFirst, cappedHeaders, newcomerModels, pickNewcomer } from '@/lib/newcomers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PER_IP = 5;
const WINDOW_MS = 10 * 60_000;
const PER_DAY = 2000;
const MAX_PROMPT = 400;
// The model answering runs on a provider's machine and knows nothing about Orrery, so questions about Orrery get the
// facts it would otherwise make up.
const ORRERY_FACTS = [
  'Answer plainly in under 90 words.',
  'If asked about Orrery: it is a peer-to-peer AI inference network on Solana. A router on the user\'s computer picks a provider listed on chain, pays it per answer through a USDC payment channel with signed running totals, and the provider redeems on chain. The settlement program takes no fee (0%); providers set their own per-token prices. The code is MIT-licensed and installs with npx -y orrery-node.',
  'Do not state any other Orrery fee, price, token detail, partnership or date. If unsure, say you do not know and point to orrerynode.com/docs.',
].join(' ');

const hits = new Map<string, number[]>();
let day = { key: '', n: 0 };
let queue: Promise<unknown> = Promise.resolve();

const usd = (units: bigint) => `${units / 1_000_000n}.${(units % 1_000_000n).toString().padStart(6, '0')}`;
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

function allow(ip: string): string | null {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  if (day.key !== today) day = { key: today, n: 0 };
  if (day.n >= PER_DAY) return 'The demo has answered its share for today. Run your own router with npx -y orrery-node router.';
  const mine = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (mine.length >= PER_IP) return 'Five questions per ten minutes from one address. Your own router has no such limit.';
  mine.push(now);
  hits.set(ip, mine);
  day.n += 1;
  return null;
}

export async function GET() {
  const d = await demo();
  if (!d) return json(200, { online: false });
  sweepIfDue();
  const recent = d.router.trips.slice(-12).reverse().map((t) => ({ at: t.at, model: t.model, provider: t.providerName, inputTokens: t.inputTokens, outputTokens: t.outputTokens, cost: t.cost, ttftMs: t.ttftMs, sealed: t.sealed }));
  const newModels = newcomerModels(d.registry.usable(), DEMO_MODELS, Date.now());
  return json(200, { online: true, providers: d.registry.usable().length, newModels, wallet: d.wallet, spentToday: usd(d.channels.todaySpent()), cap: '0.500000', recent });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { prompt?: unknown; model?: unknown } | null;
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) return json(400, { error: 'Ask something first.' });
  if (prompt.length > MAX_PROMPT) return json(400, { error: `Keep it under ${MAX_PROMPT} characters.` });
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  const refused = allow(ip);
  if (refused) return json(429, { error: refused });
  const d = await demo();
  if (!d) return json(503, { error: 'The demo router is offline right now.' });
  sweepIfDue();
  // The page's own models, and in a new node's first week the ones only new nodes serve, each held to the same cost cap.
  const wanted = typeof body?.model === 'string' ? body.model : DEMO_MODELS[0];
  const own = (DEMO_MODELS as readonly string[]).includes(wanted);
  if (!own && !newcomerModels(d.registry.usable(), DEMO_MODELS, Date.now()).includes(wanted)) return json(400, { error: 'No new node serves that model right now. Pick another one.' });
  const model = wanted;

  const ask = (first: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${DEMO_PORT}/v1/chat/completions`, {
      method: 'POST',
      // A node that restarts (the seed does on each deploy, for about 40 s) is away, not gone: a visitor's question
      // waits for it, up to the 30 s a request may ask for, instead of coming back as an error.
      headers: { 'content-type': 'application/json', 'x-orrery-patience': '30', ...(own ? {} : cappedHeaders()), ...first },
      body: JSON.stringify({
        model,
        // Room for a reasoning model to think and still answer: at 220 one question in six came back empty.
        max_tokens: 600,
        messages: [
          { role: 'system', content: ORRERY_FACTS },
          { role: 'user', content: prompt },
        ],
      }),
      // A new node asked first gets less time than the network: a visitor is still waiting for whoever answers after it.
      signal: AbortSignal.timeout('x-orrery-provider' in first ? 30_000 : 60_000),
    });
  const run = async () => {
    const t0 = Date.now();
    // A node in its first week that serves this model is asked first (lib/newcomers), then the rest of the network.
    const fresh = pickNewcomer(d.registry.offers(model), d.router.trips, Date.now(), (a) => d.router.stats.all().get(a)?.cooldownUntil ?? 0);
    let { r } = await askNewcomerFirst(ask, fresh);
    let j = (await r.json().catch(() => ({}))) as { choices?: { message?: { content?: string } }[]; error?: { code?: string; message?: string } };
    if (!r.ok && /simulation failed|blockhash|cooling down|all providers failed/i.test(j.error?.message ?? '')) {
      await warm(d);
      r = await ask();
      j = (await r.json().catch(() => ({}))) as typeof j;
    }
    if (!r.ok) {
      const budget = j.error?.code === 'budget';
      return json(budget ? 429 : 502, { error: budget ? 'The demo has spent its $0.50 for today. Run your own router with npx -y orrery-node router.' : `The network could not answer: ${j.error?.message ?? r.status}` });
    }
    // A reasoning model can still spend its whole budget thinking and say nothing. Ask once more before a visitor is
    // shown a blank answer; if that is empty too, say so in words.
    let answer = j.choices?.[0]?.message?.content ?? '';
    if (!answer.trim()) {
      const again = await ask();
      const ja = (await again.json().catch(() => ({}))) as typeof j;
      if (again.ok) answer = ja.choices?.[0]?.message?.content ?? '';
    }
    if (!answer.trim()) return json(502, { error: 'The model spent its whole budget thinking and never answered. Ask again, or pick another model.' });
    const trip = d.router.trips[d.router.trips.length - 1];
    const ch = d.channels.list().find((c) => c.provider === trip?.provider);
    // The answer's card: carried whole in its own link and signed by the demo wallet that paid for it, so whoever asked
    // can share it and the page needs nothing stored.
    const key = demoWalletKey();
    let card: string | null = null;
    if (key && trip) {
      try {
        card = signCard({ q: prompt, a: answer, model: trip.model, gpu: trip.providerName || `${trip.provider.slice(0, 4)}\u2026${trip.provider.slice(-4)}`, paid: trip.billed ?? trip.cost, off: trip.off ?? 0, at: Math.floor(Date.now() / 1000), payer: d.wallet, node: trip.provider, ...(ch ? { ch: ch.channel } : {}) }, key);
      } catch {
        card = null;
      }
    }
    return json(200, {
      answer,
      model: trip?.model ?? model,
      route: trip?.route ?? 'auto',
      provider: { address: trip?.provider, name: trip?.providerName },
      inputTokens: trip?.inputTokens ?? 0,
      outputTokens: trip?.outputTokens ?? 0,
      cost: trip?.cost ?? null,
      ttftMs: trip?.ttftMs ?? null,
      totalMs: Date.now() - t0,
      holderOff: trip?.off ?? 0,
      channel: ch ? { address: ch.channel, deposit: usd(ch.deposit), signed: usd(ch.cumulative) } : null,
      payer: d.wallet,
      spentToday: usd(d.channels.todaySpent()),
      card,
    });
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  try {
    return await result;
  } catch (e) {
    return json(502, { error: `The network could not answer: ${(e as Error).message}` });
  }
}
