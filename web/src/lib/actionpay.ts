// Server only. The transaction behind the ask card: one signature opens a payment channel from the visitor's wallet to
// the cheapest node serving the model, with a deposit the size of the most this one question can cost there, and starts
// closing it in the same transaction, so the rest of the deposit goes back to the wallet once the node's time to redeem
// is up. A blink client signs transactions only, never a voucher, so the session key that pays this one answer is made
// on the site for it and kept in memory only, until the answer is paid or ten minutes pass. All it can do is pay that
// node from that channel, up to its deposit. Nothing here reads the chain: the caller brings the node list, a recent
// blockhash and the program's minimum deposit, from what the site already keeps.
/// <reference path="../types/orrery-node.d.ts" />
import { PublicKey, Transaction } from '@solana/web3.js';
import { ins } from 'orrery-node/dist/chain/program.js';
import { costOf, estimateInputTokens } from 'orrery-node/dist/pricing.js';
import { graceWords, QUESTION_MAX } from './actions.ts';
import { openChannelTx, PAGE_DEPOSIT_MAX } from './openchannel.ts';
import { askAndPay, deliver, fromOpen, usd, type Post } from './walletflow.ts';
import { isAddress, listed, pickNode, type Picked, type RelayEntry, type Reply } from './walletrelay.ts';
import { statedWeights } from './weights.ts';

/** The longest answer a blink asks for: the length the try page's relay asks for. */
export const BLINK_MAX_TOKENS = 600;
export const PENDING_TTL_MS = 10 * 60_000;
export const PENDING_MAX = 500;
/** The most of an answer the card shows; the rest is cut at a word with an ellipsis. */
export const ANSWER_SHOWN_MAX = 2_000;

/** The node list as any wallet sees it: a model a node keeps for $OREY holders, for good or for now, is left out there. */
export function forAnyWallet(entries: RelayEntry[], now = Date.now()): RelayEntry[] {
  return entries.map((e) => (e.manifest ? {
    ...e,
    manifest: { ...e.manifest, models: e.manifest.models.filter((m) => !m.holdersOnly && !(m.holdersFirstUntil && Date.parse(m.holdersFirstUntil) > now)) },
  } : e));
}

/** The deposit for one question: the most it can cost at the node's list price, the way the node counts it before it
 * answers (the prompt estimated, the longest answer asked for), and never under the program's minimum. */
export function askDeposit(price: { input: number; output: number }, question: string, minDeposit: bigint): bigint {
  const most = costOf(price, estimateInputTokens({ messages: [{ role: 'user', content: question }] }), BLINK_MAX_TOKENS);
  return most > minDeposit ? most : minDeposit;
}

export type PendingAsk = {
  wallet: string;
  channel: string;
  node: { address: string; name: string };
  model: string;
  price: { input: number; output: number };
  holderTiers: { share: number; off: number }[];
  deposit: string;
  question: string;
  session: { privateKey: CryptoKey; address: string };
  at: number;
};

/** The asks waiting for their wallet's signature, by channel, in memory only. Taking one removes it, so an answer is
 * paid once; one past its ten minutes is gone, and its whole deposit comes back to the wallet with nothing paid. */
export class PendingAsks {
  private readonly asks = new Map<string, PendingAsk>();
  constructor(private readonly ttlMs = PENDING_TTL_MS, private readonly max = PENDING_MAX) {}
  get size() { return this.asks.size; }
  put(p: PendingAsk, now = Date.now()) {
    for (const [k, v] of this.asks) if (now - v.at > this.ttlMs) this.asks.delete(k);
    while (this.asks.size >= this.max) this.asks.delete(this.asks.keys().next().value!);
    this.asks.set(p.channel, p);
  }
  take(channel: string, wallet: string, now = Date.now()): PendingAsk | null {
    const p = this.asks.get(channel);
    if (!p || p.wallet !== wallet) return null;
    this.asks.delete(channel);
    return now - p.at > this.ttlMs ? null : p;
  }
}

/** The one store the ask routes share in this server process. */
export function blinkAsks(): PendingAsks {
  const g = globalThis as { __orreryBlinkAsks?: PendingAsks };
  g.__orreryBlinkAsks ??= new PendingAsks();
  return g.__orreryBlinkAsks;
}

export type AskTx = { reply: Reply; open: { channel: string; node: Picked; deposit: bigint; question: string } | null };

const fail = (status: number, message: string): AskTx => ({ reply: { status, body: { message } }, open: null });

/** What POST /api/actions/ask answers a blink client: the one transaction for the wallet to sign (open the channel and
 * start closing it), and where to post once it lands, or a message saying why not. */
export function askTxReply(o: {
  wallet: unknown; model: unknown; question: unknown; entries: RelayEntry[]; blockhash: string | null; minDeposit: bigint | null;
  graceSecs: number | null; mint: string; session: string; id: bigint; now?: number;
}): AskTx {
  if (!isAddress(o.wallet)) return fail(400, 'A wallet address is needed.');
  if (typeof o.model !== 'string' || !o.model) return fail(400, 'Pick a model first.');
  const question = typeof o.question === 'string' ? o.question.trim() : '';
  if (!question) return fail(400, 'Type a question first.');
  if (question.length > QUESTION_MAX) return fail(400, `A question is at most ${QUESTION_MAX.toLocaleString('en-US')} characters.`);
  if (!o.blockhash || o.minDeposit === null) return fail(503, 'The site cannot reach Solana right now. Try again in a moment.');
  const node = pickNode(forAnyWallet(o.entries, o.now), o.model);
  if (!node) return fail(404, `No node on the network serves ${o.model.slice(0, 80)} to any wallet right now.`);
  const deposit = askDeposit(node.price, question, o.minDeposit);
  if (deposit > PAGE_DEPOSIT_MAX) return fail(400, `This question could cost more than ${usd(PAGE_DEPOSIT_MAX)} at ${node.name}. Ask a shorter one.`);
  try {
    const open = openChannelTx({ payer: o.wallet, provider: node.address, mint: o.mint, deposit, session: o.session, blockhash: o.blockhash, id: o.id });
    const tx = Transaction.from(Buffer.from(open.transaction, 'base64')).add(ins.requestClose(new PublicKey(o.wallet), new PublicKey(open.channel)));
    const back = o.graceSecs && o.graceSecs > 0 ? `${graceWords(o.graceSecs)} later` : 'once the channel closes';
    return {
      reply: {
        status: 200,
        body: {
          type: 'transaction',
          transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64'),
          message: `Opens a payment channel to ${node.name} with ${usd(deposit)} and starts closing it, in one signature. ${node.name} is paid only what it bills for this answer, and the rest comes back to your wallet on its own ${back}.`,
          links: { next: { type: 'post', href: `/api/actions/ask/answer?channel=${open.channel}` } },
        },
      },
      open: { channel: open.channel, node, deposit, question },
    };
  } catch (e) {
    return fail(400, (e as Error).message.slice(0, 200));
  }
}

/** An answer as the card shows it: whole up to ANSWER_SHOWN_MAX characters, else cut at the last space before it. */
export function shownAnswer(answer: string): string {
  const a = answer.trim();
  if (!a) return '(The model answered with no text.)';
  if (a.length <= ANSWER_SHOWN_MAX) return a;
  const cut = a.slice(0, ANSWER_SHOWN_MAX);
  const at = cut.lastIndexOf(' ');
  return `${(at > ANSWER_SHOWN_MAX / 2 ? cut.slice(0, at) : cut).trimEnd()}\u2026`;
}

/** The sentence the answer card adds when the node billed the holder price: only a discount the node's own price list
 * offers counts, so a node cannot claim one in the card. */
export function holderSentence(node: string, tiers: { off: number }[], off: number): string {
  if (!(off > 0) || !tiers.some((t) => t.off === off)) return '';
  return ` This wallet holds $OREY, so that is ${(off / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}% under ${node}'s list price.`;
}

/** The answer card's line on the weights behind the answer, as the node that answered states them on its price list, in
 * the price page's words; empty when it states nothing. */
export function weightsSentence(node: RelayEntry, model: string): string {
  const w = statedWeights(node.manifest?.models.find((m) => m.id === model)?.weights);
  return w ? `\n\n${node.manifest?.name ?? 'The node'} states its weights for ${model}: ${w.says}.` : '';
}

/** What POST /api/actions/ask/answer answers a blink client once the wallet's transaction has landed: the site takes
 * the session key it kept for that channel (once, and only for the wallet that signed), asks the node through the same
 * relay as the try page, signs one payment for exactly what the node billed, hands it over, and lets the key go. The
 * card that comes back holds the answer and what was paid, or why there is no answer and what comes back. */
export async function answerReply(o: {
  channel: unknown; account: unknown; asks: PendingAsks; entries: RelayEntry[]; site: string; graceSecs: number | null;
  ask: (node: RelayEntry, channel: string, model: string, prompt: string) => Promise<Reply>;
  voucher: (node: RelayEntry, channel: string, voucher: string) => Promise<Reply>;
  subtle?: SubtleCrypto; sleep?: (ms: number) => Promise<void>; now?: number;
}): Promise<Reply> {
  if (!isAddress(o.channel) || !isAddress(o.account)) return { status: 400, body: { message: 'A channel and a wallet address are needed.' } };
  const p = o.asks.take(o.channel, o.account, o.now);
  const back = o.graceSecs && o.graceSecs > 0 ? `${graceWords(o.graceSecs)} after it was opened` : 'once the channel closes';
  if (!p) return { status: 404, body: { message: `The site holds no key for this channel now: its answer was already given, or ten minutes passed. Nothing more can be paid from it, and what is left comes back to your wallet on its own ${back}.` } };
  const icon = new URL('/og.jpg', o.site).toString();
  const deposit = BigInt(p.deposit);
  const done = (title: string, description: string): Reply => ({ status: 200, body: { type: 'completed', icon, title, description, label: 'Answered' } });
  const node = listed(o.entries, p.node.address);
  if (!node) return done('No answer', `${p.node.name} left the network list before it answered, so the site did not ask it and nothing was paid. All ${usd(deposit)} comes back to your wallet on its own ${back}.`);
  const saved = fromOpen({ channel: p.channel, node: p.node, model: p.model, price: p.price, holderTiers: p.holderTiers, deposit: p.deposit }, p.wallet, null);
  if (!saved) return done('No answer', `The site could not read this channel back, so it did not ask and nothing was paid. All ${usd(deposit)} comes back to your wallet on its own ${back}.`);
  const post: Post = (path, body) => (path === '/api/wallet/ask'
    ? o.ask(node, String(body.channel), String(body.model), String(body.prompt))
    : o.voucher(node, String(body.channel), String(body.voucher)));
  const asked = await askAndPay(post, saved, p.session.privateKey, p.question, { subtle: o.subtle, sleep: o.sleep });
  if (!asked.ok) {
    const paid = BigInt(asked.saved.paid);
    return done('No answer', `${asked.message} ${paid === 0n ? `Nothing was paid, and all ${usd(deposit)}` : `At least ${usd(deposit - paid)} of the ${usd(deposit)}`} comes back to your wallet on its own ${back}.`);
  }
  const s = asked.saved.delivered ? asked.saved : await deliver(post, asked.saved);
  const paid = BigInt(s.paid);
  const rest = s.delivered ? `The other ${usd(deposit - paid)} comes back to your wallet on its own ${back}.` : `At least ${usd(deposit - paid)} of the ${usd(deposit)} comes back to your wallet on its own ${back}.`;
  return done(`${p.model}, answered by ${asked.node}`, `${shownAnswer(asked.answer)}\n\n${asked.node} billed ${usd(asked.cost)} for this answer, paid from your channel.${holderSentence(asked.node, p.holderTiers, asked.off)} ${rest}${weightsSentence(node, p.model)}`);
}
