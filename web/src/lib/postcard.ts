// A question to an AI, drawn as a postcard (/vpn): what a VPN changes on it, and what locking it does. What ChatGPT
// collects is what its privacy policy names (updated 6 February 2026, read 2 January 2027): prompts, account information,
// the internet address, the time zone. The postmark is drawn from this browser's clock and is sent nowhere.
import type { Fetch } from './asklarge.ts';
import type { SealKey } from './sealbox.ts';

export const POLICY = 'https://openai.com/policies/row-privacy-policy/', EFF = 'https://ssd.eff.org/module/choosing-vpn-thats-right-you', READ = '2 January 2027';
/** What stands on the card until somebody writes one of their own. */
export const SAMPLE = 'I think I\u2019m pregnant. Who do I tell first?';

export type Card = { vpn: boolean; locked: boolean };
/** What a card like this one gives away, to whom. `city` is the one on the postmark, `to` the computer it was locked for. */
export function told({ vpn, locked }: Card, city: string | null, to: string | null): { lead: string; is: string; why: string } {
  if (locked && vpn) return { lead: 'Nobody gets the whole card.', is: 'Use both.', why: `This site carries a locked box from an address that isn\u2019t yours. ${to ?? 'The computer that opens it'} reads your words, and isn\u2019t told where they came from or who you are.` };
  if (locked) return { lead: 'This site carries it', is: 'and can\u2019t read it.', why: `Your browser locked it for ${to ?? 'one computer'}, which reads your words and isn\u2019t told your address or who you are. This site sees the address and a box, as long for one word as for fifty.` };
  if (vpn) return { lead: 'One line changed.', is: 'The rest arrives as before.', why: `ChatGPT gets the VPN\u2019s address. ${city ? `The postmark still says ${city}: your` : 'Your'} browser tells its time zone to any page that asks. Your words and the account you\u2019re signed in with stay as they are.` };
  return { lead: 'ChatGPT gets', is: 'every line of it.', why: 'Your words, the account you\u2019re signed in with, your internet address and your time zone. Its privacy policy names all four.' };
}

/** Who learns what, each in the order: where you are, who you are, what you asked. */
export const LEARNS: { who: string; cells: [string, string, string]; ours?: true }[] = [
  { who: 'ChatGPT', cells: ['Your address and time zone', 'Your account', 'Every word'] },
  { who: 'ChatGPT, with a VPN on', cells: ['The VPN\u2019s address, your time zone', 'Your account', 'Every word'] },
  { who: 'The VPN', cells: ['Your address', 'Your account, if it needs one', 'That you opened ChatGPT, not the words'] },
  { who: 'orrerynode.com', cells: ['Your address, or your VPN\u2019s', 'No account to see', 'A locked box'], ours: true },
  { who: 'The computer that answers', cells: ['Not told', 'Not told', 'Every word'], ours: true },
];

/** The place a browser's time zone is named for, as a postmark would have it. */
export function cityOf(zone: string | undefined): string | null {
  const last = zone?.split('/').pop()?.replace(/_/g, ' ').trim();
  return last && /^[\p{L}][\p{L} .'-]{1,24}$/u.test(last) ? last : null;
}

/** An internet address as it fits on one line. Of the long kind this site counts by the first half, which is one home's. */
export const onOneLine = (from: string): string => from.replace(/::\/64$/, ':\u2026');

type Opens = SealKey & { name: string; model: string };
/** Locks the words for the computer that would be asked now, with its real key, and sends them nowhere. */
export async function lockedFor(words: string, get: Fetch): Promise<{ name: string; box: string }> {
  const r = await get('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: null }) });
  const [to] = r.ok ? ((await r.json()) as { nodes: Opens[] }).nodes : [];
  if (!to) throw new Error('No computer that takes a locked question is up right now. Try again in a minute.');
  const [{ sealTo }, { requestFitting }] = await Promise.all([import('./sealbox.ts'), import('./asksealed.ts')]);
  return { name: to.name, box: (await sealTo(to, requestFitting(4_096, to.model, words, []))).box };
}
