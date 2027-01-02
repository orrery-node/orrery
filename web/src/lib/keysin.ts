// The keys in a .env, a config, a log or a piece of code: what each one is, what somebody who has it can do, and where it is
// changed. Somebody's own browser works this out from how a key looks, with no AI, and no key is ever tried: whether one
// still works is not known here. Where each is changed was read in the docs of whoever gave it out, on 2 January 2027.
import { walletKeysIn } from './walletkey.ts';

/** `first`: money, or everything there is. `soon`: it opens something. `none`: nothing has to be done about it. */
export type Turn = 'first' | 'soon' | 'none';
export type KeyIn = {
  /** What it is, as a sentence would say it: "a live Stripe key". */
  is: string;
  /** What whoever has it can do, or why nothing has to be done. */
  lets: string;
  turn: Turn;
  /** Where it is changed: what the link says, and where it leads. */
  where?: { says: string; to: string };
  /** The name it goes by in the file. */
  name?: string;
  lines: number[];
  /** Where in the text it stands, each time. */
  spots: number[];
  /** The computer a password is for. */
  host?: string;
  /** The key itself. It never leaves this browser. */
  word: string;
  /** Known by its own look, and not only by the name that stands before it. */
  sure: boolean;
};

const AT = {
  aws: { says: 'Make a new one in AWS', to: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id-credentials-access-keys-update.html' },
  stripe: { says: 'Roll it at Stripe', to: 'https://dashboard.stripe.com/apikeys' },
  github: { says: 'Revoke it at GitHub', to: 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/token-expiration-and-revocation' },
  openai: { says: 'Change it at OpenAI', to: 'https://platform.openai.com/api-keys' },
  anthropic: { says: 'Change it at Anthropic', to: 'https://platform.claude.com/docs/en/manage-claude/api-keys' },
  slack: { says: 'Change it at Slack', to: 'https://api.slack.com/apps' },
  google: { says: 'Change it at Google', to: 'https://console.cloud.google.com/apis/credentials' },
  npm: { says: 'Revoke it at npm', to: 'https://docs.npmjs.com/revoking-access-tokens' },
  sendgrid: { says: 'Delete it at SendGrid', to: 'https://app.sendgrid.com/settings/api_keys' },
  twilio: { says: 'Delete it at Twilio', to: 'https://www.twilio.com/console/runtime/api-keys' },
  telegram: { says: 'Get a new one from BotFather', to: 'https://core.telegram.org/bots/features#botfather' },
  discord: { says: 'Change it at Discord', to: 'https://discord.com/developers/applications' },
  supabase: { says: 'Replace it at Supabase', to: 'https://supabase.com/docs/guides/security/rotate-leaked-api-keys' },
} as const;

type Says = Pick<KeyIn, 'is' | 'lets' | 'turn' | 'where'>;
const MODEL = 'Asks questions on your bill, until somebody stops it.';
/** Keys that say themselves whose they are. The first that fits is taken. */
const LOOKS: { re: RegExp; says: Says }[] = [
  { re: /\bsk_live_[A-Za-z0-9]{16,}/g, says: { is: 'a live Stripe key', lets: 'Real money: charges, refunds and who your customers are.', turn: 'first', where: AT.stripe } },
  { re: /\brk_live_[A-Za-z0-9]{16,}/g, says: { is: 'a restricted live Stripe key', lets: 'Real money, as far as you allowed this one to go.', turn: 'first', where: AT.stripe } },
  { re: /\b[sr]k_test_[A-Za-z0-9]{16,}/g, says: { is: 'a Stripe test key', lets: 'It only reaches the sandbox. No real money moves with it.', turn: 'none' } },
  { re: /\bpk_(?:live|test)_[A-Za-z0-9]{16,}/g, says: { is: 'a publishable Stripe key', lets: 'Made to be seen. It stands in the page of every shop that uses Stripe.', turn: 'none' } },
  { re: /\bAKIA[A-Z2-7]{16}\b/g, says: { is: 'the ID of an AWS key', lets: 'Half of it. With its secret, whatever that user may do in your account.', turn: 'first', where: AT.aws } },
  { re: /\bASIA[A-Z2-7]{16}\b/g, says: { is: 'the ID of a temporary AWS key', lets: 'Part of a set that runs out by itself.', turn: 'soon', where: AT.aws } },
  { re: /\bgithub_pat_\w{22,}/g, says: { is: 'a GitHub token', lets: 'Acts as you on GitHub, in every repo it was given.', turn: 'first', where: AT.github } },
  { re: /\bghp_[A-Za-z0-9]{30,}/g, says: { is: 'a classic GitHub token', lets: 'Acts as you on GitHub, as far as its scopes go.', turn: 'first', where: AT.github } },
  { re: /\bgh[ousr]_[A-Za-z0-9]{30,}/g, says: { is: 'the token of a GitHub app', lets: 'Acts for the app, wherever it was let in.', turn: 'soon', where: AT.github } },
  { re: /\bsk-ant-[\w-]{20,}/g, says: { is: 'an Anthropic key', lets: MODEL, turn: 'soon', where: AT.anthropic } },
  { re: /\bsk-(?:proj|svcacct|admin)-[\w-]{20,}/g, says: { is: 'an OpenAI key', lets: MODEL, turn: 'soon', where: AT.openai } },
  { re: /\bAIza[\w-]{35}/g, says: { is: 'a Google API key', lets: 'Uses the Google services you turned on for it, on your account.', turn: 'soon', where: AT.google } },
  { re: /\bxoxb-[A-Za-z0-9-]{10,}/g, says: { is: 'a Slack bot\u2019s token', lets: 'Writes in your Slack as the bot, and reads what the bot may read.', turn: 'soon', where: AT.slack } },
  { re: /\bxoxp-[A-Za-z0-9-]{10,}/g, says: { is: 'your own Slack token', lets: 'Writes and reads in your Slack as you.', turn: 'first', where: AT.slack } },
  { re: /\b(?:xoxe\.)?xapp-[A-Za-z0-9-]{10,}/g, says: { is: 'a Slack app\u2019s token', lets: 'Connects to Slack as your app.', turn: 'soon', where: AT.slack } },
  { re: /\bnpm_[A-Za-z0-9]{36}\b/g, says: { is: 'an npm token', lets: 'What it was made for: with the right to publish, a new version of your packages.', turn: 'first', where: AT.npm } },
  { re: /\bSG\.[\w-]{16,}\.[\w-]{30,}/g, says: { is: 'a SendGrid key', lets: 'Sends mail in your name.', turn: 'soon', where: AT.sendgrid } },
  { re: /\bsb_secret_[\w-]{16,}/g, says: { is: 'a secret Supabase key', lets: 'Every row of every table. Row level security doesn\u2019t hold it up.', turn: 'first', where: AT.supabase } },
  { re: /\bsb_publishable_[\w-]{16,}/g, says: { is: 'a publishable Supabase key', lets: 'Made to be seen. Row level security decides what it reaches.', turn: 'none' } },
  { re: /(?<![\w/])\d{8,10}:[A-Za-z0-9_-]{35}(?![\w-])/g, says: { is: 'a Telegram bot\u2019s token', lets: 'Speaks as your bot and reads what people write to it.', turn: 'soon', where: AT.telegram } },
];

/** What the name before a value says, where the value itself looks like nothing in particular. */
const NAMED: { re: RegExp; says: Says }[] = [
  { re: /aws.*secret|secret.*access.*key/i, says: { is: 'the secret of an AWS key', lets: 'With its ID, whatever that user may do in your account.', turn: 'first', where: AT.aws } },
  { re: /openai/i, says: { is: 'an OpenAI key', lets: MODEL, turn: 'soon', where: AT.openai } },
  { re: /anthropic|claude/i, says: { is: 'an Anthropic key', lets: MODEL, turn: 'soon', where: AT.anthropic } },
  { re: /twilio/i, says: { is: 'a Twilio secret', lets: 'Calls and texts on your account.', turn: 'soon', where: AT.twilio } },
  { re: /sendgrid/i, says: { is: 'a SendGrid key', lets: 'Sends mail in your name.', turn: 'soon', where: AT.sendgrid } },
  { re: /discord/i, says: { is: 'a Discord token', lets: 'Speaks as your bot.', turn: 'soon', where: AT.discord } },
  { re: /webhook/i, says: { is: 'the secret of a webhook', lets: 'Sends you messages that look as if they were real.', turn: 'soon' } },
  { re: /session|cookie|jwt|signing|nextauth|auth.*secret|secret_key(?:_base)?$|app_(?:key|secret)/i, says: { is: 'what your sign-ins are signed with', lets: 'Makes a sign-in of its own, as anybody who uses your app.', turn: 'first' } },
  { re: /encrypt|salt/i, says: { is: 'what your data is locked with', lets: 'Opens what was locked with it. A new one doesn\u2019t open the old data, so plan that change.', turn: 'soon' } },
  { re: /pass/i, says: { is: 'a password', lets: 'Whatever it signs in to.', turn: 'soon' } },
];

const SECRET = /secret|token|passw(?:or)?d|passwd|passphrase|(?:^|_|-|\b)(?:pwd|pass)$|(?:api|private|access|auth|encryption|signing|master|service|license)[_-]?key|credential|salt$/i;
/** A name that has such a word in it and holds no secret. */
const HARMLESS = /public|publishable|anon|_(?:id|url|uri|name|host|user|file|path|type|ttl|expiry|expires(?:_in)?|length|size|count|limit|max|min|header|prefix|issuer|audience|algorithm|algo|region|endpoint|enabled)$|(?:^|[^a-z])max|tokens$/i;
const EMPTY = /^(?:your|my[_-]|change|replace|insert|put[_-]|example|sample|dummy|fake|placeholder|todo|tbd|none|null|nil|undefined|true|false|redacted|removed|hidden|x{3,}|\*{3,}|\.{3,}|<|\$|\{\{|%|process\.|os\.|env[.([]|import\.|config\.|secrets?\.|vault:|op:\/\/|ref\+|arn:|\[key \d+\])/i;
/** Something nobody would call a word: it takes more than one kind of sign to write, or it is long. */
const random = (s: string): boolean => s.length >= 8 && !EMPTY.test(s) && !/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+\(?/.test(s) && !/[()]|^[\w$.]+\[/.test(s) && !/^(?:\d{1,12}|https?:\/\/[^@\s]*|[\w.+-]+@[\w-]+\.[\w.]+|\/[\w./-]*)$/.test(s) && [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(s)).length >= (s.length >= 24 ? 1 : 2);

const DAYS = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** What a signed token says about itself. Anybody can read that part, and nothing about it is checked here. */
function tokenSays(jwt: string, now: number): Says {
  let p: { exp?: unknown; role?: unknown; iss?: unknown } = {};
  try { p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))) ?? {}; } catch { /* it only looks like one */ }
  const until = typeof p.exp === 'number' && p.exp > 0 && p.exp < 1e11 ? p.exp * 1000 : null, supa = p.iss === 'supabase' || p.role === 'service_role';
  if (until !== null && until < now) return { is: 'a signed token', lets: `It ran out on ${DAYS.format(until)}.`, turn: 'none' };
  if (p.role === 'service_role') return { is: 'Supabase\u2019s service_role key', lets: 'Every row of every table. Row level security doesn\u2019t hold it up.', turn: 'first', where: AT.supabase };
  if (supa && p.role === 'anon') return { is: 'Supabase\u2019s anon key', lets: 'Made to be seen. Row level security decides what it reaches.', turn: 'none' };
  return { is: 'a signed token', lets: until !== null ? `Somebody\u2019s sign-in. It works until ${DAYS.format(until)}.` : 'Somebody\u2019s sign-in, and it doesn\u2019t say when it ends.', turn: 'soon' };
}

const STORE = /\b(postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql|sqlserver|clickhouse|cockroachdb|https?|ftps?|sftp|smtps?):\/\/([^\s:@/"'`<>]*):([^\s@/"'`<>]{3,})@([\w.-]+)/g;
const MINE = /^(?:localhost|127\.|0\.0\.0\.0|host\.docker\.internal|[\w-]+$)/;
const MOST = 200;

/** Every key in a text, those to change first at the top. */
export function keysIn(text: string, now = Date.now()): KeyIn[] {
  const found: (Omit<KeyIn, 'lines' | 'spots'> & { at: number })[] = [], taken: [number, number][] = [];
  const free = (at: number, end: number) => !taken.some(([a, b]) => at < b && end > a);
  /** The name a value stands behind, on its own line. */
  const nameAt = (at: number): string | undefined => /(?:^|[\s,{(;])(?:export\s+|const\s+|let\s+|var\s+)?["']?([A-Za-z_][\w.-]{0,60})["']?\s*(?::\s*string\s*)?[:=]\s*["'`]?(?:Bearer\s+)?$/.exec(text.slice(text.lastIndexOf('\n', at - 1) + 1, at))?.[1];
  const take = (at: number, word: string, says: Says, sure: boolean, name = nameAt(at), host?: string) => {
    if (found.length >= MOST || !free(at, at + word.length)) return;
    taken.push([at, at + word.length]);
    found.push({ ...says, word, sure, at, ...(name ? { name } : {}), ...(host ? { host } : {}) });
  };
  for (const m of text.matchAll(/-----BEGIN ((?:[A-Z]+ )*)PRIVATE KEY(?: BLOCK)?-----[\s\S]{20,8000}?-----END \1PRIVATE KEY(?: BLOCK)?-----/g)) take(m.index, m[0], { is: /OPENSSH/.test(m[1]) ? 'an SSH key' : 'a private key', lets: 'Signs in or signs as you, wherever its public half is trusted. Make a new pair and take the old public half off.', turn: 'first' }, true);
  for (const k of walletKeysIn(text)) take(k.at, text.slice(k.at, k.end), { is: k.what === 'key' ? 'a wallet\u2019s secret key' : `a wallet\u2019s ${k.words}-word recovery phrase`, lets: 'Everything in the wallet, for good. It can\u2019t be changed: move what\u2019s in it to a new wallet.', turn: 'first' }, true);
  for (const m of text.matchAll(/https:\/\/hooks\.slack\.com\/services\/T\w{6,}\/B\w{6,}\/\w{16,}/g)) take(m.index, m[0], { is: 'a Slack webhook', lets: 'Writes into one channel of your Slack.', turn: 'soon', where: AT.slack }, true);
  for (const m of text.matchAll(STORE)) {
    const [all, kind, user, pass, host] = m, at = m.index + all.length - host.length - 1 - pass.length, web = /^(?:http|ftp|sftp|smtp)/.test(kind);
    if (EMPTY.test(pass) || /^(?:password|pass|pwd|secret)$/i.test(pass)) continue;
    const mine = MINE.test(host);
    take(at, pass, { is: web ? 'a password in an address' : 'a database password', lets: mine ? 'It opens something on that machine only.' : `${web ? 'Whatever' : 'Everything'} ${user ? `the user ${user} may see` : 'there is'} at ${host}.`, turn: mine ? 'none' : web ? 'soon' : 'first' }, true, nameAt(m.index), mine ? undefined : host);
  }
  for (const { re, says } of LOOKS) for (const m of text.matchAll(re)) if (!/x{6,}$|EXAMPLE/i.test(m[0])) take(m.index, m[0], says, true);
  for (const m of text.matchAll(/\beyJ[\w-]{10,}\.eyJ[\w-]{5,}\.[\w-]{10,}/g)) take(m.index, m[0], tokenSays(m[0], now), true);
  for (const m of text.matchAll(/(?:^|[\s,{(;])["']?([A-Za-z_][\w.-]{1,60})["']?[ \t]*[:=][ \t]*(?:"([^"\n]{8,400})"|'([^'\n]{8,400})'|`([^`\n]{8,400})`|([^\s"'`,;#]{8,400}))/gm)) {
    const name = m[1], word = m[2] ?? m[3] ?? m[4] ?? m[5];
    if (!SECRET.test(name) || HARMLESS.test(name) || /\s/.test(word) || !random(word)) continue;
    const at = m.index + m[0].lastIndexOf(word);
    take(at, word, NAMED.find((n) => n.re.test(name))?.says ?? { is: 'a key', lets: 'Whatever its name says. Whoever gave it out can tell you.', turn: 'soon' }, false, name);
  }
  // The same key twice is one key to change.
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  const lineOf = (at: number) => { let a = 0, b = starts.length; while (b - a > 1) { const c = (a + b) >> 1; if (starts[c] <= at) a = c; else b = c; } return a + 1; };
  const one = new Map<string, KeyIn>();
  for (const { at, ...k } of found.sort((a, b) => a.at - b.at)) {
    const has = one.get(k.word);
    if (!has) { one.set(k.word, { ...k, lines: [lineOf(at)], spots: [at] }); continue; }
    has.spots.push(at);
    if (!has.lines.includes(lineOf(at))) has.lines.push(lineOf(at));
  }
  const order: Turn[] = ['first', 'soon', 'none'];
  return [...one.values()].sort((a, b) => order.indexOf(a.turn) - order.indexOf(b.turn));
}

/** Whether this is a file somebody keeps keys in: one that is known by its look, or two that are named like one. */
export const isRing = (keys: readonly KeyIn[]): boolean => keys.some((k) => k.sure) || keys.length > 1;

/** Enough of a key to know which one it is, the way the places that give them out show it: how it begins and its last four. */
export function masked(k: Pick<KeyIn, 'word' | 'is'>): string {
  if (/^-----BEGIN/.test(k.word)) return 'BEGIN PRIVATE KEY\u2026';
  if (/\s/.test(k.word)) return `${k.word.trim().split(/\s+/).length} words`;
  const head = /^(?:https:\/\/hooks\.slack\.com\/|(?:sk|rk|pk)_(?:live|test)_|sk-(?:ant|proj|svcacct|admin)-|github_pat_|gh[pousr]_|xox[bp]-|(?:xoxe\.)?xapp-|npm_|sb_(?:secret|publishable)_|SG\.|AKIA|ASIA|AIza|eyJ)/.exec(k.word)?.[0] ?? '';
  return k.word.length - head.length >= 16 ? `${head}\u2026${k.word.slice(-4)}` : `${head}${k.word.length - head.length} characters`;
}

const list = (n: number[]): string => (n.length > 3 ? `lines ${n.slice(0, 2).join(', ')} and ${n.length - 2} more` : n.length > 1 ? `lines ${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : `line ${n[0]}`);
export const onLines = (k: Pick<KeyIn, 'lines'>): string => list(k.lines);

/** How a text begins whose keys were taken out. It is known by this, in a saved talk too. */
const TAKEN = 'My browser found these keys in the file before anything was sent, and took each one out.';
const KEYED = '\n\nThe file, with the keys taken out:\n';
export const isKeyed = (file: { text: string } | null | undefined): boolean => !!file?.text.startsWith(TAKEN) && file.text.includes(KEYED);
/** The list of a text like that, and the file under it. */
export const keyedParts = (text: string): { top: string; body: string } => { const at = text.indexOf(KEYED) + KEYED.length; return { top: text.slice(0, at), body: text.slice(at) }; };
const cut = (text: string, keys: readonly KeyIn[], as: (k: KeyIn) => string | null): string => {
  let out = '', from = 0;
  for (const c of keys.flatMap((k) => { const says = as(k); return says === null ? [] : k.spots.map((at) => ({ at, end: at + k.word.length, says })); }).sort((a, b) => a.at - b.at)) { out += text.slice(from, c.at) + c.says; from = c.end; }
  // Nothing that is long enough to be known for a key is left standing, wherever else it was written.
  return keys.reduce((t, k) => { const says = as(k); return says !== null && k.word.length >= 8 ? t.split(k.word).join(says) : t; }, out + text.slice(from));
};
/** What a question takes along: which keys there were and what they open, then the file without them. `as`: what stands in the
 * place of each, or null for one that whoever asks wants to send. */
export const taken = (text: string, keys: readonly KeyIn[], as: (k: KeyIn) => string | null): string => `${TAKEN} What stands in their place is a stand-in such as [key 1].\n${keys.map((k) => `- ${as(k) ?? 'left in'} (${[k.name, onLines(k)].filter(Boolean).join(', ')}): ${k.is}. ${k.lets}${k.turn === 'first' ? ' Change it first.' : k.turn === 'soon' ? ' Change it.' : ' It can stay.'}`).join('\n')}${KEYED}${cut(text, keys, as)}`;
/** The file with an empty place where each key was, by the name it has there: something to hand to anybody. */
export const emptied = (text: string, keys: readonly KeyIn[]): string => cut(text, keys, (k) => `<${k.name ? k.name.toLowerCase() : `key_${keys.indexOf(k) + 1}`}>`);

/** Nothing was sent, because the question had a key in it. Of a file they are taken out; what somebody types is theirs to change. */
export class HasAKey extends Error {
  constructor(k: KeyIn) {
    super(`That looks like ${k.is}, and whoever reads it can use it, so nothing was sent. If it has been anywhere else already, change it.`);
    this.name = 'HasAKey';
  }
  /** The question as it can be asked after all. */
  rest(question: string): string | null {
    const keys = keysIn(question).filter(opens);
    return keys.length ? cut(question, keys, (k) => `[${k.is}, left out]`) : null;
  }
}
/** What opens a wallet is stopped by walletkey.ts, which looks at more than the question. */
const opens = (k: KeyIn): boolean => k.sure && k.turn !== 'none' && !k.is.startsWith('a wallet');
/** Lets a question go on, unless there is a key in it that is known for one. */
export function holdKeys(question: string): void {
  const k = keysIn(question).find(opens);
  if (k) throw new HasAKey(k);
}
