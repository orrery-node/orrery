// /private: how a router seals a request by what it carries, without :private on it. The flags are the router's
// (node/src/cli.ts), the kinds of secret are the ones it looks for (node/src/router/secrets.ts PATTERNS), and the
// lines are its own (sealedForLine, refusedForLine, sealedForListedLine), as the rehearsal printed them where it ran
// them; node/test/private-carry.test.ts holds all of it to the code.

export type CarryFlag = { flag: string; env: string; does: string };

export const CARRY: CarryFlag[] = [
  { flag: '--seal-secrets', env: 'ORRERY_SEAL_SECRETS=1', does: 'A request whose text carries what looks like an API key, an access token, a private key or the recovery phrase of a wallet goes sealed to an enclave your router verified, or is not sent.' },
  { flag: '--seal-words <file>', env: 'ORRERY_SEAL_WORDS', does: 'The same for your own list: one term a line, a codename, a client or a /pattern/, # for a comment.' },
];

export const CARRY_KINDS = ['an Anthropic API key', 'an OpenAI API key', 'an AWS access key', 'a GitHub token', 'a Slack token', 'a Stripe secret key', 'a Google API key', 'a Hugging Face token', 'a private key', 'a Solana keypair', 'the recovery phrase of a wallet', 'the secret key of a wallet'];

export const CARRY_NOTE = 'Nothing else about the request changes: the model name stays as it was, and a request that carries none of it goes the way it would have. Your router logs the kind of secret or the line of your list, never the value or the term.';

export const CARRY_SEALED = "sealed to an enclave: a request to llama-3.3-70b carried what looks like an Anthropic API key (--seal-secrets); the value is not logged";

export const CARRY_REFUSED = "no provider with a verified enclave serves deepseek-v3, and the request carries what looks like a private key: with --seal-secrets such a request goes sealed to an enclave this router verified or not at all, so nothing was sent";

export const CARRY_WORDS = '# clients and codenames\nHalcyon Freight\nFalcon\n/INV-\\d{6}/';

export const CARRY_LISTED = 'sealed to an enclave: a request to llama-3.3-70b mentions the term on line 2 of your --seal-words list; the term is not logged';
