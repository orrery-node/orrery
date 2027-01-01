// orrery router --seal-secrets: a request whose text carries what looks like a credential (an API key, an access token,
// a private key) goes sealed to an enclave this router verified, or is not sent. The router reads the request on this
// computer before anything leaves it; the value itself is never logged, kept or shown, only the kind it looked like.

import { walletKeysIn, type WalletKey } from '../walletkey.ts';

export type Credential = { id: string; name: string };

type Pattern = Credential & ({ re: RegExp; check?: (m: string) => boolean } | { re?: undefined; find: (text: string) => boolean });

const hasDigitAndLetter = (m: string) => /[0-9]/.test(m) && /[A-Za-z]/.test(m.slice(3));

/** What each kind looks like. The first that matches names the request; Anthropic's keys come before OpenAI's, which
 * begin the same way. Each pattern asks for the prefix a provider puts on its keys and the length they have, so a word
 * that only starts like one is left alone. */
export const PATTERNS: Pattern[] = [
  { id: 'private-key', name: 'a private key', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/ },
  { id: 'anthropic-key', name: 'an Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { id: 'openai-key', name: 'an OpenAI API key', re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}/, check: hasDigitAndLetter },
  { id: 'aws-key', name: 'an AWS access key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: 'github-token', name: 'a GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/ },
  { id: 'slack-token', name: 'a Slack token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/, check: (m) => /[0-9]/.test(m) },
  { id: 'stripe-key', name: 'a Stripe secret key', re: /\b[sr]k_live_[A-Za-z0-9]{20,}/ },
  { id: 'google-key', name: 'a Google API key', re: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/ },
  { id: 'huggingface-token', name: 'a Hugging Face token', re: /\bhf_[A-Za-z0-9]{34,}/ },
  {
    id: 'solana-keypair',
    name: 'a Solana keypair',
    re: /\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/,
    check: (m) => m.slice(1, -1).split(',').every((n) => Number(n) <= 255),
  },
  // What opens a wallet has no prefix. Words are told by the list they come from and their checksum, a key by the address
  // it makes (walletkey.ts).
  { id: 'wallet-phrase', name: 'the recovery phrase of a wallet', find: (t) => walletKeysIn(t).some((k) => k.what === 'phrase') },
  { id: 'wallet-key', name: 'the secret key of a wallet', find: (t) => walletKeysIn(t).some((k) => k.what === 'key') },
];

/** How much text one request is read for, at most; past it the rest is not looked at. */
export const READ_AT_MOST = 8 * 1024 * 1024;

/** The text a request carries, wherever it sits: message text, system prompts, tool calls and results, input. Image and
 * audio data (a `data` field, or a data: URL) are skipped: they are not text anyone pasted, and long base64 can look like
 * a key by chance. */
function* texts(v: unknown, key: string | null = null, depth = 0): Generator<string> {
  if (typeof v === 'string') {
    if (key !== 'data' && !v.startsWith('data:')) yield v;
    return;
  }
  if (depth >= 32 || !v || typeof v !== 'object') return;
  if (Array.isArray(v)) for (const x of v) yield* texts(x, null, depth + 1);
  else for (const [k, x] of Object.entries(v)) yield* texts(x, k, depth + 1);
}

/** What opens a wallet in the text a request carries, or null. */
export function walletIn(body: unknown): WalletKey | null {
  for (const t of texts(body)) {
    const [k] = walletKeysIn(t);
    if (k) return k;
  }
  return null;
}

/** The first credential a request seems to carry, or null. */
export function credentialIn(body: unknown): Credential | null {
  let read = 0;
  for (const t of texts(body)) {
    const s = t.length > READ_AT_MOST - read ? t.slice(0, READ_AT_MOST - read) : t;
    for (const p of PATTERNS) {
      if (!p.re) {
        if (p.find(s)) return { id: p.id, name: p.name };
        continue;
      }
      const m = p.re.exec(s);
      if (m && (!p.check || p.check(m[0]))) return { id: p.id, name: p.name };
    }
    read += s.length;
    if (read >= READ_AT_MOST) break;
  }
  return null;
}

/** One term of a --seal-words list: the line it is on and how it matches. */
export type SealTerm = { line: number; re: RegExp };

/** Reads a --seal-words list: one term a line, # for a comment. A plain term matches in any case, and as a whole word
 * where it starts or ends with a letter or digit; /pattern/flags is a regular expression as written (g and y are left
 * out, so one test never depends on the last). A line that does not parse is named in the error. */
export function parseSealWords(text: string, path = '--seal-words'): SealTerm[] {
  const out: SealTerm[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const t = raw.trim();
    if (!t || t.startsWith('#')) return;
    const rx = /^\/(.+)\/([a-z]*)$/.exec(t);
    if (rx) {
      try {
        out.push({ line: i + 1, re: new RegExp(rx[1], rx[2].replace(/[gy]/g, '')) });
      } catch (e) {
        throw new Error(`${path} line ${i + 1} is not a regular expression: ${(e as Error).message}`);
      }
      return;
    }
    const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out.push({ line: i + 1, re: new RegExp(`${/^\w/.test(t) ? '\\b' : ''}${esc}${/\w$/.test(t) ? '\\b' : ''}`, 'i') });
  });
  if (!out.length) throw new Error(`${path} lists no term: put one a line (# starts a comment)`);
  return out;
}

/** The line of the list the first matching term is on, or null. Read the way credentialIn reads a request. */
export function listedIn(body: unknown, terms: SealTerm[]): number | null {
  let read = 0;
  for (const t of texts(body)) {
    const s = t.length > READ_AT_MOST - read ? t.slice(0, READ_AT_MOST - read) : t;
    for (const term of terms) if (term.re.test(s)) return term.line;
    read += s.length;
    if (read >= READ_AT_MOST) break;
  }
  return null;
}

/** Said when a router started with --seal-words starts. */
export const sealWordsLine = (n: number, path: string) => `sealing your words: a request whose text mentions any of the ${n} term${n === 1 ? '' : 's'} in ${path} goes sealed to an enclave this router verified, or is not sent; no term is logged`;

/** The router's log line for a request it sealed for a term on the list: the line, never the term. */
export const sealedForListedLine = (line: number, model: string) => `sealed to an enclave: a request to ${model} mentions the term on line ${line} of your --seal-words list; the term is not logged`;

/** The refusal when no verified enclave serves the model. */
export const refusedForListedLine = (line: number, model: string) => `no provider with a verified enclave serves ${model}, and the request mentions the term on line ${line} of your --seal-words list: such a request goes sealed to an enclave this router verified or not at all, so nothing was sent`;

/** Said when a router started with --seal-secrets starts. */
export const SEAL_SECRETS_LINE = 'sealing secrets: a request whose text carries what looks like an API key, an access token, a private key or the recovery phrase of a wallet goes sealed to an enclave this router verified, or is not sent; the value is never logged';

/** The router's log line for a request it sealed because of what it carried: the kind, never the value. */
export const sealedForLine = (c: Credential, model: string) => `sealed to an enclave: a request to ${model} carried what looks like ${c.name} (--seal-secrets); the value is not logged`;

/** The refusal when no verified enclave serves the model. */
export const refusedForLine = (c: Credential, model: string) => `no provider with a verified enclave serves ${model}, and the request carries what looks like ${c.name}: with --seal-secrets such a request goes sealed to an enclave this router verified or not at all, so nothing was sent`;
