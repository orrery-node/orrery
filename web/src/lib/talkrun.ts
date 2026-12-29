// Between a talk on the page and a talk in a file (lib/talk).
import type { Attached } from './attach.ts';
import type { Turn } from './asksealed.ts';
import type { Paid } from './live.ts';
import type { Signature } from './signed.ts';
import type { Heard, Talk } from './talk.ts';

type Answer = { text: string; paid: Paid; signed?: Signature | null };
/** What an answer out of a file still says of itself: who gave it, and with which model. */
const heardOf = (h: Heard): Paid => ({ model: h.model, provider: { address: h.address, name: h.name }, outside: h.outside, inputTokens: 0, outputTokens: 0, cost: null, ttftMs: null, totalMs: 0, sealed: 'browser', holderOff: 0, channel: null, spentToday: '0', card: null });
/** A talk out of a file, the way the page has one that was just had, and the day it is from. */
export function runOfTalk({ on, heard, turns, also }: Talk) {
  const last = turns.at(-1)!, paid = heardOf(heard);
  return { before: turns.slice(0, -1), also: also.map((a): Answer => ({ text: a.text, paid: heardOf(a), signed: a.signed })), q: last.q, file: last.file ?? null, asking: null, reading: false, both: false, node: { ...paid.provider, outside: paid.outside, sealed: 'browser' as const, ms: 0 }, text: last.a, paid, signed: last.signed, opened: on };
}
/** The talk on the page, for a file. */
export function talkOfRun(run: { before: Turn[]; also: Answer[]; q: string; file: Attached | null; text: string; paid: Paid | null; signed?: Signature | null }, on: string): Talk {
  const from = (paid: Paid): Heard => ({ ...paid.provider, model: paid.model, outside: paid.outside });
  return { on, heard: from(run.paid!), turns: [...run.before, { q: run.q, a: run.text, file: run.file, signed: run.signed }], also: run.also.map((a) => ({ ...from(a.paid), text: a.text, signed: a.signed })) };
}
