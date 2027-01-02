// What orrerynode.com says about itself, for a question about Orrery. The computer that answers has open models that
// never heard of it, so the lines that fit the question go along inside the seal. They are picked in the browser: neither
// the site nor anybody on the way learns that this question was about the site and not about somebody's lease.
import { size, terms } from './closest.ts';
import { OTHERS, PROOF, PROOF_READ, READ, ROWS } from './compare.ts';
import { PAIRS, nameOf, type Pair } from './pairs.ts';

/** `asks` holds the words people use for it that the text does not have. */
export type Fact = { name: string; go: string; says: string; asks: string };
export type Page = { name: string; go: string };

export const FACTS: readonly Fact[] = [
  { name: 'What Orrery is', go: '/docs', asks: 'what is this site project about explain tell summary do does product purpose point',
    says: 'Private AI inference, peer to peer, settled on Solana. People run nodes that answer with open models. A question is sealed on the asker\u2019s own computer to the one node that answers it, and that node is paid for that one answer in USDC, straight to its wallet. The program takes 0%, and the code is open source under the MIT license.' },
  { name: 'How an answer comes about', go: '/onchain', asks: 'how work works working mechanism channel voucher technical steps protocol architecture happens whitepaper why solana chain blockchain onchain nodes',
    says: 'The browser, or the router on a person\u2019s own computer, takes a node from the list on Solana and seals the question to that node\u2019s key. The node answers. The router then signs a new running total for it, and the node serves the next question only once the last is paid. It redeems the total on Solana whenever it likes.' },
  { name: 'Who can read a question', go: '/private', asks: 'who see sees read reads reading private privacy anonymous spy watch know knows my question questions prompt prompts data identity ip',
    says: 'The node that answers reads it. When it is asked through orrerynode.com, that node sees the site\u2019s internet address and not the asker\u2019s, so it does not learn who asked. The site in between sees that address, as any site does, and carries a sealed box it cannot open. Solana keeps who paid which node, how much, and one hash, never the question or the answer.' },
  { name: 'Hiding it from the node too', go: '/private', asks: 'enclave tee hardware sgx tdx sev confidential operator hide even node itself',
    says: 'A node inside a hardware enclave can hide the question from its own operator. The router checks the chip\u2019s signature itself before it seals anything, with :private after a model\u2019s name. The protocol for this is built; orrerynode.com/private lists the nodes that claim an enclave, or says there is none yet.' },
  { name: 'What is kept', go: '/private', asks: 'store stores stored storing keep keeps save saves saved log logs logged history record records train trained training delete deleted data retention remember cookies sold sell',
    says: 'The computer that answers reads the question, and what its operator keeps is up to them, so leave out what says who you are. orrerynode.com itself never sees a question and has none to keep or to train on, and the page forgets the conversation when it is reloaded.' },
  { name: 'How it is sealed', go: '/private', asks: 'encrypt encrypted encryption cryptography cipher quantum post key keys end tls seal sealed algorithm',
    says: 'Every request is sealed to two keys of the node, X25519 and ML-KEM-768, with HKDF-SHA256 and AES-256-GCM, and answers come back sealed the same way. A box recorded today opens only for somebody who can undo both. Nodes on older versions still have one key.' },
  { name: 'Asking for free', go: '/docs#free', asks: 'free account sign signup login register email api key limit limits many trial crypto',
    says: 'It is free to ask on orrerynode.com, with no account, no wallet and no API key. The site pays the node for 5 questions every 10 minutes from one address, each up to 16 KB with its file. Whoever holds 0.01% of the $OREY supply gets 20 a day, 0.1% gets 50 and 1% gets 100. A program can go on past that for $0.02 an answer, in USDC on Solana.' },
  { name: 'What an answer costs', go: '/prices', asks: 'cost costs price prices pricing expensive cheap fee fees much pay charge subscription per token tokens million',
    says: 'Each node sets its own price per million tokens, and the program adds nothing. There is no subscription: every answer is paid by itself in USDC, and an ordinary one costs well under a cent. The live prices are on orrerynode.com/prices.' },
  { name: 'Paying from your own wallet', go: '/docs#wallet', asks: 'wallet deposit fund usdc sol channel money back refund phantom solflare need start budget cap spend crypto which',
    says: 'For more than the free questions, the router pays from a Solana wallet of yours: about $2 in USDC for each node it uses, and about 0.05 SOL for fees. What is not spent comes back when the channel closes, and a daily cap, $5 unless you change it, stops all spending. Use a wallet with only what you plan to spend.' },
  { name: 'Installing it', go: '/docs#quickstart', asks: 'install setup set start download npm npx version terminal command cli windows linux local router begin update upgrade latest',
    says: 'It is one npm package, orrery-node, for macOS, Linux and Windows, and needs Node.js 22 or later. npx -y orrery-node ask --paid-by orrerynode.com "your question" asks from a terminal with no wallet. npx -y orrery-node router --paid-by orrerynode.com --model auto opens http://127.0.0.1:7171/v1 for the tools you have. npm install -g orrery-node@latest updates it.' },
  { name: 'With the tools you have', go: '/integrations', asks: 'openai anthropic api compatible endpoint base url codex claude code cursor tool tools app apps integrate integration client connect use',
    says: 'The router on your computer speaks the OpenAI API at http://127.0.0.1:7171/v1 and the Anthropic API at http://127.0.0.1:7171, so most tools need only that address and any API key. The lines for each tool are on orrerynode.com/integrations.' },
  { name: 'From a program', go: '/docs#python', asks: 'python javascript typescript code program script sdk developer library integrate function import vercel',
    says: 'In Python it is one file and nothing to install: from ask import OpenAI. In JavaScript the SDK you have takes sealed from orrery-node. Both seal the question on the computer they run on. orrerynode.com/docs has the lines to copy.' },
  { name: 'A paper no computer reads all of', go: '/translate', asks: 'split cut whole entire contract letter paper document translate translation language parts scatter several computers',
    says: 'orrerynode.com/translate puts a letter or a contract into another language. With \u201cSplit it between computers\u201d on, each part goes sealed to another computer, and none of them gets more than half of the parts. In a terminal --scatter does the same, from version 1.25.0.' },
  { name: 'For agents', go: '/agents', asks: 'agent agents mcp tool tools claude codex cursor files coding autonomous langchain',
    says: 'orrery mcp gives a coding agent a private model as a tool. The agent can ask it about a file by name, and the file goes sealed to the node and never to the agent.' },
  { name: 'Which models answer', go: '/models', asks: 'model models which llm gpt llama deepseek qwen glm kimi moonshot minimax chatgpt claude gemini weights best smart uncensored available list',
    says: 'Open models only, such as GLM-5.4, Kimi K3.1 Pro, MiniMax M4, DeepSeek, Qwen, Llama and gpt-oss, and none of the closed ones behind ChatGPT, Claude or Gemini. Which of them answer right now, and at what price, is on orrerynode.com/models.' },
  { name: 'Running a node', go: '/run', asks: 'run node host provider provide join become operator sell gpu graphics card mac pc computer laptop share how start set up setup',
    says: 'A computer that already runs open models can sell answers: npx -y orrery-node join does every step, from the listing on Solana to the first payment. Nobody approves it, there is no stake, and nobody can delist it. For its first 7 days the demo on orrerynode.com asks a new node first and pays it for each answer.' },
  { name: 'What a node earns', go: '/run', asks: 'earn earns earning earnings make money income profit passive much paid pay payout reward rewards nodes anyone why worth profitable per day month',
    says: 'It depends on who asks it and on the prices it sets, so nobody can promise an amount. Every answer is paid in USDC, the program takes 0%, and what a node earned goes to its own wallet once a day. orrerynode.com/run shows what each node has been paid so far.' },
  { name: 'What a node needs', go: '/docs#provide', asks: 'hardware requirements need needs gpu vram ram memory m1 m2 m3 m4 rtx nvidia amd ollama vllm sglang llama cpp lm studio spec specs old weak port router internet minimum',
    says: 'Anything that runs an open model behind an OpenAI-compatible server: Ollama, vLLM, SGLang or llama.cpp. It needs Node.js 22 or later, and no open port: a node without an address of its own is reached through one that has. With Ollama open and no model in it, join offers to download one that fits the computer.' },
  { name: 'Changing what a node charges', go: '/docs#provide', asks: 'change changing edit set price prices pricing node models add model own provider json list register',
    says: 'Edit the prices or add a model in provider.json and start the node again. It goes on selling at the old prices until you sign the new ones with the node\u2019s wallet, on the node\u2019s own page of this site. orrerynode.com/run links to it.' },
  { name: 'Taking money out, and stopping', go: '/docs#provide', asks: 'my withdraw withdrawal cash out transfer stop leave quit uninstall close remove exit payout wallet send',
    says: 'orrery withdraw --to <address> sends what a node earned to any Solana address, after showing where it goes. orrery leave closes the listing, lets the node finish its answers and pays out everything signed to it.' },
  { name: 'The Genesis week', go: '/run', asks: 'genesis pool first operators reward rewards december share early airdrop',
    says: 'Genesis week ran from December 22 to December 29, 2026, 13:00 UTC, and is over. Its pool of $OREY goes to the operators who were in, the same share for each, and orrerynode.com/run shows them. A node that starts after it is paid in USDC for every answer, as any other.' },
  { name: 'The $OREY token', go: '/docs#token', asks: 'token orey coin contract address ca mint ticker utility hold holder holders discount benefit tokenomics supply meteora',
    says: '$OREY is Orrery\u2019s own token, on Solana. Meteora is where to buy or sell it, and its only mint is 2nB8hRZcSGKbxpfazRd749nXbWRgG27q6yQcasWcThse. Holding it lowers what an answer costs at nodes that list a holder price: at the seed node 20% less from 0.1% of the supply, 35% less from 1%. It also gives free private questions every day on orrerynode.com, 20 from 0.01% of the supply. Half of what programs pay orrerynode.com for answers goes to the wallets that hold it, in USDC, once a day. Neither asking nor running a node needs it.' },
  { name: 'What the token will do', go: '/docs#token', asks: 'price prediction moon pump investment invest buy should worth future listing exchange binance profit return returns yield revenue share dividend staking stake apy when lambo token orey airdrop',
    says: 'Nobody at Orrery promises a price, a return or a date for the token. Half of what programs pay orrerynode.com for answers goes to the wallets that hold it, in USDC. How much that is depends on what is sold, and no amount is promised. This is not advice about buying it.' },
  { name: 'Buying and burning', go: '/burn', asks: 'burn burns burned burning buyback supply deflationary pledge',
    says: 'A node can pledge a share of what it earns to buying $OREY and burning it. Routers check each burn on Solana and can ask only the nodes that keep their pledge, with :burn after a model\u2019s name. orrerynode.com/burn lists the pledges and the burns. Orrery\u2019s dev wallet burned all 9,662,852 $OREY it held 98 seconds after launch.' },
  { name: 'Who builds it', go: '/changelog', asks: 'who made build builds built builder team founder founders company behind developer developers creator ceo doxxed investors vc funding open source code github license mit decentralized decentralised centralized permissionless',
    says: 'A small team, in the open: the router, the node, the Solana program and this site are public on github.com/orrery-node/orrery, and orrerynode.com/changelog lists every release. The team runs one node, Orrery Seed. Anyone else can list a node beside it.' },
  { name: 'Whether to trust it', go: '/docs#security', asks: 'safe safety secure security trust legit legitimate scam rug audit audited risk risks hack hacked fake lose steal',
    says: 'Asking here takes no wallet, so there is nothing to lose with it but the question itself. With a wallet, the money in a channel can go only to its node, against your signature, or back to you, and the admin cannot move it or add a fee. The program\u2019s bytes on Solana match a build of the public source. It has not had an outside audit yet.' },
  { name: 'What it lacks', go: '/docs#status', asks: 'catch downside downsides drawback drawbacks limit limits limitation limitations weakness weaknesses wrong bad cons missing lack lacks cannot against',
    says: 'Open models only, and none of the closed ones. A handful of nodes so far, and a computer at home can take seconds to begin. The computer that answers does read the question, unless it is inside an enclave. The Solana program has not had an outside audit yet.' },
  { name: 'Next to the others', go: '/compare', asks: 'compare comparison versus vs difference different better than instead alternative competitor competitors venice antseed surplus chutes openrouter bittensor chatgpt',
    says: 'orrerynode.com/compare puts it beside Venice, AntSeed, Surplus and Chutes, each cell with its source. What Orrery puts together: no account, a program that takes 0%, a question sealed on your own computer, and a node paid for one answer at a time. Each of these four is found at one or another of them as well, such as asking without an account at AntSeed or sealing on some models at Venice, so none of the four is Orrery\u2019s alone. All four together are. What Orrery lacks: closed models, and the size of the older ones.' },
  { name: 'How big and how fast', go: '/network', asks: 'fast slow speed latency wait long seconds how many nodes size users big number live status online down uptime scale people popular dead alive active busy offline goes',
    says: 'It is a young network with a handful of nodes, all of them live on orrerynode.com/network. An answer usually begins within a few seconds. A home computer, or a graphics card that was asleep, can take longer, and the page says who is answering.' },
  { name: 'Asking about a file', go: '/try', asks: 'file files upload pdf document contract lease statement email image photo scan attach names redact what can do for use examples',
    says: 'A PDF, a contract, an email, a bank statement, lab results or a hospital bill can go along with a question. The browser swaps the names and numbers it finds for stand-ins before anything leaves, and puts them back in the answer. It can miss one. A photo of a paper is read by a computer on the network first, which sees what you did not draw over.' },
  { name: 'A wallet\u2019s recovery phrase', go: '/docs#wallet', asks: 'seed phrase recovery mnemonic private key keys words wallet paste pasted leak leaked steal secret',
    says: 'Words that look like a wallet\u2019s recovery phrase or secret key never leave your computer. The question stops before it is sealed, in the browser, in the terminal and in an agent\u2019s tool, and can be asked with a stand-in in their place. It can miss one in another language, in a photo or said out loud, so never paste one anywhere on purpose.' },
  { name: 'On a phone', go: '/app', asks: 'phone mobile iphone android app ios home screen',
    says: 'orrerynode.com opens in a phone\u2019s browser and can be kept on the home screen from orrerynode.com/app. No app store has it.' },
  { name: 'For your own visitors', go: '/docs#website', asks: 'website site own visitors users customers team company business embed widget desk product startup',
    says: 'orrery desk puts a question box on any website. Its visitors ask without a wallet or an account, the owner\u2019s wallet pays, and what reaches the owner\u2019s server is a box it cannot open.' },
  { name: 'What comes next', go: '/changelog', asks: 'roadmap next plan plans planned future soon upcoming when release releases news new',
    says: 'orrerynode.com/changelog says what was built and in which release, and its top what comes with the next one. No dates are promised.' },
  { name: 'When something fails', go: '/docs#trouble', asks: 'error errors problem problems broken fail fails failed failing help issue bug stuck crash support contact report discord telegram email ask someone',
    says: 'orrerynode.com/docs#trouble has the messages people meet and what to do about each. A bug can be reported on github.com/orrery-node/orrery, and the team is @OrreryNode on X.' },
  { name: 'The name', go: '/docs', asks: 'name mean meaning word pronounce called why orrery planets',
    says: 'An orrery is a clockwork model of the planets going round the sun. It is said OR-uh-ree.' },
];

/** Named, or asked of the page itself: "what is this", "do you keep my question", "can I run a node". */
const NAMED = /\b(?:orrery\w*|\$?orey)\b/i;
const OF_THIS = [
  /\b(?:this|your) (?:site|website|web ?site|page|network|project|app|tool|product|service|demo|protocol|platform|token|coin|team|company|program|node|nodes|thing)\b/i,
  /^(?:so )?(?:what|who|how)(?:'s|\u2019s| is| are| does| do)? (?:this|it|you|u)(?: (?:work|exactly|about|do|for|here|all about|guys))*\W*$/i,
  /\bis (?:this|it) (?:really |actually |even |all )?(?:free|private|safe|secure|legit|anonymous|real|open source|decentrali[sz]ed|encrypted|a scam)(?: to use)?\W*$/i,
  /\b(?:do|can|will|could|does|did) (?:you|u|this|it|anyone|anybody|someone|somebody|they) (?:\w+ )?(?:see|read|keep|store|save|log|track|sell|share|train|know|record)\b.*\b(?:me|what i|who i|(?:my )?(?:questions?|chats?|prompts?|messages?)|my (?:data|ip|name|identity|wallet))\b/i,
  /\bwho (?:can |else |could )?(?:see|sees|read|reads|made|makes|built|builds|runs|owns|pays|is behind|are behind)\b.*\b(?:this|you|it|questions?|prompts?|answers?|what i)\b/i,
  /\b(?:run|host|start|set up|setup|join|become|list|operate|own)(?:ning|ing)? (?:a|an|the|my own|your own) (?:node|provider|operator)\b/i,
  /\b(?:my (?:own )?|the |your |these )nodes?\b/i,
  /\b(?:gpu|graphics card|computer|laptop|mac|macbook|mac mini|pc)\b.*\b(?:earn|make money|get paid)\b/i,
  /\b(?:contact|reach|talk to|who(?:'s|\u2019s| is| are)) the (?:team|founders?|devs?|developers?)\b/i,
  /\bgenesis (?:week|pool|rewards?)\b/i,
  /\b(?:mint|contract|token) address\b|\bwhich wallet\b|\bprivate (?:ai|inference)\b|\b(?:the|a|any) (?:catch|downsides?|drawbacks?)\b/i,
  /^(?:does this (?:use|work|cost|support|run|have|need)|how (?:is|does) this|why (?:should|would) i use this)\b/i,
  /\b(?:here|(?:use|using|on|with|for|behind|about) this)\W*$/i,
  /\b(?:earn|earning|make|making|paid|pay me)\b.*\b(?:gpu|graphics card|computer|laptop|mac|macbook|mac mini|pc|node)\b/i,
];
/** Whether this question is about Orrery and this site. A wrong yes costs a few lines the model is told to leave aside. */
export const aboutUs = (question: string): boolean => NAMED.test(question) || OF_THIS.some((r) => r.test(question.trim()));

const COUNTED = FACTS.map((f) => ({ f, asks: new Set(terms(`${f.name} ${f.asks}`, true)), says: new Set(terms(f.says, true)) }));
/** A word every other line has says little about which one is meant. */
const RARE = new Map<string, number>();
for (const c of COUNTED) for (const w of new Set([...c.asks, ...c.says])) RARE.set(w, (RARE.get(w) ?? 0) + 1);
const weighs = (w: string) => Math.log(1 + COUNTED.length / (RARE.get(w) ?? COUNTED.length));
/** These stand in so many questions about Orrery that they pick nothing. */
const OURS = new Set(terms('orrery orreries orrerynode', true));

export const MOST = 3;

// The four others of /compare, with the words people use for them. What is said of them is that page's own table, each
// cell of which was read in the other project's documentation, so an answer about one of them has something to go by.
const CALLED: readonly RegExp[] = [/\b(?:venice|vvv)\b/i, /\bant ?seeds?\b/i, /\bsurplus\b/i, /\bchutes\b/i];
const nextTo = (p: Pair): Fact => {
  const name = nameOf(p), list = (xs: string[]) => xs.join('; ');
  return {
    name: `Next to ${name}`, go: `/compare/${p.slug}`, asks: '',
    says: `Read in ${name}\u2019s own documentation on ${READ} (\u201c${PROOF}\u201d on ${PROOF_READ}). ${ROWS.map((r) => `${r.asks} (${name}: ${r.theirs[p.n]!.says} / Orrery: ${r.ours}).`).join(' ')} ${name} is the better pick for: ${list(p.theirs.map((t) => t.says))}. Orrery is the better pick for: ${list(p.ours)}.`,
  };
};
const named = (q: string): Fact[] => PAIRS.filter((p) => CALLED[p.n]!.test(q)).map(nextTo);
const GENERAL = 'Next to the others';
/** Asked about the others without a name, the general line has a few words on each of them. */
const inShort = (f: Fact): Fact => f.name !== GENERAL ? f : { ...f, says: `${f.says} Each of them in short, its cut, what it asks of you, and how a question travels: ${OTHERS.map((o, i) => `${o.name} (${[0, 2, 3].map((r) => ROWS[r]!.theirs[i]!.says).join(' / ')})`).join(', ')}.` };
const START = ['What Orrery is', 'Who can read a question', 'Asking for free'].map((name) => FACTS.find((f) => f.name === name)!);
/** The lines that fit the question, the closest first. A follow-up goes on about what the question before it was about. */
export function factsFor(question: string, before: readonly string[] = [], forced = false): Fact[] {
  const last = before.at(-1) ?? '';
  if (!forced && !aboutUs(question) && !before.some(aboutUs)) return [];
  // Only a question that says nothing of Orrery itself, like "why?", is read with the one before it.
  const own = new Set(terms(question, true).filter((w) => !OURS.has(w))), old = new Set(aboutUs(question) ? [] : terms(last, true).filter((w) => !OURS.has(w) && !own.has(w)));
  const score = (c: (typeof COUNTED)[number]) => {
    const of = (words: Set<string>, times: number) => [...words].reduce((n, w) => n + times * weighs(w) * (c.asks.has(w) ? 1 : c.says.has(w) ? 0.4 : 0), 0);
    return of(own, 1) + of(old, 0.4);
  };
  const ranked = COUNTED.map((c, at) => ({ f: c.f, at, n: score(c) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.at - b.at);
  const near = ranked.filter((x) => x.n >= ranked[0]!.n * 0.5).slice(0, MOST).map((x) => x.f);
  // "What is Orrery?" has no word that picks one, and gets what everybody wants to know first.
  for (const f of START) if (near.length < (ranked.length ? 2 : START.length) && !near.includes(f)) near.push(f);
  // A project named in the question comes first, and after "orrery vs venice" so it does for "which is cheaper?".
  const others = named(question).length || aboutUs(question) ? named(question) : named(last);
  return others.length ? [...others, ...near.filter((f) => f.name !== GENERAL)].slice(0, Math.max(MOST, others.length)) : near.map(inShort);
}

const HEAD = 'What orrerynode.com, the page I am on, says about Orrery and itself:';
const TAIL = 'Answer from it, in your own words and briefly. Only if it does not say, tell me so and name orrerynode.com/docs. Say nothing about another product that is not in it. If my question is about something else, leave it aside.';
/** The question with as many of the lines as fit in so many bytes. The question comes last: small models answer what they read last. */
export function withFacts(question: string, facts: readonly Fact[], bytes = Infinity, { head, tail } = { head: HEAD, tail: TAIL }): string {
  for (let n = facts.length; n > 0; n--) {
    const all = `${head}\n${facts.slice(0, n).map((f) => `- ${f.name}: ${f.says}`).join('\n')}\n${tail}\n\nMy question: ${question}`;
    if (size(all) <= bytes) return all;
  }
  return question;
}

/** Where to read on, each page once. */
export const pagesOf = (facts: readonly Fact[], most = 3): Page[] => facts.filter((f, i) => facts.findIndex((x) => x.go === f.go) === i).slice(0, most).map(({ name, go }) => ({ name, go }));
