// An agent's record, dropped on /signed: every step a model told it to take, held against the signature under it, here in
// the browser. The check itself is the one of the orrery command (recorded.ts).
import { inLines, type Broken, type Found, type Kept } from './recorded.ts';
import type { Call, Said, Verify } from './signed.ts';
import type { Listed, Vouch } from './signedtalk.ts';

export type Step = Found | Broken;
/** The largest record that is read. A day of an agent is a few megabytes: a message is in it once. */
export const MOST_RECORD = 60_000_000;

/** `sofar` is told now and then, since a long one takes a while. */
export async function stepsIn(text: string, look: (address: string) => Promise<Listed>, verify: Verify, sofar: (n: number) => boolean = () => true): Promise<Step[]> {
  const all: Step[] = [];
  for await (const f of inLines(text.split(/\r?\n/), look, verify)) {
    all.push(f);
    if (all.length % 50 === 0) {
      // The page stays usable, and stops reading once somebody put another file there.
      await new Promise((go) => setTimeout(go));
      if (!sofar(all.length)) return all;
    }
  }
  return all;
}

/** A call as somebody would type it: what a shell is given is worth more in a list than how it was wrapped. */
export function typed({ name, arguments: a }: Call): string {
  try {
    const given = Object.values(JSON.parse(a) as Record<string, unknown>);
    if (given.length === 0) return name;
    if (given.length === 1 && typeof given[0] === 'string') return `${name}: ${given[0]}`;
  } catch { /* as it is, then */ }
  return `${name}: ${a}`;
}
const MOST_SHOWN = 4_000;
/** The words of a message, whichever way they are in it. */
export function wordsOf(m: unknown): string {
  const c = (m as Said | undefined)?.content;
  const words = typeof c === 'string' ? c : Array.isArray(c) ? c.map((p: { text?: unknown; type?: unknown }) => (typeof p?.text === 'string' ? p.text : `[${String(p?.type ?? 'something that is no text')}]`)).join('\n') : m === undefined ? '[not in this file]' : '';
  return words.length > MOST_SHOWN ? `${words.slice(0, MOST_SHOWN)}\n[and ${(words.length - MOST_SHOWN).toLocaleString('en-US')} more letters, which the file has]` : words;
}
/** One line for one step: what it had run, and else what it said. */
export const inOneLine = (k: Kept): string => (k.calls?.length ? k.calls.map(typed).join(', ') : k.answer).replace(/\s+/g, ' ').trim().slice(0, 300) || 'Nothing';

const some = (n: number, all: number): string => (n === all ? (n === 1 ? 'The one step here' : 'Every step here') : `${n.toLocaleString('en-US')} of ${all.toLocaleString('en-US')} steps`);
/** Told in a few words before the steps one by one. */
export function stepsShort(steps: readonly Step[]): { is: string; off: boolean } {
  const n = steps.length, of = (...states: Step['state'][]) => steps.filter((s) => states.includes(s.state)).length;
  if (!n) return { is: 'No step in it yet', off: true };
  const changed = of('changed'), broken = of('broken'), held = of('held');
  if (changed) return { is: `${some(changed, n)} ${changed === 1 || changed === n ? 'was' : 'were'} changed`, off: true };
  if (broken) return { is: broken === 1 ? 'One line can\u2019t be read' : `${broken} lines can\u2019t be read`, off: true };
  if (held === n) return { is: n === 1 ? 'It is what was signed' : 'Every step is what was signed', off: false };
  return { is: held ? `${some(held, n)} can be vouched for` : 'Nobody can vouch for this', off: true };
}

/** The same of a saved talk, before the lines that say it answer by answer. */
export function talkShort(all: readonly { vouch: Vouch }[]): { is: string; off: boolean } {
  const n = all.length, changed = all.filter((a) => a.vouch.state === 'changed').length, held = all.filter((a) => a.vouch.state === 'held').length, here = all.every((a) => a.vouch.asked === 'all');
  if (changed) return { is: n === 1 ? 'This was changed' : `${changed} of ${n} answers ${changed === 1 ? 'was' : 'were'} changed`, off: true };
  // Every answer fits, and the question over one of them does not.
  if (held === n && all.some((a) => a.vouch.asked === 'no')) return { is: n === 1 ? 'The answer is as signed. The question may not be' : 'The answers are as signed. A question may not be', off: true };
  if (held === n) return here ? { is: 'Not a word was changed', off: false } : { is: 'Not a word was changed, but this isn\u2019t all of it', off: true };
  if (all.every((a) => a.vouch.state === 'none')) return { is: 'Nobody signed this', off: true };
  return { is: held ? `${held} of ${n} answers can be vouched for` : 'Nobody can vouch for this', off: true };
}

/** The seal over the file: whole when nothing is off, in pieces when a word of an answer was changed, cracked when every
 * answer fits and a question over one does not, and not there when there is nothing to seal. */
export function waxOf(all: readonly { vouch: Vouch }[] | null): 'whole' | 'cracked' | 'broken' | 'none' {
  if (!all?.length) return 'none';
  if (all.some((a) => a.vouch.state === 'changed')) return 'broken';
  if (!talkShort(all).off) return 'whole';
  return all.every((a) => a.vouch.state === 'held') && all.some((a) => a.vouch.asked === 'no') ? 'cracked' : 'none';
}

/** What the page says of one step. */
export const STATE: Record<Step['state'], string> = {
  held: 'signed', changed: 'changed', part: 'part of it is missing', other: 'another key', gone: 'no listing', unread: 'key not looked up', none: 'not signed', broken: 'can\u2019t be read',
};
/** Under an opened step. */
export const STATE_LINE: Record<Step['state'], string> = {
  held: 'This is exactly what the computer signed, along with everything that was sent to it.',
  changed: 'This is not what the computer signed: the words, a command or something it was sent was changed since.',
  part: 'These are the words that were signed, but something that was sent along is not in the file.',
  other: 'Signed, but not with the key this computer has in its listing on Solana today.',
  gone: 'Signed, but this computer has no listing on Solana, so nobody can say whose key it is.',
  unread: 'Signed, and the words fit. Whose key it is could not be looked up just now.',
  none: 'Not signed, so nobody can say whether it was changed. The computer runs a version before 1.23.0, its owner turned signing off, the answer broke off, or the signature did not fit or was taken out.',
  broken: 'This line broke off, or somebody was at it.',
};
