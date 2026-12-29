// The model answering runs on a provider's machine and knows nothing about Orrery, so questions about Orrery get the
// facts it would otherwise make up. It travels with the question, inside the seal when there is one.
// It is the first message of every question typed here, the same for everybody, and is sent as such (`alike`): a node
// that has just read it for one visitor lets the next answer begin without reading it again (docs/PROTOCOL.md).
export const ORRERY_FACTS = [
  'Answer plainly in under 90 words.',
  'If asked about Orrery: it is a peer-to-peer AI inference network on Solana. A router on the user\'s computer picks a provider listed on chain, pays it per answer through a USDC payment channel with signed running totals, and the provider redeems on chain. The settlement program takes no fee (0%); providers set their own per-token prices. The code is MIT-licensed and installs with npx -y orrery-node.',
  'Do not state any other Orrery fee, price, token detail, partnership or date. If unsure, say you do not know and point to orrerynode.com/docs.',
].join(' ');

/** Every wording of it so far. A signature covers what was sent, so when the words above change, the former ones stay in
 * this list: a talk signed before is checked with them (lib/signedtalk). The site and the orrery command have one text. */
export const TOLD: readonly string[] = [ORRERY_FACTS];
