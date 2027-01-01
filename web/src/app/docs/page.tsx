import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import { LONGEST } from '@/lib/passon';
import { ASKS, BOXES_USD, DAY_USD, LARGEST_USD, PAID_USD, PICTURES_EACH, PICTURES_USD, PROGRAMS_USD, SPOKEN_USD } from '@/lib/free';
import { MOST_TURNS } from '@/lib/answerlink';
import { MOST_SECONDS } from '@/lib/hear';
import { ONE_TAG } from '@/lib/onpage';
import { FOR_CLAUDE, FOR_JSON } from '@/lib/agents';
import { IN_CURSOR, IN_VSCODE } from '@/lib/install';
import { AGENT_PY, ASK_LINE, DESK_HTML, FREE_ROUTER, PY_SWAP } from '@/lib/askline';
import Elsewhere from '@/components/Elsewhere';
import AskDocs from '@/components/AskDocs';
import DocsToc from '@/components/DocsToc';
import P2PDiagram from '@/components/P2PDiagram';
import { CopyButton } from '@/components/parts';
import { CA, NAME, PROGRAM_ID, REPO_URL, ROUTER_URL, TICKER } from '@/brand';
import { PRIVATE_HEADERS } from '@/lib/docs-private-headers';
import { ENCLAVE_FLAGS } from '@/lib/docs-enclave-flags';
import { TEE_ROWS } from '@/lib/docs-tee-config';
import { PAYMENT_ROWS } from '@/lib/docs-payment-config';
import { checkLines, REBUILT } from '@/lib/rebuilt';
import './docs.css';

export const metadata: Metadata = {
  title: `Docs: an OpenAI-compatible private AI router — ${NAME}`,
  description: `Install the ${NAME} router from npm, point any OpenAI-compatible tool at it, and pay providers directly on Solana. Or run a provider node and set your own prices.`,
};

const PKG = 'orrery-node';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const INSTALL = `node --version          # v22 or newer
npm install -g ${PKG}
orrery help`;

const NPX = `npx -y ${PKG} wallet new   # once
npx -y ${PKG} router`;

const WALLET = `orrery wallet new   # a Solana keypair at ~/.orrery/wallet.json, readable only by you
                    # it prints the address: send USDC and a little SOL there`;

const RUN = `orrery router \\
  --rpc https://your-rpc.example.com \\
  --daily-cap 5`;

const CODEX = `# writes ~/.codex/orrery.config.toml and leaves your config.toml alone
npx -y orrery-node connect codex --write
codex --profile orrery`;

const CLAUDE = `orrery router --alias 'claude-*=gpt-oss-120b'

ANTHROPIC_BASE_URL=http://127.0.0.1:7171 ANTHROPIC_API_KEY=orrery claude`;

const MCP = `claude mcp add orrery -- npx -y orrery-node mcp`;

const MORE = `# a backup model: the next one answers when nothing of the first can
curl localhost:7171/v1/chat/completions -d '{"model": "deepseek-v3|qwen3-32b", "messages": [...]}'

orrery spend --since 24h --by model     # what your router paid, from its own log
orrery bench gpt-oss-120b --n 3         # every provider of a model, through your router (paid)
orrery bench gpt-oss-120b --private     # each enclave node asked sealed and plain: what sealing adds
orrery sealed --verify                  # every hardware report your sealed answers rest on, checked again`;

const DESK = `orrery desk --origin https://example.com`;
const TEAM_OWNER = `orrery desk --members ana,bo --longest-question 64
orrery desk invite ana bo --at https://desk.example.com`;
const TEAM = `npx -y orrery-node router --paid-by desk.example.com --invite ana.8XcjRrKQ1FzjTJ8NA4J1tn`;
const HOLDERS = `orrery desk --holders <token address> --origin https://example.com`;
const HOLDERS_HTML = `<script type="module" src="https://desk.example.com/ask.js"></script>
<orrery-ask holders></orrery-ask>`;
const HOLDER_SDK = `const client = new OpenAI({
  apiKey: 'none',
  fetch: sealedFetch('desk.example.com', { model: 'auto', holder: './wallet.json' }),
});`;
const HOLDER = `orrery ask --paid-by desk.example.com --holder wallet.json "What is a payment channel?"`;
const PAID = `orrery ask --paid-by orrerynode.com --pay wallet.json "What is a payment channel?"
orrery router --paid-by orrerynode.com --pay wallet.json --per-day 1     # every AI tool on this computer`;
const KEY = `orrery key buy 50 --at orrerynode.com --pay wallet.json
orrery router --key <key>     # every AI tool on this computer, with no wallet on it`;
const CHARGE = `orrery desk --charge 0.01`;
const CHARGED = `orrery ask --paid-by desk.example.com --pay wallet.json "What is a payment channel?"
orrery router --paid-by desk.example.com --pay wallet.json --per-day 1     # every AI tool on this computer`;
const DESK_HOST = `# with ORRERY_WALLET_KEY among the host's secrets
npx -y orrery-node desk --host 0.0.0.0 --behind-proxy --origin https://example.com`;
const DESK_JS = `const { ask } = await import('https://desk.example.com/ask.js');

const first = await ask('What is a payment channel?', {
  on: (e) => { if (e.t === 'text') show(e.d); },
});
// A follow-up goes to the computer that heard the rest.
const next = await ask('Can I get the deposit back?', {
  conversation: first.conversation,
});`;

const DESK_SDK = `import OpenAI from 'openai';
import { sealedFetch } from 'orrery-node';

const client = new OpenAI({
  apiKey: 'none',
  fetch: sealedFetch('orrerynode.com', { model: 'auto' }),
});`;

const DESK_PY = `curl -sO https://orrerynode.com/ask.py
python3 ask.py "What does it cost me to leave early?" lease.txt`;
const DESK_PY_CODE = `from ask import ask

first = ask("What is a payment channel?", on_text=lambda s: print(s, end="", flush=True))
print(first.node, first.on_chain, first.cost)
# A follow-up goes to the computer that heard the rest.
then = ask("Can I get the deposit back?", conversation=first.conversation)
# The talk as a file, with the signature of the computer under each answer.
then.conversation.save("deposit.txt")`;

const APPS = `import { connect } from 'https://orrerynode.com/app.js';

button.onclick = async () => {
  const ai = await connect({ answers: 20 });
  const { answer } = await ai.ask('What does this clause mean?');
};`;
const EMBED = `curl localhost:7171/v1/embeddings -d '{"model": "bge-m3", "input": ["first text", "second text"]}'`;

const LIMITS = `orrery router --wallet agent.json --max-price 0.50/1.50 --daily-cap 5
orrery doctor --wallet agent.json`;

const ANTH_PY = `from anthropic import Anthropic

client = Anthropic(base_url="http://127.0.0.1:7171", api_key="unused")
msg = client.messages.create(
    model="llama-3.3-70b",
    max_tokens=300,
    messages=[{"role": "user", "content": "Explain a payment channel in two sentences."}],
)
print(msg.content[0].text)`;

const RUN_OUT = `Orrery router on http://127.0.0.1:7171/v1  ·  3 providers  ·  route auto  ·  wallet 7xKXtg…
session key 9WzDXw…AWWM signs vouchers; console at http://127.0.0.1:7171/`;

const PY = `from openai import OpenAI

client = OpenAI(base_url="${ROUTER_URL}", api_key="unused")
reply = client.chat.completions.create(
    model="llama-3.3-70b:cheap",
    messages=[{"role": "user", "content": "Hello from the network"}],
)
print(reply.choices[0].message.content)`;

const BATCH_IN = `{"custom_id": "review-1", "method": "POST", "url": "/v1/chat/completions", "body": {"model": "llama-3.3-70b", "messages": [{"role": "user", "content": "Good or bad? The zip broke in a week."}]}}
{"custom_id": "review-2", "method": "POST", "url": "/v1/chat/completions", "body": {"model": "llama-3.3-70b", "messages": [{"role": "user", "content": "Good or bad? Warm, and it packs small."}]}}`;
const LOOKED_UP = `reply = client.chat.completions.create(
    model="llama-3.3-70b",
    messages=[
        {"role": "system", "content": lease},
        {"role": "user", "content": "What do I pay a month?"},
    ],
    extra_headers={"x-orrery-check": "1"},
)
for thing in reply.orrery["check"]["second_look"]:
    print(thing["said"], thing["says"])

# $2,410 isn\u2019t in what you sent. $2,140 is`;

const IN_APP = `import { startRouter } from 'orrery-node';
import OpenAI from 'openai';

// The user's wallet pays for every answer; the app holds no key.
const r = await startRouter({ wallet: userKeypair, home: appDataDir + '/orrery', rpc: SOLANA_RPC });
const client = new OpenAI({ baseURL: r.url, apiKey: 'none' });
const answer = await client.chat.completions.create({ model: 'llama-3.3-70b', messages: [{ role: 'user', content: 'Hello' }] });

// What the user gets for holding $OREY, to show them: { holder, share, bestOff, at, line }.
// startRouter({ ..., holderOnly: true }) keeps every answer at the user's holder price.
const perks = await r.holder();
await r.close();`;
const JS = `import OpenAI from 'openai';

const client = new OpenAI({ baseURL: '${ROUTER_URL}', apiKey: 'unused' });
const stream = await client.chat.completions.create({
  model: 'deepseek-v3:fast',
  stream: true,
  messages: [{ role: 'user', content: 'Explain payment channels in two lines' }],
});
for await (const chunk of stream) process.stdout.write(chunk.choices[0]?.delta?.content ?? '');`;

const CURL = `curl ${ROUTER_URL}/chat/completions \\
  -H 'content-type: application/json' \\
  -d '{"model":"gpt-oss-120b:cheap","messages":[{"role":"user","content":"hi"}]}' -i`;

const CURL_HEAD = `x-orrery-provider: 5Tq7…   (the provider's on-chain listing)
x-orrery-route: price
x-orrery-cost: 0.000009     (USDC, signed into your channel)`;

const MODELS = `$ orrery models
llama-3.3-70b                              2 providers  from $0.12/M in · $0.30/M out
deepseek-v3                                1 providers  from $0.27/M in · $1.10/M out
gpt-oss-120b                               1 providers  from $0.030/M in · $0.11/M out`;

const CHANNELS = `$ orrery channels
5HURjz…  provider CakCxW…  deposit $2.00  redeemed $0.000136  open  you signed $0.000136  unspent $1.999864
Unspent: $1.999864 across 1 channel. Closing one gives its unspent deposit and its account rent back to the wallet that opened it: orrery close <channel>

$ orrery close 5HURjz…
closing 5HURjz…; the provider has 3600s to redeem, then run: orrery close 5HURjz… --wallet … --finish

$ orrery close 5HURjz… --finish
closed 5HURjz…; $1.999864 and the account rent are back in your wallet`;

const BILL = `$ orrery bill
Attic Mac  channel 5HURjz…
  on Solana     0f3d 0d2b … 56df   $0.043778 cashed
  your bill     0f3d 0d2b … 56df   212 answers, $0.043778
  the same      no line was added and none left out
  since then    2 answers signed for and not cashed yet, $0.000627

$ orrery bill --out bill.json      # the same lines, for whoever has to check them
$ orrery bill --check bill.json    # on their computer: no wallet, no router`;

const PROVIDER_JSON = `{
  "name": "My GPU",
  "region": "eu-west",
  "listen": 7272,
  "publicUrl": "https://gpu.example.org",
  "rpcUrl": "https://your-rpc.example.com",
  "settleMint": "${USDC}",
  "wallet": "~/.orrery/wallet.json",
  "upstream": { "baseUrl": "http://127.0.0.1:8000/v1" },
  "models": [
    { "id": "llama-3.3-70b", "upstreamModel": "meta-llama/Llama-3.3-70B-Instruct",
      "context": 131072, "maxOutput": 8192,
      "price": { "input": 120000, "output": 300000 } }
  ],
  "redeem": { "everySecs": 300, "minUnits": 50000 }
}`;

const UPSTREAMS = `vLLM        "baseUrl": "http://127.0.0.1:8000/v1"
SGLang      "baseUrl": "http://127.0.0.1:30000/v1"
Ollama      "baseUrl": "http://127.0.0.1:11434/v1"
llama.cpp   "baseUrl": "http://127.0.0.1:8080/v1"
OpenRouter  "baseUrl": "https://openrouter.ai/api/v1", "apiKeyEnv": "OPENROUTER_API_KEY",
            "body": { "provider": { "zdr": true } }     only servers listed as storing neither the question nor the answer`;

const PROVIDE = `orrery wallet new                                      # the wallet you are paid to, if you have none
orrery provider register --config provider.json --fund-key   # list the node and fund its key, one transaction
orrery provider show     --config provider.json      # what the chain now says, including your node key
orrery provider start    --config provider.json`;

const BOOKS = `orrery provider status   --config provider.json           # next payout, last one, wallet
orrery provider payouts  --config provider.json           # each payout, checked on chain
orrery provider vouchers --config provider.json           # what you can redeem, checked the way redeem checks it
orrery provider earnings --config provider.json --by day  # day by day; --by kind for chat, images, speech…`;

const SYSTEMD = `[Unit]
Description=Orrery provider node
After=network-online.target

[Service]
ExecStart=/usr/bin/env orrery provider start --config /etc/orrery/provider.json
Environment=OPENROUTER_API_KEY=...
Restart=always
User=orrery

[Install]
WantedBy=multi-user.target`;

const TOC = [
  ['quickstart', 'Quickstart'],
  ['install', 'Install'],
  ['wallet', 'Fund a wallet'],
  ['router', 'Run the router'],
  ['tools', 'Connect your tools'],
  ['agents', 'Coding agents'],
  ['website', 'On your own website'],
  ['routes', 'Models and routes'],
  ['pay', 'How you pay'],
  ['channels', 'Your channels'],
  ['provide', 'Run a provider'],
  ['provider-config', 'provider.json'],
  ['private', 'The private route'],
  ['token', `$${TICKER}`],
  ['holders', 'Holder pricing'],
  ['program', 'The program'],
  ['security', 'What can go wrong'],
  ['trouble', 'Troubleshooting'],
  ['status', 'Status'],
] as const;

function Code({ children, lang, copy }: { children: string; lang: string; copy?: boolean }) {
  return (
    <div className="d-code">
      <div className="d-code__bar">
        <span className="cap">{lang}</span>
        {copy && <CopyButton text={children} />}
      </div>
      <pre>{children}</pre>
    </div>
  );
}

function H2({ id, n, children }: { id: string; n: number; children: ReactNode }) {
  return (
    <h2 id={id}>
      <span className="d-n num">{String(n).padStart(2, '0')}</span>
      {children}
    </h2>
  );
}

const n = (id: string) => TOC.findIndex(([x]) => x === id) + 1;

const PARTS = [
  { k: 'Router', at: 'install', v: 'Runs on your computer at 127.0.0.1:7171. Picks a provider for every request and signs what you owe.' },
  { k: 'Provider node', at: 'provide', v: 'Runs in front of any OpenAI-compatible server. Checks each signature, answers, cashes the totals.' },
  { k: 'Program', at: 'program', v: 'Holds the channels on Solana. No fee field, no third account, nobody can delist a provider.' },
] as const;

export default function Docs() {
  return (
    <div className="docs">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="docs" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Docs</span>
        <nav className="d-nav__links" aria-label="Docs sections">
          <a href="#install">Router</a>
          <a href="#provide">Providers</a>
          <a href="#program">Program</a>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
        <a href="#install" className="pill d-nav__cta">Install</a>
      </header>
      <div className="d-grid">
        <DocsToc items={TOC} />
        <article className="d-body">
          <span className="cap">Docs · Overview</span>
          <h1>
            <span className="lead">{NAME} docs.</span> Run a router, or run a node.
          </h1>
          <p className="d-lead">
            {NAME} is a peer-to-peer AI inference network. A router on your computer sends each request straight to a provider&apos;s machine and pays it through a Solana payment channel. Nothing sits in between, and the program takes no fee.
          </p>
          <AskDocs />
          <P2PDiagram />
          <div className="d-parts">
            {PARTS.map((p) => (
              <a key={p.k} href={`#${p.at}`} className="d-part">
                <span className="cap">{p.k}</span>
                <span className="d-part__v">{p.v}</span>
              </a>
            ))}
          </div>

          <H2 id="quickstart" n={n('quickstart')}>Quickstart</H2>
          <p>Ask something first. This line needs Node.js 22 or newer, and no wallet, no account and no API key:</p>
          <Code lang="bash" copy>{ASK_LINE}</Code>
          <p>Your computer reads the node&apos;s listing on Solana, seals the question to the key in it and hands the box to this site, which can&apos;t open it and pays the node for the answer. The answer alone goes to standard output, so it works in a pipe. Without a question it is a conversation, and <code>/another</code> there asks your question of a second computer.</p>
          <p><code>--keep-names</code> keeps the names, emails, phone numbers, addresses and account numbers in your question and in the file you pipe in on your computer. The node reads <code>Person A</code>, and the answer you see has the real ones back. It can miss a name: <code>--look</code> prints the words as they would go, and sends nothing.</p>
          <p id="wallet">What opens a wallet goes to nobody. On this site now, and in the terminal from 1.25.0, words that look like a recovery phrase, or a secret key of Solana or Bitcoin, are found on your computer before anything is sealed: in the question, in a file and in what was said before, on <Link href="/try">the page</Link>, in <code>orrery ask</code>, in a file for <code>orrery batch</code> and in what an agent asks with <code>orrery mcp</code>. Nothing is sent, and you read why. <b>Ask without it</b> on the page, or <code>--keep-names</code> in the terminal, asks with a stand-in in its place. A phrase is told by the list of 2,048 English words that wallets share and by the check built into its last word, and one with a slip in it when the text calls it a phrase. It can miss one: in another language, in a photo, or said out loud. An app of your own that uses <code>ask.js</code>, <code>ask.py</code> or your router isn&apos;t checked, unless the router runs with <code>--seal-secrets</code>.</p>
          <p id="page">A question can be about a page on the web: <code>orrery ask &quot;What do they do with my photos?&quot; https://example.com/terms</code>. Your computer opens the page, leaves out its menus and what it hides, and seals its words in with the question. The model never gets the address, which can have your name or a key in it, and the site gets a visit and nothing of what you asked. A page that needs you to sign in, or that stays empty until a browser has run it, can&apos;t be read like this: copy its words and pipe them in.</p>
          <p><code>--talk boss.txt</code> keeps the talk in a file on your computer, and the same command goes on with it another day: the question goes back to the computer that heard the rest, with what was said sealed in. When that computer is off nobody is asked, until <code>--another</code> lets another one read the talk. The file is plain text with everything in it, the real names too, and <Link href="/try">the page</Link> saves and opens the same one.</p>
          <p id="notes">What an AI should know about you can be written down once, on <Link href="/try">the page</Link>, under <b>What it should know about you</b>. The lines are kept in your browser and nowhere else. A question takes along up to four that have to do with it, found by their words on your computer, and the ones you marked <b>Every time</b>, as far as there is room. You see them under the question before it goes, and one press leaves a line out. One of the page&apos;s own questions, or one from the address bar, waits in the field for your press when a line goes with it. They leave inside the seal, so this site can&apos;t read them. The computer that answers does read them, without being told who you are, and the same line in two questions can show it that one person asked both. A question about a file goes without them, and a follow-up adds none. The terminal keeps the same kind of lines in one file on your computer: <code>orrery notes add &quot;I rent an apartment in Texas&quot;</code>. <code>orrery ask</code> takes along the ones that fit and prints which, <code>orrery notes for &quot;&lt;question&gt;&quot;</code> shows them without sending anything, and a program that reads the answer of <code>ask</code> gets none along unless it says <code>--notes</code>.</p>
          <p id="kept">The page keeps nothing of a talk once you close it, unless you press <b>Keep my talks, locked</b> under an answer. That makes a passkey for this site, which your fingerprint, your face or your computer&apos;s PIN opens, and from then on every answered talk is put away in this browser, locked. The button is there where your browser says it can make such a passkey. The passkey makes one secret for this (WebAuthn&apos;s <code>prf</code>), your browser makes an X25519 key from it and keeps the open half. That half can lock a talk without asking you, and opening one takes the passkey again. A talk is two boxes (AES-256-GCM): a line for the list, always 1 KB, and the words, filled up to 4, 16, 64 or 256 KB, or to 1 or 4 MB. Whoever uses this browser without your passkey can see that talks are kept, how many and roughly how large, and can remove them, and can&apos;t read them. <b>Your talks</b> opens the list, finds a word in any of them on your computer, and goes on with one where it stopped. <b>Ask about all of them</b> puts the questions and answers of the talks you kept together in your browser, as many as fit into 900,000 letters, without the files they were about. What goes along with your question is the parts closest to it, 13 KB at most, with stand-ins for the names and numbers your browser found and the ones you kept back in those talks, and the computer that answers reads those parts. A talk about all of them isn&apos;t kept. <b>Not this one</b> leaves a talk out before you ask, and <b>Don&apos;t keep it</b> after. It holds for the question box on the first page, on <Link href="/try">/try</Link>, in the app and on a model&apos;s page, and for the ones about a contract, an email, a bank statement, a blood test and a hospital bill. Of the four answers on <Link href="/models">/models</Link>, the one you go on with is kept. What you ask these docs, about a folder, for a translation or in a box on another website never is. orrerynode.com gets no talk and no key, and a box only for the minutes it takes to <a href="#all-of-them">carry them to another device</a>. Opening a talk with signed answers in it asks this site for the keys of the computers that signed them, as opening a saved file does. The passkey is the only way in, so if it is deleted the talks are gone, and they are in this browser alone until you take them to another one. A browser can clear what it keeps for a site, and Safari does it after seven days without a visit, unless you opened the page from your Home Screen. Save a talk you can&apos;t lose as a file. While a talk is open on the page, a browser extension that may read pages can read it, as it can any page.</p>
          <p id="aloud">A question can be said out loud on <Link href="/try">the page</Link>. The microphone is there in a browser that has a way to write speech down on the device itself, and it is told to use that way and no other. Chrome on a Mac does it, and fetches your language from Google the first time. It listens for the first of your browser&apos;s languages that works, or for English, and tells you which. What was heard stands under the field for you to read, and nothing is asked until you press <b>Ask</b>. The microphone goes off after eight seconds without a word, when you type, and when you turn to another tab. That the sound stays on your device is your browser&apos;s doing, so it is as good as your browser. Under an answer, <b>Read it out loud</b> uses a voice your browser lists as the device&apos;s own. It isn&apos;t there when the only voices for that language come from somewhere else, nor on Android, where a browser calls a voice its own that may be fetched.</p>
          <p>In any other browser, most phones among them, a computer of the network can listen while one is up that has a model for it: ours, or one somebody else runs. The page says which, and records nothing before you have said yes to that one. What you say, up to {MOST_SECONDS} seconds at a time, goes to that one and to no other of the network. If it can&apos;t listen after all, the page says so, and asks you again before another one does. It leaves in a sealed box that is as large for one word as for all of them. This site carries the box and can&apos;t open it. The computer it goes to does, so it hears your voice, and so does the host that runs the model for ours, one that is listed as storing nothing. The words come back and wait under the field for you to read, a name or a number can be misheard, and the question goes out with a press of its own, like one you typed. The recording isn&apos;t kept in your browser. It was tried in English, Spanish, German, Korean and Japanese. Having something written down is not one of the {ASKS.questions} questions, and one address can do it {ASKS.said} times in {ASKS.minutes} minutes.</p>
          <p id="draw">A picture can be drawn on <Link href="/draw">orrerynode.com/draw</Link> while a computer of the network that draws is up. What it should show is sealed in your browser, in a box as long as that of any typed question, and the site hands the box to the computer that draws and pays for it. The picture comes back sealed and opens in your browser, which keeps it until you close the tab. The site sees that somebody at your internet address had one drawn. The computer that draws reads the words and hears from the site. Each address has {PICTURES_EACH} a day, out of {PICTURES_USD} a day for everybody. Your own router draws as many as you pay for: send <code>model</code> and <code>prompt</code> to <code>/v1/images/generations</code>, as you would to OpenAI, and from 1.25.0 also <code>aspect_ratio</code>, <code>output_format</code> and <code>output_compression</code>, which a node passes on to its model server.</p>
          <p id="another-device">On <Link href="/try">the page</Link>, <b>Continue on another device</b> takes a talk along without a file. Your browser locks it with a key made on the spot, fills it up to one of three sizes and leaves the box with orrerynode.com. The key goes into a link, after the <code>#</code> that a browser doesn&apos;t send, and the link is drawn as a code to point a phone at. The other device fetches the box and opens it. The link works once and for ten minutes, the box is held in memory only, and the site sees the internet address of both devices. A terminal does the same: <code>orrery ask --paid-by orrerynode.com --talk boss.txt --phone</code> draws the code, and <code>--talk &apos;&lt;the link&gt;&apos;</code> brings a talk from the browser into a file.</p>
          <p id="all-of-them">The talks you <a href="#kept">keep locked</a> go the same way, all at once. Open <b>Your talks</b> and press <b>Take them to another device</b>. Your browser opens each with the key in memory, puts them in one box, the newest first and as many as fit into 1 MB pressed together, and says how many went. No key of yours goes along: the other device asks you first, makes a passkey of its own or uses the one it has, and locks each talk again with that. The device they come from keeps all of them. On the other one a talk both have stays once, as the one that went on, also when you took it there by itself before, and where it went on differently on each, both are kept. It isn&apos;t a sync that runs by itself: what you ask tomorrow goes over with the next link, and a talk you removed on one device comes back if you bring it from the other. A page on an iPhone&apos;s Home Screen keeps its talks apart from Safari&apos;s, so paste the link into the question field there.</p>
          <p>The computer that answers signs its words, with the key in its listing on Solana, and the file keeps the signature. <code>orrery verify boss.txt</code> says of each answer who signed it and when, whether a word was changed since, and whether the question above it is all that was asked: an instruction that went first, or a question somebody cut out of the file, doesn&apos;t stay hidden. In a browser, <Link href="/signed">orrerynode.com/signed</Link> does the same, and whoever gets the file from you needs no account for it and nobody&apos;s word. A signature says which computer gave an answer, and not that the answer is right.</p>
          <p id="answer-link">A file is more than most people want to open. On <Link href="/try">the page</Link>, <b>Send it as a link</b> under a signed answer puts the question, the answer and the signature into a link of about a thousand characters. After a follow-up the whole talk goes in, up to {MOST_TURNS} answers, and the button says how many. They stand after the <code>#</code>, which a browser doesn&apos;t send, so orrerynode.com has no copy and can&apos;t take one back. Whoever opens it sees who signed the answer and that not a word was changed, whether something went with the question that isn&apos;t in the link, and whether an answer was given without what stands above it. They see nothing at all when the words are not the ones a listed computer signed, or when there are characters in them that don&apos;t show. Any app you send it with can read it. An answer about your file, or one a note about you went along with, gets no link. <code>orrery verify &apos;&lt;the link&gt;&apos;</code> checks one in a terminal, against the listing your own RPC gives, and prints the words only where the signature holds. <code>orrery ask --link</code> makes one there, on your computer, with <code>--keep-names</code> one that has the stand-ins and not the names, and <code>orrery ask --talk &apos;&lt;the link&gt;&apos;</code> goes on from one you got. An agent gets one with <code>link: true</code> on the <code>ask</code> tool.</p>
          <p>A contract you pipe in gets read here first. Up to ten lines of it are printed with their clause numbers: what renews by itself, money to give back, what the other side decides alone. No AI is in that, and it can miss one. <code>orrery ask --look &lt; lease.pdf</code> prints them and sends nothing.</p>
          <p>When it came back with changes, name the version before: <code>orrery ask --was offer.pdf &quot;Which change is worst for me?&quot; &lt; offer-back.pdf</code>. The two are compared on your computer word by word, what was taken out and put in is printed first, and the node gets it on top of the newer version.</p>
          <p>A bank or card statement works the same way: <code>orrery ask &lt; statement.csv</code> prints the charges that come back, what went up, and what they come to in a year. Then it asks what you could cancel and sends what it found on that, and none of the lines. A question of your own takes the lines along. For a PDF of each month, <code>orrery ask --statements ~/statements</code> reads a whole folder together. In a browser it is <Link href="/statement">a page of its own</Link>.</p>
          <p>So does a lab report: <code>orrery ask &lt; results.pdf</code> prints the results of a blood test that are outside their range, with what each test measures. The tests, their numbers and ranges go with your question, and no other line of the report ever does. In a browser it is <Link href="/blood-test">here</Link>.</p>
          <p>And a hospital bill: <code>orrery ask &lt; bill.pdf</code> prints the charges worth a question, such as one that is there twice, a day in a room more than you stayed, or a blood test billed beside the panel it belongs to. With no question it asks what to say to the billing office. Only charges go, with day 1 and day 2 for the dates, and no other line of the bill. In a browser it is <Link href="/hospital-bill">here</Link>.</p>
          <p>The amounts of money in an answer about a file are looked up in that file, on your computer. The ones that aren&apos;t in it are named under the answer, with how to get to them when there is one way to: <code>$11,720.00 is 2 × $5,860.00</code>, <code>$107 is 5% of $2,140</code>. It goes by the numbers, so it can&apos;t tell whether an amount that is there is the right one.</p>
          <p>What an answer puts in quotation marks is looked up in the file too, word for word. A quote that is a word off is printed beside what the file says, one that is nowhere in it is said first, and a clause number the contract doesn&apos;t have is named. A quote can be right and still leave out the sentence after it that matters.</p>
          <p>So are its dates. One the contract doesn&apos;t name is counted again on your computer, from the dates and the lengths of time it does name: <code>December 1, 2027 is 61 days before January 31, 2028, and not 60</code>. A weekday that belongs to another date is named too. Which days count as business days it doesn&apos;t know.</p>
          <p>One question about everything in a folder. <code>--folder</code> reads the PDF, Word, email, text and CSV files in it, and in the folders inside it, and searches them on your computer:</p>
          <Code lang="bash" copy>{`npx -y orrery-node ask --paid-by orrerynode.com --folder ~/Documents/contracts "Which of these renew on their own?"`}</Code>
          <p>Only the parts that are close to your question are sealed and sent, each file under a number. No file name leaves, and neither does the rest of the folder. The answer has the names of your files in place of the numbers, and its amounts, quotes and dates are looked up in them. <code>--look</code> prints what would go and sends nothing. No index is kept: every question reads the folder again, and without a question it is a conversation that reads it once. It finds things by their words, so a paper that says it in other words can be missed. In a browser it is <Link href="/folder">here</Link>.</p>
          <p>You don&apos;t have to ask. <code>orrery dates</code> lists what is coming up in those papers, the nearest first: a bill to pay, a price that goes up, and the last day to say no to a contract that renews on its own. Most contracts don&apos;t print that day, so your computer counts it and shows how: <code>July 2, 2027</code>, with <code>60 days before August 31, 2027: 12 months from September 1, 2026</code>.</p>
          <Code lang="bash" copy>{'npx -y orrery-node dates ~/Documents'}</Code>
          <p>No AI is in that, and nothing is sent. <code>--calendar dates.ics</code> writes the days to a file your calendar opens, each with a reminder before it. When a question to <code>--folder</code> is about time, the days counted in the files it goes to are sealed along with it, so the model doesn&apos;t have to count them. It goes by the words papers like these are written with, so it can miss a date or take one the wrong way: read the line it shows before you go by it.</p>
          <p>To have every file read whole, ask about each one:</p>
          <p><code>--each</code> asks the same question about every file in a folder, each one sealed and asked about on its own, and puts the answers in one table. It goes through your own router, the next block, and pays from your wallet:</p>
          <Code lang="bash" copy>{`npx -y orrery-node ask --each ~/invoices --columns "vendor, date, total" --out invoices.csv --budget 0.50`}</Code>
          <p>What one invoice says can only change its own row. Your computer looks up every number and every date the model wrote in the file it came from, and the last column names the ones that are not there, and a date like 12/10/2026 when nothing in the folder says which way round it goes. Stopped halfway, or got more invoices? The same command goes on with the ones that have no row yet. <code>--budget 0.50</code> is the most all of it may cost, and <code>--keep-names</code> keeps the names on your computer and puts them back into the table. In a browser, up to five files at a time go <Link href="/invoices">here</Link>, and this site pays.</p>
          <h3 id="translate">Translate a paper you can&apos;t show anybody</h3>
          <p><code>orrery translate</code> puts a whole PDF, Word file, email or text into one of 29 languages:</p>
          <Code lang="bash" copy>{'npx -y orrery-node translate contract.pdf --into English --out contract.html'}</Code>
          <p>The names, addresses and account numbers it finds stay on your computer. The rest goes to the nodes in parts, up to four at once, each sealed, and your wallet pays for each. <code>contract.html</code> has the original and the translation beside each other, with your names back in. Any other file name gets the translation as text, and <code>--look</code> prints the words as they would go and sends nothing.</p>
          <p>When a part is back, your computer looks up every number, date and name of it again, with no AI. A paragraph where <code>1.374,50</code> came back as 1,347.50 is named, so you know which one to read twice.</p>
          <p className="d-note">It can miss a name, so look before you send a paper that matters. It can&apos;t tell whether a sentence says the same. A scan has no words to read. For a court, take a sworn translator. With <code>--paid-by orrerynode.com</code> there is no wallet, and that site pays for a short paper; <Link href="/translate">a page</Link> does the same in a browser.</p>

          <h3 id="scatter">Nobody has all of it</h3>
          <p>An AI service you hand a contract to reads all of it. Here there are many computers with many owners, and none of them has to. <code>--scatter</code> gives each piece of a job to the owner who was sent the least of it so far:</p>
          <Code lang="bash" copy>{'npx -y orrery-node translate contract.pdf --into English --scatter --model glm-5.4,qwen3.6-35b-a3b'}</Code>
          <p>One model often has one owner, so name two or three, and each piece goes to one of them. At the end it says how that went: <code>to the computers of 4 owners. The most any one of them was sent is 27% of it</code>. It goes with <code>ask --each</code> and with <a href="#batch"><code>batch</code></a> too, and your own app gets it from your router with one header on every request of the job, its name, how many pieces it has and which one this is: <code>x-orrery-scatter: my-contract-1/12/3</code>. Nobody is ever sent more than half of the pieces, rounded up: with one owner nothing goes out, and when the others are away the rest waits.</p>
          <p className="d-note">No owner is asked who takes more than three times the lowest price. An owner is a wallet, and nodes at one internet address count as one, also when they are reached through another node: that one marks which of them dialed in from the same place, and doesn&apos;t say from where. Somebody with two wallets and two addresses looks like two owners, and your router can&apos;t tell. A short paper is cut smaller than usual, so a sentence has less around it to go by. From 1.25.0. With nothing to install, <Link href="/translate">the page that translates</Link> has a switch for it.</p>

          <h3 id="check">Check an answer you already have</h3>
          <p><code>orrery check</code> holds an answer from ChatGPT, Claude or any other AI against the file it is about. Copy the answer and name the file:</p>
          <Code lang="bash" copy>{'pbpaste | npx -y orrery-node check lease.pdf'}</Code>
          <p>Every quote, clause number, amount and date is looked up on your computer, and what doesn&apos;t match comes first, with what the file says instead. No AI is in that, nothing is sent, and it needs no wallet and no router. The exit code is 1 when something needs a second look, so a script or a coding agent can act on it (<code>--json</code> for the list). The same in a browser: <Link href="/check">Check an answer</Link>.</p>
          <h3 id="own-tools">The tools you have</h3>
          <p>Give the tools you have the same private models. This one opens <code>{ROUTER_URL}</code> on your computer, the address anything written for OpenAI&apos;s API can use, and <Link href="/integrations">the lines for each tool</Link> are on a page of their own:</p>
          <Code lang="bash" copy>{FREE_ROUTER}</Code>
          <p>This site pays for {ASKS.questions} questions every {ASKS.minutes} minutes (<a href="#free">what it pays for</a>). For coding agents, long requests and as many as you like, the router pays from a wallet of yours:</p>
          <ol className="d-steps">
            <li><b>Install</b> it from npm: <code>npm install -g {PKG}</code>.</li>
            <li><b>Fund</b> a Solana wallet with a few USDC and a little SOL.</li>
            <li><b>Run</b> <code>orrery router --rpc &lt;your RPC&gt;</code>.</li>
            <li><b>Point</b> any OpenAI-compatible tool at <code>{ROUTER_URL}</code> with any API key, and add <code>:cheap</code>, <code>:fast</code>, <code>:trusted</code> or <code>:private</code> to the model name when you care.</li>
          </ol>
          <p>That is the whole setup. There is no account, no sign-up and no API key to buy: your wallet is the account, and each answer is paid to the machine that served it. <code>orrery ask</code> goes through your router from then on.</p>

          <h3 id="free">What this site pays for</h3>
          <p>Anybody may ask on this site&apos;s money, and so may a program, with nothing to sign up for. The limits are for one internet address. An app that runs on each person&apos;s own computer gets them for each person; a server that asks for many people gets them once.</p>
          <table className="d-table">
            <tbody>
              <tr><td>Questions</td><td>{ASKS.questions} every {ASKS.minutes} minutes. One that nobody answered is not counted.</td></tr>
              <tr><td>Longest question</td><td>{LONGEST.question / 1024} KB, together with its file and the conversation before it</td></tr>
              <tr><td>Longest answer</td><td>{LONGEST.answer.toLocaleString('en-US')} tokens</td></tr>
              <tr><td>In a day</td><td>{DAY_USD} for everybody. Programs can use {PROGRAMS_USD} of it between them, and the rest is kept for people on the page. The largest models, <code>glm-5.4</code>, <code>kimi-k3.1-pro</code> and <code>minimax-m4</code>, can use {LARGEST_USD}, and the others still answer after that. Writing down what people say can use {SPOKEN_USD}, and one address a fifth of that. It starts again at 00:00 UTC.</td></tr>
              <tr><td>Past a limit</td><td>a program is told <a href="#paid">what an answer costs</a> and can go on. On the page, or when no price is offered, it is 429 with the seconds to wait in <code>Retry-After</code></td></tr>
            </tbody>
          </table>
          <p><code>GET https://orrerynode.com/api/try</code> says the same numbers under <code>limits</code>, next to the models that answer right now. A question has to be sealed before it leaves, so a tool points at the router on its own computer, and a program takes <a href="#python">the Python file</a> or <a href="#javascript">the JavaScript option</a>. To give more than this to the people who use your app, run <a href="#website">a desk of your own</a>, which sets its own limits.</p>
          <h3 id="paid">Paid answers</h3>
          <p>A program that needs more than the free questions pays {PAID_USD} an answer in USDC on Solana, and there is still nothing to sign up for and no API key. This site answers HTTP 402 with the price, the client signs one transfer, and it goes to Solana once the answer has begun. No answer, no charge. The wallet needs USDC and no SOL.</p>
          <Code lang="bash" copy>{PAID}</Code>
          <p>The second line is an API on your own computer for the tools you have: point one at <code>http://127.0.0.1:7171/v1</code> and leave its code as it is. Your router seals each request before it leaves, uses the free questions first and pays after them, up to <code>--per-day</code> dollars. A program of your own can pay with any <a href="https://github.com/coinbase/x402" rel="noopener noreferrer" target="_blank">x402</a> client, and an agent that looks for what it can buy reads the price, the limits and the shape of a question at <a href="/openapi.json">/openapi.json</a>.</p>
          <p>You can also pay once for 50, 250 or 1,000 answers and get a key: one line to use like any API key, on every computer you type it on. <Link href="/key">/key</Link> sells it to the wallet in your browser, and a terminal does it with a wallet file:</p>
          <Code lang="bash" copy>{KEY}</Code>
          <p>The key is made on your computer, and this site never sees it. For your payment it signs a list of blinded numbers (<a href="https://www.rfc-editor.org/rfc/rfc9497" rel="noopener noreferrer" target="_blank">RFC 9497</a>), and one of those numbers goes back with each question. So the site can tell that an answer was paid for, and not with which key. Some of a key&rsquo;s answers can go to a friend as a link, made <Link href="/gift">in the browser</Link> or with <code>orrery key give 5</code>. A question nobody answers costs none; one that the model thought about until its room was gone counts. On a new computer the list is signed once more, and that tells the site that whoever asks there is the one who bought it. On a server the line goes in <code>ORRERY_KEY</code>, and in a program it is one option: <code>{"new OpenAI(sealed('orrerynode.com', { key: process.env.ORRERY_KEY }))"}</code>. Like any website, this one still sees your internet address.</p>
          <p className="d-note">What takes the payment cannot read the question. The node that answers reads it and is not told who paid. The transfer is on Solana, so anybody can see that this wallet paid this site, and not what for.</p>
          <p>Half of every payment goes to the wallets that hold ${TICKER}. Once a day, at a moment nobody is told beforehand and as soon as there is a dollar to divide, the desk reads who holds how much and divides it by that. It lands in the USDC account the wallet already has, with nothing to stake, sign or claim; what comes to less than ten cents waits until it is ten. Pools and program vaults take no part, and neither does this site&apos;s own wallet.</p>
          <p>Who holds ${TICKER} also asks for free, every day: 20 questions for 0.01% of the supply, 50 for 0.1% and 100 for 1%, up to a dollar a day for all holders together. <a href="/try#holders">The page</a> asks the wallet to sign one line, and nothing moves.</p>

          <H2 id="install" n={n('install')}>Install</H2>
          <p>The router and the provider node are one npm package, <code>{PKG}</code>, which installs a single command, <code>orrery</code>. It needs Node.js 22 or newer and runs on macOS, Linux and Windows.</p>
          <Code lang="bash" copy>{INSTALL}</Code>
          <p>That is one package and nothing else: {PKG} has no dependencies. The two libraries it uses, <code>@solana/web3.js</code> and <code>bs58</code>, are inside it as readable files, in the versions its tests ran on.</p>
          <p>Or run it once without installing:</p>
          <Code lang="bash" copy>{NPX}</Code>
          <p>Stuck on something? <code>orrery docs &quot;how do I stop my node&quot;</code> finds what the help and the README say to that, for the release you have installed. The search is on your computer: no connection, no AI, and nobody learns what you are stuck on. <code>--json</code> hands it to a program, so an agent setting Orrery up can look an option up instead of guessing one.</p>
          <p>Everything the router keeps lives in <code>~/.orrery</code> (set <code>ORRERY_HOME</code> to move it; <code>ORRERY_NO_UPDATE_CHECK=1</code> turns off the npm update check in <code>orrery doctor</code> and <code>provider check</code>): the session key that signs your running totals and the list of your open channels. Updating is <code>npm install -g {PKG}@latest</code>; uninstalling is <code>npm uninstall -g {PKG}</code> after you close your channels.</p>
          <p>What npm gives you is the source in the {REPO_URL ? <a href={REPO_URL}>public repository</a> : <>public repository</>}, to the byte. All {REBUILT.releases} releases from {REBUILT.from} to {REBUILT.last} were built again from it and compared with what npm serves: {REBUILT.files.toLocaleString('en-US')} files, and none differs. Every release has its tag there, so you can do the same on a Mac or Linux; the last line prints nothing when the two are the same.</p>
          <Code lang="bash" copy>{checkLines(REBUILT.last).join('\n')}</Code>

          <H2 id="wallet" n={n('wallet')}>Fund a wallet</H2>
          <p>The router pays from an ordinary Solana wallet file. <code>orrery wallet new</code> makes one, and the router uses it without <code>--wallet</code>; a keypair you already have (from <code>solana-keygen</code>, say) works with <code>--wallet &lt;file&gt;</code>. Use a dedicated wallet with only what you plan to spend.</p>
          <Code lang="bash" copy>{WALLET}</Code>
          <table className="d-table">
            <thead>
              <tr><th>Needs</th><th>How much</th><th>Why</th></tr>
            </thead>
            <tbody>
              <tr><td>USDC</td><td>$2 per provider you use</td><td>each new channel locks a deposit (<code>--deposit</code>, default 2). What you do not spend comes back when the channel closes.</td></tr>
              <tr><td>SOL</td><td>about 0.05</td><td>transaction fees, and the rent for each channel&apos;s accounts, which is returned when the channel closes</td></tr>
              <tr><td>RPC</td><td>one URL</td><td>the router reads the provider list with a filtered <code>getProgramAccounts</code> call; most paid RPCs allow it, the public endpoint is rate limited</td></tr>
            </tbody>
          </table>
          <p className="d-note">Settlement is in mainnet USDC (<code>{USDC.slice(0, 4)}…{USDC.slice(-4)}</code>). Only this wallet signs to open, top up or close a channel; every answer in between is signed by a session key on your computer.</p>

          <H2 id="router" n={n('router')}>Run the router</H2>
          <Code lang="bash" copy>{RUN}</Code>
          <Code lang="output">{RUN_OUT}</Code>
          <p>The router listens on <code>127.0.0.1</code> only, so nothing outside your computer can reach it. Its console at <code>http://127.0.0.1:7171/</code> shows every request, the provider that answered, the tokens and what it cost, plus your providers and channels.</p>
          <table className="d-table">
            <thead>
              <tr><th>Flag</th><th>Default</th><th>What it does</th></tr>
            </thead>
            <tbody>
              <tr><td><code>--wallet</code></td><td>none</td><td>wallet file that opens and tops up channels. Without it the router is read-only. Env <code>ORRERY_WALLET</code>.</td></tr>
              <tr><td><code>--rpc</code></td><td>public mainnet</td><td>Solana RPC URL. Env <code>ORRERY_RPC_URL</code>.</td></tr>
              <tr><td><code>--route</code></td><td><code>auto</code></td><td>default route: <code>auto</code>, <code>price</code>, <code>speed</code>, <code>reputation</code>, <code>privacy</code></td></tr>
              <tr><td><code>--deposit</code></td><td>2</td><td>USDC locked when a channel opens</td></tr>
              <tr><td><code>--top-up-below</code></td><td>0.25</td><td>add to a channel when what is left falls under this</td></tr>
              <tr><td><code>--daily-cap</code></td><td>5</td><td>stop spending for the day after this many USDC</td></tr>
              <tr><td><code>--min-reputation</code></td><td>0.2</td><td>the auto route ignores providers below this score (0 to 1)</td></tr>
              <tr><td><code>--newcomers</code></td><td>10</td><td>one new conversation in this many goes first to a node in its first week on the network, on the <code>auto</code>, <code>price</code> and <code>privacy</code> routes, when it costs no more than the node the route picked. When it does not answer, the route&apos;s own order is asked. Your router opens at most one channel a day for this, holding $0.50. 0 turns it off. Env <code>ORRERY_NEWCOMERS</code>.</td></tr>
              <tr><td><code>--at-once</code></td><td>1</td><td>how many questions one node gets from this router at the same time, up to 16, for agents that work side by side. Each goes over a payment channel of its own, so a node is still never owed more than one answer on any of them. Only nodes that say they answer several at once are asked so, and only after a first answer has been paid there. Another channel opens when a question would have to wait, and holds its own <code>--deposit</code>. Env <code>ORRERY_AT_ONCE</code>.</td></tr>
              <tr><td><code>--max-price</code></td><td>none</td><td>never route above this price, dollars per million tokens in/out, e.g. <code>0.50/1.50</code>, after holder discounts. Per request: header <code>x-orrery-max-price</code>. Env <code>ORRERY_MAX_PRICE</code>.</td></tr>
              <tr><td><code>--agent-cap</code></td><td>none</td><td>agent wallets: a spending limit per UTC day for each named agent, e.g. <code>researcher=0.50,coder=2</code>. An agent names itself with the header <code>x-orrery-agent</code>, or with the key <code>agent/&lt;name&gt;</code> for tools that only take a key. What is left bounds each request, so the day&apos;s limit is never passed; the answer says <code>x-orrery-agent-spent</code> and <code>-left</code>, and a spent agent gets 402. Read back from the router&apos;s log after a restart. <code>orrery spend --by agent</code> gives each agent its bill, and the router&apos;s console lists today&apos;s agents. <code>orrery connect &lt;client&gt; --agent &lt;name&gt;</code> prints a client&apos;s settings with the agent in them. <code>GET /orrery/quote?model=…&amp;agent=&lt;name&gt;</code> prices a request the way that agent is answered, with how many such requests its day has left. Env <code>ORRERY_AGENT_CAPS</code>.</td></tr>
              <tr><td><code>--agent-models</code></td><td>none</td><td>the models each named agent may use, e.g. <code>coder=qwen3-coder-30b|deepseek-v3,researcher=llama-3.3-70b</code>. A request from that agent for any other model is refused before a node is asked or anything is owed (403 <code>agent_model</code>); an agent not named may use any model. <code>/orrery/status</code> lists each agent&apos;s models. Env <code>ORRERY_AGENT_MODELS</code>.</td></tr>
              <tr><td><code>--agent-route</code></td><td>none</td><td>the route each named agent&apos;s requests go by, whatever the request asks, e.g. <code>inbox=private,coder=cheap</code>: a model suffix (<code>private</code>, <code>cheap</code>, <code>fast</code>, <code>trusted</code>, <code>floor</code>) or a route&apos;s own name (<code>auto</code>, <code>price</code>, <code>speed</code>, <code>reputation</code>, <code>privacy</code>, <code>burn</code>, <code>near</code>). An agent on <code>private</code> is sealed to an enclave your router verified or refused (503 <code>no_provider</code>), whatever suffix or <code>x-orrery-route</code> it sends; <code>--private-only</code> still comes first. <code>/orrery/status</code> gives each agent its <code>route</code>. Env <code>ORRERY_AGENT_ROUTES</code>.</td></tr>
              <tr><td><code>--agent-weights</code></td><td>none</td><td>the builds each named agent may be answered by, e.g. <code>auditor=original,scout=open</code>: <code>original</code> asks only the nodes that state the original weights, <code>open</code> only the nodes that state where their weights come from, as if every request the agent sends ended in <code>:original</code> or <code>:open</code>. A request asking for more keeps its own; when no node serving the model fits, nothing is sent (404 <code>weights_not_stated</code>). <code>/orrery/status</code> gives each agent its <code>weights</code>. Env <code>ORRERY_AGENT_WEIGHTS</code>.</td></tr>
              <tr><td><code>--weights-models</code></td><td>off</td><td>list the builds in <code>/v1/models</code> for apps that pick a model from that list: <code>llama-3.3-70b:original</code> for each chat model a node states the original weights of, <code>llama-3.3-70b:open</code> where a node states a build derived from them too, and <code>gpt-oss-120b:root-1db62946</code> where two or more nodes state one files root for the model, the very same weight files, each counting only those nodes and priced at the lowest of their prices</td></tr>
              <tr><td><code>--alias</code></td><td>none</td><td>answer other model names with a network model, e.g. <code>'claude-*=gpt-oss-120b'</code>. Env <code>ORRERY_ALIASES</code>.</td></tr>
              <tr><td><code>--port</code></td><td>7171</td><td>local port</td></tr>
              <tr><td><code>--refresh</code></td><td>60</td><td>seconds between re-reading the provider list from the chain</td></tr>
              <tr><td><code>--enclave-images</code></td><td>none</td><td>comma-separated enclave images you trust for <code>:private</code>, 96 hex characters each (also <code>ORRERY_ENCLAVE_IMAGES</code>); at start the router says which nodes on chain claim them</td></tr>
              <tr><td><code>--private-models</code></td><td>off</td><td>also list <code>llama-3.3-70b:private</code> in <code>/v1/models</code> for each chat model a node in an enclave your router verified serves, counting only those nodes and priced at them, so an app that picks a model from that list can pick private inference: every request to that name goes sealed to a verified enclave or is refused</td></tr>
              <tr><td><code>--keep-days</code></td><td>forever</td><td>delete answers, unanswered requests and hardware reports older than this many days from your computer, at start and every hour</td></tr>
              <tr><td><code>--trust-first-image</code></td><td>off</td><td>hold each enclave to the image it first showed your router; a node that lists another gets no <code>:private</code> prompt until <code>orrery enclaves --accept &lt;address&gt;</code></td></tr>
              {ENCLAVE_FLAGS.map(({ flag, def, env, does }) => (
                <tr key={flag}><td><code>{flag}</code></td><td>{def}</td><td>{does}{env ? <>; also <code>{env}</code></> : null}</td></tr>
              ))}
            </tbody>
          </table>

          <H2 id="tools" n={n('tools')}>Connect your tools</H2>
          <p>The router speaks the OpenAI Chat Completions API (<code>/v1/chat/completions</code>, streaming or not, and <code>/v1/models</code>). Anything that lets you set a base URL works unchanged. An address with the <code>/v1</code> missing or there twice is understood too, so a tool made for Anthropic&apos;s API can be given the same one. The API key can be any string.</p>
          <p>With no wallet, <code>{FREE_ROUTER}</code> opens the same address, and this site pays for the answers within <Link href="/integrations">the limits it keeps</Link>. <code>--model auto</code> answers whatever model a tool has built in. Requests longer than 16 KB, embeddings and the route suffixes need a wallet of your own.</p>
          <table className="d-table">
            <thead>
              <tr><th>Tool</th><th>Where to set it</th></tr>
            </thead>
            <tbody>
              <tr><td>Cursor</td><td>its chat goes through Cursor’s own servers, which cannot reach an address on your computer. Give its agent <Link href="/agents">the MCP tool</Link> instead. <code>orrery connect cursor</code> prints it</td></tr>
              <tr><td>Continue</td><td>a model with <code>provider: openai</code>, <code>apiBase: {ROUTER_URL}</code>, <code>model: deepseek-v3</code></td></tr>
              <tr><td>Aider</td><td><code>OPENAI_API_BASE={ROUTER_URL} aider --model openai/llama-3.3-70b:cheap</code></td></tr>
              <tr><td>Open WebUI</td><td>Admin → Connections → OpenAI API: URL <code>{ROUTER_URL}</code>, any key</td></tr>
              <tr><td>LangChain</td><td><code>ChatOpenAI(base_url=&quot;{ROUTER_URL}&quot;, api_key=&quot;unused&quot;, model=&quot;qwen3-235b&quot;)</code></td></tr>
            </tbody>
          </table>
          <Code lang="python" copy>{PY}</Code>
          <Code lang="typescript" copy>{JS}</Code>
          <Code lang="curl" copy>{CURL}</Code>
          <p>Every answer carries three headers so you can see who served it and what you paid:</p>
          <Code lang="response headers">{CURL_HEAD}</Code>
          <p>Since <code>orrery-node</code> 0.1.3 the router also serves the Anthropic Messages API: <code>POST /v1/messages</code>, streamed or not, with tool use, plus <code>/v1/messages/count_tokens</code>. Point an Anthropic client at <code>http://127.0.0.1:7171</code> (the SDK adds <code>/v1/messages</code> itself) and ask for a network model by name. Tool calls become function calls on the way to the provider and come back as <code>tool_use</code> blocks; payment is the same per-answer voucher.</p>
          <Code lang="python" copy>{ANTH_PY}</Code>

          <h3 id="looked-up">An answer held against what you sent</h3>
          <p>Your router can hold an answer against everything your app sent with the question. Ask for it with <code>x-orrery-check: 1</code>:</p>
          <Code lang="python" copy>{LOOKED_UP}</Code>
          <p>It looks up every quote, amount of money and date in the answer, and every clause number when you sent a contract, the way <a href="#check"><code>orrery check</code></a> does. No AI is in that, it happens on your computer, and the node isn&apos;t told. <code>second_look</code> has the ones that don&apos;t match: what the answer <code>said</code>, what the router <code>says</code> about it, and where in the answer it stands (<code>at</code>), so your app can mark it or ask again. A streamed answer has it in one more chunk before the usage, without choices.</p>
          <p className="d-note">What the model said earlier in the conversation doesn&apos;t count as sent, so a number it made up can&apos;t back itself. The check goes by the words, in English, and what it names needs a second look; it isn&apos;t proven wrong. Pictures are not read, and <code>unread</code> says how many there were. It works on <code>/v1/chat/completions</code>, with your own wallet, with <code>--paid-by</code> and with <code>--local</code>.</p>

          <h3 id="effort">How long the model thinks</h3>
          <p>Some models think before they write, and every word of that is paid like the answer. Whoever asks says how much of it there is: <code>&quot;reasoning_effort&quot;: &quot;low&quot;</code> in a chat request, <code>reasoning.effort</code> in a Responses request, <code>orrery ask --effort low</code> in a terminal. Low is quicker and costs less. High is for what is hard. The word travels inside the seal and goes to the model server behind the node.</p>
          <p className="d-note">A model that can&apos;t be told answers the way it always does: its node asks once more without the word. So does a node on an older version. The Anthropic Messages API, which Claude Code speaks, says it in another way, and the router doesn&apos;t read that.</p>

          <h3 id="signed">An answer signed by its node</h3>
          <p>A chat request can ask for a signature with <code>&quot;signed&quot;: true</code>. The node that answers signs the model, the time, what it was asked and what it said with the key in its listing on Solana, and the answer comes back with <code>signed</code>: <code>at</code> in seconds, SHA-256 of all the messages (<code>asked</code>) and of the newest one (<code>last</code>), the <code>key</code> and the signature (<code>sig</code>). A streamed answer has it in one more chunk after its last word. Keep it beside the answer and anybody can check later that these were the words. A saved talk keeps it, and <Link href="/signed">a page</Link> checks one. The <a href="https://github.com/orrery-node/orrery/blob/main/docs/PROTOCOL.md#an-answer-its-node-signs">protocol</a> has the six lines that are signed.</p>
          <p className="d-note">A node that runs an older version, or whose owner turned this off, sends no signature. An answer that has tools run is signed with every call in it, and <code>orrery/calls/1</code> on the first line. The site that pays for an answer never sees that there was one: it is inside the seal.</p>

          <h3 id="record">What your agent was told to do</h3>
          <p><code>orrery router --record agent.jsonl</code> keeps every chat answer that comes through, in a file of yours: the messages that went along, the words, the tools the model had run, what it cost and the signature of the computer that gave it. Point Claude Code, Codex or your own agent at the router as usual. It works with your own wallet and with <code>--paid-by orrerynode.com</code>.</p>
          <p><code>orrery verify agent.jsonl</code> checks every line. When one word, one command or one message was changed since, it names the line, and it exits with 0 only when every answer in the file is what was signed. <code>grep -n &quot;rm -rf&quot; agent.jsonl</code> finds a command, and <code>orrery verify agent.jsonl --line 57</code> shows that step in full: what the model was sent last, what it said, and what it had run. Whoever gets the file from you can also drop it on <Link href="/signed">orrerynode.com/signed</Link>, which reads it in the browser, step by step.</p>
          <p className="d-note">The file is plain text and never leaves your computer. The cost and the names in a line are your router&apos;s own notes and aren&apos;t signed. It can&apos;t show that a whole answer was taken out of the file, or that the model was right. An answer of a node before 1.23.0 is in it without a signature, and what <code>--local</code> answers is not in it.</p>

          <h3 id="batch">A file full of requests</h3>
          <p><code>orrery batch</code> asks everything in a file: thousands of reviews to sort, every row of a table, an evaluation. The file is the one OpenAI&apos;s Batch API takes, one request on each line:</p>
          <Code lang="requests.jsonl" copy>{BATCH_IN}</Code>
          <Code lang="bash" copy>{'npx -y orrery-node batch requests.jsonl --budget 0.50'}</Code>
          <p>Each request goes through your router on its own, sealed to the node that answers it, four at a time (<code>--at-once</code>, up to 16). The answers land in <code>requests.results.jsonl</code> as they come, in the lines that API writes, so what reads those reads these. Match them by <code>custom_id</code>. One file can mix models, and chat, responses and embeddings.</p>
          <p>Stop it whenever you like. The same command asks only what has no answer yet, and tries the ones that failed again; those are in the file too, with their status. <code>--budget</code> is the most a run may cost, and <code>--model</code> asks one model for everything, whatever the file names.</p>
          <p className="d-note"><code>--private</code> sends a request to a node in an enclave your router verified, or nowhere. <code>--keep-names</code> has the nodes read stand-ins for the names, emails and numbers it finds, and puts the real ones back into the answers. <code>--check</code> looks up the amounts, dates and quotes of each answer in what was sent and names the answers that need a second look.</p>

          <h3 id="in-your-app">A router inside your app</h3>
          <p>An app can ship the router inside itself, so its users pay per answer from their own wallets and the developer holds no API key: <code>startRouter</code> from <code>orrery-node</code> starts one with the user's wallet on a free port of this computer and gives back the base URL for any OpenAI client.</p>
          <Code lang="typescript" copy>{IN_APP}</Code>

          <H2 id="agents" n={n('agents')}>Coding agents</H2>
          <p>Codex speaks the OpenAI Responses API and Claude Code the Anthropic Messages API, and the router serves both from <code>orrery-node</code> 0.1.4. Both were run through the router in our rehearsal, each answer signed for and redeemed. <code>orrery connect codex|claude|openai|anthropic|mcp</code> prints what each client needs, and with <code>--private</code> the settings name the model with <code>:private</code>, so every request the client sends goes sealed to an enclave your router verified, or is refused.</p>
          <p>Codex: one command writes a profile next to your Codex config, with the model&apos;s context window read from your router.</p>
          <Code lang="bash" copy>{CODEX}</Code>
          <p>Claude Code, the short way (0.1.12): with the router running, <code>orrery run claude --budget 0.25</code> starts it on the network as one job and prints the job&apos;s bill when you quit. By hand, on any version: Claude Code asks for Claude model names, so give the router an alias and point Claude Code at it. The router has no API key; any value works.</p>
          <Code lang="bash" copy>{CLAUDE}</Code>
          <p>Any MCP client can hand work to the network through <code>orrery mcp</code>, which offers <code>ask</code>, <code>agent</code>, <code>models</code> and <code>status</code> among its tools, in front of your running router. <code>agent</code> hands the network a whole job: a model plans it in steps and each step comes back with its receipt, and with <code>private: true</code> the plan and every step are answered only by nodes in an enclave your router checked, each receipt naming the enclave. Start it with <code>--agent &lt;name&gt;</code> and every call is made as that agent, held to the router&apos;s <code>--agent-cap</code> for it; each answer, and each refusal, says what the agent has spent today and has left. Start it with <code>--private</code> (or <code>ORRERY_PRIVATE=1</code>) and every call the agent makes goes sealed to an enclave your router verified, or is refused with nothing sent; <code>orrery connect mcp --private</code> prints that command.</p>
          <Code lang="bash" copy>{MCP}</Code>
          <h3 id="agent-files">A file your agent never sees</h3>
          <p>An agent gets a private model with no wallet, no key and no router. One line for Claude Code:</p>
          <Code lang="bash" copy>{FOR_CLAUDE}</Code>
          <p>Cursor, Claude Desktop and other MCP clients take the same as JSON:</p>
          <Code lang="json" copy>{FOR_JSON}</Code>
          <p>Cursor and VS Code also add it in one click, without a folder: <a href={IN_CURSOR}>add to Cursor</a>, <a href={IN_VSCODE}>add to VS Code</a>. The editor shows you the command first.</p>
          <p>The agent gets three tools. <code>ask</code> seals a question on your computer to the node that answers, and the site named with <code>--paid-by</code> carries the box and pays. <code>models</code> lists what that site pays for. <code>files</code> lists the folder you named, names and sizes only. When the agent puts a name into <code>ask</code>, your computer reads that file and seals it into the question. The agent gets the answer and never sees the file. <Link href="/agents">See it through everybody&apos;s eyes</Link></p>
          <p>Nothing outside the folder is read, and nothing whose name starts with a dot. A text file is read as it is. The words of a PDF and of a Word file are too, on your computer, and an email saved as an <code>.eml</code> file, with what the addresses in it give away. A question with its file can be as long as the site carries, which is 16,384 bytes on this one and 4,096 on a desk unless its owner raised that. The parts of a longer file closest to the question go, and the agent is told how much of it that was; it can also name a part itself with <code>lines</code>. It can ask about a contract that came back changed: it names the version before in <code>was</code>, and your computer finds the words that were taken out and put in, and the model reads them on top of the newer version. Leave <code>--files</code> out and the agent just asks. In front of your own router, <code>orrery mcp --files &lt;folder&gt;</code> does the same with a file of up to 1 MB, and with <code>--private</code> only an enclave your router verified can read it.</p>
          <p>The agent can ask about everything in that folder at once, without knowing which file says it: it puts <code>.</code> in <code>folder</code>, or the name of a folder inside it. Your computer reads and searches every paper in there, up to two thousand, and only the parts closest to the question are sealed and sent, each file under a number. The answer names the files each thing is from, so the agent can go on with one of them, and under it stands what was searched, what went and what could not be read. What was read stays in the memory of the server while it runs and is written nowhere.</p>
          <p>A fourth tool, <code>dates</code>, lists what is coming up in the papers of that folder: the last day to say no to a contract that renews on its own, bills to pay, prices that change, terms that end. Your computer reads them and counts the days itself, with no AI, so nothing is sent and nothing is paid. The agent gets each day, how it was counted and the name of the file, and not the line it is from. It can miss a date or take one the wrong way, so read that line before you go by it.</p>
          <p><code>--keep-names</code> keeps the people in the file from the agent too. The node reads <code>Person A</code>, and so does the agent, wherever the answer speaks of somebody it did not name itself. When you need a text with the real names, the agent writes it with the stand-ins and hands it to one more tool, <code>save</code>: your computer puts the names back and writes a new file into the folder, which the agent is not shown. It never writes over a file, and it can miss a name.</p>
          <p id="agent-page">Web pages work the same way. Start the server with <code>--web</code>, and the agent can put the address of a page into <code>page</code>: your computer opens it, leaves out the menus and what the page hides, and seals its words in with the question. The model gets no address, and the agent gets the answer without taking in the page. A page can hold orders meant for an agent that reads it. This way they reach a model that can answer and do nothing else. The answer can still repeat them, so the agent is told under it that this is the page speaking and not you. Pages on your computer and in its network are refused, except that the address your router has on the internet looks like any other from here. <code>--web docs.example.com</code> allows that site and no other.</p>
          <p id="agent-notes"><code>orrery mcp --notes</code> gives an agent&apos;s questions what <Link href="#notes">your notes</Link> say about you. The lines that have to do with a question go into it on your computer, and so do the ones for every question. What seals the question seals them, which with <code>--paid-by</code> is always. The agent, which is often a hosted AI, is told how many went and not what they say. The answer can still tell something of them. A question about a file or a page goes without.</p>
          <p className="d-note">The agent does see its own question and whatever the answer says. The node that answers reads the file and is not told who asked. An agent that has another tool for reading files or the web can still use that one, so keep the folder out of its reach and turn the other one off.</p>
          <p>Every answer says what left your computer for it, in <code>x-orrery-privacy</code>: <code>seal=wire; payment=inside; sent=1024; withheld=user; path=proxy; paced=100</code>. <code>seal</code> is <code>enclave</code> (sealed to an enclave your router verified), <code>wire</code> (sealed to the node&apos;s own key) or <code>plain</code> (JSON inside TLS, which the node&apos;s host can read); <code>payment</code> is <code>inside</code> the seal or in <code>headers</code>; <code>sent</code> is the size in bytes the request was padded to before sealing, so its length on the way shows that size class and not your prompt; <code>withheld</code> names the client IDs dropped (or <code>none</code>); <code>path</code> is <code>proxy</code>, <code>relay</code> (a peer&apos;s), <code>lan</code> or <code>direct</code>; <code>paced</code> is the beat in ms a sealed answer was asked to come back on (0 for none). The <code>ask</code> tool of <code>orrery mcp</code> turns it into a sentence under the answer, and <code>orrery spend</code> says how the answers in a window traveled.</p>
          <p>An answer can come back as a card to share. Send <code>x-orrery-card: 1</code> with a request (or <code>card: true</code> on the <code>ask</code> tool) and an answer sent whole comes back with <code>x-orrery-card</code>: a link to <code>/a/</code> on this site that opens on X with your question, the answer, the GPU that gave it, the model and the USDC paid to it on Solana, marked when your wallet got its ${TICKER} holder price. Your router builds the card from its own record of that answer and signs it with the wallet that paid; the whole card rides in the link, so nothing is stored or sent anywhere. A streamed answer, or a router with no wallet of its own, gets <code>x-orrery-card-none</code> instead.</p>
          <p>Agents resend their context every turn. When a provider lists a cached-input price, those tokens bill at it, and the router keeps the next turns on the provider that holds the cache for five minutes. Parallel requests are fine: each provider gets one lane and a busy one hands the request to the next free provider.</p>
          <p>For an agent you leave running, set a price ceiling and a daily cap, and check the setup first. <code>orrery doctor</code> only reads.</p>
          <Code lang="bash" copy>{LIMITS}</Code>
          <p>From 0.1.5 a request can name fallbacks, as <code>&quot;a|b&quot;</code> or an OpenRouter-style <code>models</code> array, and the router moves to the next model when nothing of the first can answer. A model reads the whole prompt before its first word, so the router waits longer for a long one: 20 seconds for a question, minutes for a file. It gives up early on a node that has gone. Every answer the router pays for is logged on your machine, so <code>orrery spend</code> can sum it, and <code>orrery bench</code> compares the providers of a model from where you sit. <code>doctor</code>, <code>bench</code> and <code>spend</code> take <code>--json</code>.</p>
          <Code lang="bash" copy>{MORE}</Code>
          <p>Embeddings go through the same router at <code>/v1/embeddings</code>, paid from the same channel and priced on input tokens, wherever a provider lists an embedding model. Reranking works the same way at <code>/v1/rerank</code>: a <code>query</code> and the <code>documents</code> to order by it (with <code>top_n</code> if you want only the best), sent to a node that lists a reranker and answered with each document&apos;s index and score. Text to speech is at <code>/v1/audio/speech</code>, the OpenAI shape (<code>input</code>, <code>voice</code>, <code>response_format</code>): a node that lists a speech model answers with the audio itself, billed on the text at one input token per 4 characters. Images are at <code>/v1/images/generations</code> (<code>prompt</code>, <code>n</code> from 1 to 10, <code>size</code>): they come back base64, each billed as 1,000 output tokens at the node&apos;s output price, so $3 per million is $0.003 an image, and the prompt on input. <code>/v1/models</code> gives an image model its price per image and a speech model its price per million characters, and <code>orrery quote kokoro-82m --text &quot;…&quot;</code> or <code>orrery quote flux.1-schnell --images 2</code> prices a job at every node before anything is sent. For images and speech your router counts the work itself and pays for no more images than came back. The MCP server has <code>embed</code>, <code>rerank</code> and <code>image</code> tools for agents (an image comes back as image content the agent can look at), and its <code>ask</code> takes a <code>max_price</code>.</p>
          <Code lang="bash" copy>{EMBED}</Code>

          <H2 id="website" n={n('website')}>On your own website</H2>
          <p>One line puts a question box on a page, with nothing to install and nothing to run:</p>
          <Code lang="html" copy>{ONE_TAG}</Code>
          <p>Visitors ask about the page they are reading. The box is a frame of orrerynode.com, which a browser keeps apart from your page, so your website can&apos;t read the question, and it is sealed to the node that answers, so orrerynode.com can&apos;t either. The page&apos;s words wait in the visitor&apos;s browser, and the parts closest to a question go along with it. orrerynode.com pays for the answers, about {BOXES_USD} a day for all websites together. <Link href="/embed">See it work</Link>, with its four settings.</p>
          <p>The page has to come over https. In React or Next.js, which move scripts, say where the box goes: <code>data-in=&quot;#help&quot;</code>. A browser names your website when it fetches a script, and the page too if your website asks it to; with <code>referrerpolicy=&quot;no-referrer&quot;</code> on the line it names neither. What stands around the box is your page&apos;s, so your visitors have your word that it is the real one.</p>
          <p>With your own wallet and your own limits, <code>orrery desk</code> puts the box there. Visitors still need no wallet and no account.</p>
          <Code lang="bash" copy>{DESK}</Code>
          <p>It opens on this computer first, with a page to try it on. Give it an https address and paste two lines into your site:</p>
          <Code lang="html" copy>{DESK_HTML}</Code>
          <p>The box takes the typeface and the colours of the page around it. Say how it should answer with <code>instructions</code>, as in <code>{'<orrery-ask instructions="You help renters. Answer in under 90 words.">'}</code>; they travel in the sealed box, and anybody can read them in your page&apos;s source.</p>
          <p>The visitor&apos;s browser checks that the node signed its own key, seals the question to that key and opens the answer itself. What reaches your server is a box of one size and a bill, so there are no questions in your logs, and none to lose. The node reads the question; what it sees of the sender is your server&apos;s address.</p>
          <table className="d-table">
            <thead>
              <tr><th>Option</th><th>Default</th><th>What it does</th></tr>
            </thead>
            <tbody>
              <tr><td><code>--origin</code></td><td>none</td><td>the websites whose pages may ask, comma separated. The desk&apos;s own page and terminals work without it.</td></tr>
              <tr><td><code>--members</code></td><td>everybody</td><td>the names of the people who may ask, comma separated. Each of them needs the invite <code>orrery desk invite</code> prints. It does not go with <code>--origin</code>: run a second desk for a website.</td></tr>
              <tr><td><code>--holders</code></td><td>everybody</td><td>the address of a token on Solana. Whoever holds enough of it asks for free, and nobody else does. It does not go with <code>--members</code>.</td></tr>
              <tr><td><code>--holder-questions</code></td><td>0.01:20,0.1:50,1:100</td><td>shares of that token&apos;s supply in percent, each with the questions a day it is worth</td></tr>
              <tr><td><code>--charge</code></td><td>nothing</td><td>dollars whoever asks pays you for an answer, in USDC on Solana with x402. It does not go with <code>--members</code>.</td></tr>
              <tr><td><code>--prepaid</code></td><td>off</td><td>also sells 50, 250 or 1,000 answers in advance, as a key, at the price of <code>--charge</code>. It keeps in <code>~/.orrery/desk</code> which keys were paid for and which answers were given, so it needs a disk that stays.</td></tr>
              <tr><td><code>--per-answer</code></td><td>0.01</td><td>the most it pays for one answer, in dollars. Models that could cost more are left out.</td></tr>
              <tr><td><code>--per-day</code></td><td>1</td><td>the most it pays in a day (UTC), in dollars</td></tr>
              <tr><td><code>--per-visitor</code></td><td>10</td><td>questions one visitor may ask in an hour. A question nobody answered is not counted.</td></tr>
              <tr><td><code>--longest-question</code></td><td>4</td><td>the longest question it carries, in KB: 4, 16 or 64. A question is padded to the smallest of the three that holds it, so your server learns which one it was. It goes to a node whose model has room for all of it.</td></tr>
              <tr><td><code>--longest-answer</code></td><td>1,000</td><td>the longest answer it pays for, in tokens (400 when <code>--per-answer</code> is under a cent, and up to 1.19.0). Models that could go past <code>--per-answer</code> with the longest question and answer are left out.</td></tr>
              <tr><td><code>--model</code></td><td>any</td><td>the models it answers with, first choice first</td></tr>
              <tr><td><code>--deposit</code></td><td>0.50</td><td>dollars in each payment channel. The desk keeps to three nodes while they answer; what is not spent comes back when you close a channel.</td></tr>
              <tr><td><code>--behind-proxy</code></td><td>off</td><td>counts visitors by the address your reverse proxy adds to <code>X-Forwarded-For</code>. You can name the header it writes instead: <code>--behind-proxy cf-connecting-ip</code>.</td></tr>
            </tbody>
          </table>
          <p>To build your own box, call the script. People at a terminal need no page: <code>orrery ask --paid-by desk.example.com</code> asks the same desk, and what is piped in goes along with the question, up to the size your desk carries.</p>
          <Code lang="js" copy>{DESK_JS}</Code>
          <h3 id="python">From Python</h3>
          <p>One file asks from any computer with Python 3.8 or later. There is nothing to install, and no account, key or wallet:</p>
          <Code lang="bash" copy>{DESK_PY}</Code>
          <p>It finds the node&apos;s key in its listing on Solana, seals the question to that key and opens the answer, all on your computer. This site pays, for five questions every ten minutes, each up to 16,384 bytes with its file. In a program of your own:</p>
          <Code lang="python" copy>{DESK_PY_CODE}</Code>
          <p>Whoever you give that file to can drop it on <Link href="/signed">orrerynode.com/signed</Link> and see which computer gave each answer, and whether a word was changed since. <code>first.signed</code> is the signature by itself, or <code>None</code> from a computer that doesn&apos;t sign.</p>
          <p>A program written for openai&apos;s client keeps its calls. It changes its import and the name of the model:</p>
          <Code lang="python" copy>{PY_SWAP}</Code>
          <p>An agent written in Python takes it too. <code>AsyncOpenAI</code> stands where openai&apos;s own async client would, with tools and streaming, and many questions can be on their way at once. In the OpenAI Agents SDK:</p>
          <Code lang="python" copy>{AGENT_PY}</Code>
          <p>That SDK sends a record of every run to OpenAI unless its tracing is off, so the example turns it off. LangChain takes <code>ChatOpenAI(model=&quot;auto&quot;, api_key=&quot;none&quot;, client=OpenAI().chat.completions, async_client=AsyncOpenAI().chat.completions)</code>, and Pydantic AI takes <code>OpenAIProvider(openai_client=AsyncOpenAI())</code>. Tried with versions 0.30, 1.8 and 2.84 of the three. The name a framework gives itself in its headers is not passed on. A desk of your own serves this.</p>
          <p>Chat goes this way, whole or with <code>stream=True</code>, with <code>tools</code> and the other settings. What the program says about its own user (<code>user</code>, <code>metadata</code>) is left out, and a key it had before is not read and not sent. <code>client.models.list()</code> names the models. A chat comes whole with every call, so the computer that answered last is asked first. With <code>extra_body=&#123;&quot;signed&quot;: True&#125;</code>, <code>answer.signed</code> is that computer&apos;s <a href="#signed">signature</a>, checked on yours; it covers the system message too. One request here is 16 KB at the most; a desk of your own takes up to 64 with <code>--longest-question 64</code>. A library that brings openai&apos;s client with it uses <code>orrery router --paid-by</code> as its address instead, below.</p>
          <p>Every desk serves the file with its own address in it: <code>curl -sO https://desk.example.com/ask.py</code>. Hand in <code>invite=</code> where the desk answers only some people, and <code>session=</code> with a session of the <code>requests</code> package that pays x402 where it charges. When there is no answer, <code>NoAnswer</code> says why. The <code>cryptography</code> package does the sealing where it is installed; without it the file does the same in plain Python.</p>
          <h3 id="javascript">From an AI SDK in JavaScript</h3>
          <p>A program that uses OpenAI&apos;s or Anthropic&apos;s SDK keeps it and adds one option. <code>npm i orrery-node</code>, then:</p>
          <Code lang="js" copy>{DESK_SDK}</Code>
          <p>That is one word: <code>new OpenAI(sealed(&apos;orrerynode.com&apos;))</code>, with <code>sealed</code> from {PKG}. It makes those same two options, and <code>new Anthropic(…)</code> and the AI SDK&apos;s <code>createOpenAI(…)</code> take it too.</p>
          <p>The address the SDK would have called is not called. Each request is sealed inside your program to a node&apos;s key in its listing on Solana, and what comes back is what the SDK expects: whole or streamed, with tool calls, in the forms of <code>/chat/completions</code>, <code>/responses</code> and Anthropic&apos;s <code>/messages</code>. Any SDK that takes a <code>fetch</code> of its own works the same way. The key you give the SDK stays in your program. This site pays for five requests every ten minutes, each up to 16,384 bytes; for an app of your own, name a desk of your own.</p>
          <p><code>model: &apos;auto&apos;</code> sends every request to a model the site pays for, whatever your code names; leave it out and the names in your code count. Pass <code>invite</code> where a desk answers only some people. Where it charges, pass <code>pay</code> with a wallet that holds USDC, and <code>perDay</code> for the most it spends in a day.</p>
          <p className="d-note">Visitors trust your page with what they type into it, as they do any page. The script is served as it was written, so they can read what it does. Its channels are kept in <code>~/.orrery/desk</code>: up to 1.17.0, keep that folder on a disk that outlives a restart.</p>
          <h3>One wallet for a whole team</h3>
          <p>A desk pays for the AI tools on everybody&apos;s computer. Name the people who may use it, and print an invite for each:</p>
          <Code lang="bash" copy>{TEAM_OWNER}</Code>
          <p>Send each person their own line. They need no wallet and no account:</p>
          <Code lang="bash" copy>{TEAM}</Code>
          <p>Tools use the address they always use, <code>http://127.0.0.1:7171/v1</code>: chat in the forms of OpenAI, Claude and Codex, streamed or whole, and <code>orrery ask</code>. Each request is sealed on that computer to the node that answers, so your desk pays for work it cannot read. A name or an e-mail address a tool adds about its user is taken out first. <code>--model</code> sends every request to one model, whatever the tool names.</p>
          <p>An invite is a name and a code made of your desk&apos;s wallet, so the desk stores none and a new server knows them all. It is typed once and kept in <code>~/.orrery/invites.json</code> on that person&apos;s computer; <code>orrery ask --paid-by desk.example.com</code> uses it too. Start the desk without a name and that invite opens nothing any more; a new one for the same person is a new name, like <code>ana-2</code>. Without an invite the desk answers nobody, and it says nothing about its models. Your desk sees who asks and how often. The node that answers does not.</p>
          <p><code>--per-visitor</code> counts each person on their own, and the log holds no names. One request can be 64 KB at the most, with <code>--longest-question 64</code>; a coding agent that reads whole projects sends more than that and wants a router with a wallet. So does a request for a checked enclave: here it is refused, never sent without one.</p>
          <h3>Private AI for the holders of a token</h3>
          <p>A desk can answer the holders of a token, any token on Solana. A wallet with 0.01% of the supply gets 20 private questions a day, 50 from 0.1% and 100 from 1%, and your wallet pays for the answers, up to <code>--per-day</code>.</p>
          <Code lang="bash" copy>{HOLDERS}</Code>
          <p>On your page it is one more word, and a wallet in the visitor&apos;s browser does the rest:</p>
          <Code lang="html" copy>{HOLDERS_HTML}</Code>
          <p>A terminal shows what a wallet holds with <code>--holder</code>, and so do <code>orrery router</code> and <code>orrery mcp</code>:</p>
          <Code lang="bash" copy>{HOLDER}</Code>
          <p>A program that uses an AI SDK gives it the wallet, and its requests are sealed and paid for the same way:</p>
          <Code lang="js" copy>{HOLDER_SDK}</Code>
          <p>The wallet signs one line of text a day, and nothing moves. The desk reads on Solana what it holds and signs the day&apos;s passes blind, as <a href="https://www.rfc-editor.org/rfc/rfc9497" rel="noopener noreferrer" target="_blank">RFC 9497</a> describes: it never sees the passes it signs. Each question then comes with one of them. It says that a holder is asking and not which one, and a proof makes sure everybody&apos;s were signed with the same key.</p>
          <p className="d-note">Like any website, the desk still sees the internet address, when the wallet signs and when a question comes. The fewer holders ask in a day, the smaller the crowd each of them is in.</p>
          <h3>Charge for an answer</h3>
          <p>A desk can charge instead of giving. It answers HTTP 402 with its price, the client signs one transfer in USDC, and the desk sends it to Solana once the answer has begun. This is <a href="https://github.com/coinbase/x402" rel="noopener noreferrer" target="_blank">x402</a>, so whoever pays needs no account and no key from you. No answer, no charge.</p>
          <Code lang="bash" copy>{CHARGE}</Code>
          <p>They ask with a wallet that holds USDC. It needs no SOL:</p>
          <Code lang="bash" copy>{CHARGED}</Code>
          <p><code>--most</code> (0.05 dollars) is the most <code>ask</code> pays for one answer, and <code>--per-day</code> (1 dollar) is what a router spends in a day. A program of your own pays through any x402 client, with the desk&apos;s <code>ask.js</code>: <code>{'await ask(question, { fetch: wrapFetchWithPayment(fetch, client) })'}</code>. You pay the node out of what comes in and keep the difference. The network fee of each payment is the desk&apos;s, 0.00001 SOL, so its wallet needs a little of that too.</p>
          <p className="d-note">The desk is paid and cannot read the question. The node reads it and is not told who paid. The transfer is on Solana, so anybody can see that this wallet paid this desk, and not what for.</p>
          <p>Part of every payment can go to ${TICKER}: <code>orrery desk --charge 0.02 --burn 50</code> buys it on the market with half of each payment and burns it, from the desk&apos;s own wallet. It buys once ten cents have come together, and no answer waits for it. The market writes that transaction, so the desk has Solana try it first and signs only when no more than the USDC due leaves and the ${TICKER} arrives. The desk&apos;s page lists the last five, each with the transaction of the buy and of the burn. What is left of a payment has to cover <code>--per-answer</code>.</p>
          <p>A part can also go to the people who hold a token, in USDC. <code>orrery desk --charge 0.02 --to-holders 20</code> sets aside 20% of each payment for the holders of ${TICKER}, or of your own token when the desk runs with <code>--holders &lt;token&gt;</code>. They sign nothing and claim nothing. Once a day, at a moment nobody is told beforehand, the desk reads from Solana who holds how much and divides what has come together, from a dollar. A wallet is sent its part once it is worth ten cents, into the USDC account it already has; until then it adds up. Pools and program vaults hold tokens for others, so they take no part, and neither does the desk&apos;s own wallet. <code>--not-to &lt;wallet,…&gt;</code> leaves out others, like an exchange&apos;s or your team&apos;s, and the desk&apos;s page names them. The desk&apos;s page lists what was sent, each transfer with its transaction. This needs a Solana RPC that lists the holders of a token, and a folder that stays: <code>~/.orrery/desk</code> keeps what each wallet is due.</p>
          <h3>On a server that keeps nothing</h3>
          <p>A desk needs no disk, so it runs on any host that starts Node 22 and hands it a secret. Put the secret key of a wallet in <code>ORRERY_WALLET_KEY</code>, the list from a keypair file or base58, and use this as the start command:</p>
          <Code lang="bash" copy>{DESK_HOST}</Code>
          <p>It listens on <code>PORT</code> when the host sets one. After a restart it finds the channels it opened before on Solana, asks each node for the last payment it holds and goes on from there, so there is no second deposit. An answer that was cut by the restart is signed for with the next question. While a new version takes over from the old, both can answer from the same channels.</p>
          <p className="d-note">Give it a wallet of its own with only what you mean to spend: whoever runs the host can read its secrets. Without a disk the desk forgets what it paid today, so <code>--per-day</code> starts again after a restart. If your host writes the visitor&apos;s address in a header of its own, name that one, like <code>--behind-proxy cf-connecting-ip</code> behind Cloudflare.</p>

          <h3 id="apps">In a web app, paid by its users</h3>
          <p>An app in a browser needs no API key and no server for this. It imports one file and asks whoever uses it for some answers:</p>
          <Code lang="js" copy>{APPS}</Code>
          <p><code>connect()</code> opens a window of orrerynode.com. The person says there how many answers the app may use, and they come from <Link href="/key">a key that person paid for</Link>. The app is handed as many signed numbers, each good for one answer. It never sees the key, and with none left it asks again. The question is sealed on the app&apos;s page to the node that answers it, so neither orrerynode.com nor your server reads it on the way. <Link href="/apps">Try it</Link>.</p>
          <p><code>ask()</code> takes <code>model</code>, <code>instructions</code>, <code>on</code> for the words as they come, <code>conversation</code> for a follow-up, <code>turns</code> for what was said before, and an <code>AbortSignal</code> as <code>signal</code>. The OpenAI library in a browser takes the same thing whole: <code>{'new OpenAI({ ...ai, dangerouslyAllowBrowser: true })'}</code>, for text messages, streamed or not. Which model answers is said to <code>connect()</code>, as <code>model</code>. When there is no answer the error has a <code>code</code>: <code>blocked</code>, <code>refused</code>, <code>closed</code>, <code>empty</code> or <code>no_answer</code>.</p>
          <H2 id="routes" n={n('routes')}>Models and routes</H2>
          <p>Model names are the ones providers list. <code>orrery models</code> prints every model on the network with its cheapest price and how many providers serve it; <code>orrery providers</code> prints every listing with what the chain says about it and whether its model server answers.</p>
          <Code lang="bash">{MODELS}</Code>
          <p>Add one word after the model name, or send the header <code>x-orrery-route</code>:</p>
          <table className="d-table">
            <thead>
              <tr><th>Suffix</th><th>Route</th><th>Picks</th></tr>
            </thead>
            <tbody>
              <tr><td><code>(none)</code></td><td>auto</td><td>a blend of expected cost, first-token time and reputation, among providers above your reputation floor</td></tr>
              <tr><td><code>:cheap</code></td><td>price</td><td>lowest expected cost for this request</td></tr>
              <tr><td><code>:floor</code></td><td>price</td><td>the same as <code>:cheap</code></td></tr>
              <tr><td><code>:fast</code></td><td>speed</td><td>fastest first token this router has measured</td></tr>
              <tr><td><code>:trusted</code></td><td>reputation</td><td>highest reputation: USDC settled on chain, number of redemptions, age, bonded ${TICKER}, and this router&apos;s own success rate</td></tr>
              <tr><td><code>:private</code></td><td>privacy</td><td>only providers whose enclave this router verified; the request is sealed</td></tr>
              <tr><td><code>:burn</code></td><td>burn</td><td>only nodes that pledge a share of what they earn to buying and burning ${TICKER} and that this router has seen keep the pledge on chain, the largest share first</td></tr>
              <tr><td><code>:near</code></td><td>near</td><td>a node on your own network first, the one giving your wallet the larger holder price first, then the fastest and cheapest of the rest; a model no node there serves is still answered</td></tr>
              <tr><td><code>:lan</code></td><td>your network only</td><td>only nodes on your own network, the same as the header <code>x-orrery-lan-only</code>; it goes before a route, as in <code>:lan:cheap</code></td></tr>
              <tr><td><code>:holder</code></td><td>holder price</td><td>only nodes that give your wallet its ${TICKER} holder price; it goes with the others, as in <code>:holder:cheap</code></td></tr>
              <tr><td><code>:open</code></td><td>open weights</td><td>only nodes whose price list states where the model&apos;s weights come from; it goes with the others, as in <code>:open:cheap</code></td></tr>
              <tr><td><code>:original</code></td><td>original weights</td><td>only nodes that state the original weights, not a quant or a fine-tune made from another model</td></tr>
              <tr><td><code>:root-1db62946</code></td><td>these weight files</td><td>only nodes that state a files root starting with those hex digits (8 to 64, as <code>orrery provider weights</code> prints it): the very same files, whoever serves them; it goes with the others, as in <code>:root-1db62946:cheap</code></td></tr>
            </tbody>
          </table>
          <p>A route&apos;s own name works as a suffix too: <code>:auto</code>, <code>:price</code>, <code>:speed</code>, <code>:reputation</code>, <code>:privacy</code>.</p>
          <p>Headers keep a request private too, for a tool that sets headers but not the model name:</p>
          <table className="d-table">
            <thead>
              <tr><th>Header</th><th>What it does</th></tr>
            </thead>
            <tbody>
              {PRIVATE_HEADERS.map(({ header, does }) => (
                <tr key={header}><td><code>{header}</code></td><td>{does}</td></tr>
              ))}
            </tbody>
          </table>
          <p>Every answer sealed to an enclave says which one and when your router last checked it, in <code>x-orrery-enclave</code>, <code>x-orrery-enclave-image</code>, <code>x-orrery-enclave-verdict</code> and <code>x-orrery-enclave-checked</code>. <Link href="/private">/private</Link> lists what each tells you.</p>
          <p>Every answer from a node that states its weights for the model carries them in <code>x-orrery-weights</code> (<code>source=…; revision=…; sha256=…; root=…; license=…</code>, and <code>derivedFrom=…</code> for a derived build), as that node states them on its price list, whose hash is on chain. Your router keeps them beside each answer in its log: <code>orrery spend --by weights</code> splits your spending into the original weights, derived builds and nodes that state none, and the router console shows the same split under your week of spending. <code>orrery spend --by root</code> goes one step further and puts the answers from each set of weight files on its own row, named the way you ask for them again (<code>gpt-oss-120b:root-1db62946</code>).</p>
          <p>The router tries the top three providers in order, so a slow or failing one is skipped without your tool noticing. Pin one provider with the header <code>x-orrery-provider: &lt;first characters of its address&gt;</code>. For a job that no one of them should have all of, <a href="#scatter">scatter it</a>.</p>

          <H2 id="pay" n={n('pay')}>How you pay</H2>
          <p>The first request to a provider opens a payment channel: your wallet moves a deposit into an account only the channel controls. From then on the session key on your computer signs a running total after every answer, an 88-byte voucher: <code>orrery/voucher/1</code>, the channel, the total, and a hash chain over every answer&apos;s usage.</p>
          <ul>
            <li>The router prices every answer itself from the provider&apos;s published price list and pays the smaller of its number and the provider&apos;s.</li>
            <li>A provider serves the next request only once the previous one is paid, so it is never owed more than one answer, and you never pay for an answer you did not get.</li>
            <li>The provider redeems the highest total whenever it likes. The program pays the difference to the provider&apos;s own token account and nowhere else.</li>
            <li>When what is left in a channel falls under <code>--top-up-below</code>, the router asks your wallet to add another deposit. <code>--daily-cap</code> stops all spending for the day.</li>
          </ul>

          <H2 id="channels" n={n('channels')}>Your channels</H2>
          <p>Closing takes two steps so a provider cannot be cheated out of its last answer: you start the close, the provider gets a grace period (one hour) to redeem what you signed, then everything left comes back to you. A provider can also release a channel at any time, which returns the rest at once.</p>
          <Code lang="bash">{CHANNELS}</Code>
          <p><code>orrery bill</code> proves what was spent. Every answer your router pays for goes into one hash, and the program keeps that hash when a node cashes. Your router writes each of those answers down as a line on your computer; this makes the hash again from the lines and says whether it is the one on Solana:</p>
          <Code lang="bash">{BILL}</Code>
          <p>The file has models, token counts and prices, and no question and no answer. A line that was changed, added or taken out gives another hash, and <code>--check</code> names the line and exits 1. Somebody with no terminal can drop it on <a href="/bill">/bill</a>, which reads it in the browser. <code>--desk</code> is the same for what an <code>orrery desk</code> paid. The lines begin with the first answer after you update from 1.17.0 or earlier; what was paid before that stands as one total in front of them.</p>

          <H2 id="provide" n={n('provide')}>Run a provider</H2>
          <p>Put a provider node in front of any OpenAI-compatible server: vLLM, SGLang, Ollama, llama.cpp, or API capacity you hold. Routers anywhere can then pay you per answer. There is no application, no stake to post and nobody who can delist you.</p>
          <ol className="d-steps">
            <li><b>Serve a model</b> locally with an OpenAI-compatible server, or have an API key. With Ollama open and no model in it, <code>orrery join</code> asks once and has it download one that fits the computer.</li>
            <li><b>Make it reachable</b> at a public HTTPS URL (a reverse proxy, a tunnel, or a host with a public IP), or through a node that has one: <code>npx -y orrery-node join</code> does that and every other step here in one command. Routers call <code>/v1/manifest</code>, <code>/v1/chat/completions</code> and <code>/orrery/voucher</code> on it.</li>
            <li><b>Write</b> <code>provider.json</code> with your prices (next section).</li>
            <li><b>Register</b>, then <b>start</b> the node. <code>orrery provider init</code> writes <code>provider.json</code> for you, with your wallet in it.</li>
          </ol>
          <Code lang="bash" copy>{PROVIDE}</Code>
          <p>Registering lists you on chain with your endpoint and the sha-256 of your price list; routers ignore a price list that does not match it. Your wallet stays cold: the node runs on its own key (created at <code>~/.orrery/provider/node.json</code>), which can redeem and post enclave claims but never touches what you have earned. Send the node key about 0.01 SOL for redemption fees. Redemptions go straight to your wallet&apos;s USDC account. To change prices or the URL, edit the file and run <code>register</code> again; it updates the listing.</p>
          <p>The wallet can be somewhere else, and the node stays open while its prices change. Edit the prices or add a model, and start the node again: it goes on selling at the prices Solana has, and the new ones wait for the wallet the node is listed under. Sign them on your node&rsquo;s page, <code>orrerynode.com/address/&lt;its listing&gt;</code>, in any browser that has that wallet, your phone&rsquo;s too, or run <code>register</code> where the wallet&rsquo;s file is. The node sees the signature and switches by itself. In between it never serves a list routers would refuse.</p>
          <Code lang="upstreams">{UPSTREAMS}</Code>
          <p>What the node earns is paid in USDC to its own wallet, a file on that computer. <code>orrery withdraw --to &lt;address&gt;</code> sends it to any Solana address, such as the wallet on your phone: all of it, or <code>--amount 12.5</code> of it. It shows where the money goes and asks first. When the wallet has no SOL, the node&rsquo;s own key pays for the transfer.</p>
          <p>To stop for good, <code>orrery leave</code> does it in one command: the listing on Solana closes, so routers send nothing new; the node finishes the answers it is giving and stops, and no longer starts with the computer; and everything signed to it is paid out to its wallet. It says so and asks first. Nothing is deleted, and <code>orrery join</code> opens the same listing again without paying its rent a second time.</p>
          <p><code>orrery join --always-on</code> hands the node to your computer: launchd on a Mac or systemd on Linux starts it again after a restart and whenever it stops, for your own user. It does so on Windows too, with Task Scheduler and without administrator rights. Its log is <code>~/.orrery/node.log</code>, and <code>orrery join --always-on off</code> ends it. <code>npx -y orrery-node@latest join --always-on</code> moves it to a newer release: it takes along everything the node was started with, and puts the old one back if the new one does not answer. A node that is told to stop, by Ctrl-C or by the computer, finishes the answers it is giving and has each one signed for before it goes, within 18 seconds. <code>orrery join --carry</code> lends the address of a node that has one to nodes that have none, and keeps that in its settings; <code>--carry off</code> ends it. On a server, any process manager does. A systemd unit:</p>
          <p>Moving the node to another computer is copying a folder. Stop it, copy <code>~/.orrery</code> into the home folder of the new computer, and type <code>orrery join</code> there: the same listing, the same wallet, the same prices, and no listing to pay for a second time. A node whose old computer still runs it says so and does not start, because two at once would share its questions out between them, and it finds its wallet when the home folder has another name.</p>
          <p>Is it on? Your node&rsquo;s page, <code>orrerynode.com/address/&lt;its listing&gt;</code>, opens on any phone and says whether the network reaches it, when it was last asked, and, when it is off, the line that brings it back. <code>orrerynode.com/api/node/&lt;its listing&gt;</code> says the same to a program: 200 while the node is on, 503 while it is off or its model server turns questions away, so any uptime monitor can tell you when it goes. A node can be up while the model behind it is not: then its page says so, with since when, and nobody is sent to it until it answers. The site asks every node twice a minute whether it is there, and one that was off is found again within two minutes.</p>
          <Code lang="/etc/systemd/system/orrery-provider.service" copy>{SYSTEMD}</Code>
          <p>Watching your money needs no other tool. The first answer a router pays for is said in the log as it happens, with the model, the amount and when it reaches your wallet, and stays in <code>orrery provider status</code>. Each payout goes straight from a router&apos;s channel to your wallet&apos;s USDC account, and a few seconds later the node reads that transaction back from the chain and says in its log what arrived and what the wallet then held; give it a webhook in <code>notify</code> and that line is posted there too, under the fields Slack and Discord webhooks read. If a payout round fails (most often a node key with no SOL for the fee), the console and <code>orrery provider status</code> say why until a round goes through, and the webhook hears it once. Small amounts wait until a channel holds five cents, or until its router closes it, so fees never eat a payout; your first payout goes out at once. Just after midnight UTC the log closes the day with one line of books, and on the 1st the month that ended with another. A node also says how soon it begins to answer, from a question reaching it to its first word, for each model: at the end of each <code>served</code> line, in <code>orrery provider status</code> (and its <code>--json</code>) and on the console. The demo here asks the nodes that begin sooner more often, so where that wait is long the node says what helps. The console at <code>http://127.0.0.1:&lt;port&gt;/</code> shows the same, and the terminal has it too:</p>
          <Code lang="bash" copy>{BOOKS}</Code>
          <p>An agent hands the model its tools with every step, and some model servers turn such a request away whole. A node says which of its models cannot use tools, on <code>/health</code>, in <code>orrery provider check</code> and in <code>orrery provider status</code>: routers send requests with tools to nodes that can, and count nothing against the others. For agents to come to you, use a model with the &quot;tools&quot; tag in Ollama, <code>--enable-auto-tool-choice</code> with a <code>--tool-call-parser</code> in vLLM, or <code>--jinja</code> in llama.cpp.</p>
          <p className="d-note">Only standard chat fields (messages, sampling settings, tools, response format and how long to think) reach your upstream. Fields that would let a caller spend your key on something your price list does not cover, such as fallback model lists, plugins or provider routing, are dropped, and so is <code>n</code>.</p>

          <H2 id="provider-config" n={n('provider-config')}>provider.json</H2>
          <Code lang="provider.json" copy>{PROVIDER_JSON}</Code>
          <table className="d-table">
            <thead>
              <tr><th>Field</th><th>Meaning</th></tr>
            </thead>
            <tbody>
              <tr><td><code>name</code>, <code>region</code></td><td>shown to routers and in <code>orrery providers</code></td></tr>
              <tr><td><code>listen</code>, <code>host</code></td><td>local port (default 7272, or <code>PORT</code>) and bind address (default 0.0.0.0)</td></tr>
              <tr><td><code>publicUrl</code></td><td>the HTTPS address routers use, up to 120 characters, written on chain</td></tr>
              <tr><td><code>through</code></td><td>instead of <code>publicUrl</code>: the HTTPS address of a node that carries others. Yours opens four WebSocket connections to it, signed with its node key, and is listed at <code>&lt;that address&gt;/n/&lt;your node key&gt;</code>. Requests that come that way must be sealed to your node&apos;s key, so one in the clear is refused with <code>door_sealed</code>, and your console and books are not served there</td></tr>
              <tr><td><code>carry</code></td><td>on a node with an address: <code>true</code>, or <code>{'{ "nodes": 16, "gbPerDay": 5 }'}</code> with other limits, lets nodes without one be reached through yours. It passes requests on only to nodes listed on Solana at your address, and sees which node was asked, how much and when, never the words</td></tr>
              <tr><td><code>rpcUrl</code>, <code>settleMint</code></td><td>Solana RPC and the settlement mint (mainnet USDC)</td></tr>
              <tr><td><code>wallet</code> or <code>authority</code></td><td>the wallet that owns the listing and receives redemptions (a file, or just its address)</td></tr>
              <tr><td><code>nodeKey</code> or <code>nodeKeyEnv</code></td><td>the node&apos;s own key: a file path, or an environment variable holding the JSON key</td></tr>
              <tr><td><code>dataDir</code></td><td>where the node keeps vouchers until it redeems them; keep it on a disk that survives restarts</td></tr>
              <tr><td><code>upstream.baseUrl</code></td><td>your OpenAI-compatible server. On an enclave node, one in the same confidential VM (<code>http://127.0.0.1:8000/v1</code>, or a container beside the node): the node opens each sealed prompt inside the enclave and passes it here, so <code>orrery provider check</code> fails an address on another machine and notes one on a private network</td></tr>
              <tr><td><code>upstream.apiKey</code> / <code>apiKeyEnv</code></td><td>the upstream key, inline or (better) from an environment variable</td></tr>
              <tr><td><code>upstream.headers</code>, <code>upstream.body</code></td><td>extra headers, and fixed fields you add to every upstream call yourself. <code>reasoning_effort</code> among them is what counts when whoever asks says nothing about it. Behind OpenRouter, <code>{'{ "provider": { "zdr": true } }'}</code> has it ask only servers it lists as storing neither the question nor the answer; <code>orrery provider check</code> says when it is missing</td></tr>
              {TEE_ROWS.map(({ key, does }) => (
                <tr key={key}><td><code>{key}</code></td><td>{does}</td></tr>
              ))}
              <tr><td><code>tee.renew</code></td><td><code>true</code> on an enclave node that should keep its claim on chain going itself: the node reads its listing once an hour and, inside the claim's last day, posts a new week-long claim from its node key (a transaction fee each week). Without it the node says in its log when the claim runs out, a day ahead, and routers stop sealing <code>:private</code> requests to it from then until <code>orrery provider attest</code></td></tr>
              <tr><td><code>tee.sealedOnly</code></td><td><code>true</code> on an enclave node that should answer only requests sealed to the enclave key its hardware report names: a prompt in the clear, or sealed only to the node key, is refused with <code>sealed_only</code> before it is served, and a router that verified the enclave sends it again sealed</td></tr>
              <tr><td><code>upstream.cacheSalt</code></td><td>each chat request reaches the model server with a <code>cache_salt</code> made for the wallet that paid, so its prompts share cached prefixes only with that wallet&apos;s own and no other wallet can time a guess at them. A node does it by itself in front of vLLM and SGLang; <code>true</code> does it for another server that takes the field. In front of any other server of your own it answers a prompt somebody else had sent no sooner than a new one, and <code>false</code> does neither</td></tr>
              {PAYMENT_ROWS.map(({ key, does }) => (
                <tr key={key}><td><code>{key}</code></td><td>{does}</td></tr>
              ))}
              <tr><td><code>enclaved</code></td><td>Models answered in an enclave somebody else runs, which your node sells and cannot read. <code>by</code> names the enclave, <code>apiKeyEnv</code> the environment variable with your key there, and <code>models</code> lists what you sell, each with an <code>enclaveModel</code>, its name there. No GPU, no model server: <code>upstream</code> and <code>models</code> can be left out. Every router checks the enclave itself before it seals a question to it, and <code>orrery provider check</code> shows you what they find. Selling the use of their enclave is between you and whoever runs it, so have their yes first</td></tr>
              <tr><td><code>models[].id</code></td><td>the name routers ask for</td></tr>
              <tr><td><code>models[].upstreamModel</code></td><td>the name your upstream knows it by, if different</td></tr>
              <tr><td><code>models[].price</code></td><td>USDC base units per million tokens: <code>120000</code> is $0.12</td></tr>
              <tr><td><code>models[].maxOutput</code>, <code>context</code></td><td>caps per request; the router reserves at most <code>maxOutput</code> tokens of payment</td></tr>
              <tr><td><code>redeem.everySecs</code>, <code>minUnits</code></td><td>how often to cash vouchers, and the smallest amount worth a transaction</td></tr>
              <tr><td><code>redeem.maxWaitDays</code></td><td>7 unless you name another number: a smaller amount goes to your wallet anyway once it has waited that many days, from $0.002 up, so a node that is asked now and then is paid too; <code>0</code> leaves it waiting for <code>minUnits</code></td></tr>
              <tr><td><code>redeem.closeFinished</code></td><td>on unless <code>false</code>: once a payer has started closing a channel and the grace period is over, the node redeems it and sends the close itself, so the rest of the deposit and the rent go back to that wallet without a second signature (one transaction fee from the node key)</td></tr>
              <tr><td><code>holder.tiers</code></td><td>optional holder prices: <code>share</code> of the network token&apos;s supply and <code>off</code> the list price, both in basis points</td></tr>
              <tr><td><code>notify.url</code> / <code>urlEnv</code></td><td>optional webhook (Slack, Discord or your own) that gets one line when a router pays your node for its first answer (as <code>firstAnswer</code>), one when routers stop checking your node for ten minutes and one when they are back (as <code>outside</code>), one with how long your computer was asleep, once it is awake again (as <code>asleep</code>), one when your model server has turned one of your models away three times in a row (or has said nothing but busy for half an hour) and one when that model answers again (as <code>model</code>), one each time a payout reaches your wallet, read back from the chain, and the day&apos;s books just after midnight UTC (the month&apos;s too on the 1st, with its totals as <code>month</code>), one line when the node key runs low on SOL for payout fees, while payouts still go through (as <code>lowFees</code>), and one when payouts start failing, with why (as <code>payoutFailed</code>); <code>orrery provider check</code> sends a test notice</td></tr>
              <tr><td><code>signAnswers</code></td><td>on unless <code>false</code>: the node signs an answer when whoever asks wants that, with its own key. The signature covers the words, the question as two hashes, the model and the time, and names nobody who asked</td></tr>
              <tr><td><code>keepAwake</code></td><td>on unless <code>false</code>: on a Mac, <code>orrery provider start</code> keeps the computer from falling asleep while the node runs, with macOS&apos;s own <code>caffeinate</code>. The display still turns off, and closing a laptop&apos;s lid still puts it to sleep</td></tr>
              <tr><td><code>keepLoaded</code></td><td>on unless <code>false</code>: Ollama puts a model out of memory after five minutes without a question, and a router waits about 20 seconds for the first word of a short answer. While the node runs, the model you sell stays in memory, so the question that ends a quiet hour is answered at once. It takes that model&apos;s memory the whole time. A model you put out yourself with <code>ollama stop</code> stays out until a question brings it back, and one you are using in Ollama is not pushed out for it</td></tr>
              <tr><td><code>slots</code></td><td>optional: how many answers the node streams from your model server at once. When all are answering, the next request waits for a free one, a ${TICKER} holder&apos;s ahead of those without a holder price; one that waits 30 s is turned away as busy before anything is owed, and its router asks the next node without counting it against yours. Unset: no limit. The number is on <code>/health</code>: a router started with <code>--at-once</code> sends several questions together only to a node that names one. In front of vLLM or SGLang, a node that sets none says 8.</td></tr>
              <tr><td><code>holderSlots</code></td><td>optional holder lanes: how many of the slots only answer wallets that get your holder price. Everyone else uses the rest, so the node keeps room for holders when it is full for everyone else. Needs <code>slots</code> and <code>holder</code>, and leaves at least one slot for everyone</td></tr>
              <tr><td><code>models[].holderContext</code></td><td>optional: longer prompts for holders. A wallet that gets your holder price may send that model a prompt of up to this many tokens; everyone else keeps its <code>context</code>, and a prompt clearly longer is refused before anything is owed, saying how many tokens holders can send. Above <code>context</code>; needs <code>holder</code>. Listed in your price list, so register again after setting it</td></tr>
              <tr><td><code>models[].holderMaxOutput</code></td><td>optional: longer answers for holders. A wallet that gets your holder price may ask that model for up to this many tokens out; everyone else keeps its <code>maxOutput</code>. Above <code>maxOutput</code>; needs <code>holder</code>. Listed in your price list, so register again after setting it. The node console and <code>orrery provider status</code> say it, and routers mark your node</td></tr>
              <tr><td><code>models[].holdersOnly</code></td><td>optional: <code>true</code> opens that model to wallets that get your holder price only, a holder-first model. Everyone else is refused before anything is owed (<code>holders_only</code>), and routers without a holder price do not ask for it. Listed in your price list, so register again after setting it; needs <code>holder</code></td></tr>
              <tr><td><code>models[].holdersFirstUntil</code></td><td>optional: a time (ISO 8601, UTC) until which that one model is open to ${TICKER} holders first, for a new model you add to a node already open to everyone. Until then it answers only wallets that get your holder price; anyone else is told until when before anything is owed (<code>holders_only</code>), the rest of your models stay open to all, and routers count that model as kept for holders and say when it opens. After it, it is open to everyone, routers within ten minutes. Not with <code>holdersOnly</code> on the same model. Listed in your price list, so register again after setting it; needs <code>holder</code></td></tr>
              <tr><td><code>holdersFirstUntil</code></td><td>optional: a time (ISO 8601, UTC, like <code>&quot;2026-12-12T00:00:00Z&quot;</code>) until which a new node is open to ${TICKER} holders first. Until then every model it serves answers only wallets that get your holder price; anyone else is told until when before anything is owed (<code>holders_only</code>), and routers treat your models as kept for holders. After it, they are open to everyone, routers within ten minutes. Listed in your price list, so register again after setting it; needs <code>holder</code></td></tr>
              <tr><td><code>holderHours</code></td><td>optional: hours of every day, in UTC, like <code>{'{ "from": "14:00", "to": "16:00" }'}</code> (they may run past midnight), when every model the node serves answers only wallets that get your holder price. Outside them it is open to every wallet. It goes on your price list, so a router without the holder price does not ask the node in them, and one asked anyway is refused before anything is owed (<code>holders_only</code>, with the time every wallet can ask again). Needs <code>holder.tiers</code>.</td></tr>
              <tr><td><code>keepPlaceSecs</code></td><td>optional, 1 to 20: how long a ${TICKER} holder&apos;s place stays held between the steps of a long job. After an answer to a request sent with <code>x-orrery-keep-place: 1</code> (more steps to come) from a wallet that gets your holder price, its slot stays held for it that long, still counted busy; its next step goes straight back in, ahead of anyone who arrived meanwhile. A place nobody comes back for is let go when the time runs out. A holder can also book a free slot before the first step of a job: its router signs <code>POST /orrery/book</code> with the channel&apos;s key (the router does it on <code>POST /orrery/book</code> with a model, or the <code>book</code> tool of <code>orrery mcp</code>, picking a node that gives the holder price and takes bookings), and the slot is held for it this long, its first request going straight in (<code>x-orrery-booked: 1</code>); the node holds at most as many bookings as <code>holderSlots</code>, one when that is unset. Needs <code>slots</code> and <code>holder</code></td></tr>
              <tr><td><code>perWalletPerMinute</code></td><td>optional, 1 to 100,000: how many requests your node takes from one wallet a minute. One past it is turned away as busy before anything is owed (<code>busy</code>, with <code>Retry-After</code>), so its router asks the next node; one turned away does not count. Listed in your price list, so register again after setting it: routers know the number their wallet gets before they ask, and ask your node after the others once they have had that many answers from it in a minute. Left out, no cap, as before</td></tr>
              <tr><td><code>holderPerWalletPerMinute</code></td><td>optional: a higher number of requests a minute for a wallet that gets your holder price, above <code>perWalletPerMinute</code>. A wallet without one that meets its cap is told what holders get. Needs <code>perWalletPerMinute</code> and <code>holder</code></td></tr>
              <tr><td><code>models[].kind</code></td><td>optional: <code>&quot;embeddings&quot;</code>, <code>&quot;rerank&quot;</code> or <code>&quot;speech&quot;</code> or <code>&quot;image&quot;</code> for a model that is not chat. Routers send it only that kind of request (<code>/v1/embeddings</code>, <code>/v1/rerank</code>, <code>/v1/audio/speech</code> or <code>/v1/images/generations</code>) and <code>/v1/models</code> shows it; your node refuses any other kind before anything is owed (<code>wrong_kind</code>). Left out, the model takes any request, as before. Listed in your price list, so register again after setting it</td></tr>
              <tr><td><code>models[].readFirstBy</code></td><td>optional, from 1.25.0, on a model with <code>&quot;kind&quot;: &quot;image&quot;</code>: the name of a chat model on your model server that reads each request before it is drawn. It says no to sexual pictures, real people, papers made to look real, and cruelty, and then nothing is drawn and nothing is owed (<code>picture_refused</code>). When it gives no answer, nothing is drawn either. Your log says that a request was turned down and not what was in it. It stays off your price list</td></tr>
              <tr><td><code>models[].weights</code></td><td>optional: where that model&apos;s weights come from, so <code>:open</code> and <code>:original</code> asks can reach it and every answer says which build gave it. <code>source</code> (where they are published, like <code>huggingface.co/meta-llama/Llama-3.3-70B-Instruct</code>), and if you like <code>revision</code>, <code>sha256</code>, <code>license</code>, <code>derivedFrom</code> (the model a quant or a fine-tune was made from) and <code>root</code>. <code>orrery provider weights &lt;folder&gt;</code> hashes the files you serve into <code>root</code>, and pointed at a Hugging Face snapshot it prints the whole statement to paste. <code>orrery provider check</code> and <code>orrery provider status</code> say what routers read of it.</td></tr>
            </tbody>
          </table>

          <H2 id="private" n={n('private')}>The private route</H2>
          <p>A provider running inside a hardware enclave (Intel TDX, AMD SEV-SNP, or TDX with NVIDIA confidential computing) posts a claim on chain: the enclave type, the measured image, the hash of its attestation report, and the key prompts are encrypted to. Claims expire within 30 days.</p>
          <p>A node can also sell what an enclave somebody else runs answers, and read none of it. The node passes on that enclave&apos;s papers: the report its chip signed and the public record of the build that made its image. Your router checks both itself, down to the source release on GitHub, and seals the question to the key in the report. The node learns who pays, the model, a size class and a token count. The answer comes back in one piece, because the length of each word on its own is enough to guess at a text; <code>--word-by-word</code> takes it as it is written instead. The answer names the enclave in <code>x-orrery-enclave-behind</code>.</p>
          <p>Before sealing anything, the router fetches the report and checks that it hashes to the on-chain claim, names the same key, has not expired, and, when you name some with <code>--enclave-images</code>, booted one of those images. It checks the hardware vendor&apos;s signature itself, for AMD SEV-SNP and Intel TDX, against the vendor&apos;s own root, with no service in between. The report proves which image booted, not what that image does. So a node also passes on GitHub&apos;s record of the build that made its image: which public repository, at which release, in a public log. Your router checks it and names it on every sealed answer (<code>x-orrery-enclave-source</code>). Real hardware whose image nobody accounts for gets nothing sealed, unless you name the image with <code>--enclave-images</code> or start with <code>--any-enclave-image</code>; <code>--enclave-sources owner/name</code> seals only to images from the repositories you trust. The image of an Intel TDX VM covers all five measurements in its quote, its kernel and command line included, and not the firmware alone; <code>orrery enclave verify --quote</code> prints them. Development reports are labeled and refused unless you pass <code>--allow-dev-enclaves</code>.</p>

          <H2 id="token" n={n('token')}>${TICKER}</H2>
          <p>The token is live on Meteora{CA ? <>, contract <code>{CA}</code></> : null}. Holding it lowers your price at every provider that publishes holder prices (next section). In the program it has one role: providers can bond it behind their listing, and routers count the bond as 10% of reputation. A bond is never slashed; unbonding returns it after seven days, only to the provider that posted it.</p>

          <H2 id="holders" n={n('holders')}>Holder pricing</H2>
          <p>A provider can publish holder prices next to its list prices: hold a share of ${TICKER}&apos;s supply and that provider charges you less. The token is the mint the program&apos;s admin sets once as its bond mint, so a tier means the same at every provider. {CA ? 'That mint is set, so holder prices are on.' : 'Holder prices switch on once the token exists and that mint is set.'}</p>
          <table className="d-table">
            <thead>
              <tr><th>You hold</th><th>At the seed provider</th></tr>
            </thead>
            <tbody>
              <tr><td>less than 0.1% of supply</td><td>the list price</td></tr>
              <tr><td>0.1% or more</td><td>20% less</td></tr>
              <tr><td>1% or more</td><td>35% less</td></tr>
            </tbody>
          </table>
          <ul>
            <li>Your router reads your wallet&apos;s ${TICKER} balance (its associated token account) and the token&apos;s supply from chain, ranks providers by the price you will actually pay, and signs at that price. Its console and <code>/orrery/status</code> say where you stand: &ldquo;You hold 0.5000% of ${TICKER}&apos;s supply: 20% off at Halo Compute. 0.5000% more gets you 35% off there.&rdquo;</li>
            <li>The provider reads the same two numbers for the wallet that opened the channel and charges the same. Both use one integer formula: <code>floor(price × (10000 − off) / 10000)</code>.</li>
            <li>The tiers sit inside the provider&apos;s price list, whose sha-256 is on chain. A provider that lists holder prices and does not apply them still gets paid its own number, and your router counts the miss against its success rate.</li>
            <li>The settlement program does not change and still takes 0%. A holder price is a discount the provider gives.</li>
            <li><code>orrery provider init</code> writes these same tiers into every new provider.json, so holder prices are on unless you take them out (<code>--no-holder-prices</code>, or edit <code>holder</code> before you register).</li>
            <li>A node that sets <code>slots</code> (how many answers it streams at once) puts holders first when every slot is answering: the next free slot goes to the waiting request with the largest holder discount, then to the rest in the order they came. With <code>holderSlots</code> some of those slots are holder lanes: only holders use them, so a holder gets an answer from a node that is full for everyone else. A request turned away as busy while a holder lane stood free is told so (<code>x-orrery-holder-slot-free</code>), and <code>orrery provider status</code> counts it; a router turned away by every node names the ones that kept a slot free for holders.</li>
            <li>Holders keep their place between the steps of a long job: send <code>x-orrery-keep-place: 1</code> with a step that has more after it, and a busy node that sets <code>keepPlaceSecs</code> holds your slot for that long after the answer (<code>x-orrery-place-held</code> says how many seconds). Your router sends the next step for that model back to that node, even past one it would rank higher, and the step goes straight back in, ahead of anyone who arrived meanwhile; its answer says so (<code>x-orrery-place-resumed: 1</code>). In <code>orrery mcp</code>, <code>keep_place: true</code> on the ask tool asks for it.</li>
            <li>Node operators who hold $OREY win ties: when the nodes at the top of a route cannot be told apart (the same cost for your request, first tokens within a tenth of each other, the same standing), your router asks the one whose operator's wallet holds $OREY first, and the answer says so (<code>x-orrery-operator-tiebreak: 1</code>). A cheaper or faster node still comes first. The router reads an operator's holding only for tied nodes, at most once every 30 minutes.</li>
            <li>Apps can open their own features to holders with the same check: the user's wallet signs <code>orrery-holder-check|&lt;app&gt;|&lt;time in ms&gt;</code>, and the app sends <code>{'{'} wallet, app, at, signature {'}'}</code> (signature in base64url) to <code>POST /orrery/holder-check</code> on its router. The router checks the signature, that the time is within two minutes and the wallet's $OREY on chain, and answers <code>{'{'} holder, share, needs {'}'}</code>; 0.01% of the supply counts unless the app asks for more with <code>minShareBp</code>. A proof made for one app does not open another. From JavaScript, <code>holderCheckProof(wallet, app)</code> signs the proof with a Keypair or a browser wallet&apos;s <code>signMessage</code>, and <code>checkHolder(routerUrl, proof)</code> asks the router; both come from <code>orrery-node</code>.</li>
            <li>Holders send longer prompts where a node takes them: <code>&quot;holderContext&quot;</code> on a model in its price list lets a wallet that gets its holder price send a prompt of up to that many tokens, above the <code>context</code> everyone else gets. Your router measures a long prompt against that length at those nodes when your wallet gets their holder price, so a long document goes where it fits; without it, the error for a prompt too long adds how many tokens holders can send to that model and at how many nodes. Your agent sees it before it sends one: <code>/v1/models</code> gives the model <code>holder_context</code>, and <code>orrery models</code> and the <code>orrery mcp</code> models tool say it. <code>orrery doctor</code> and the <code>orrery mcp</code> status tool name the nodes on the map that take longer prompts from holders, and whether your wallet can send that many there: &ldquo;Long Bench takes up to 4,096 tokens in on qwen3-roomy (1,024 from others); your wallet can send that many at it&rdquo;.</li>
            <li>Holders get longer answers where a node offers them: <code>&quot;holderMaxOutput&quot;</code> on a model in its price list lets a wallet that gets its holder price ask for up to that many tokens out, above the <code>maxOutput</code> everyone else gets. Your router lets a holder wallet ask for that many there and pays for them, and its console marks the node: &ldquo;longer answers for $OREY holders: up to 8,192 tokens out on qwen3-long (2,048 for others), your wallet gets them&rdquo;. Your agent sees it before it asks, and <code>orrery doctor</code> and the <code>orrery mcp</code> status tool name those nodes too: <code>/v1/models</code> gives the model <code>holder_max_output</code>, and <code>orrery models</code> and the <code>orrery mcp</code> models tool say it.</li>
            <li>Both show up where you look at what holding did. Your router&apos;s console marks a request that went past what other wallets get at its node (&ldquo;2,608 tokens in, past the 1,024 other wallets can send, for holding ${TICKER}&rdquo;, or the tokens out past what they get), and <code>orrery spend --holder</code> and <code>/orrery/spend</code> count those answers. A node&apos;s console marks each one on its list of answers, and its console and <code>orrery provider earnings</code> count them: &ldquo;One of these answers took a prompt longer than other wallets can send, because the wallet holds ${TICKER}.&rdquo; Both sides work it out from what they already keep: the router from the node&apos;s price list and its own log, the node from its own file.</li>
            <li>Your agent sees per-wallet caps before it asks too: <code>/v1/models</code> gives a model at nodes that take more requests a minute from holders <code>holder_wallet_cap</code>, and <code>orrery models</code> and the <code>orrery mcp</code> models tool say &ldquo;$OREY holders can send up to 5 requests a minute at 1 node (2 for others), your wallet can&rdquo;.</li>
            <li>Holders can send a node more requests a minute: a node that caps what one wallet sends it (<code>&quot;perWalletPerMinute&quot;</code>) can take more from a wallet that gets its holder price (<code>&quot;holderPerWalletPerMinute&quot;</code>). A wallet past its cap is told the node is busy before anything is owed, and your router asks the next node and says why. The node&apos;s console and <code>orrery provider status</code> count the requests it answered for holders past everyone else&apos;s cap. An answer that got in past it says so (<code>x-orrery-past-wallet-cap</code>), and the <code>ask</code> tool of <code>orrery mcp</code> tells your agent: &ldquo;past the 2 requests a minute this node takes from other wallets&rdquo;. <code>orrery doctor</code> and the <code>orrery mcp</code> status tool name the nodes that take more from holders, and whether your wallet gets that.</li>
            <li>A node can open a model to holders first: <code>&quot;holdersOnly&quot;: true</code> on that model in its price list. Wallets that get its holder price are answered; anyone else is told so before anything is owed, and your router never sends you there unless you hold enough.</li>
            <li>Holders go first in the room: <code>:near</code> asks the node on your own network that gives your wallet its holder price first, and <code>orrery lan</code>, <code>orrery doctor</code>, the router console and the <code>orrery mcp</code> status tool name the nodes there where your ${TICKER} gets the holder price.</li>
            <li>A router can keep its map of your network (<code>/orrery/lan</code>) for holders: <code>--lan-share-holders</code>. Other routers there read it only by showing their wallet holds ${TICKER}, signed for that one router; a holder&apos;s router shows the proof by itself, and <code>orrery lan</code>, <code>orrery doctor</code> and the console name the routers that let it in.</li>
            <li>Your agent sees the models kept for holders: <code>/v1/models</code> gives each one <code>holders_only</code>, and <code>orrery models</code>, the router console and the <code>orrery mcp</code> tools mark them and say whether your wallet gets in. A node&apos;s <code>orrery provider status</code> and console count what such a model answered for holders and turned away.</li>
            <li>Your router keeps what holding took off each answer, the provider&apos;s list prices for the same tokens less its holder prices for them, in its log on your disk. <code>orrery spend</code> and the router&apos;s console say the total under what you paid: &ldquo;Holding ${TICKER} took $0.000412 off 12 of these answers: the nodes that served them charge holders 35% less.&rdquo; An answer paid in full at a node that lists a holder price is logged with what its top holder price would have taken off the same tokens, and <code>orrery spend</code>, the console and <code>orrery spend --holder</code> say that too, so a router without ${TICKER} sees it: &ldquo;3 of these answers were paid in full at nodes that charge ${TICKER} holders up to 35% less: up to $0.000412 off at their holder prices.&rdquo; The node keeps the other side in its own log: <code>orrery provider earnings</code> and its console say how many answers went at its holder price and what that came to below its list prices. The router&apos;s console also draws your month as a card, what you paid and what holding saved, with a Download PNG button, made on your machine from that log.</li>
          </ul>
          <Code lang="provider.json" copy>{`"holder": { "tiers": [{ "share": 10, "off": 2000 }, { "share": 100, "off": 3500 }] }`}</Code>
          <p><code>share</code> is basis points of supply (10 = 0.1%), <code>off</code> is basis points of the list price (2000 = 20%). Up to four tiers, each larger than the one before. <code>orrery providers</code> shows each provider&apos;s tiers, and the router prints your share of supply when it starts.</p>

          <H2 id="program" n={n('program')}>The program</H2>
          <p>Program <code>{PROGRAM_ID}</code> on Solana.</p>
          <ul>
            <li>Anyone can list a provider. Nobody, including the admin, can delist one.</li>
            <li>Money in a channel goes only to its provider, with your signed voucher, or back to you.</li>
            <li>There is no fee field and no third recipient.</li>
            <li>The admin can tune the close grace period (10 minutes to 7 days), the unbonding delay (1 hour to 30 days) and the minimum deposit, and set the bond mint once.</li>
          </ul>

          <H2 id="security" n={n('security')}>What can go wrong</H2>
          <table className="d-table">
            <thead>
              <tr><th>If</th><th>The most you lose</th></tr>
            </thead>
            <tbody>
              <tr><td>a provider stops answering</td><td>nothing: the router moves to the next provider, and it signs only after an answer has arrived</td></tr>
              <tr><td>a provider overstates its token counts</td><td>at most what the router reserved for that one answer (the listed price for <code>maxOutput</code> tokens); it pays the smaller of its own calculation and the provider&apos;s, never more than the reservation</td></tr>
              <tr><td>your session key leaks</td><td>what is left in your open channels, which only their providers can redeem; close them</td></tr>
              <tr><td>your router misbehaves</td><td>at most <code>--daily-cap</code> per day</td></tr>
              <tr><td>a provider&apos;s node key leaks</td><td>nothing of the provider&apos;s: redemptions only ever go to the listing wallet</td></tr>
            </tbody>
          </table>

          <H2 id="trouble" n={n('trouble')}>Troubleshooting</H2>
          <table className="d-table">
            <thead>
              <tr><th>You see</th><th>Do this</th></tr>
            </thead>
            <tbody>
              <tr><td><code>No models listed yet.</code> or 0 providers</td><td>your RPC refuses <code>getProgramAccounts</code>; pass an RPC that allows it with <code>--rpc</code></td></tr>
              <tr><td><code>no wallet configured</code></td><td>start the router with <code>--wallet &lt;keypair.json&gt;</code></td></tr>
              <tr><td><code>no provider on the network serves …</code></td><td>check the name with <code>orrery models</code></td></tr>
              <tr><td><code>daily spending cap reached</code></td><td>raise <code>--daily-cap</code> or wait for tomorrow (UTC)</td></tr>
              <tr><td><code>all providers failed</code></td><td>see <code>orrery providers</code>; try another route or model</td></tr>
              <tr><td>a channel will not open</td><td>the wallet needs USDC for the deposit and a little SOL for fees</td></tr>
              <tr><td><code>orrery-node needs Node.js 22 or newer</code>, <code>Unsupported engine</code> or <code>SyntaxError</code></td><td>install Node.js 22 or newer from <a href="https://nodejs.org/en/download">nodejs.org</a> and open a new terminal</td></tr>
              <tr><td>your node is up and gets no questions, nobody asks it</td><td><code>orrery provider check</code> says whether routers reach it, how its price for each model stands next to the other nodes that have it, and what is missing. For its first seven days this site asks a new node before the others, and pays for each answer. After that routers weigh cost, speed and record: a model nobody else has, or the lowest price for one, is what gets a node picked. How many questions come is up to the people who ask, and nobody can promise you that</td></tr>
              <tr><td>your node is running and its page shows it as off</td><td>nothing outside your computer reaches its public address. <code>orrery provider check</code> tries it and says what is in the way, and <code>npx -y orrery-node join</code> goes through a node that has an address when yours has none. Nodes are checked once an hour, so the page can be behind</td></tr>
              <tr><td>port 7171 in use</td><td><code>--port 7172</code> and use that base URL</td></tr>
            </tbody>
          </table>

          <H2 id="status" n={n('status')}>Status</H2>
          <ul>
            <li>Built and tested: the program (13 tests), the router and provider node (4,302 tests), and a full local rehearsal of the program, four providers (one with holder prices, one switched off mid-run) and a router: every API including embeddings, fallbacks, resumed streams, cached prices and cache affinity, price ceilings, 400 answers 16 at a time, logs that add up to what was signed, DNS-rebinding refusal, and Codex CLI and Claude Code through the router, reranking, speech and images on the same channels, and the payout path down to a refused round and a key low on fee SOL (874 of 874 checks).</li>
            <li>Package: <code>{PKG}</code> on npm. Source: {REPO_URL ? <a href={REPO_URL}>{REPO_URL.replace('https://', '')}</a> : 'at launch'} (MIT).</li>
            <li>On mainnet: the program is deployed and initialized, and its bytes hash to the same value as a reproducible build of the repo (<code>solana-verify get-program-hash</code>). The first provider, Orrery Seed, is listed and has settled its first answers on chain.</li>
            <li>New in 1.24.0, <code>orrery ask --link</code> puts the question, the answer and its signature into a link for somebody else, and <code>orrery verify &apos;&lt;the link&gt;&apos;</code> checks one in a terminal.</li>
            <li>New in 1.24.0, <code>orrery ask --talk &apos;&lt;the link&gt;&apos;</code> goes on from an answer somebody sent you, with the computer whose signature it is.</li>
            <li>New in 1.24.0, <code>link: true</code> on the <code>ask</code> tool gives an agent such a link for a pull request or a message.</li>
            <li>New in 1.24.0, <code>orrery key give 5</code> puts answers of your key into a link for somebody else, and <code>--key</code> takes one.</li>
            <li>New in 1.24.0, a desk takes a payment from any Solana wallet, with whatever checks that wallet adds, and asks Solana first what would be in its own wallet afterwards.</li>
            <li>New in 1.24.0, a desk answers a request with nothing in it with its price, so services that list what an agent can pay for can read it.</li>
            <li>New in 1.24.0, a recording in a prompt is counted by how long it can be, by a router and a node alike, so models that listen can be sold and asked for.</li>
            <li>New in 1.24.0, a router asks nodes that were off again in between two readings of the list, and uses one within two minutes of its coming back.</li>
            <li>New in 1.23.0, an answer comes with the signature of the computer that gave it, by the key in its listing on Solana. <code>orrery verify boss.txt</code> says who signed each answer and when, and whether a word was changed since.</li>
            <li>New in 1.23.0, <code>orrery ask --talk boss.txt</code> keeps a talk in a file on your computer and goes on with it another day.</li>
            <li>New in 1.23.0, <code>orrery router --record agent.jsonl</code> keeps every chat answer that comes through, with what the model was sent, the tools it had run and the signature.</li>
            <li>New in 1.23.0, <code>orrery ask &quot;&hellip;&quot; https://example.com/terms</code> asks about a page on the web. Your computer opens it, and the model never gets the address.</li>
            <li>New in 1.23.0, an agent with <code>orrery mcp --web</code> asks about a web page without reading it.</li>
            <li>New in 1.23.0, <code>orrery translate contract.pdf --into English --out contract.html</code> puts a whole paper into another language, with the names left on your computer and every number looked up again.</li>
            <li>New in 1.23.0, <code>orrery key buy 50 --at orrerynode.com --pay wallet.json</code> pays once for 50 private answers and prints one line to use like any API key. The site that sells it never sees it, and <code>orrery desk --prepaid</code> sells them on a site of your own.</li>
            <li>New in 1.23.0, <code>orrery ask --effort low</code>, or <code>reasoning_effort</code> in a request, says how long the model thinks before it answers. Thinking is paid like the answer.</li>
            <li>New in 1.23.0, <code>&quot;signed&quot;: true</code> in a chat request brings the signature along, and in Python <code>answer.conversation.save(&quot;talk.txt&quot;)</code> keeps it.</li>
            <li>New in 1.23.0, <code>orrery ask --each --keep-names</code> also keeps back somebody whom one file only mentions and another introduces.</li>
            <li>New in 1.23.0, a node moves to a new computer with its folder, finds its wallet there, and does not start while the old computer still runs it.</li>
            <li>New in 1.23.0, the first answer no longer waits on a network that blocks WebSockets.</li>
            <li>New in 1.23.0, what routers pay a node while a payout is on its way goes out with the next one.</li>
            <li>New in 1.22.0, <code>orrery ask --folder ~/Documents/contracts</code> asks one question about everything in a folder. The search runs on your computer, and only the parts close to the question are sealed and sent.</li>
            <li>New in 1.22.0, an agent with <code>orrery mcp --files</code> can ask about that whole folder at once, and gets the answer and the names of the files, never the papers. Its <code>dates</code> tool tells it what is coming up in there, counted on your computer.</li>
            <li>New in 1.22.0, <code>orrery dates ~/Documents</code> lists the dates coming up in your papers, the last day to say no to a contract that renews among them, counted on your computer with no AI and with nothing sent.</li>
            <li>New in 1.22.0, <code>orrery batch requests.jsonl</code> asks everything in a file of requests through your own router and writes the answers down as they come. The same command goes on where it stopped.</li>
            <li>New in 1.22.0, <code>orrery docs &quot;how do I stop my node&quot;</code> finds what the help and the README of your release say to a question in your own words, with no connection and no AI.</li>
            <li>New in 1.22.0, <code>orrery ask --each</code> works through your own router without a budget.</li>
            <li>New in 1.22.0, dates in an answer about a contract are counted from the end of its term as well.</li>
            <li>New in 1.22.0, the router rests a node by its failures in a row, so one that failed once is back as soon as it answers.</li>
            <li>New in 1.22.0, the router understands an address with its <code>/v1</code> missing or there twice, so tools made for OpenAI&apos;s API and for Anthropic&apos;s take the same one.</li>
            <li>New in 1.22.0, a node tells its owner when the model server has said nothing but busy for half an hour.</li>
            <li>New in 1.21.0, <code>orrery ask &lt; lease.pdf</code> prints up to ten lines people read too late before anything is sent, each with its clause number.</li>
            <li>New in 1.21.0, <code>orrery ask --was offer.pdf &lt; offer-back.pdf</code> lines up two versions of a contract word by word on your computer and asks about what changed.</li>
            <li>New in 1.21.0, <code>orrery ask &lt; statement.csv</code> finds the charges that come back in a bank statement and asks what you could cancel. <code>--statements</code> takes a folder of them, a file for each month.</li>
            <li>New in 1.21.0, <code>orrery ask &lt; results.pdf</code> picks the results outside their range out of a blood test, and <code>orrery ask &lt; bill.pdf</code> the lines of a hospital bill worth a question. No name, date or clinic goes with them.</li>
            <li>New in 1.21.0, <code>orrery ask --each ~/invoices --columns &quot;vendor, date, total&quot; --out invoices.csv --budget 0.50</code> asks the same question about every file in a folder and writes one table, with every number and date looked up in the file it came from.</li>
            <li>New in 1.21.0, the amounts of money in an answer about a file are looked up in that file, and the ones that are not in it are named under the answer.</li>
            <li>New in 1.21.0, what an answer quotes from a file is looked up in it word for word, and a quote that is a word off is printed beside what the file says.</li>
            <li>New in 1.21.0, a date in an answer that the file does not name is counted again on your computer, from the dates and the lengths of time it does name, and a weekday that belongs to another date is named.</li>
            <li>New in 1.21.0, <code>pbpaste | orrery check lease.pdf</code> holds an answer from any AI against the file it is about, with no AI and with nothing sent. The exit code is 1 when something needs a second look.</li>
            <li>New in 1.21.0, <code>x-orrery-check: 1</code> on a request has your router hold the answer against what your app sent, and the answer comes back with the amounts, dates and quotes that need a second look.</li>
            <li>New in 1.21.0, <code>orrery mcp --files</code> lets an agent ask what changed between two versions of a contract, and takes several months of statements as one.</li>
            <li>New in 1.21.0, a node answers one question at a time on each channel, so the most anyone can owe it is one answer.</li>
            <li>New in 1.21.0, <code>orrery router --at-once 4</code> sends one node up to four of your questions together, each over a payment channel of its own, where the node says it answers several. A node in front of vLLM or SGLang says so by itself.</li>
            <li>New in 1.21.0, <code>alike</code> beside <code>apart</code> has an app&apos;s own first message read once for all of its visitors.</li>
            <li>New in 1.20.0, every request is sealed to two keys of the node, X25519 and ML-KEM-768. A box recorded today opens only for somebody who can undo both.</li>
            <li>New in 1.20.0, <code>orrery ask --keep-names</code> and <code>orrery mcp --keep-names</code> keep the names, emails, phone numbers and addresses of a file on your computer. The node reads Person A, and so does the agent.</li>
            <li>New in 1.20.0, <code>new OpenAI(sealed(&apos;desk.example.com&apos;))</code> makes a JavaScript program private with one word.</li>
            <li>New in 1.20.0, an email saved as an <code>.eml</code> file can be asked about in the terminal and by an agent, with what the addresses in it give away.</li>
            <li>New in 1.20.0, a router checks the kernel an Intel enclave booted, and names the public source an enclave was built from when its node passes on the record.</li>
            <li>New in 1.20.0, agents go to nodes whose model can use tools, and a node says when one of its models answers nobody.</li>
            <li>New in 1.19.0, <code>orrery desk --to-holders</code> sets aside part of every payment for the people who hold a token and sends it to them in USDC. <code>--burn</code> buys ${TICKER} with a part and burns it, each with its transaction on the desk&apos;s page.</li>
            <li>New in 1.19.0, <code>orrery desk --holders</code> gives the holders of any Solana token private questions every day. A question comes with a pass that says a holder is asking, and not which one.</li>
            <li>New in 1.19.0, <code>from ask import AsyncOpenAI</code> seals every prompt of an agent built with the OpenAI Agents SDK, LangChain or Pydantic AI.</li>
            <li>New in 1.19.0, the words of a PDF and of a Word file are read on your computer, and of a long one the parts closest to the question go along.</li>
            <li>New in 1.19.0, a node with new prices goes on selling at the listed ones until its wallet signs the new list, on the node&apos;s own page, and then switches by itself.</li>
            <li>New in 1.19.0, whoever guesses what somebody else asked a node learns nothing from how soon it answers or from the tokens it counts.</li>
            <li>New in 1.18.0, any AI SDK in JavaScript that takes a <code>fetch</code> of its own asks privately: <code>sealedFetch</code> from {PKG} seals each request inside the program and calls no AI company. The package brings its TypeScript types.</li>
            <li>New in 1.18.0, <code>orrery router --paid-by</code> opens the address AI tools already use on a computer with no wallet, and <code>orrery desk --members</code> pays for the people you name: each gets an invite of their own, and a name left out opens nothing any more.</li>
            <li>New in 1.18.0, <code>orrery desk --charge</code> asks whoever sends a question for USDC on Solana with x402, before the answer is handed over and only when there is one. The desk is paid for an answer it cannot read.</li>
            <li>New in 1.18.0, <code>orrery mcp --paid-by</code> gives an agent a private model with nothing set up. With <code>--files</code> it asks about a file it never sees: the file is read on your computer and goes into the sealed question.</li>
            <li>New in 1.18.0, <code>orrery bill</code> makes the hash in your voucher again from the lines your router kept, and compares it with the one the program keeps. Whoever checks sees models, tokens and prices, and no question.</li>
            <li>New in 1.18.0, a desk carries questions of 16 or 64 KB when its owner says so, and starts on a server with an empty disk: it finds its own payment channels on Solana.</li>
            <li>New in 1.18.0, a router waits for a long prompt by its length, up to four minutes; a node keeps the model it sells in memory, stops working when nobody waits any more, and says busy while its model is still being read.</li>
            <li>New in 1.17.0, <code>orrery desk</code> puts private AI on a website of yours in two lines of HTML. The browser seals each question to the key of the node that answers and opens the answer itself, so your server passes on a box it cannot open. Your wallet pays, within the most you set for an answer, a day and a visitor.</li>
            <li>New in 1.17.0, one line takes a computer with nothing on it to a node: <code>curl -fsSL https://orrerynode.com/join.sh | sh</code> on a Mac or Linux, <code>irm https://orrerynode.com/join.ps1 | iex</code> in PowerShell. It installs the Ollama and the Node.js that are missing, says each step before it does it, and runs <code>orrery join</code>. Both files open as text, so they can be read first.</li>
            <li>New in 1.17.0, <code>orrery ask</code> asks from a terminal, and with <code>--paid-by</code> it needs no wallet and no router. The question is sealed on the computer that asks, to the key it reads in the node&apos;s listing on Solana itself; the site named there passes the box on and pays, and when it hands over any other key nothing is sent.</li>
            <li>New in 1.17.0, installing {PKG} fetches one package, itself: it used to be 78, 4,000 files and 67 MB. The two libraries it uses are inside it as readable files.</li>
            <li>New in 1.17.0, a node on Windows can stay on by itself. <code>orrery join --always-on</code> hands it to Task Scheduler, with no window and no administrator rights: it starts when you log in, and again half a minute after it stops. Turned off or moved to a newer release, it finishes the answers it is giving first.</li>
            <li>New in 1.17.0, <code>orrery join</code> brings the first model. With Ollama open and nothing in it, the command reads the computer&rsquo;s memory and free disk, names a model that leaves half of the memory free, and asks once; Enter has Ollama download it, and the command goes on to the wallet, the way in and the listing.</li>
            <li>New in 1.17.0, <code>orrery leave</code> takes a node off the network in one command: the listing closes, the answers under way are finished, everything signed to the node is paid out, and it no longer starts with the computer. <code>orrery join</code> opens the same listing again without a second rent.</li>
            <li>New in 1.17.0, <code>orrery withdraw --to &lt;address&gt;</code> sends what a node earned to any Solana address. A node is paid in USDC to its own wallet, which holds no SOL at all when a site paid for the listing; then the node&rsquo;s own key signs as the payer of the transfer, and opens the address&rsquo;s USDC account if there is none. It asks first, and refuses an address that is a token account, a program or the node&rsquo;s own key.</li>
            <li>New in 1.17.0, a node that is told to stop answers new requests with <code>503 stopping</code>, finishes the answers it is giving, takes the signed voucher for each, and goes, within 18 seconds. A router reads the code as a node that will be back: it asks the next one, or waits when there is none, and counts nothing against it.</li>
            <li>New in 1.16.0, a node starts with nothing in its wallet. <code>npx -y orrery-node join --paid-by orrerynode.com</code> builds the listing’s transaction, signs it with the node’s wallet and hands it over; the site checks that the node answers from outside, pays the rent, opens the wallet’s USDC account and gives the node’s key its fees, for the next 20 nodes. The package names no site by itself, only the one you type. With no model server yet, <code>join</code> names a model that fits the computer and waits for it. A node reached through another moves to a new one after ten minutes without it, and <code>join --carry</code> lends an address to up to 16 nodes that have none.</li>
            <li>New in 1.15.0, one command makes your computer a node. <code>npx -y orrery-node join</code> finds your model server, makes a wallet, writes the settings and finds a way in: it reads the nodes on Solana, asks each whether it carries others, and dials out to the nearest with room. It asks for about 0.012 SOL, once, and lists itself when that arrives. A node with an address carries others with <code>--carry</code>, up to 16 nodes and 5 GB a day unless you say otherwise; it passes on sealed bytes and reads none of them. <code>orrery join --always-on</code> has your computer keep the node on, after a restart too.</li>
            <li>New in 1.14.0, for the machine you leave running at home. A node&apos;s first payout goes to its wallet seconds after its first paid answer, by itself. On a Mac, <code>orrery provider start</code> keeps the computer awake for as long as the node runs (<code>&quot;keepAwake&quot;: false</code> turns that off), and on any computer the node says when it slept and for how long. When routers have not reached it for ten minutes it says so once, in its log and to its <code>notify</code> webhook, and again when they are back. A channel holding less than <code>redeem.minUnits</code> is paid out once it has waited seven days, from $0.002 up (<code>redeem.maxWaitDays</code>).</li>
            <li>New in 1.13.0, private inference that keeps who pays inside the seal, and gives a new node its first request. <code>x-orrery-payment: inside</code> sends one request only to a node that reads the channel and the voucher inside the sealed body, <code>orrery router --payment-inside</code> holds every request to those nodes, and <code>&quot;paymentInsideOnly&quot;: true</code> in provider.json makes a node take payment no other way. The router console says how the last 24 hours of answers traveled, and the node console marks each answer that came sealed to its key and was paid inside the seal. Your router gives one new conversation in ten to a node in its first week on the network, when it costs no more than the node the route picked; <code>--newcomers &lt;n&gt;</code> changes the share and <code>--newcomers 0</code> turns it off. A node says its first paid answer once, in its log, its <code>notify</code> webhook, its console and <code>orrery provider status</code>.</li>
            <li>New in 1.12.0, private inference you can hold to one enclave. Every sealed answer names the enclave key its prompt was sealed to, in full, in <code>x-orrery-enclave-key</code>; send it back on the next request and your router seals that prompt only to a verified enclave holding the same key, so a conversation stays inside the enclave that opened its earlier prompts. <code>x-orrery-enclave-image: &lt;hex&gt;</code> holds a request to an enclave that booted that image, <code>orrery agent &quot;&lt;job&gt;&quot; --one-enclave</code> keeps every step of an agent job on the enclave that answered its plan, and <code>&lt;model&gt;:private:root-&lt;hex&gt;</code> holds a private prompt to an enclave and to the exact weight files a node states. A node whose enclave started again with a new key refuses prompts sealed to the old one with 409 <code>enclave_key</code>; your router seals elsewhere until it checks that node again, and <code>orrery enclaves</code> says when. On a node in an enclave, its log and <code>orrery provider status</code> say where the key that opens sealed prompts sits, and <code>orrery provider check</code> names the model names that reach it sealed.</li>
            <li>New in 1.11.0, private inference that keeps checking. Every sealed answer says when your router last checked its enclave (<code>x-orrery-enclave-checked</code>), a router stops sealing on a check older than five reads of the map, and a request can ask for a more recent one with <code>x-orrery-max-check-age</code>. <code>--trust-first-image</code> holds each enclave to the image it first showed, <code>orrery enclave verify</code> runs every check on a computer with no network (<code>--crl</code>, <code>--tcb</code>), and <code>--private-only</code> lists only the models a verified enclave serves. For providers: a node in an enclave says where its sealed prompts go, keeps its claim on chain going with <code>&quot;renew&quot;: true</code>, and says how often routers read its hardware report and when they stop.</li>
            <li>New in 1.10.0, private inference you can see the edges of. Your router stops sealing to an enclave the second its claim on chain ends, instead of at its next refresh of the map, and <code>orrery enclaves</code> says until when each claim holds, which enclaves keep each wallet&apos;s prompt cache apart, and which models no enclave it verified serves yet; the console&apos;s Enclaves panel says the same. A <code>:private</code> request refused for want of an enclave names the models a private prompt can reach now, in <code>privateReach</code> and the header <code>x-orrery-private-models</code>, so a client or an agent can ask again without another call, and the status tool of <code>orrery mcp</code> lists the private requests refused. For providers: <code>orrery provider check</code> says until when the enclave claim on chain holds, and fails once it has run out, and whether the model server&apos;s prompt cache is kept to each wallet (<code>upstream.cacheSalt</code>); <code>orrery provider status</code> and the node console count the answers that came sealed to the enclave key, by model and by share of what was billed.</li>
            <li>New in 1.9.0, private inference any client can use, and proof of it you can keep. <code>orrery router --private-models</code> lists <code>&lt;model&gt;:private</code> for every chat model an enclave your router verified serves, and <code>orrery connect &lt;client&gt; --private</code> and <code>orrery mcp --private</code> make Codex, Claude Code and any agent ask for it, so every request goes sealed to such an enclave or is refused. <code>--seal-secrets</code> seals a request that carries what looks like a credential, and <code>--seal-words &lt;file&gt;</code> one that carries a term from your own list. Your router keeps the signed hardware report behind every sealed answer; <code>orrery sealed --verify</code> checks all of them again against the hash on Solana and the chip maker&apos;s signature, and <code>orrery enclave verify --kept &lt;file&gt;</code> checks one with nothing but the file. <code>--trust-first-image</code> holds each enclave to the image it first showed. <code>orrery enclaves</code> and the console&apos;s Enclaves panel show every enclave on the map, and count the private requests no verified enclave could take. <code>orrery bench &lt;model&gt; --private</code> times sealed against plain, and <code>--keep-days &lt;n&gt;</code> deletes what the router writes after n days. For providers: <code>tee.sealedOnly</code> answers only requests sealed to the enclave key, <code>&quot;cacheSalt&quot;: true</code> keeps each wallet&apos;s prompt cache to that wallet, <code>orrery provider compare --private</code> prices against the enclaves a router would verify, and <code>orrery provider earnings --by sealed</code> says what private inference earned.</li>
            <li>New in 1.8.0, private jobs pinned to the enclave builds you trust. Name the enclave images a job may run on, with <code>x-orrery-task-images: &lt;hex&gt;</code> on a request that names the job, <code>orrery agent &quot;&lt;job&gt;&quot; --enclave-image &lt;hex&gt;</code>, or <code>enclave_image</code> on the agent tool of <code>orrery mcp</code>, and the plan and every step go only to enclaves your router verified that booted one of them; an answer from an enclave that booted another image ends the job, and an image no enclave booted is refused before anything is sent. <code>orrery sealed --csv</code> (and <code>/orrery/sealed?format=csv</code>, the router console&apos;s Download as CSV, and <code>csv: true</code> on the sealed tool of <code>orrery mcp</code>) gives one row for each answer sealed to an enclave, with the image measurement whole: a file of where every private answer ran. <code>orrery spend --private</code> counts each job&apos;s sealed answers and says why any were not sealed, and <code>orrery tasks --private</code>, the console&apos;s Jobs table and the status tool of <code>orrery mcp</code> say since when each job is private.</li>
            <li>New in 1.7.0, a job that stays private. Mark a job private once, with <code>x-orrery-task-private: 1</code>, an API key ending <code>/private</code>, <code>orrery run --private</code>, <code>orrery agent --private</code> or <code>task_private</code> on the ask, embed, rerank and image tools of <code>orrery mcp</code>, and every later request under that job goes sealed to an enclave your router verified, or is refused with nothing sent. <code>orrery tasks</code> lists the jobs in your router&apos;s book with the private ones marked (<code>--private</code> lists those alone), <code>orrery spend --private</code> is the bill of the private jobs alone, and <code>orrery sealed --task &lt;job&gt;</code>, the router console&apos;s Jobs table and list of requests, and the status and sealed tools of <code>orrery mcp</code> say which answers of a job went sealed and where the rest went.</li>
            <li>New in 1.6.0, private inference for whole agent jobs. <code>orrery agent &quot;&lt;job&gt;&quot;</code> hands the network a job: a model plans it in two to five steps, and each step is bought from a small or a big model through your router under one task and its budget. <code>--private</code> keeps the plan and every step on nodes in an enclave your router verified, and checks before anything is paid that every model the job will ask has such a node. The <code>agent</code> tool of <code>orrery mcp</code> does the same from inside an MCP client. A sealed answer&apos;s receipt names the enclave it ran in (send <code>x-orrery-receipt: 1</code> to get the receipt at the end of a stream), a job&apos;s bill says how many of its answers went sealed, and <code>orrery sealed --task &lt;job&gt;</code>, the router console&apos;s Jobs table and the <code>sealed</code> tool of <code>orrery mcp</code> list them, each with the enclave, the image it booted and the verdict. A name like <code>gpt-oss-120b:root-1db62946</code> asks only the nodes that state those very weight files; <code>orrery quote</code>, <code>orrery doctor</code>, the router console, <code>/v1/models</code> (with <code>--weights-models</code>), the <code>orrery mcp</code> tools and the price page name those nodes, and <code>orrery spend --by root</code> splits your spending the same way. Each agent counts its answers today, beside what it spent.</li>
            <li>New in 1.5.0, every answer says which weights gave it. The router puts the build the answering node states on each answer (<code>x-orrery-weights</code>: source, revision, sha256, files root, license, and what a quantization was derived from), <code>orrery spend --by weights</code> and the router console split your spending by weights, and <code>orrery quote</code> says what <code>:original</code> and <code>:open</code> would cost. <code>orrery router --weights-models</code> lists <code>llama-3.3-70b:original</code> and <code>llama-3.3-70b:open</code> in <code>/v1/models</code>, priced at the nodes that fit, for apps that pick a model from that list. Each named agent can have its own route and its own builds (<code>--agent-route inbox=private,coder=cheap</code>, <code>--agent-weights auditor=original,scout=open</code>), is quoted the way it is answered (<code>/orrery/quote?agent=</code>), and <code>/orrery/status</code> says which of its models its own settings keep it from, and why. <code>orrery provider weights</code> reads a Hugging Face snapshot and prints the whole <code>weights</code> statement to paste, and <code>orrery provider check</code>, <code>status</code> and the node console say the weights as routers read them and what the node keeps on disk. <code>orrery router --keep none</code> keeps nothing about your requests on disk, and <code>--local-up-to</code> keeps long requests off a small model at home. A link to orrerynode.com/try opens as a Solana blink: pick a model, ask, sign once, and the answer card comes back with its weights and the holder price.</li>
            <li>New in 1.4.0, open models on your terms. <code>orrery router --local</code> answers from the model server on your own computer first (Ollama, LM Studio, llama.cpp, vLLM) and sends only the rest to the network. A node can state where each model&apos;s weights come from (<code>weights</code> in provider.json), <code>:original</code> and <code>:open</code> on a model name ask only the nodes that state the original weights or where theirs come from, and <code>orrery provider weights &lt;folder&gt;</code> gives one root for all the files a model is served from, that anyone with the same files can check. Every answer carries <code>x-orrery-privacy</code>, a receipt of what left your computer for it. Nodes list the context their model server really reads and finish closing a channel for its payer. On orrerynode.com/try you can ask from your own wallet with nothing installed, and every answer gets a card. A ${TICKER} holder can book a GPU before a job (<code>POST /orrery/book</code>, the <code>book</code> tool), and holder hours show in <code>/v1/models</code>, <code>orrery doctor</code>, the <code>orrery mcp</code> tools and the consoles.</li>
            <li>New in 1.3.0, more a node can give ${TICKER} holders, each in view before you ask. Longer prompts (<code>holderContext</code>) and longer answers (<code>holderMaxOutput</code>) on a model, more requests a minute from one wallet (<code>holderPerWalletPerMinute</code>), and every model kept for holders at set hours of every day (<code>holderHours</code>). <code>/v1/models</code>, <code>orrery models</code>, <code>orrery doctor</code> and the <code>orrery mcp</code> tools say where the longer limits and higher caps are and whether your wallet gets them. The router console and <code>orrery spend --holder</code> mark and count the answers holding got past what other wallets get, and a node&apos;s console and <code>orrery provider earnings</code> count the ones it gave. An answer from a node open to holders first, or asked first in a tie because its operator holds ${TICKER}, says so, and the holder check apps use says when it read the wallet on chain.</li>
            <li>New in 1.2.0, where holding ${TICKER} shows up on the way to an answer, said at each stop. The router console's list of requests marks an answer from a node open to holders first ("in early"), one won in a tie on its operator's ${TICKER}, and a step that went back into a place a busy node kept, and <code>orrery spend</code> counts them. A node's console, <code>orrery provider status</code> and <code>orrery provider earnings</code> count the holders it answered while open to them first, kept in its own log across a restart. <code>orrery holder-check</code> tries the holder check apps use, from a terminal, and the router console counts checks by app, never by wallet. A wallet without the holder price sees what holders get, beside each model in <code>orrery models</code> and <code>/v1/models</code> (<code>holder_listed</code>), and what holder prices would have taken off today in <code>orrery doctor</code>, the console and the <code>status</code> tool of <code>orrery mcp</code>. Holder prices and checks read the chain less: the ${TICKER} supply once a minute, one read for requests that arrive together, up to 10,000 wallets kept in memory, and at most 120 new wallets checked a minute.</li>
            <li>New in 1.1.0, the five things the 1.x line set out to do: a new node can open to ${TICKER} holders first (<code>orrery provider init --holders-first 24</code>, or <code>holdersFirstUntil</code> in provider.json); a busy node can keep a holder's place between the steps of a long job (<code>keepPlaceSecs</code> on the node, <code>orrery router --keep-place</code> or <code>orrery run</code> on the router); when nodes tie at the top of a route, the router asks the one whose operator holds ${TICKER} first; a holder check any app can use (<code>POST /orrery/holder-check</code> on its router, or <code>holderCheckProof</code> and <code>checkHolder</code> from JavaScript: a wallet signature and the chain, no list, no account); and apps without API keys (<code>startRouter</code> from <code>orrery-node</code>, inside the app). A router without the holder price sees what it would have taken off, on every answer and in <code>orrery spend</code>, and <code>orrery providers</code>, <code>models</code> and <code>quote</code> ask your running router instead of the chain when one is up.</li>
            <li>New in 1.0.0, the start of a new version line: <code>:holder</code> on a model name, or <code>orrery router --holder-only</code>, asks only the nodes that give your wallet its ${TICKER} holder price, and a request refused for it names the models where you do get one. Every answer says what holding did for it (<code>x-orrery-holder-off</code>, <code>x-orrery-holder-saved</code>, <code>x-orrery-ahead</code> when a busy node let you skip the line), and an answer paid at list price at a node that lists a holder price says what that price would have taken off it (<code>x-orrery-holder-could-off</code>, <code>x-orrery-holder-could-save</code>), which the <code>ask</code> tool of <code>orrery mcp</code> puts under the answer. <code>/v1/models?holder_perks=1</code> lists only the models where holding gets you something. The router console counts what holding took off today's answers and says when a node starts giving your wallet its holder price, and so do <code>orrery doctor</code> and the <code>orrery mcp</code> status tool. A node's <code>orrery provider earnings</code> and console count the answers that went at its holder price, through the slot it keeps for holders, or ahead of the line.</li>
            <li>New in 0.1.34: <code>:near</code> asks the node on your network that gives your wallet its holder price first, and <code>orrery lan</code>, <code>orrery doctor</code>, both consoles and the <code>orrery mcp</code> tools name the nodes there where your ${TICKER} gets it. <code>--lan-share-holders</code> keeps a router's map of your network (<code>/orrery/lan</code>) for routers whose wallet holds ${TICKER}; a holder's router shows the proof by itself, and one turned away is named in <code>orrery lan</code> and <code>orrery doctor</code>. Models a node keeps for holders are marked in <code>/v1/models</code> (<code>holders_only</code>), <code>orrery models</code>, the router console and every MCP tool; <code>orrery spend</code> counts the answers that came from them, and a node's <code>orrery provider status</code> and console count what they answered and turned away.</li>
            <li>New in 0.1.33: <code>--lan-only</code> keeps every request on your own network (a model no node there serves is refused, never sent elsewhere), and one request can ask the same with <code>x-orrery-lan-only: 1</code>, <code>lan_only</code> on the <code>ask</code> tool, or <code>:lan</code> on the model name; <code>--lan-first</code> asks a node on your network first. A router that says where it is on your network serves the nodes' own signed beacons at <code>/orrery/lan</code>, and the routers that met it there reach those nodes directly too, each beacon still checked against the node key on chain. A node names the routers on its network that lean on it in <code>orrery provider status</code>, and <code>orrery provider earnings --by network</code> splits what they were billed there; <code>orrery spend --by network</code> does the same for a router. <code>--tor</code> sends a router's or a node's traffic through the Tor on its computer. <code>orrery doctor</code>, <code>orrery peers</code>, the MCP tools and both consoles say what is reached on your network and why.</li>
            <li>New in 0.1.32: a node started with <code>--lan-announce host:port</code> says where it is on your own network every 15 seconds, signed with its node key, and a router with <code>--lan-listen</code> reaches it there directly, never through <code>--proxy</code> or a relay; its price list must still match the hash on chain, and an address that goes quiet is passed over for five minutes. Routers started with <code>--share-notes --lan-announce</code> find each other on the same network, and <code>--lan-peers</code> reads them as peers pinned to their keys. A node names the nodes it vouches for with <code>--knows</code>; a router reads what peers, nodes and its own record name on chain by address, so an RPC that leaves a listing out cannot hide it. <code>--spread-relays</code> spreads your nodes over every relay your signed peers offer, a relay with a holder lane gives $OREY holders twice the connections, and <code>--relay-holders-only</code> keeps a relay for holders alone. <code>orrery peers</code>, <code>orrery doctor</code>, <code>orrery provider check</code> and both consoles show where each piece stands.</li>
            <li>New in 0.1.31: <code>--proxy-via-peers</code> sends your requests to nodes through the least busy relay a signed peer offers, chosen again at each refresh, while your router still reads its peers directly; the nodes see that router, not you. A relay counts what it carries, takes a daily limit with <code>--relay-max-mb</code>, tells its peers when it is full for today, and keeps a lane for $OREY holders past that limit (a router proves it holds 0.01% of the supply with its wallet’s signature). New nodes start holder prices at 0.01% of the supply (10% off), below the seed node’s 0.1% and 1%. Peers’ signed notes are kept across a restart and count less as they age. <code>orrery peers --relays</code> lists the relays you can use, <code>--check</code> says whether a router keeps a holder lane, and the <code>peers</code> tool in <code>orrery mcp</code> gives agents both.</li>
            <li>New in 0.1.30: <code>--meet-peers</code> reads the routers your peers read (at <code>/orrery/peers</code>, first-hand only), each pinned to the key your peer saw sign, up to <code>--meet-max</code> (8); under <code>--trust-peers</code> a router met that way counts half, and only signed notes count at all. A relay takes up to 16 connections from one address (<code>--relay-per-client</code>), says how many are open, and its refusals are never counted against a node; peers say which of them relay, usable as <code>--proxy</code>. <code>--peers-file</code> adds or drops peers without a restart. <code>orrery peers</code> shows all of it (<code>--watch</code>, <code>--json</code>, and a <code>peers</code> tool in <code>orrery mcp</code>); peers that do not answer are said and read less often, nodes not listed on chain are counted and never used, and the router log says each change in its peers once.</li>
            <li>New in 0.1.29, the P2P release: routers share notes on nodes (<code>--share-notes</code>, <code>--peer</code>), signed with the router's session key and refused when changed or over an hour old; <code>--peer url#&lt;key&gt;</code> pins a peer to its key. <code>--trust-peers</code> lets a router that has not used a node start from what its peers saw. <code>--relay &lt;port&gt;</code> lets other routers reach the listed nodes through this one, so the node sees the relay; it carries traffic to listed nodes only and never answers as the router. When an RPC refuses getProgramAccounts, a router finds the listings from its peers' notes and checks each on chain. The router console and <code>orrery doctor</code> show peers, the relay and how the listings were found. Also: a first run that explains itself (a port in use, a missing or broken provider.json or wallet file, an address without /v1, a mistyped command, <code>--version</code>), <code>x-orrery-frame-ms</code> per request, and a node that counts the answers it sent paced.</li>
            <li>New in 0.1.28: sealed answers come back on a hidden beat. The router asks for one frame every 100 ms (<code>--frame-ms</code>, 0 turns it off), and the node sends the first chunk at once, then one 4 KiB frame each beat with whatever came in, so how many frames there are follows the time the answer took and not its tokens. The router's privacy line and its record of each node say which nodes paced their answers. <code>orrery provider check</code>, <code>provider status</code>, <code>orrery doctor</code> and both consoles name the release that is running and say when an update needs a restart; <code>ORRERY_NO_UPDATE_CHECK=1</code> turns off the npm update check.</li>
            <li>New in 0.1.27: privacy you can check, in one line from <code>orrery doctor</code>, the router console and the MCP <code>status</code> tool; every quote prices <code>:private</code> next to the cheapest node, and <code>orrery spend</code> says what part of the bill went to an enclave. Nodes add up every payout they kept, say on the console and in <code>provider status</code> why a payout round was refused, and tell their webhook once when payouts start failing and before the fee SOL runs out. Agents get a <code>spend</code> tool and a <code>quote</code> that prices a batch of images; <code>orrery connect opencode</code> and <code>orrery connect aider</code> print the settings for both.</li>
            <li>New in 0.1.26: speech at <code>/v1/audio/speech</code> and images at <code>/v1/images/generations</code>, on the same channels as chat (an image is 1,000 output tokens, speech is billed on its text); an <code>image</code> tool in <code>orrery mcp</code>; your router pays for no more images than came back and counts a screenshot in a prompt as at most 8,192 tokens; <code>orrery quote --text</code> and <code>--images</code>; <code>orrery provider vouchers</code> checks what a node can redeem the way the program will; the day&apos;s books by kind of work in the log and to the webhook; <code>provider check</code> fails a model priced at nothing.</li>
            <li>New in 0.1.25: agent wallets, a daily limit and a bill per agent (<code>--agent-cap</code>, <code>orrery spend --by agent</code>), named from <code>orrery mcp --agent</code> or <code>orrery connect --agent</code>; reranking at <code>/v1/rerank</code> and a <code>rerank</code> MCP tool; <code>&quot;kind&quot;</code> on a model so routers send it only what it is for; holder lanes (<code>&quot;holderSlots&quot;</code>) and holder-first models (<code>&quot;holdersOnly&quot;</code>); both consoles draw this month as a card, and a node closes each month in its log and in <code>provider status</code>.</li>
            <li>New in 0.1.24: a node that sets <code>&quot;slots&quot;</code> serves ${TICKER} holders first when every slot is answering; your router keeps what holding saved you and <code>orrery spend</code> says the total; <code>orrery provider init</code> gives every new node holder prices; <code>&quot;notify&quot;</code> posts each payout to a webhook as it lands; <code>orrery spend --by day</code> and <code>provider earnings --by month</code> keep both sides&apos; books, with CSV.</li>
            <li>New in 0.1.23: <code>orrery provider earnings --by day --csv</code> and <code>provider payouts --csv</code> give your books as rows for a spreadsheet, and the console downloads 90 days of them; each closed UTC day&apos;s totals are kept in <code>days.jsonl</code>, so the books by day reach back past the rolled-over logs; the console says how much fee money the node key has left for payouts and warns before it runs out.</li>
            <li>New in 0.1.22: your node reads every payout it sends back from the chain and says in its log that it arrived, with what your wallet then held; the console marks each payout on chain, shows what your wallet held after the last one and when the next payout goes out, copies a payout&apos;s transaction for any explorer, and lays out the last seven days of your books; <code>orrery provider payouts</code> checks the payouts your node kept against the chain, <code>provider earnings --by day</code> gives the books day by day, and just after midnight UTC the node writes the day that ended in one line of its log. An open console reads the chain at most once a minute.</li>
            <li>New in 0.1.21: <code>orrery provider init</code> lists the context your model server serves (vLLM and SGLang report it; Ollama gets 4,096 tokens) and <code>provider check</code> says when a listing asks for more; a prompt longer than a node lists goes to one that lists enough, and one longer than every node lists gets the <code>context_length_exceeded</code> error your client knows; your router keeps its record of each node across restarts and <code>orrery providers</code> shows it; a request no node answered is kept and shown as paid nothing in <code>orrery spend</code>, <code>doctor</code>, the console and the MCP <code>status</code> tool; <code>orrery doctor</code> says what your router keeps on this computer; <code>orrery channels</code> adds up what closing gives back; the MCP <code>ask</code> and <code>embed</code> tools wait for a node that is restarting.</li>
            <li>New in 0.1.20: a new node&apos;s first payout goes out at its next round, minutes after its first answer, and <code>provider status</code>, <code>check</code> and <code>start</code> say so; the <code>ask</code> tool of <code>orrery mcp</code> tells an agent how what it paid compares with the prices the node listed (<code>x-orrery-billed</code>, <code>x-orrery-listed</code>); the router console shows each bill against the node&apos;s list; <code>provider check</code> counts what 0.01 SOL pays for once the first payout has opened your USDC account.</li>
            <li>New in 0.1.19: <code>orrery provider init --rpc</code> writes that RPC into <code>provider.json</code>; on a public cluster <code>provider register</code> will not list an address only your own network reaches (<code>--private-address</code> lists it anyway), and <code>provider check</code> and <code>init</code> say so first; a router started with a <code>--deposit</code> below the program&apos;s minimum says the minimum instead of a failed transaction.</li>
            <li>New in 0.1.18: a node with no Solana tools: <code>orrery wallet new</code> makes the wallet, <code>orrery provider init</code> asks only for what is still missing, <code>orrery provider register --fund-key</code> lists the node and funds its key in one transaction, and <code>orrery provider compose</code> runs it in Docker; your router keeps its own record of every node across restarts (how often it was up, what it answered, how fast it started and whether its bills stayed within the prices it listed), shown in its console, <code>orrery doctor</code> and the MCP <code>status</code> tool; <code>orrery connect</code> checks the router its settings point at; a router whose session key changed stops paying through a channel opened under the old one.</li>
            <li>New in 0.1.17: a node can list payment inside in its price list on chain, and routers keep to it from the first request; <code>orrery doctor</code> and the MCP <code>status</code> tool give every node its track record, how many times it has been paid out on chain; a node&apos;s console, <code>/orrery/status</code> and <code>/orrery/earnings</code> need the key in its folder, and its log line for an answer paid inside the seal names no channel; <code>orrery provider console</code> and <code>orrery provider status</code> (with the fee SOL and <code>--json</code>); a node says when its key runs low on SOL for redeem fees and when it has run out; every answer names its node, and the MCP <code>ask</code> tool can stay with one by name.</li>
            <li>New in 0.1.16: payment travels inside the seal to a node that says it reads it there (a flag signed by its node key, which a router keeps to once it has seen it); requests are padded to a size class and answer frames to 256-byte blocks; picking a channel back up, the voucher hand-over and a node&apos;s 402 are sealed too; <code>orrery doctor</code>, the router&apos;s status and the MCP <code>status</code> tool say how each node gets your request and payment, and every answer carries <code>x-orrery-payment</code>; a router behind <code>--proxy</code> checks it from the far side before it pays, waits a moment for a node that is briefly away, finishes paying before it stops, and opens no second channel to a node it cannot reach; <code>orrery provider check</code> reads the node&apos;s wire key from its public address, and <code>provider earnings</code> says how many answers were paid inside the seal.</li>
            <li>New in 0.1.15: a node says what address it saw (<code>GET /v1/seen</code>), and <code>orrery doctor</code> asks it through your proxy and prints a <code>seen as</code> line, so the proxy is checked from the far side; one connection to a node carries answer after answer; a request refused for a job&apos;s budget carries <code>x-orrery-task-spent</code> and <code>x-orrery-task-left</code>; a node with no minimum set waits for five cents before it redeems.</li>
            <li>New in 0.1.14: <code>--proxy</code> speaks SOCKS5 as well as HTTP (<code>socks5://host:port</code>, with a name and password when given; the proxy is sent the host&apos;s name, so the lookup happens there); behind a proxy, tunnels are kept and reused instead of opened for every request; a job whose budget cannot cover one more request is answered 402, not 404.</li>
            <li>New in 0.1.13: <code>orrery router --proxy</code> sends everything your router sends (to nodes and to the Solana RPC) through an HTTP proxy, so neither sees your address, and a proxy that is down fails the request instead of letting it out; a job&apos;s name and budget can ride in the API key (<code>orrery/&lt;task&gt;/&lt;budget&gt;</code>), so any tool that takes a key can run under a budget; every answer carries <code>Server-Timing</code> with where its time went, the node&apos;s own stages included; an answer names what your router withheld (<code>x-orrery-withheld</code>); the Intel TDX verifier checks the platform&apos;s patch level against Intel&apos;s signed TCB list and the AMD SEV-SNP verifier checks a report&apos;s firmware level (<code>--min-firmware</code> sets a floor).</li>
            <li>New in 0.1.12: ids that say who is asking (<code>user</code>, <code>safety_identifier</code>, a cache key, Anthropic <code>metadata.user_id</code>) are dropped by your router before a request leaves, and a node passes no <code>user</code> on to its model server; <code>orrery run claude --budget 0.25</code> starts Claude Code on your router as one job and prints its bill when it exits.</li>
            <li>New in 0.1.11: wire sealing (every request is encrypted to the node&apos;s own key, so nothing between your router and the node process can read or refuse it; answers carry <code>x-orrery-wire: 1</code>), and the enclave verifiers read AMD&apos;s and Intel&apos;s revocation lists.</li>
            <li>New in 0.1.10: a receipt on every private answer (<code>x-orrery-enclave</code> headers, kept in the router&apos;s log, <code>orrery sealed</code>), <code>orrery enclave verify --node</code> to audit a private node check by check, a <code>--private-only</code> router, a bill per job (<code>orrery spend --by task</code>, budgets that survive a restart), and <code>orrery provider price</code>.</li>
            <li>New in 0.1.9: a built-in verifier for Intel TDX (<code>orrery enclave verify --quote</code>, <code>tee.mode: tdx</code>), enclave verdicts in <code>orrery doctor</code>, task budgets for agents (<code>x-orrery-task</code>, <code>x-orrery-task-budget</code>), <code>orrery provider check</code>, and burn pledges that buy on mainnet through Jupiter (<code>orrery provider burn</code>).</li>
            <li>New in 0.1.8: a built-in verifier for AMD SEV-SNP enclaves (your router checks the chip&apos;s report against AMD&apos;s roots itself; <code>orrery enclave verify</code>), private nodes on SEV-SNP (<code>tee.mode: snp</code>), burn pledges that routers verify on chain with a <code>:burn</code> route and <code>x-orrery-burn</code> on answers, and each node&apos;s model server in the console, <code>/orrery/status</code>, MCP and <code>orrery providers</code>.</li>
            <li>New in 0.1.7: <code>orrery quote</code> prices a request at every provider before anything is sent (also an MCP <code>quote</code> tool and <code>GET /orrery/quote</code>), a dollar budget per request with <code>x-orrery-max-cost</code> or <code>--max-cost</code>, <code>orrery provider compare</code> ranks your price list against every other listing, <code>orrery channels --wallet</code> and <code>doctor</code> read your channels from the chain, and nodes report their model server on <code>/health</code> so routers skip one that is down.</li>
            <li>New in 0.1.6: answers carry the billed usage in OpenAI&apos;s shape with <code>usage.cost</code> in USDC (streams end with it when you set <code>stream_options.include_usage</code>), <code>orrery bench</code> measures embedding models too, and a router that loses its records picks its open channels back up from the node&apos;s last voucher.</li>
            <li>New in 0.1.5: embeddings, model fallbacks, <code>orrery bench</code>, <code>orrery spend</code> and <code>orrery provider earnings</code>, MCP prices with <code>max_price</code> and an <code>embed</code> tool, last-24-hours tables in both consoles, a Host check against DNS rebinding, and <code>--json</code> output.</li>
            <li>New in 0.1.4: the OpenAI Responses API, MCP, model aliases, resumed streams, <code>orrery connect</code> for Codex and Claude Code, cached-input prices and cache affinity, parallel lanes, <code>--max-price</code>, router and provider consoles, <code>orrery doctor</code> and <code>orrery provider init</code>.</li>
            <li>A router started with <code>--proxy</code> asks a node what address it sees before it pays for anything, and does not send while the node sees this computer&apos;s own public address. Not yet: AMD firmware on Turin, NVIDIA GPU attestation, a run through Tor itself.</li>
          </ul>
        </article>
      </div>
    </div>
  );
}
