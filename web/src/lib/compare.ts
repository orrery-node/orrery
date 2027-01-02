// What /compare says. Every cell about another project was read in that project's own documentation on READ, and carries
// the page it came from. A cell that no longer matches its page gets read again and dated again, or goes.

export const READ = '31 December 2026';
/** The row PROOF was read later than the others. */
export const PROOF = 'Proof of what it said', PROOF_READ = '2 January 2027';

export type Theirs = { says: string; from: string };
export type Row = { asks: string; ours: string; theirs: [Theirs, Theirs, Theirs, Theirs] };

export const OTHERS = [
  { name: 'Venice', on: 'on Base', site: 'venice.ai' },
  { name: 'AntSeed', on: 'on Base', site: 'antseed.com' },
  { name: 'Surplus', on: 'on Base', site: 'surplusintelligence.ai' },
  { name: 'Chutes', on: 'on Bittensor', site: 'chutes.ai' },
] as const;

const VENICE = 'https://docs.venice.ai', ANTSEED = 'https://antseed.com/docs', SURPLUS = 'https://www.surplusintelligence.ai', CHUTES = 'https://chutes.ai/docs';

/** The big number in our column belongs to the first row. */
export const ROWS: Row[] = [
  {
    asks: 'The cut in between',
    ours: 'No fee field in the program, and no third account to send one to',
    theirs: [
      { says: 'Venice sets the price', from: `${VENICE}/overview/pricing` },
      { says: '4%, from the seller’s payout', from: `${ANTSEED}/payments/` },
      { says: '0% today', from: `${SURPLUS}/faq` },
      { says: 'Chutes sets the price', from: 'https://chutes.ai/pricing' },
    ],
  },
  {
    asks: 'How it’s paid',
    ours: 'USDC per answer, straight from wallet to node. Or 50 answers for $1, with a key',
    theirs: [
      { says: 'A prepaid balance', from: `${VENICE}/guides/integrations/x402-venice-api` },
      { says: 'Per request, by card or USDC', from: `${ANTSEED}/faq/` },
      { says: 'A balance, or x402 per request', from: `${SURPLUS}/faq` },
      { says: 'Prepaid credits', from: `${CHUTES}/help/faq/` },
    ],
  },
  {
    asks: 'To call it, you need',
    ours: 'One line. No account and no wallet when a site pays',
    theirs: [
      { says: 'An account, or a wallet with USDC', from: `${VENICE}/guides/integrations/x402-venice-api` },
      { says: 'A card or USDC. No account', from: `${ANTSEED}/faq/` },
      { says: 'An API key, or x402', from: `${SURPLUS}/faq` },
      { says: 'An account and an API key', from: `${CHUTES}/help/faq/` },
    ],
  },
  {
    asks: 'What an API key says about you',
    ours: 'Only that an answer is paid for. Your browser makes the key, and we never see it',
    theirs: [
      { says: 'Records may hold wallet and key identifiers', from: `${VENICE}/overview/privacy` },
      { says: 'No account. A seller sees a peer and a wallet', from: `${ANTSEED}/faq/` },
      { says: 'A log names the key that made a call', from: `${SURPLUS}/faq` },
      { says: 'It belongs to an account', from: `${CHUTES}/getting-started/authentication/` },
    ],
  },
  {
    asks: 'Your question, on its way',
    ours: 'Sealed on your device to one node’s key, for everyone',
    theirs: [
      { says: 'Sealed on E2EE models, for paid accounts', from: 'https://venice.ai/privacy' },
      { says: 'Encrypted, straight to the seller', from: `${ANTSEED}/transport/` },
      { says: 'Through Surplus, then to a seller', from: `${SURPLUS}/privacy-policy` },
      { says: 'Sealed on TEE models, by its own client', from: `${CHUTES}/core-concepts/security-architecture/` },
    ],
  },
  {
    asks: 'Who can answer',
    ours: 'Anyone, with one line on a home computer',
    theirs: [
      { says: 'Venice and its partners', from: 'https://venice.ai/privacy' },
      { says: 'Anyone who runs a seller node', from: `${ANTSEED}/faq/` },
      { says: 'Sellers with a supported endpoint', from: `${SURPLUS}/faq` },
      { says: 'GPU miners on subnet 64', from: `${CHUTES}/miner-resources/overview/` },
    ],
  },
  {
    asks: PROOF,
    ours: 'A node on 1.23 or newer signs each answer, word for word, and anyone can check one',
    theirs: [
      { says: 'Signed by the enclave, on TEE models', from: `${VENICE}/guides/features/tee-e2ee-models` },
      { says: 'A hash signed by sellers that support it', from: `${ANTSEED}/transport/` },
      { says: 'Samples are checked, not every answer', from: `${SURPLUS}/docs/marketplace/provider-verification` },
      { says: 'The machine is attested, on TEE models', from: `${CHUTES}/core-concepts/security-architecture/` },
    ],
  },
  {
    asks: 'Hardware enclaves',
    ours: 'Protocol built, the first seat is open',
    theirs: [
      { says: 'Live, run by NEAR AI and Phala', from: 'https://venice.ai/blog/venice-launches-end-to-end-encrypted-ai' },
      { says: 'Some sellers', from: `${ANTSEED}/faq/` },
      { says: 'Some models', from: `${SURPLUS}/docs/marketplace/provider-market-providers` },
      { says: 'Live', from: `${CHUTES}/core-concepts/security-architecture/` },
    ],
  },
];

/** What an API wants from you before its first answer, in the order of the belt on the page: one picture, `public/trays/<slug>.webp`,
 *  for each. What lies in which picture, and where, is in src/data/trays.json. Read on FIRST_READ. */
export const FIRST_READ = '2 January 2027';
export type First = { slug: string; name: string; says: string; then?: string; from?: string };
export const FIRST: First[] = [
  { slug: 'openrouter', name: 'OpenRouter', says: 'An account and a key', then: 'Credits for the paid models', from: 'https://openrouter.ai/docs/faq' },
  { slug: 'chutes', name: 'Chutes', says: 'An account, a key and prepaid credits', from: `${CHUTES}/help/faq/` },
  { slug: 'venice', name: 'Venice', says: 'An account and a key, or a wallet with USDC', from: `${VENICE}/guides/integrations/x402-venice-api` },
  { slug: 'surplus', name: 'Surplus', says: 'An account and a key, or a wallet with USDC', from: `${SURPLUS}/faq` },
  { slug: 'antseed', name: 'AntSeed', says: 'A card or USDC, no account', from: `${ANTSEED}/faq/` },
  { slug: 'orrery', name: 'Orrery', says: 'Your question', then: 'Free up to a daily limit. After that, $1 buys a key for 50 answers' },
];
