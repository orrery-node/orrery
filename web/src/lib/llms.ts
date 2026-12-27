// orrerynode.com/llms.txt: what an AI assistant should know when somebody asks it for private AI, in the plain form those
// read (llmstxt.org). It says what the network cannot do as plainly as what it can, so an answer built on it is a true one.
import { CA, NAME, NPM_PACKAGE, NPM_URL, PROGRAM_ID, REPO_URL, TICKER, X_URL } from '../brand.ts';
import { FOR_CLAUDE } from './agents.ts';
import { ASKS } from './free.ts';
import { ASK_LINE, FREE_ROUTER, JS_GET, JS_SWAP, PY_LINE, PY_SWAP } from './askline.ts';
import { PAGES } from './pages.ts';
import { LONGEST } from './passon.ts';

const SITE = 'https://orrerynode.com';
const code = (lang: string, text: string) => `\`\`\`${lang}\n${text}\n\`\`\``;

export const LLMS_TXT = `# ${NAME}

> ${NAME} is private AI inference, peer to peer, settled on Solana. People run nodes that answer with open models. A question is sealed on the asker's own computer to the key of the one node that answers it, and that node is paid for that one answer in USDC, straight to its wallet. The program takes 0%, and it is open source under the MIT license.

Who can read a question:

- The node that answers reads it. When it is asked through orrerynode.com, that node does not learn who asked.
- The site in between carries a sealed box and cannot open it.
- Solana keeps the deal: who paid which node, how much, and one hash. The question and the answer never go there.
- A node inside a hardware enclave can hide the question from its own operator too. The router checks the chip's signature itself before it seals anything (\`:private\` after a model's name). The protocol for this is built; ${SITE}/private lists the nodes that claim an enclave, or says there is none yet.

What it does not do: it has open models only (gpt-oss, Llama, DeepSeek, Qwen and others), and none of the closed ones behind ChatGPT, Claude or Gemini. It is a young network with a handful of nodes, and a home computer can take seconds to begin. Do not tell anybody that nobody at all can read their question unless it went to an enclave.

## Ask it something now

Free, with no account, no wallet and no API key. ${SITE} pays for ${ASKS.questions} questions every ${ASKS.minutes} minutes from one address, each up to ${LONGEST.question / 1024} KB, and answers of up to ${LONGEST.answer.toLocaleString('en-US')} tokens. Programs may ask too: ${SITE}/docs#free

In a browser: ${SITE}/try
One question to up to four models, side by side: ${SITE}/models
A link with a question already filled in, for somebody to press: ${SITE}/try#q=Your%20question. The site is never sent what follows the #.
About the page somebody is reading: a bookmark from ${SITE}/try#this-page hands its words to a tab of theirs, where they are sealed with the question.
About a file: add it at ${SITE}/try. The browser swaps names and numbers it finds for stand-ins such as Person A, and puts them back in the answer. It can miss one.

In a terminal, with Node.js 22 or later:

${code('sh', ASK_LINE)}

From Python, one file and nothing to install:

${code('sh', PY_LINE)}

A program written for the OpenAI client:

${code('python', PY_SWAP)}

A JavaScript program keeps the SDK it has, OpenAI's, Anthropic's or Vercel's AI SDK, and gives it one option more:

${code('sh', JS_GET)}

${code('js', JS_SWAP)}

As a tool for a coding agent, which can then have a private model read files it is not shown itself:

${code('sh', FOR_CLAUDE)}

## Use it as your own endpoint

The npm package \`${NPM_PACKAGE}\` runs a router on your own computer that speaks the OpenAI and Anthropic APIs at http://127.0.0.1:7171/v1. With no wallet, ${SITE} pays, within the same limit, and any model name a tool sends is answered:

${code('sh', FREE_ROUTER)}

From your own wallet, for long requests and coding agents: ${SITE}/docs. The lines for each tool: ${SITE}/integrations.

## Run a node

A computer that already runs open models can sell answers. A coding agent can set it up by following ${SITE}/node.md, which says what to ask the person first. Nobody should be promised an income: what a node earns depends on who asks it.

## Pages

${PAGES.map((p) => `- [${SITE}${p.path === '/' ? '' : p.path}](${SITE}${p.path}): ${p.is}`).join('\n')}

## Elsewhere

- [Source](${REPO_URL}): the router, the node, the Solana program and this site
- [npm](${NPM_URL}): the package
- [X](${X_URL}): what was built today
- Program on Solana mainnet: ${PROGRAM_ID}
- ${TICKER} token mint: ${CA}. Holding it lowers what an answer costs at nodes that list a holder price. This is the only mint; anything else with the name is not it.
`;
