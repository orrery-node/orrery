// What orrerynode.com has of anybody who asks, and how long: the page /vault, and the run of node/devtools/breakin.ts that
// went looking for it. node/test/vault.test.ts holds both against the code.
import { PICTURES_EACH } from './free.ts';
import { MINUTES } from './moved.ts';

type Searched = { questions: number; answers: number; boxes: number; visitors: number; bytes: number; buffers: number };
/** One run on 2 January 2027, as the tool printed it. */
export const BROKE_IN: { asked: number; sealed: Searched; after: Searched; open: Searched; answered: number } = {asked: 50, sealed: {questions: 0, answers: 0, boxes: 50, visitors: 13, bytes: 43999311, buffers: 183}, after: {questions: 0, answers: 0, boxes: 0, visitors: 13, bytes: 41986602, buffers: 152}, open: {questions: 50, answers: 16, boxes: 0, visitors: 13, bytes: 43816872, buffers: 184}, answered: 50};
export const mb = (bytes: number): string => `${Math.round(bytes / 1e6)} MB`;
export const BREAK_IN = `git clone https://github.com/orrery-node/orrery
cd orrery/web && pnpm install
cd ../node && pnpm install
npx tsx devtools/breakin.ts`;

/** What lies on this server, one shelf after another: what it is, how it lies there, and until when. */
export const SHELVES: { what: string; how: string; till: string }[] = [
  { what: 'Your question and its answer', how: 'Each is a locked box on its way through. This site has no key to either.', till: 'Until the answer has gone by' },
  { what: 'A talk you send to your other device', how: 'A locked box. The key is in the link you scan, and never comes here.', till: `Until you fetch it, or ${MINUTES === 10 ? 'ten' : MINUTES} minutes` },
  { what: 'Your internet address', how: `In memory, to count your free questions, and your ${PICTURES_EACH} pictures a day. Nothing beside it says what you asked.`, till: 'Ten minutes. Recordings and pictures: until 00:00 UTC. A day for one that got around the limits' },
  { what: 'What an answer cost', how: 'The model, the tokens and the dollars this site paid. The payment is on Solana, too. No words of yours are in either.', till: 'Until the next update of the site' },
  { what: 'Our host\u2019s log', how: 'Render runs the machine and writes down each visit: the internet address, the name of the browser and the page. What you ask on a page is not in it.', till: '14 days' },
];
/** And what anybody would look for first. */
export const NOT_HERE: [string, string][] = [
  ['accounts', 'There is nothing to sign up for.'],
  ['emails or cards', 'No page asks for one.'],
  ['names on keys', 'We sign a key without seeing it, so we can\u2019t tell whose question it pays for.'],
  ['old talks', 'They stay in your browser. Keep them and your passkey locks them.'],
];
