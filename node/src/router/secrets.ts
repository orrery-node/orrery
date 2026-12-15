// orrery router --seal-secrets: a request whose text carries what looks like a credential (an API key, an access token,
// a private key) goes sealed to an enclave this router verified, or is not sent. The router reads the request on this
// computer before anything leaves it; the value itself is never logged, kept or shown, only the kind it looked like.

export type Credential = { id: string; name: string };

type Pattern = Credential & { re: RegExp; check?: (m: string) => boolean };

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

/** The first credential a request seems to carry, or null. */
export function credentialIn(body: unknown): Credential | null {
  let read = 0;
  for (const t of texts(body)) {
    const s = t.length > READ_AT_MOST - read ? t.slice(0, READ_AT_MOST - read) : t;
    for (const p of PATTERNS) {
      const m = p.re.exec(s);
      if (m && (!p.check || p.check(m[0]))) return { id: p.id, name: p.name };
    }
    read += s.length;
    if (read >= READ_AT_MOST) break;
  }
  return null;
}

/** Said when a router started with --seal-secrets starts. */
export const SEAL_SECRETS_LINE = 'sealing secrets: a request whose text carries what looks like an API key, an access token or a private key goes sealed to an enclave this router verified, or is not sent; the value is never logged';

/** The router's log line for a request it sealed because of what it carried: the kind, never the value. */
export const sealedForLine = (c: Credential, model: string) => `sealed to an enclave: a request to ${model} carried what looks like ${c.name} (--seal-secrets); the value is not logged`;

/** The refusal when no verified enclave serves the model. */
export const refusedForLine = (c: Credential, model: string) => `no provider with a verified enclave serves ${model}, and the request carries what looks like ${c.name}: with --seal-secrets such a request goes sealed to an enclave this router verified or not at all, so nothing was sent`;
