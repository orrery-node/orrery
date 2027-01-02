// The site's own pages, one line each on what is there. The sitemap, robots.txt and /llms.txt are made from this list, and
// node/test/pages.test.ts holds it against the folders under app/, so a new page cannot be left out of it.
import { NAME, TICKER } from '../brand.ts';

export type Page = { path: string; is: string };

export const PAGES: Page[] = [
  { path: '/', is: `What ${NAME} is, and a box for a private question` },
  { path: '/try', is: 'Ask an open model in private: free, no account' },
  { path: '/dark', is: 'Watch where your question goes' },
  { path: '/app', is: 'The question box on your phone' },
  { path: '/uses', is: 'Five recorded runs, from a lease to code' },
  { path: '/scam', is: 'Is an email or text a scam: ask a private AI' },
  { path: '/contract', is: 'A contract to sign: lines people read too late' },
  { path: '/statement', is: 'A bank statement: what leaves by itself' },
  { path: '/blood-test', is: 'A blood test: only its numbers go to the AI' },
  { path: '/hospital-bill', is: 'A hospital bill: what is on it twice' },
  { path: '/resume', is: 'Your résumé: its gaps, and what they ask first' },
  { path: '/chat', is: 'A group chat: who writes first, who\u2019s in the wrong' },
  { path: '/history', is: 'What you told ChatGPT, counted in your browser' },
  { path: '/secrets', is: 'A key slipped into an AI: what it opens' },
  { path: '/folder', is: 'One question about a folder: only what fits goes' },
  { path: '/invoices', is: 'Five invoices in one table, numbers checked' },
  { path: '/translate', is: 'A letter translated, numbers checked' },
  { path: '/draw', is: 'A picture from words this site can\u2019t read' },
  { path: '/check', is: 'Any AI\u2019s answer held against its file' },
  { path: '/signed', is: 'Who signed an answer, and if a word changed' },
  { path: '/answer', is: 'A signed answer as a link we never get' },
  { path: '/embed', is: 'A private question box for your website' },
  { path: '/apps', is: 'Private AI in your app, paid by its users' },
  { path: '/key', is: 'A private API key this site never sees' },
  { path: '/gift', is: 'Private AI answers for a friend, as a link' },
  { path: '/vault', is: 'A break-in here, and no question found' },
  { path: '/heard', is: 'Who else hears what you type to an AI' },
  { path: '/private', is: 'Who can read what, and how it is checked' },
  { path: '/onchain', is: 'What Solana keeps of a paid answer' },
  { path: '/compare', is: 'Next to Venice, AntSeed, Surplus and Chutes, sourced' },
  { path: '/compare/venice', is: 'Which one to take for what' },
  { path: '/compare/antseed', is: 'Two open markets and their fees' },
  { path: '/compare/surplus', is: 'Who can open a question on its way' },
  { path: '/compare/chutes', is: 'Any computer next to a GPU subnet' },
  { path: '/models', is: 'Every open model, its price and who serves it' },
  { path: '/network', is: 'Every node, live: models, prices, payouts' },
  { path: '/run', is: 'Make your computer the next node' },
  { path: '/prices', is: 'Every price, before you ask' },
  { path: '/agents', is: 'A private model for Claude Code, Codex or Cursor' },
  { path: '/no-account', is: 'An AI API that only takes the question' },
  { path: '/integrations', is: 'In coding agents, chat apps and the OpenAI SDKs' },
  { path: '/bill', is: 'Check an AI bill against Solana' },
  { path: '/holders', is: `What holding $${TICKER} gets you, for any amount` },
  { path: '/burn', is: `The $${TICKER} that is gone, and how a node burns more` },
  { path: '/docs', is: 'Install, settings, the protocol' },
  { path: '/roadmap', is: 'What runs today and what is next' },
  { path: '/changelog', is: 'Every release in plain words' },
];

/** What stands inside other people’s pages, and the window their apps open: nothing to open by itself, and in no list. */
export const IN_A_FRAME = ['/allow', '/embed/box'];

/** Previews of a link are read by these, and they keep to robots.txt: a shared answer or a node's page needs them. */
export const PREVIEWS = ['Twitterbot', 'facebookexternalhit', 'Slackbot', 'Slackbot-LinkExpanding', 'Discordbot', 'TelegramBot', 'LinkedInBot', 'WhatsApp'];

/** Left out for everybody else: answers for programs, and pages of one wallet each, which there is no end of. */
export const NOT_CRAWLED = ['/api/', '/a/', '/address/'];
