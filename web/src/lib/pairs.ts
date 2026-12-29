// What /compare/<name> says next to one project. The table is that project's column of compare.ts; what is here is where
// each of the two is the better pick, and the address a program that calls the other one already has. Every line about the
// other project was read in its own documentation on PAIRS_READ and carries the page it came from.
import { OTHERS, type Theirs } from './compare.ts';

export const PAIRS_READ = '26 December 2026';

export type Pair = {
  /** Its place in OTHERS, and so its column in ROWS. */
  n: number;
  slug: string;
  /** The second half of the headline: what sets the two apart. */
  head: string;
  about: string;
  theirs: Theirs[];
  ours: string[];
  /** The address its clients call, and where its documentation gives it. */
  calls: Theirs;
};

const VENICE = 'https://docs.venice.ai/overview', ANTSEED = 'https://antseed.com/docs', SURPLUS = 'https://www.surplusintelligence.ai', CHUTES = 'https://chutes.ai/docs';

export const PAIRS: Pair[] = [
  {
    n: 0,
    slug: 'venice',
    head: 'An open market, next to one service.',
    about: 'Venice sells answers from its own API, out of a balance you fill first or a token you stake. On Orrery you pay the computer that answers, for that answer, and nothing is taken on the way.',
    theirs: [
      { says: 'Video, music and speech next to its text models', from: `${VENICE}/about-venice` },
      { says: 'Claude and GPT, whose own providers may see the prompt', from: `${VENICE}/privacy` },
      { says: 'Text models that answer from a hardware enclave today', from: `${VENICE}/privacy` },
    ],
    ours: [
      'Asking before you have an account, a wallet or a balance',
      'Paying the computer that wrote the answer, on Solana',
      'Selling answers as well, from a computer you already have',
    ],
    calls: { says: 'https://api.venice.ai/api/v1', from: `${VENICE}/getting-started` },
  },
  {
    n: 1,
    slug: 'antseed',
    head: 'Two open markets, one with no fee.',
    about: 'Both let anybody sell answers from their own computer, and both pay in USDC. AntSeed settles on Base, with a protocol fee of 4% out of the seller’s payout. Orrery settles on Solana, and its program has nowhere to put a fee.',
    theirs: [
      { says: 'Paying by card', from: `${ANTSEED}/faq/` },
      { says: 'Images, video, and closed models from some sellers', from: `${ANTSEED}/faq/` },
      { says: 'Sellers whose node runs in an Intel TDX enclave', from: `${ANTSEED}/faq/` },
    ],
    ours: [
      'All of what an answer costs goes to the node that wrote it',
      'Paid models with no wallet, while a site pays',
      'Payouts you can look up on Solana, node by node',
    ],
    calls: { says: 'http://localhost:8377/v1', from: `${ANTSEED}/api/` },
  },
  {
    n: 2,
    slug: 'surplus',
    head: 'Who can open the question on its way.',
    about: 'Surplus is a routing layer: your request goes to its API, and from there to a seller. With Orrery the question is sealed on your own device to the key of one node, so whatever passes it on carries a box it cannot open.',
    theirs: [
      { says: 'Images, video, music, speech and embeddings', from: `${SURPLUS}/faq` },
      { says: 'Zero data retention, as an option on a request or a key', from: `${SURPLUS}/docs/marketplace/security-privacy` },
      { says: 'Paying by card, in USDC on Base, or per request with x402', from: `${SURPLUS}/faq` },
    ],
    ours: [
      'A seal that is on for every question, with no setting to find',
      'Asking with no key to create and nothing to top up',
      'Every node in the open, on Solana, with its prices',
    ],
    calls: { says: 'https://api.surplusintelligence.ai/v1', from: `${SURPLUS}/docs` },
  },
  {
    n: 3,
    slug: 'chutes',
    head: 'Any computer, next to a GPU subnet.',
    about: 'Chutes serves open models from GPU miners on Bittensor, to accounts with prepaid credits. Orrery lists whichever computer has a model to sell, a Mac on a desk included, and pays it on Solana for each answer.',
    theirs: [
      { says: 'Models that run in a hardware enclave today', from: `${CHUTES}/core-concepts/security-architecture/` },
      { says: 'Your own model as a private API, or a container or a VM', from: CHUTES },
      { says: 'Image and audio models next to text', from: `${CHUTES}/help/faq/` },
    ],
    ours: [
      'Asking with no account, API key or credits',
      'Serving a model from the computer you already have',
      'Paying for each answer as it arrives',
    ],
    calls: { says: 'https://llm.chutes.ai/v1', from: `${CHUTES}/getting-started/first-api-request/` },
  },
];

export const nameOf = (p: Pair): string => OTHERS[p.n]!.name;

/** What a program that calls the other project changes to be answered here: `orrery router` listens on this address. */
export const HERE = 'http://127.0.0.1:7171/v1';
