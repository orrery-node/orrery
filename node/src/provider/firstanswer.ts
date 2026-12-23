// The first answer a router paid this node for. It is kept in the node's folder (first.json) and said once, in the log
// and to the notify webhook: until the first payout lands, it is the only sign that listing the node worked. A node that
// was answering before this file existed has no record of its first, and says nothing rather than name a later one.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { usd } from '../pricing.ts';

export type FirstAnswer = { at: number; model: string; units: string };

export function writeFirstAnswer(path: string, f: FirstAnswer): void {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify({ at: f.at, model: f.model, units: f.units })}\n`, { flag: 'wx' });
  } catch {
    // the log line says it either way
  }
}

export function readFirstAnswer(path: string): FirstAnswer | null {
  if (!existsSync(path)) return null;
  try {
    const f = JSON.parse(readFileSync(path, 'utf8')) as FirstAnswer;
    return Number.isFinite(f.at) && typeof f.model === 'string' && !!f.model && typeof f.units === 'string' && /^\d+$/.test(f.units) ? { at: f.at, model: f.model, units: f.units } : null;
  } catch {
    return null;
  }
}

/** Where a node nobody has paid yet can have itself asked. In words only: the operator opens the page and puts the
 * listing in, and the demo there asks the node and pays it. The node calls nothing of the project's. */
export const FIRST_ASK_AT = 'orrerynode.com/run';
/** A node’s own page: whether the network reaches it, from any phone. Said, never called. */
export const nodePage = (listing: string): string => `orrerynode.com/address/${listing}`;

/** Said when the node is listed, and in its log while no router has found it yet. */
export const askFirst = (listing: string): string => `to have it asked its first question now, put ${listing} in the box on ${FIRST_ASK_AT}: the demo there asks it one and pays it`;

/** The node log's line, once, when routers have found the node and none has paid it three minutes after it started. */
export const unpaidNote = (listing: string): string => `routers reach this node, and none has paid it for an answer yet; ${askFirst(listing)}`;

/** `provider status`, where the first paid answer will stand:
 *   first paid answer     none yet; to have it asked its first question now, put 8rti… in the box on orrerynode.com/run: … */
export const unpaidLine = (listing: string): string => `  first paid answer     none yet; ${askFirst(listing)}`;

/** The console's sentence before the first. It runs in the page, so it uses nothing from outside itself. */
export function unpaidConsole(listing: string): string {
  return 'No router has paid this node for an answer yet. To have it asked its first question now, put ' + listing + ' in the box on orrerynode.com/run: the demo there asks it one and pays it.';
}

/** Whether a node was paid for an answer before: a priced answer in its log, or money already redeemed on a channel. */
export function paidBefore(served: readonly { cost: string }[], redeemed: readonly bigint[]): boolean {
  return served.some((t) => Number(t.cost) > 0) || redeemed.some((r) => r > 0n);
}

/** How long after the first signed payment a node never paid out on chain sends it to the wallet: long enough for the
 * payments of answers right behind it to go in the same transaction. */
export const FIRST_PAYOUT_AFTER_MS = 5_000;

/** Whether the first payout goes out by itself seconds after the first answer, or keeps to the payout rounds: an
 * operator who set rounds more than ten minutes apart chose when money moves. */
export function firstPayoutSoon(everySecs: number): boolean {
  return everySecs <= 600;
}

/** The node's log line, and what the webhook is told:
 *   first paid answer: a router signed $0.000015 to this node for gemma-3-27b. It goes to your wallet in a few seconds */
export function firstAnswerSentence(f: FirstAnswer, everySecs: number, firstPayout: boolean): string {
  const when = !firstPayout ? 'with the next payout' : firstPayoutSoon(everySecs) ? 'in a few seconds' : `at the next payout round (every ${Math.round(everySecs / 60)} min)`;
  return `first paid answer: a router signed $${usd(BigInt(f.units))} to this node for ${f.model}. It goes to your wallet ${when}`;
}

export function firstAnswerNotice(node: string, sentence: string, f: FirstAnswer): { text: string; content: string; firstAnswer: { node: string; at: string; model: string; signed: string } } {
  const line = `${node}: ${sentence}`;
  return { text: line, content: line, firstAnswer: { node, at: new Date(f.at).toISOString(), model: f.model, signed: usd(BigInt(f.units)) } };
}

/** `provider status`, under the answers since start:
 *   first paid answer     2026-12-22 02:15 UTC, gemma-3-27b, $0.000015 */
export function firstAnswerLine(f: FirstAnswer): string {
  return `  first paid answer     ${new Date(f.at).toISOString().slice(0, 16).replace('T', ' ')} UTC, ${f.model}, $${usd(BigInt(f.units))}`;
}

/** The console's sentence, for the week after it; empty before the first and once the week is over. It runs in the
 * page, so it uses nothing from outside itself. */
export function firstAnswerConsole(f: FirstAnswer | null | undefined, now: number): string {
  if (!f || now - f.at >= 7 * 86_400_000) return '';
  return `Your first paid answer came on ${new Date(f.at).toISOString().slice(0, 16).replace('T', ' at ')} UTC: ${f.model}, $${(Number(f.units) / 1e6).toFixed(6)}, signed by the router that asked.`;
}
