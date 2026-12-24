// What the program keeps on Solana when somebody pays a node for answers, byte by byte, and the size of the question
// that never goes there. node/test/onchain-page.test.ts holds every number here against the program's own source.

export type Kind = 'who' | 'price' | 'chip' | 'money' | '';
export type Field = { field: string; bytes: number; kind: Kind; says: string };

/** The account a node opens to be found. In the order the program writes it. */
export const NODE_ACCOUNT: Field[] = [
  { field: 'discriminator', bytes: 8, kind: '', says: 'which kind of account this is' },
  { field: 'authority', bytes: 32, kind: 'who', says: 'the wallet that owns the node and gets paid' },
  { field: 'node_key', bytes: 32, kind: 'who', says: 'the key that signs what the node says, and the lock questions are sealed with' },
  { field: 'endpoint', bytes: 124, kind: 'who', says: 'the address where it answers' },
  { field: 'manifest_hash', bytes: 32, kind: 'price', says: 'a hash of its models and prices' },
  { field: 'manifest_seq', bytes: 4, kind: 'price', says: 'which version of that list' },
  { field: 'active', bytes: 1, kind: '', says: 'whether it is taking work' },
  { field: 'tee_kind … tee_expires_at', bytes: 121, kind: 'chip', says: 'the hardware report of a node inside an enclave, empty for the rest' },
  { field: 'bonded … last_settled_at', bytes: 64, kind: 'money', says: 'its bond, what it has earned, how many times it was paid, and since when' },
  { field: 'bump', bytes: 1, kind: '', says: 'part of the account’s own address' },
];

/** The account a payer opens to pay that node through. */
export const CHANNEL_ACCOUNT: Field[] = [
  { field: 'discriminator', bytes: 8, kind: '', says: 'which kind of account this is' },
  { field: 'payer, provider', bytes: 64, kind: 'money', says: 'the wallet that pays and the node it pays' },
  { field: 'session_key', bytes: 32, kind: 'money', says: 'the key that signs for each answer' },
  { field: 'mint, id', bytes: 40, kind: 'money', says: 'USDC, and the channel’s number' },
  { field: 'deposit, redeemed', bytes: 16, kind: 'money', says: 'what was put in, and what the node has cashed' },
  { field: 'usage_hash', bytes: 32, kind: 'money', says: 'a hash of the bill: models, token counts and prices' },
  { field: 'opened_at, closing_at', bytes: 16, kind: 'money', says: 'when it opened, and when it can be closed' },
  { field: 'bump', bytes: 1, kind: '', says: 'part of the account’s own address' },
];

export const bytesOf = (fields: readonly Field[], kind?: Kind): number =>
  fields.reduce((n, f) => n + (kind === undefined || f.kind === kind ? f.bytes : 0), 0);

const BOTH = [...NODE_ACCOUNT, ...CHANNEL_ACCOUNT];
export const ON_CHAIN = bytesOf(BOTH);
/** One entry a byte, in order: what the page draws as one dot each. */
export const DOTS: Kind[] = BOTH.flatMap((f) => Array<Kind>(f.bytes).fill(f.kind));

/** A question leaves this site's page locked and padded to this many bytes, whatever its length. */
export const QUESTION = 4096;

export type Stop = { key: 'who' | 'price' | 'money' | 'all' | 'question' | 'none'; bytes: number; head: string; body: string };

export const STOPS: Stop[] = [
  { key: 'who', bytes: bytesOf(BOTH, 'who'), head: 'say who can answer', body: 'The node’s wallet, its key and its address. A router on your computer reads that key from Solana for itself, so it never has to take ours.' },
  { key: 'price', bytes: bytesOf(BOTH, 'price'), head: 'pin the price list', body: 'A hash of every model and price the node offers. Serve a different list, and routers drop the node.' },
  { key: 'money', bytes: bytesOf(BOTH, 'money'), head: 'are the money', body: 'What was put in, what the node has cashed, and a hash of the bill: models, token counts, prices. No words.' },
  { key: 'all', bytes: ON_CHAIN, head: 'are all of it', body: 'Two accounts. Everything our program keeps when somebody pays a node for answers fits in this planet.' },
  { key: 'question', bytes: QUESTION, head: 'leave your browser', body: 'Your question, locked to the node’s key before it is sent, and padded. Three words or a page, the box is the same size.' },
  { key: 'none', bytes: 0, head: 'of them reach Solana', body: 'Anyone can check who was paid. There is nothing there to tell them what was asked.' },
];

/** Who can see what, for a question asked on this site without a wallet. */
export const SEES: { who: string; asked: string; asker: string; paid: string }[] = [
  { who: 'Solana, and anyone reading it', asked: 'No', asker: 'No', paid: 'Yes' },
  { who: 'This site', asked: 'No, a locked box', asker: 'Your internet address, like any site', paid: 'Yes' },
  { who: 'The node that answers', asked: 'Yes, to answer it', asker: 'No, it only sees this site', paid: 'Yes' },
];
