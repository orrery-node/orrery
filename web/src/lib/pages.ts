// The site's own pages, one line each on what is there. The sitemap, robots.txt and /llms.txt are made from this list, and
// node/test/pages.test.ts holds it against the folders under app/, so a new page cannot be left out of it.
import { NAME, TICKER } from '../brand.ts';

export type Page = { path: string; is: string };

export const PAGES: Page[] = [
  { path: '/', is: `What ${NAME} is, and a box that asks a private question for real` },
  { path: '/try', is: 'Ask an open model on somebody else’s computer. Free, no account, no wallet; a file can go with the question' },
  { path: '/app', is: 'How to keep the question box on a phone\u2019s home screen, with no app store and no account' },
  { path: '/uses', is: 'Five things asked for real, recorded: a lease, a crash log, a database, a pull request and a letter, each with its command and its cost' },
  { path: '/scam', is: 'Whether an email is a scam: the browser checks its links and sender, a private AI reads the rest' },
  { path: '/private', is: 'Who can read what: the seal every question gets, and what a router checks before it trusts a hardware enclave' },
  { path: '/onchain', is: 'What Solana keeps when somebody pays for an answer, byte by byte, and what never goes there' },
  { path: '/compare', is: `${NAME} next to Venice, AntSeed, Surplus and Chutes, each cell with the page it was read on` },
  { path: '/compare/venice', is: `${NAME} and Venice: which one to take for what, and the one address to change` },
  { path: '/compare/antseed', is: `${NAME} and AntSeed: two open markets, their fees and what each needs from you` },
  { path: '/compare/surplus', is: `${NAME} and Surplus: who can open a question on its way, and who pays for it` },
  { path: '/compare/chutes', is: `${NAME} and Chutes: any computer next to a GPU subnet, and the address to change` },
  { path: '/models', is: 'Every open model on the network, what an answer costs and who serves it. Each has a page of its own that asks it: /models/gpt-oss-120b' },
  { path: '/network', is: 'Every node on the network, live from Solana: models, prices, payouts, how soon it answers' },
  { path: '/run', is: 'Every node, and how to make your computer the next one' },
  { path: '/prices', is: 'Every price listed on the network, and what a request costs before it is sent' },
  { path: '/agents', is: 'A private model that reads files for Claude Code, Codex, Cursor or any MCP client, without showing them to it' },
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
