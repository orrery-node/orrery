// Where this goes: what runs today, what the next release brings, and what is built after that. An item that waits for a
// release names it, and moves up to what runs by itself on the day that release is out. No dates: a day on this page would
// be a guess, and the line above it already says how fast it goes.
import { RELEASES, type Release } from '../data/changelog.ts';
import { TICKER } from '../brand.ts';

export type Stop = {
  name: string;
  is: string;
  /** Where to see it for real. */
  at?: { href: string; say: string };
  /** The release it comes with, when it is not out yet. */
  since?: string;
};

const TODAY: Stop[] = [
  { name: 'An answer you can send', is: 'One link has the question, the answer and the signature of the computer that gave it. Your friend sees that not a word was changed, and this site never sees a word of it.', at: { href: '/answer', say: 'Open one' } },
  { name: 'A present in one link', is: 'Take 5, 10 or 15 answers off your key and send them to a friend. They open the link and ask, with no account and no wallet.', at: { href: '/gift', say: 'Make one' } },
  { name: 'The big open models', is: 'GLM-5.4, Kimi K3.1 Pro, MiniMax M4, DeepSeek, Qwen and Llama. No account, no card.', at: { href: '/models', say: 'See them all' } },
  { name: 'A photo of the paper', is: 'Take a picture of the hospital bill and draw over your name. It leaves sealed, like everything else, and its words come back.', at: { href: '/hospital-bill', say: 'Try it on a bill' } },
  { name: 'A memory that is yours', is: 'Tell it once that you rent in Texas. The note stays in your browser, goes along sealed with the questions it fits, and moves to your phone by a link.', at: { href: '/try', say: 'Write the first line' } },
  { name: 'A history only you can open', is: 'Your talks stay in your browser, locked with your fingerprint. Find a word in any of them, or put one question to all of them. We have no copy to hand to anybody.', at: { href: '/try', say: 'Ask something and keep it' } },
  { name: 'Your voice, which stays with you', is: 'Say the question out loud. Your browser writes it down on your own computer, and only the words leave, sealed. Where it can\u2019t, the microphone stays off.', at: { href: '/try', say: 'Say something' } },
  { name: 'The same talks on your other device', is: 'Point your phone at the screen and go on there, with one talk or with every talk you keep. For a moment a locked box sits with us, and the key to it never does.', at: { href: '/try', say: 'Ask something and take it along' } },
  { name: 'Two locks on every question', is: 'X25519 and ML-KEM-768. Break one of them in ten years, and a box recorded today still stays shut.', at: { href: '/private', say: 'How the seal works' } },
  { name: 'Private AI on any website', is: 'One line of HTML puts a question box on it. The website can’t read what you ask there, and neither can we.', at: { href: '/embed', say: 'Copy the line' } },
  { name: 'Programs that pay for themselves', is: 'One wallet signature, $0.02 in USDC, one answer. What takes the payment can’t read the question.', at: { href: '/docs#paid', say: 'Three lines of code' } },
  { name: `Something for holding ${TICKER}`, is: 'Free questions every day, with a pass that says a holder is asking and not which one. And half of what is paid here goes to holders, in USDC.', at: { href: '/try#holders', say: 'Ask as a holder' } },
  { name: 'Anybody’s computer', is: 'One command puts a Mac or a GPU box on Solana and gets it paid. The program that moves the money takes nothing.', at: { href: '/run', say: 'Put yours on' } },
];

const RELEASE: Stop[] = [
  { name: 'The same memory for your agents', is: 'Your notes in one file on your own disk. When an agent of yours asks, the lines that fit go into the sealed question, and the agent is told how many and not which.', at: { href: '/docs#notes', say: 'How it is kept' }, since: '1.23.0' },
  { name: 'An API key its seller never sees', is: 'Pay once for 50, 250 or 1,000 answers. Your browser makes the key, and we sign numbers we can’t read.', at: { href: '/key', say: 'How it stays yours' }, since: '1.23.0' },
  { name: 'Private AI inside other people’s apps', is: 'Its owner imports one file and pays no AI bill. You say how many answers the app may use, and it never sees your key.', at: { href: '/apps', say: 'See what it asks' }, since: '1.23.0' },
  { name: 'Answers that carry a signature', is: 'The computer that wrote the words signs them. Change one, and anybody can tell.', at: { href: '/signed', say: 'Check one' }, since: '1.23.0' },
  { name: 'A flight recorder for agents', is: 'Every answer your agent got and every command it was told to run, in one file on your own disk, signed line by line.', at: { href: '/signed', say: 'Open a record' }, since: '1.23.0' },
  { name: 'Whole contracts, translated', is: 'The names come out on your computer before anything leaves, and every number is looked up in the original.', at: { href: '/translate', say: 'Try it on a letter' }, since: '1.23.0' },
  { name: 'Your voice, from any phone', is: 'Where a browser can’t write down what you say by itself, one computer of the network does it, ours or somebody else’s, once you say yes to that one. The sound leaves in a sealed box, and the words come back for you to read.', at: { href: '/docs#aloud', say: 'Who hears it' }, since: '1.24.0' },
  { name: 'A picture nobody watched you ask for', is: 'Write what it should show. The words are sealed in your browser, a computer of the network draws it, and it comes back sealed. This site never learns what it is.', at: { href: '/draw', say: 'Draw something' }, since: '1.25.0' },
  { name: 'A graphics card that earns', is: 'You draw at home with ComfyUI or Stable Diffusion WebUI. One command puts that computer on Solana: somebody\u2019s words arrive sealed, your card draws, and USDC comes for each picture.', at: { href: '/docs#pictures', say: 'What it takes' }, since: '1.25.0' },
];

const AFTER: Stop[] = [
  { name: 'Computers nobody can look into', is: 'Their owner included. Put :private behind a model’s name, and your own machine checks a report signed by the chip before a word leaves. The checks are in the code. The first seat on mainnet is open.', at: { href: '/private', say: 'What gets checked' } },
  { name: `2.0.0, for whoever holds ${TICKER}`, is: `What the network earns, shared with its holders, and ${TICKER} in more hands. The first piece runs already: half of what is paid at our own desk is set aside for holders, in USDC.`, at: { href: '/docs#to-holders', say: 'How the half is split' } },
];

const LOCKS: Stop[] = [
  { name: 'The upgrade key, behind several people and a wait', is: 'No single key can change the program on Solana. An upgrade sits on chain in plain sight before it does anything.' },
  { name: 'An independent audit', is: 'Of the program that holds the money. The code is public today, and the program on chain can be rebuilt from it.', at: { href: '/onchain', say: 'What Solana keeps' } },
];

export type Leg = { id: 'today' | 'release' | 'after' | 'locks'; lead: string; title: string; stops: Stop[] };

/** The road as it stands with these releases out. A leg with nothing left on it is gone. */
export function legs(out: string[] = RELEASES.map((r) => r.version)): Leg[] {
  const is = (s: Stop) => !s.since || out.includes(s.since);
  return ([
    { id: 'today', lead: 'Running now.', title: 'Try any of it.', stops: [...RELEASE.filter(is).map(({ since: _, ...s }) => s), ...TODAY] },
    { id: 'release', lead: 'In the next release.', title: 'Built, and in its last tests.', stops: RELEASE.filter((s) => !is(s)) },
    { id: 'after', lead: 'What we build after that.', title: 'In this order.', stops: AFTER },
    { id: 'locks', lead: 'And locks on ourselves.', title: '“You don’t have to trust us” includes our own keys.', stops: LOCKS },
  ] satisfies Leg[]).filter((l) => l.stops.length);
}

const DAY = 86_400_000;
export type Mark = { version: string; day: number; n: number };
/** Every release as a point: how many days in, and the how manyeth it was. Oldest first. */
export function climb(releases: Pick<Release, 'version' | 'at'>[] = RELEASES): Mark[] {
  const all = [...releases].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)), first = Date.parse(all[0].at);
  return all.map((r, i) => ({ version: r.version, day: (Date.parse(r.at) - first) / DAY, n: i + 1 }));
}
