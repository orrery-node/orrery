// The site's own pages, one line each on what is there. The sitemap, robots.txt and /llms.txt are made from this list, and
// node/test/pages.test.ts holds it against the folders under app/, so a new page cannot be left out of it.
import { NAME, TICKER } from '../brand.ts';

export type Page = { path: string; is: string };

export const PAGES: Page[] = [
  { path: '/', is: `What ${NAME} is, and a box that asks a private question for real` },
  { path: '/try', is: 'Ask an open model on somebody else’s computer. Free, no account; a file can go along' },
  { path: '/app', is: 'The question box on a phone\u2019s home screen, with no app store' },
  { path: '/uses', is: 'Five real runs, recorded: a lease, a crash log, a database, a pull request, a letter, and their cost' },
  { path: '/scam', is: 'Whether an email or a text is a scam: the browser checks its links, a private AI reads the rest' },
  { path: '/contract', is: 'A contract to sign: the browser picks out the lines people read too late, a private AI reads the rest' },
  { path: '/statement', is: 'What still leaves your account by itself, found in a bank statement by the browser, with no bank login' },
  { path: '/blood-test', is: 'Blood test results: the browser finds what is outside its range, and only tests and numbers go to a private AI' },
  { path: '/hospital-bill', is: 'An itemized hospital bill: the browser finds what is there twice or doesn\u2019t add up, a private AI writes the letter' },
  { path: '/invoices', is: 'Up to five invoices into one table, every number looked up in its file' },
  { path: '/private', is: 'Who can read what: the seal every question gets, and what a router checks before it trusts a hardware enclave' },
  { path: '/onchain', is: 'What Solana keeps when somebody pays for an answer, and what never goes there' },
  { path: '/compare', is: `${NAME} next to Venice, AntSeed, Surplus and Chutes, each cell with the page it was read on` },
  { path: '/compare/venice', is: `${NAME} and Venice: which one to take for what` },
  { path: '/compare/antseed', is: `${NAME} and AntSeed: two open markets, their fees and what each needs from you` },
  { path: '/compare/surplus', is: `${NAME} and Surplus: who can open a question on its way, and who pays for it` },
  { path: '/compare/chutes', is: `${NAME} and Chutes: any computer next to a GPU subnet` },
  { path: '/models', is: 'Every open model on the network, its price and who serves it. Each has its own page: /models/gpt-oss-120b' },
  { path: '/network', is: 'Every node on the network, live from Solana: models, prices, payouts, how soon it answers' },
  { path: '/run', is: 'Every node, and how to make your computer the next one' },
  { path: '/prices', is: 'Every price listed on the network, and what a request costs before it is sent' },
  { path: '/agents', is: 'A private model that reads files for Claude Code, Codex, Cursor or any MCP client' },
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
