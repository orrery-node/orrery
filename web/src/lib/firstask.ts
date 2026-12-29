// A node that has just been listed does not wait for the demo's next round: its operator puts the node's address on
// /run and the demo asks it now, in the words and under the cost cap of its hourly question (lib/newcomers), and pays it
// for the answer. The list of nodes is read from Solana again only for a node this server does not know yet, and only
// after one cheap read has found it there.
import { isNewcomer, newcomersToAsk, OWN_PRICE_UNDER } from './newcomers.ts';

/** The least time between two readings of the whole list for this, and the most in a day. */
export const REREAD_MS = 2 * 60_000;
export const REREADS_A_DAY = 24;
/** How long one node waits before it is asked here again: after an answer, and after a question it missed, which costs
 * nobody anything and is often a model server that was still loading. */
export const AGAIN_MS = 10 * 60_000;
export const MISSED_MS = 60_000;

type Price = { input: number | bigint; output: number | bigint };
export type Listing = {
  address: string;
  account: { registeredAt: bigint | number; authority: { toBase58(): string }; active: boolean };
  manifest: { name: string; models: readonly { id: string; price: Price; kind?: string; holdersOnly?: boolean }[] } | null;
  unansweredAt?: number;
  upstream?: 'up' | 'down';
};
export type Asked = { ok: true; answer: string; ms: number; paid: string | null } | { ok: false; why: 'budget' | 'silent' | 'refused'; said?: string; /** The node took it, and its model server turned it away. */ byModel?: boolean; /** The model may still be starting, and is asked for again without another press. */ again?: boolean };
export type Said = { ok: boolean; text: string; answer?: string; node?: string; paid?: string };
export type World = {
  /** The nodes this server knows. */
  listings(): Iterable<Listing>;
  /** Whether Solana holds a listing at this address or under this wallet: one read, no list. */
  onChain(address: string): Promise<boolean>;
  /** Reads the whole list again. */
  reread(): Promise<void>;
  ask(node: { address: string; model: string }): Promise<Asked>;
  /** Whether an answer from this node counts toward the week's pool now. */
  inPool(address: string, nowMs: number): boolean;
  team: readonly string[];
};

/** The address in what was typed: a wallet, a listing, or the link to a node's page here. Null when there is none. */
export function addressIn(typed: string): string | null {
  const last = typed.trim().replace(/[?#].*$/, '').split('/').filter(Boolean).pop() ?? '';
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(last) ? last : null;
}

const secs = (ms: number) => { const s = Math.max(1, Math.ceil(ms / 1000)); return `${s} second${s === 1 ? '' : 's'}`; };
const mins = (ms: number) => { const m = Math.max(1, Math.ceil(ms / 60_000)); return `${m} minute${m === 1 ? '' : 's'}`; };
const no = (text: string, node?: string): Said => ({ ok: false, text, ...(node ? { node } : {}) });

/** Why the router could not get an answer out of the one node it asked, for that node's operator: the reason alone,
 * without the node's name, a URL or an IP address. A node never passes on what its model server said, only that it
 * refused, so that code is put in words here. Null when the router did not get as far as asking. */
export function whatItSaw(error: { code?: string; message?: string } | undefined): string | null {
  if (error?.code !== 'all_failed' || !error.message) return null;
  const why = error.message.replace(/^all providers failed: /, '').split('; ')[0].replace(/^[^:]*: /, '')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '').replace(/\[?\b[0-9a-f]*(?:[.:][0-9a-f]+){3,}\]?(?::\d+)?/gi, '').replace(/\s+/g, ' ').replace(/[\s.:,]+$/, '').trim();
  if (why.endsWith('(upstream_error)')) return 'your node took the question, but its model server turned it away, as one does while a model is still loading';
  // A node before 1.18.0 does not say which kind of busy it was.
  if (why.endsWith('(busy): its model server had no room for one more')) return 'your node took the question, but its model server turned it away: it had no room for one more, as while a model is still loading';
  if (why.endsWith('(busy): its model was still being read into memory')) return 'your node took the question, but its model was still being read into memory';
  if (why.endsWith('500 (internal)')) return 'your node took the question and then failed, as one does when its model server is off';
  return why ? (why.length > 160 ? `${why.slice(0, 157).trimEnd()}\u2026` : why) : null;
}

export const NOT_AN_ADDRESS = 'That does not look like a Solana address. Use your node\u2019s wallet or its listing.';

/** One server's desk for first questions: what it has read and whom it has asked is kept between presses. */
export function firstAsk(w: World): (typed: string, nowMs: number) => Promise<Said> {
  const asked = new Map<string, { at: number; wait: number }>();
  const seen = new Set<string>();
  let read = { at: -Infinity, day: '', n: 0 };
  let reading: Promise<void> | null = null;

  const find = (a: string) => [...w.listings()].find((l) => l.address === a || l.account.authority.toBase58() === a);
  /** Reads the list again, or says in how long it can. Presses that arrive while it is being read share that reading. */
  const reread = async (nowMs: number): Promise<number> => {
    if (!reading) {
      const day = new Date(nowMs).toISOString().slice(0, 10);
      const n = read.day === day ? read.n : 0;
      if (n >= REREADS_A_DAY) return Infinity;
      if (nowMs - read.at < REREAD_MS) return REREAD_MS - (nowMs - read.at);
      read = { at: nowMs, day, n: n + 1 };
      reading = w.reread().finally(() => { reading = null; });
    }
    await reading;
    return 0;
  };

  return async (typed, nowMs) => {
    const a = addressIn(typed);
    if (!a) return no(NOT_AN_ADDRESS);
    let l = find(a);
    if (!l) {
      if (!seen.has(a)) {
        if (!(await w.onChain(a))) return no('Solana has no node under this address yet. List it first, then press again.');
        seen.add(a);
      }
      const wait = await reread(nowMs);
      l = find(a);
      if (!l) {
        if (wait === 0) return no('Your node is on Solana, but the list this page just read does not have it yet. Press again in two minutes.');
        return no(wait === Infinity
          ? 'Your node is on Solana. This page has read the list of nodes as often as it does in a day, so the demo asks your node on its next round, within two hours.'
          : `Your node is on Solana. This page reads the list of nodes again in ${secs(wait)}: press then.`);
      }
    }
    if (w.team.includes(l.address)) return no('That is one of our own nodes. This is for everyone else\u2019s.');
    if (!l.account.active) return no('This listing is switched off. Start the node and list it again, then press.', l.address);
    if (!l.manifest) {
      const wait = await reread(nowMs);
      l = find(a) ?? l;
      if (!l.manifest) return no(`Your node is on Solana, but its price list did not load from here. Check that it is running and that its address opens from outside${wait > 0 && wait < Infinity ? `, then press again in ${secs(wait)}` : ''}.`, l.address);
    }
    const { address, manifest } = l;
    const before = asked.get(address);
    if (before && nowMs - before.at < before.wait) return no(`This node was asked from here ${nowMs - before.at < 60_000 ? 'a moment' : mins(nowMs - before.at)} ago. It can be asked again in ${before.wait - (nowMs - before.at) < 60_000 ? secs(before.wait - (nowMs - before.at)) : mins(before.wait - (nowMs - before.at))}.`, address);
    if (l.upstream === 'down') return no('Your node answers, but its model server does not. Start the model server, wait a minute, then press again.', address);
    if (l.unansweredAt) return no('Your node is listed, but it is not answering the network\u2019s health checks. Check that it is running, wait a minute, then press again.', address);
    const [q] = newcomersToAsk([l], [], nowMs, nowMs, () => true);
    if (!q) return no(`Your node is up, but this question needs a chat model that is open to everyone and costs under $${OWN_PRICE_UNDER} per million tokens.`, address);
    for (const [k, a] of asked) if (nowMs - a.at >= a.wait) asked.delete(k);
    asked.set(address, { at: nowMs, wait: AGAIN_MS });
    const r = await w.ask(q);
    if (!r.ok) {
      if (r.why === 'budget') {
        asked.delete(address);
        return no('The demo has spent what it may today. It starts again at 00:00 UTC.', address);
      }
      asked.set(address, { at: nowMs, wait: MISSED_MS });
      return no(`The demo asked ${q.model} on your node and ${r.why === 'silent' ? 'heard nothing for a minute' : 'got no answer'}. ${r.said ? `What our router saw: ${r.said}. The node\u2019s log has more` : 'Look at the node\u2019s log'}. Nothing was charged${r.again ? '. A model that is still starting has two more minutes: the demo goes on asking for it, and pays for the answer when it comes' : ', and you can press again in a minute'}.`, address);
    }
    return {
      ok: true, node: address, ...(r.answer ? { answer: r.answer } : {}), ...(r.paid ? { paid: r.paid } : {}),
      text: [
        `${manifest!.name} answered in ${(r.ms / 1000).toFixed(1)} seconds${r.paid ? ` and was paid $${r.paid}` : ''}.`,
        ...(isNewcomer(l.account.registeredAt, nowMs) ? ['The demo goes to new nodes first, through their first week.'] : []),
        ...(w.inPool(address, nowMs) ? ['It is in this week\u2019s pool as long as it still answers on the last day.'] : []),
      ].join(' '),
    };
  };
}
