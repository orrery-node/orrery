// The site's own pages, one line each on what is there. The sitemap, robots.txt and /llms.txt are made from this list, and
// node/test/pages.test.ts holds it against the folders under app/, so a new page cannot be left out of it.
import { NAME, TICKER } from '../brand.ts';

export type Page = { path: string; is: string };

export const PAGES: Page[] = [
  { path: '/', is: `What ${NAME} is, and a box that asks a private question for real` },
  { path: '/try', is: 'Ask an open model on somebody else’s computer: free, no account' },
  { path: '/app', is: 'The question box on a phone\u2019s home screen' },
  { path: '/uses', is: 'Five recorded runs, a lease to a pull request' },
  { path: '/scam', is: 'Is an email or text a scam: links checked, then a private AI' },
  { path: '/contract', is: 'A contract to sign: lines people read too late' },
  { path: '/statement', is: 'A bank statement: what leaves by itself' },
  { path: '/blood-test', is: 'A blood test: only its numbers go to the AI' },
  { path: '/hospital-bill', is: 'A hospital bill: what is on it twice' },
  { path: '/folder', is: 'One question about a folder: only what fits goes' },
  { path: '/invoices', is: 'Five invoices in one table, numbers checked' },
  { path: '/translate', is: 'A letter translated, its numbers checked' },
  { path: '/draw', is: 'A picture from words this site can\u2019t read' },
  { path: '/check', is: 'Any AI\u2019s answer held against its file' },
  { path: '/signed', is: 'Who signed an answer, and if a word changed' },
  { path: '/answer', is: 'A signed answer as a link we never get' },
  { path: '/embed', is: 'A private question box for your website, in one line' },
  { path: '/apps', is: 'Private AI in your app, paid by its users' },
  { path: '/key', is: 'A private API key this site never sees, paid for once' },
  { path: '/gift', is: 'Private AI answers for a friend, as a link' },
  { path: '/private', is: 'Who can read what, and how an enclave is checked' },
  { path: '/onchain', is: 'What Solana keeps of a paid answer' },
  { path: '/compare', is: `${NAME} next to Venice, AntSeed, Surplus and Chutes, with sources` },
  { path: '/compare/venice', is: `${NAME} and Venice: which one to take for what` },
  { path: '/compare/antseed', is: `${NAME} and AntSeed: two open markets and their fees` },
  { path: '/compare/surplus', is: `${NAME} and Surplus: who can open a question on its way` },
  { path: '/compare/chutes', is: `${NAME} and Chutes: any computer next to a GPU subnet` },
  { path: '/models', is: 'Every open model, its price and who serves it' },
  { path: '/network', is: 'Every node, live: models, prices, payouts' },
  { path: '/run', is: 'Make your computer the next node' },
  { path: '/prices', is: 'Every price, before you ask' },
  { path: '/agents', is: 'A private model for Claude Code, Codex or Cursor' },
  { path: '/integrations', is: 'Orrery in coding agents, chat apps and the OpenAI SDKs' },
  { path: '/bill', is: 'Check an AI bill against Solana in the browser' },
  { path: '/holders', is: `What holding $${TICKER} gets you, for any amount` },
  { path: '/burn', is: `Nodes that buy and burn ${TICKER} with a share of their income` },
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
