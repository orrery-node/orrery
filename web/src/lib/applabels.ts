// What the makers of eight AI apps say, on the label Apple has them fill in, that their app may collect and link to the
// person using it (/label). Read from the apps' own pages in the US App Store; what this site would have to write on the
// same line is next to it, as it is and not as it would look best.
export const READ = '2 January 2027';

/** What a line of a label can be for, in Apple's six kinds. */
export const USES = { ads: 'third-party advertising', own: 'its maker\u2019s own advertising or marketing', count: 'analytics', fit: 'personalizing the app', run: 'making the app work', other: 'other purposes' } as const;
export type Use = keyof typeof USES;
export type Line = { kind: Kind; what: string[]; for: Use[] };
export type Label = { app: string; url: string; version: string; /** A second list: what may be used to track a person across other companies' apps. */ track?: Kind[]; lines: Line[] };

/** The same lines for Orrery, which is not in the App Store and has no label: what ours would have to say. */
export const OURS = {
  'Health & Fitness': 'Nothing of its own. Ask about your health and the computer that answers reads it, without being told whose health it is.',
  Purchases: 'Free questions have none. One you pay for is a payment on Solana, for anybody to see, without the question.',
  'Financial Info': 'Nothing. There\u2019s no card to enter: a wallet pays.',
  Location: 'We never ask your phone. Our host\u2019s log keeps the internet address you came from for 14 days.',
  'Contact Info': 'Nothing. There\u2019s no sign-up, so no name, email or phone number.',
  Contacts: 'Nothing. We never ask for them.',
  'User Content': 'Your question leaves locked. This site can\u2019t open it. The computer that answers reads it and isn\u2019t told who asked.',
  'Search History': 'Nothing here. Talks you choose to keep stay in your browser, locked with a passkey.',
  'Browsing History': 'Nothing. We see the pages you open on this site, not the others.',
  Identifiers: 'No user ID, no device ID, no cookie. Our host\u2019s log keeps an internet address for 14 days.',
  'Usage Data': 'Our host\u2019s log keeps which page was opened, and with which browser, for 14 days. There are no analytics on this site.',
  'Sensitive Info': 'Nothing. We don\u2019t ask, and nobody here writes a profile of you.',
  Diagnostics: 'Nothing. Your browser sends us no crash reports.',
  Surroundings: 'Nothing. We never ask for your camera to look around.',
  'Other Data': 'Nothing.',
} as const;
export type Kind = keyof typeof OURS;

export const LABELS: Label[] = [
  { app: 'Meta AI', url: 'https://apps.apple.com/us/app/meta-ai/id1558240027', version: '304.0.0', lines: [
    { kind: 'Health & Fitness', what: ['health', 'fitness'], for: ['count', 'run'] },
    { kind: 'Purchases', what: ['purchase history'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Financial Info', what: ['other financial info', 'payment info', 'credit info'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Location', what: ['precise location', 'coarse location'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Contact Info', what: ['physical address', 'email address', 'name', 'phone number', 'other user contact info'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Contacts', what: ['contacts'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'User Content', what: ['photos or videos', 'gameplay content', 'other user content', 'audio data', 'customer support', 'emails or text messages'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Search History', what: ['search history'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Browsing History', what: ['browsing history'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Identifiers', what: ['user ID', 'device ID'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Usage Data', what: ['product interaction', 'advertising data', 'other usage data'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Sensitive Info', what: ['sensitive info'], for: ['count', 'fit', 'run'] },
    { kind: 'Diagnostics', what: ['crash data', 'performance data', 'other diagnostic data'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
    { kind: 'Surroundings', what: ['environment scanning'], for: ['count'] },
    { kind: 'Other Data', what: ['other data types'], for: ['ads', 'own', 'count', 'fit', 'run', 'other'] },
  ] },
  { app: 'Gemini', url: 'https://apps.apple.com/us/app/google-gemini/id6477489729', version: '1.2026.5070000', lines: [
    { kind: 'Health & Fitness', what: ['health', 'fitness'], for: ['count', 'fit'] },
    { kind: 'Purchases', what: ['purchase history'], for: ['count', 'run'] },
    { kind: 'Location', what: ['coarse location', 'precise location'], for: ['own', 'count', 'fit', 'run'] },
    { kind: 'Contact Info', what: ['email address', 'name', 'physical address', 'phone number'], for: ['own', 'count', 'fit', 'run'] },
    { kind: 'Contacts', what: ['contacts'], for: ['count', 'fit', 'run'] },
    { kind: 'User Content', what: ['customer support', 'other user content', 'photos or videos', 'audio data'], for: ['count', 'fit', 'run', 'other'] },
    { kind: 'Search History', what: ['search history'], for: ['own', 'count', 'fit', 'run'] },
    { kind: 'Browsing History', what: ['browsing history'], for: ['count', 'fit', 'run'] },
    { kind: 'Identifiers', what: ['user ID', 'device ID'], for: ['own', 'count', 'fit', 'run'] },
    { kind: 'Usage Data', what: ['product interaction', 'other usage data'], for: ['count', 'fit', 'run'] },
    { kind: 'Sensitive Info', what: ['sensitive info'], for: ['fit'] },
    { kind: 'Diagnostics', what: ['crash data', 'performance data', 'other diagnostic data'], for: ['count', 'run'] },
    { kind: 'Other Data', what: ['other data types'], for: ['count', 'fit', 'run'] },
  ] },
  { app: 'ChatGPT', url: 'https://apps.apple.com/us/app/chatgpt/id6448311069', version: '1.2026.342', lines: [
    { kind: 'Health & Fitness', what: ['health', 'fitness'], for: ['count', 'fit'] },
    { kind: 'Location', what: ['coarse location'], for: ['run'] },
    { kind: 'Contact Info', what: ['email address', 'name', 'phone number'], for: ['own', 'count', 'fit', 'run'] },
    { kind: 'User Content', what: ['other user content', 'audio data', 'customer support'], for: ['count', 'run'] },
    { kind: 'Search History', what: ['search history'], for: ['run'] },
    { kind: 'Identifiers', what: ['user ID', 'device ID'], for: ['count', 'run'] },
    { kind: 'Usage Data', what: ['product interaction', 'advertising data'], for: ['ads', 'own', 'count', 'fit', 'run'] },
    { kind: 'Diagnostics', what: ['crash data', 'performance data', 'other diagnostic data'], for: ['run'] },
  ] },
  { app: 'Claude', url: 'https://apps.apple.com/us/app/claude-by-anthropic/id6473753684', version: '1.261225.19', lines: [
    { kind: 'Purchases', what: ['purchase history'], for: ['run'] },
    { kind: 'Financial Info', what: ['other financial info'], for: ['fit', 'run'] },
    { kind: 'Location', what: ['coarse location', 'precise location'], for: ['own', 'count', 'run'] },
    { kind: 'Contact Info', what: ['email address', 'name', 'phone number'], for: ['own', 'run'] },
    { kind: 'User Content', what: ['photos or videos', 'customer support', 'other user content'], for: ['count', 'run'] },
    { kind: 'Identifiers', what: ['user ID', 'device ID'], for: ['own', 'count', 'run'] },
    { kind: 'Usage Data', what: ['product interaction'], for: ['own', 'count', 'run'] },
    { kind: 'Diagnostics', what: ['crash data', 'performance data', 'other diagnostic data'], for: ['count', 'run'] },
  ] },
  { app: 'Grok', url: 'https://apps.apple.com/us/app/grok/id6670324846', version: '1.4.79', track: ['Purchases', 'Contact Info', 'Identifiers', 'Usage Data'], lines: [
    { kind: 'Purchases', what: ['purchase history'], for: ['own', 'count', 'run'] },
    { kind: 'Financial Info', what: ['payment info'], for: ['run'] },
    { kind: 'Location', what: ['coarse location', 'precise location'], for: ['count', 'run'] },
    { kind: 'Contact Info', what: ['email address', 'name', 'physical address', 'phone number'], for: ['count', 'run'] },
    { kind: 'User Content', what: ['other user content', 'emails or text messages', 'photos or videos', 'audio data', 'customer support'], for: ['count', 'run'] },
    { kind: 'Identifiers', what: ['user ID', 'device ID'], for: ['count', 'run'] },
    { kind: 'Usage Data', what: ['product interaction'], for: ['own', 'count', 'run'] },
    { kind: 'Diagnostics', what: ['crash data', 'performance data', 'other diagnostic data'], for: ['run'] },
  ] },
  { app: 'DeepSeek', url: 'https://apps.apple.com/us/app/deepseek-ai-assistant/id6737597349', version: '2.11.1', lines: [
    { kind: 'Location', what: ['coarse location'], for: ['run'] },
    { kind: 'Contact Info', what: ['email address', 'phone number'], for: ['run'] },
    { kind: 'User Content', what: ['photos or videos', 'audio data', 'customer support', 'other user content'], for: ['run'] },
    { kind: 'Search History', what: ['search history'], for: ['run'] },
    { kind: 'Identifiers', what: ['user ID', 'device ID'], for: ['count', 'run'] },
    { kind: 'Usage Data', what: ['product interaction'], for: ['count', 'run'] },
    { kind: 'Diagnostics', what: ['crash data', 'performance data', 'other diagnostic data'], for: ['count'] },
  ] },
  { app: 'Copilot', url: 'https://apps.apple.com/us/app/microsoft-copilot/id541164041', version: '2.120', track: ['Identifiers'], lines: [
    { kind: 'Contact Info', what: ['email address', 'name', 'phone number'], for: ['run'] },
    { kind: 'Contacts', what: ['contacts'], for: ['run'] },
    { kind: 'User Content', what: ['other user content'], for: ['run'] },
    { kind: 'Identifiers', what: ['user ID', 'device ID'], for: ['count', 'run'] },
    { kind: 'Usage Data', what: ['product interaction'], for: ['ads', 'count', 'run'] },
    { kind: 'Diagnostics', what: ['crash data', 'performance data', 'other diagnostic data'], for: ['count', 'run'] },
  ] },
  { app: 'Venice', url: 'https://apps.apple.com/us/app/venice-ai/id6742061900', version: '1.17.26', lines: [
    { kind: 'Identifiers', what: ['user ID'], for: ['run'] },
  ] },
];

const list = (words: readonly string[]): string => (words.length < 3 ? words.join(' and ') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const big = (s: string): string => s[0].toUpperCase() + s.slice(1);

/** Whose label has this line, and what each of them says it is and is for. */
export function whoHas(kind: Kind): { app: string; what: string; uses: string }[] {
  return LABELS.flatMap(({ app, lines }) => lines.filter((l) => l.kind === kind).map((l) => ({ app, what: big(list(l.what)), uses: list(l.for.map((u) => USES[u])) })));
}

/** "on 3 of the 8 labels: Meta AI, Gemini and ChatGPT", and for a line that most have, who has it not. */
export function onWhose(kind: Kind): string {
  const has = whoHas(kind).map((h) => h.app), not = LABELS.map((l) => l.app).filter((app) => !has.includes(app));
  return not.length ? `on ${has.length} of the ${LABELS.length} labels${has.length > not.length ? ', all but ' + list(not) : ': ' + list(has)}` : `on all ${has.length} labels`;
}
