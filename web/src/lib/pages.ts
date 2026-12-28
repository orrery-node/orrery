// The site's own pages, one line each on what is there. The sitemap, robots.txt and /llms.txt are made from this list, and
// node/test/pages.test.ts holds it against the folders under app/, so a new page cannot be left out of it.
import { NAME, TICKER } from '../brand.ts';

export type Page = { path: string; is: string };

export const PAGES: Page[] = [
  { path: '/', is: `What ${NAME} is, and a box that asks a private question for real` },
  { path: '/try', is: 'Ask an open model on somebody else’s computer. Free, no account; a file can go along' },
  { path: '/app', is: 'The question box on a phone\u2019s home screen, no app store' },
  { path: '/uses', is: 'Five recorded runs, from a lease to a pull request' },
  { path: '/scam', is: 'Whether an email or text is a scam: its links checked, and a private AI reads the rest' },
  { path: '/contract', is: 'A contract to sign: the lines people read too late, and a private AI reads the rest' },
  { path: '/statement', is: 'What still leaves your account by itself, found in a bank statement' },
  { path: '/blood-test', is: 'Blood test results: what is outside its range; only tests and numbers go to the AI' },
  { path: '/hospital-bill', is: 'A hospital bill: what is there twice or doesn\u2019t add up, and a letter about it' },
  { path: '/folder', is: 'One question about a whole folder: only the few paragraphs that fit it go' },
  { path: '/invoices', is: 'Up to five invoices into one table, each number looked up' },
  { path: '/translate', is: 'A letter you can\u2019t read, translated, its numbers and dates looked up' },
  { path: '/check', is: 'An answer from any AI held against its file: quotes, clauses, amounts, dates' },
  { path: '/signed', is: 'An answer somebody gave you: who signed it, and whether a word was changed' },
  { path: '/key', is: 'A private API key that this site never sees, paid for once' },
  { path: '/private', is: 'Who can read what: the seal on every question, and how an enclave is checked' },
  { path: '/onchain', is: 'What Solana keeps of a paid answer, and what never goes there' },
  { path: '/compare', is: `${NAME} next to Venice, AntSeed, Surplus and Chutes, each cell with its source` },
  { path: '/compare/venice', is: `${NAME} and Venice: which one to take for what` },
  { path: '/compare/antseed', is: `${NAME} and AntSeed: two open markets, their fees and what each needs from you` },
  { path: '/compare/surplus', is: `${NAME} and Surplus: who can open a question on its way, and who pays for it` },
  { path: '/compare/chutes', is: `${NAME} and Chutes: any computer next to a GPU subnet` },
  { path: '/models', is: 'Every open model, its price and who serves it; one question to four side by side' },
  { path: '/network', is: 'Every node, live: models, prices, payouts, speed' },
  { path: '/run', is: 'How to make your computer the next node' },
  { path: '/prices', is: 'Every price, and what a request costs before it is sent' },
  { path: '/agents', is: 'A private model reading files for Claude Code, Codex, Cursor or any MCP client' },
  { path: '/integrations', is: 'How to point coding agents, chat apps and the OpenAI SDKs at it' },
  { path: '/bill', is: 'Check an AI bill against Solana in the browser' },
  { path: '/burn', is: `Nodes that buy and burn ${TICKER} with a share of what they earn, checked on chain` },
  { path: '/docs', is: 'Install, settings, the protocol' },
  { path: '/changelog', is: 'Every release in plain words' },
];

/** Previews of a link are read by these, and they keep to robots.txt: a shared answer or a node's page needs them. */
export const PREVIEWS = ['Twitterbot', 'facebookexternalhit', 'Slackbot', 'Slackbot-LinkExpanding', 'Discordbot', 'TelegramBot', 'LinkedInBot', 'WhatsApp'];

/** Left out for everybody else: answers for programs, and pages of one wallet each, which there is no end of. */
export const NOT_CRAWLED = ['/api/', '/a/', '/address/'];
