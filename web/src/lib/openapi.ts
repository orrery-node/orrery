// orrerynode.com/openapi.json: the one door here that sells answers, in the form programs with a wallet look for
// (OpenAPI 3.1 with x-payment-info, the agentcash discovery spec). A question is sealed before it is sent, so the body
// cannot be written by hand: the description says what is in it, and the guidance names the commands that make one.
import { NAME } from '../brand.ts';
import { ASK_LINE } from './askline.ts';
import { ASKS, PAID_USD } from './free.ts';
import { LONGEST } from './passon.ts';

const SITE = 'https://orrerynode.com';
const said = { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] } as const;
const inJson = (description: string, schema: object = said) => ({ description, content: { 'application/json': { schema } } });
const key = (description: string) => ({ type: 'string', contentEncoding: 'base64', description }) as const;

/** What a program runs to buy an answer: one question, and an API for every tool on its computer. */
export const BUY_ONE = `npx -y orrery-node ask --paid-by orrerynode.com --pay wallet.json "What is a payment channel?"`;
export const BUY_MANY = 'npx -y orrery-node router --paid-by orrerynode.com --pay wallet.json --per-day 1';

export const OPENAPI = {
  openapi: '3.1.0',
  info: {
    title: `${NAME}: private AI answers`,
    version: '1.0.0',
    description: `Open models, answered by people's computers and paid for one answer at a time in USDC on Solana. The question is sealed on your side to the computer that answers it. This site passes the box on and can't open it; the computer that answers reads the question and is not told who asked or who paid.`,
    contact: { name: NAME, url: `${SITE}/docs` },
    'x-guidance': `The question travels in a sealed box, so a request is made by a client and not by hand. For one answer run: ${BUY_ONE}\nFor an OpenAI-compatible API on your own computer, at http://127.0.0.1:7171/v1, run: ${BUY_MANY}\nBoth use the ${ASKS.questions} free questions every ${ASKS.minutes} minutes first and pay after them. With no wallet, leave out --pay: ${ASK_LINE}`,
  },
  servers: [{ url: SITE }],
  externalDocs: { url: `${SITE}/docs#paid`, description: 'How paying works, and what each side can see' },
  'x-agentcash-guidance': { llmsTxtUrl: `${SITE}/llms.txt` },
  paths: {
    '/api/try': {
      get: {
        operationId: 'whoAnswers',
        summary: 'Which models answer right now, and what an answer costs',
        security: [],
        responses: { 200: inJson('The models, how long each one usually takes to begin (ms), the free limits, and the price past them (USD)', {
          type: 'object',
          properties: { online: { type: 'boolean' }, models: { type: 'array', items: { type: 'string' } }, waits: { type: 'object', additionalProperties: { type: 'number' } }, limits: { type: 'object' }, charge: { type: 'string', examples: [PAID_USD.slice(1)] } },
          required: ['online'],
        }) },
      },
      post: {
        operationId: 'ask',
        summary: 'One private answer from an open model',
        description: `${ASKS.questions} questions every ${ASKS.minutes} minutes from one address are free. After them the answer is 402 with the price in the PAYMENT-REQUIRED header (x402 version 2, scheme exact, USDC on Solana). Sign the transfer and send the same box again with PAYMENT-SIGNATURE. The transfer goes to Solana once the answer has begun; no answer, no charge. A question may be ${LONGEST.question / 1024} KB long and an answer ${LONGEST.answer.toLocaleString('en-US')} tokens.`,
        security: [],
        'x-payment-info': { price: { mode: 'fixed', currency: 'USD', amount: PAID_USD.slice(1) }, protocols: [{ x402: {} }] },
        // Services that list paid doors send the example, and look for the 402 and the price in it.
        requestBody: { required: true, content: { 'application/json': { example: {}, schema: { oneOf: [
          { title: 'Ask what an answer costs', type: 'object', description: 'Nothing in it. The answer is 402 with the price, and nothing is asked or charged', maxProperties: 0 },
          { title: 'Ask who to seal to', type: 'object', properties: { to: { type: ['string', 'null'], description: 'A model from GET /api/try, or null for whoever is next' } }, required: ['to'] },
          { title: 'Ask', type: 'object', properties: { sealed: {
            type: 'object',
            properties: { to: { type: 'string', description: 'The Solana address of the node the box is for' }, model: { type: 'string' }, epk: key('A fresh X25519 public key, 32 bytes'), kem: key('An ML-KEM-768 ciphertext, 1,088 bytes, when the node publishes a key for it'), box: key('The question, filled up to a fixed size and locked with AES-256-GCM') },
            required: ['to', 'model', 'epk', 'box'],
          } }, required: ['sealed'] },
        ] } } } },
        responses: {
          200: { description: 'The nodes to seal to, or the answer as it is written: boxes that only the asker opens', content: { 'application/json': { schema: { type: 'object', properties: { nodes: { type: 'array', items: { type: 'object' } } } } }, 'application/x-ndjson': { schema: { type: 'string' } } } },
          400: inJson('Not a sealed question, or a model nobody serves right now'),
          402: { ...inJson('The free questions are used up, or there was no question in the request. What an answer costs is in the header'), headers: { 'PAYMENT-REQUIRED': { description: 'x402 version 2, base64', schema: { type: 'string' } } } },
          429: inJson('Too many questions from one address. Retry-After says when to come back'),
          503: inJson('Nobody can answer right now. Nothing was charged'),
        },
      },
    },
  },
};
