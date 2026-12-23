// What a node does when it is told to stop. An answer cut off half way is an answer nobody pays for, and one whose
// router had not signed for it yet is owed by someone who may not come back. So a node that is stopped takes nothing
// new, finishes the answers it is giving, takes the signature for each, and goes.
import { usd } from '../pricing.ts';

/** How long the answers a node is giving may still take: within the 20 s launchd gives a program to end. */
export const STOP_MS = 18_000;
/** How long a router's signature for an answer that just ended is waited for. It is sent right behind the answer. */
export const SIGN_MS = 3_000;
/** How long a payout already on its way to Solana is waited for. One that is cut off is found on chain at the next start. */
export const PAYOUT_MS = 5_000;

/** Why a request is turned away while the node stops (503, code "stopping"). Nothing is owed for it. Routers of every
 * release ask the next node, and one with no other asks this one again a moment later, when it is back. */
export const STOPPING = 'this node is stopping, so it takes nothing new; ask another node, or this one again in a moment';

/** What was still open when the node went. */
export type Left = { answers: number; unsigned: number };

const answers = (n: number) => `${n} answer${n === 1 ? '' : 's'}`;

/** Said when a node with answers in flight is told to stop. */
export const finishingLine = (n: number, ms = STOP_MS): string =>
  `stopping: ${answers(n)} to finish first, for up to ${Math.round(ms / 1000)} s. Nothing new is taken. Press Ctrl-C again to stop at once`;

/** The last line: what was left open, and what is signed to this node and still to be paid out. */
export function stoppedLine(left: Left, waiting: bigint, redeem: string): string {
  const open = [
    ...(left.answers ? [`${answers(left.answers)} cut off, still going after the time to finish`] : []),
    ...(left.unsigned ? [`${answers(left.unsigned)} not signed for yet (a router signs for it before this node answers it again)`] : []),
  ];
  const paid = waiting > 0n ? ` $${usd(waiting)} is signed to this node and not paid out yet: that happens when it is on again, or now with ${redeem}` : '';
  return `stopped${open.length ? `, with ${open.join(' and ')}` : ''}.${paid}`;
}
