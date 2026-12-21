// /private: what every answer sealed to an enclave tells you about where it ran, and what a node in an enclave sees
// of the routers checking it. The header names are the ones the router sets (node/src/router/server.ts), the agent's
// sentence is orrery mcp's (node/src/privacy.ts receiptSentence) and the node's line is orrery provider status's
// (node/src/provider/reach.ts enclaveReadLine); node/test/private-receipt.test.ts holds all three to the code.

export type ReceiptPart = { where: string; says: string };

export const RECEIPT: ReceiptPart[] = [
  { where: 'x-orrery-enclave', says: 'The hardware your router verified: AMD SEV-SNP, Intel TDX, or Intel TDX with NVIDIA confidential computing.' },
  { where: 'x-orrery-enclave-image', says: 'The image the enclave booted, as its hardware report measures it.' },
  { where: 'x-orrery-enclave-key', says: 'The key your prompt was sealed to, the one on the node\u2019s claim on chain. Send it back on the next request to keep it in the same enclave.' },
  { where: 'x-orrery-enclave-verdict', says: 'What your router concluded when it checked the report.' },
  { where: 'x-orrery-enclave-checked', says: 'When your router last checked that report. It checks again every time it reads the map.' },
  { where: 'x-orrery-payment', says: 'inside when the channel and the voucher went to the node inside the seal, headers when the node read them from headers, where whatever is in front of it sees which channel pays. Send x-orrery-payment: inside with a request to allow only the first.' },
  { where: 'x-orrery-receipt: 1', says: 'Ask for it on a streamed answer and the stream ends with the same enclave, check time included.' },
  { where: '~/.orrery/router/trips.jsonl', says: 'Your router keeps all of it beside the token counts and the price, never the prompt or the answer. Started with --keep none, it writes nothing to disk.' },
];

export const AGENT_SAYS = 'sealed to an enclave this computer verified (AMD SEV-SNP), last checked 23 s before this answer';

export const NODE_SAYS = '  enclave checked       41 times in the last hour by routers reading the hardware report, the last 23 s ago';

// When routers stop reading the report long enough to stop sealing there, and when they come back: the node log's own
// lines (node/src/provider/reach.ts readsQuietNote, readsBackNote), held word for word by node/test/private-node-gap.test.ts.
export const NODE_QUIET = "no router has read this node's hardware report for 6 min: routers stop sealing :private requests to an enclave whose last check is older than 5 reads of their map (5 min at the default --refresh), so none come here until a router reads it again";

export const NODE_BACK = "routers read this node's hardware report again after 7 min without one: they check it each time they read their map and seal :private requests here again while it passes";
