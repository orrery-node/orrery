<p align="center">
  <a href="https://orrerynode.com"><img src="assets/brand/social-preview.png" alt="Orrery — Private AI, peer to peer. Zero cut in between." width="100%"></a>
</p>

<h1 align="center">Orrery</h1>

<h3 align="center">Private AI, peer to peer. Zero cut in between.</h3>

<p align="center">
  Your computer sends each request straight to someone else's machine and pays it directly on Solana.<br>
  No server in the middle. No account. No API key to buy. The program takes nothing.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/orrery-node"><img src="https://img.shields.io/npm/v/orrery-node?style=for-the-badge&color=9945ff&labelColor=0c0c0c&label=npm" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-14f195?style=for-the-badge&labelColor=0c0c0c" alt="MIT license"></a>
  <a href="docs/PROTOCOL.md"><img src="https://img.shields.io/badge/Solana-Anchor-5f8ff2?style=for-the-badge&logo=solana&logoColor=white&labelColor=0c0c0c" alt="Solana program"></a>
  <img src="https://img.shields.io/badge/program%20fee-0%25-14f195?style=for-the-badge&labelColor=0c0c0c" alt="0% program fee">
</p>
<p align="center">
  <img src="https://img.shields.io/badge/OpenAI-compatible-f7f7f7?style=flat-square&logo=openai&logoColor=white&labelColor=0c0c0c" alt="OpenAI-compatible">
  <img src="https://img.shields.io/badge/node-%E2%89%A522-339933?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=0c0c0c" alt="Node 22+">
  <img src="https://img.shields.io/badge/rust-anchor%201.2-dea584?style=flat-square&logo=rust&logoColor=white&labelColor=0c0c0c" alt="Rust, Anchor 1.2">
  <img src="https://img.shields.io/badge/rehearsal-914%2F914%20checks-14f195?style=flat-square&labelColor=0c0c0c" alt="914 of 914 rehearsal checks">
  <img src="https://img.shields.io/badge/payments-ed25519%20vouchers-9945ff?style=flat-square&labelColor=0c0c0c" alt="ed25519 vouchers">
</p>

<p align="center">
  <a href="https://orrerynode.com"><b>Website</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://orrerynode.com/docs"><b>Docs</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="docs/PROTOCOL.md"><b>Protocol</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://www.npmjs.com/package/orrery-node"><b>npm</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://x.com/OrreryNode"><b>X</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="SECURITY.md"><b>Security</b></a>
</p>

<p align="center">
  <img src="assets/readme/hero.gif" width="840" alt="The orrery assembling from a field of stars: your router at the core, providers on its orbits, other routers in the sky, requests and payments crossing directly between them.">
</p>

<p align="center"><sub>The landing page hero, live at <a href="https://orrerynode.com">orrerynode.com</a>: every point falls into place from the inside out, then requests leave the core as purple light and come back green as payment.</sub></p>

---

## Contents

- [What it is](#what-it-is)
- [Why peer to peer](#why-peer-to-peer)
- [Features](#features)
- [Quick start](#quick-start)
- [Routes](#routes)
- [Private inference](#private-inference)
- [Private AI on your own website](#private-ai-on-your-own-website)
- [How payment works](#how-payment-works)
- [The program takes 0%](#the-program-takes-0)
- [Holder pricing](#holder-pricing)
- [Run a provider](#run-a-provider)
- [Architecture](#architecture)
- [Security model](#security-model)
- [CLI](#cli)
- [Router console](#router-console)
- [Build from source](#build-from-source)
- [FAQ](#faq)
- [Roadmap](#roadmap) · [Changelog](CHANGELOG.md)
- [Contributing](#contributing)

---

## What it is

Orrery has three parts, and none of them is a server we run.

| | Runs on | Does |
|---|---|---|
| **Router** | your computer, `127.0.0.1:7171` | serves the OpenAI API to your tools, picks a provider for every request, signs what you owe |
| **Provider node** | anyone's machine | sits in front of any OpenAI-compatible model server, checks each signature, answers, cashes the totals |
| **Program** | Solana | holds the payment channels. No fee field, no third account, nobody can delist a provider |

<p align="center">
  <img src="assets/readme/p2p.png" width="760" alt="Your router talks to each provider's machine directly; the Solana program only holds channel deposits underneath; the place a server would sit is empty.">
</p>

Requests and answers go straight between your router and the provider's machine. The program only holds each channel's deposit: a provider redeems what you signed, and the rest comes back to you.

## Why peer to peer

|  | A hosted AI gateway | **Orrery** |
|---|---|---|
| Where your request goes | through the gateway's servers | **straight from your computer to the provider's machine** |
| What sits in between | a company that takes a cut | **a Solana program with no fee field** |
| How you pay | an account and prepaid credits | **your own wallet, a signed running total per answer** |
| Who can sell inference | whoever the gateway approves | **anyone with a model and a URL; nobody can delist them** |
| What a provider risks | chargebacks, unpaid usage | **at most one answer: the next one is served only once the last is paid** |
| What a user risks | the whole prepaid balance | **what is left in open channels, under a daily cap you set** |
| Private prompts | readable by whoever runs the box | **`:private` seals them to a verified hardware enclave** |
| If the company goes away | your tools stop working | **the program and every node keep running** |

## Features

<table>
  <tr>
    <td width="33%" valign="top">
      <b>OpenAI-compatible router</b><br>
      <sub>Chat Completions, streaming or not, and <code>/v1/models</code> on localhost. Continue, Aider, Open WebUI, LangChain and the OpenAI SDKs work unchanged.</sub>
    </td>
    <td width="33%" valign="top">
      <b>Pay per answer</b><br>
      <sub>One wallet signature opens a channel. After that a session key signs an 88-byte running total per answer. No credits, no invoices.</sub>
    </td>
    <td width="33%" valign="top">
      <b>0% in the middle</b><br>
      <sub>The settlement program has no fee field and no third recipient. The rehearsal checks that user + providers + open deposits equal the starting balance.</sub>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <b>Anyone can provide</b><br>
      <sub>vLLM, SGLang, Ollama, llama.cpp or API capacity you hold. List with one command, set your own prices. No application, no stake.</sub>
    </td>
    <td width="33%" valign="top">
      <b>Routes in one word</b><br>
      <sub>Add <code>:cheap</code>, <code>:fast</code>, <code>:trusted</code> or <code>:private</code> to a model name. The router falls through to the next provider if one fails.</sub>
    </td>
    <td width="33%" valign="top">
      <b>Sealed when you ask</b><br>
      <sub>The private route encrypts the prompt (X25519, HKDF, AES-256-GCM) to a key inside a hardware enclave whose claim the router verified.</sub>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <b>Hold $OREY, pay less</b><br>
      <sub>Providers can publish holder prices by share of supply. Your router reads your balance from chain and pays the lower price; the provider checks the same numbers.</sub>
    </td>
    <td width="33%" valign="top">
      <b>Reputation from the chain</b><br>
      <sub>USDC settled, redemptions, age and bond, read from each provider's account, plus your own router's success rate. Nothing a provider can just claim.</sub>
    </td>
    <td width="33%" valign="top">
      <b>MIT, all of it</b><br>
      <sub>The program, the router, the provider node, the rehearsal and this site. Read why every request went where it went.</sub>
    </td>
  </tr>
</table>

## Quick start

**Ask first, with nothing set up.** One line asks a computer somebody runs at home and prints what it says:

```bash
npx -y orrery-node ask --paid-by orrerynode.com "How do I ask for a raise without sounding ungrateful?"
```

No account, no wallet and no router. The question is sealed on your computer to the key in the node's listing on Solana, which your computer reads itself, so orrerynode.com carries a box it cannot open and pays the node for the answer. The node reads the question and does not see who asked. When the site hands over a key that is not in the listing, nothing is sent.

The answer alone goes to standard output, so it works in a pipe:

```bash
git diff | npx -y orrery-node ask --paid-by orrerynode.com "What could break here?"
```

Without a question it is a conversation, and an empty line ends it. `/another` asks your question of a second computer, so you can hold one answer against the other. `--effort low` has the model think less before it answers, which is quicker and costs less, and `--effort high` more. With `--keep-names` the names, emails, phone numbers, addresses and account numbers in your question and in what you pipe in stay on your computer: the node reads `Person A`, and you see the answer with the real ones back. It can miss a name, so `--look` prints the words as they would go and sends nothing. A site pays for short answers, a few in ten minutes; with your own router running, `orrery ask "<question>"` goes through it and has no limit but yours.

What opens a wallet goes to nobody, from 1.25.0: words that look like a recovery phrase, or a secret key of Solana or Bitcoin, stop the question on your computer, and you read why. With `--keep-names` the node reads `[key 1]` in their place. The words are told by the list of 2,048 English ones that wallets share and by the check built into the last of them. It can miss a phrase in another language or in a photo, so never paste one on purpose.

Put a page's address beside the question and the question is about that page:

```bash
npx -y orrery-node ask --paid-by orrerynode.com "What do they do with my photos?" https://example.com/terms
```

Your computer opens the page as a browser would, leaves out the menus around it and what it hides, and seals its words in with the question; of a long page, the parts closest to the question. The model never gets the address, which can have your name or a key in it, and the site gets a visit from your computer and nothing of what you asked. With `--tor` or `--proxy` that visit goes the same way. A page that needs you to sign in, or that stays empty until a browser has run it, can't be read like this: copy its words and pipe them in. `orrery check https://example.com/terms` holds an answer you copied against the page.

`orrery notes` is what an AI should know about you, written down once, a line for each thing in one file on your computer:

```bash
npx -y orrery-node notes add "I rent an apartment in Texas"
npx -y orrery-node notes add "Explain it without jargon" --every
npx -y orrery-node ask --paid-by orrerynode.com "Can my landlord keep my deposit?"
```

A question on its own takes along up to four lines that have to do with it, found by their words on your computer, and the ones for every question, as far as there is room. They leave inside the question, so what seals it seals them too, and the terminal prints which. What comes in a pipe, a file or a page goes without them. The computer that answers reads them and is not told who you are, though the same line in two questions can show it that one person asked both. `orrery notes for "<question>"` shows them and sends nothing, `--no-notes` leaves them all at home, and a program that reads the answer of `ask` gets none along unless it says `--notes`. [The page](https://orrerynode.com/try) keeps the same kind of lines in your browser, and `orrery notes --phone --paid-by orrerynode.com` takes yours there by a code that works once.

`--talk` keeps the talk in a file on your computer, and the same command goes on with it tomorrow:

```bash
npx -y orrery-node ask --paid-by orrerynode.com --talk boss.txt "How do I tell my boss I am leaving?"
npx -y orrery-node ask --paid-by orrerynode.com --talk boss.txt "And if they offer me more money?"
```

The next question goes back to the computer that heard the rest, with what was said sealed in with it, and to no other one. When that computer is off, nobody is asked until you add `--another`: another computer then reads the talk and goes on. orrerynode.com has no copy. `boss.txt` is plain text with everything in it, the file you asked about and the real names too, so it is as private as the place you keep it in. What `--keep-names` held back stays back for the whole talk. orrerynode.com/try saves the same file and opens yours.

`--phone` takes it along: the terminal draws a code, you point your phone at it, and the talk is open there with the next question ready.

```bash
npx -y orrery-node ask --paid-by orrerynode.com --talk boss.txt --phone
```

The talk is locked on your computer first. orrerynode.com holds the box for up to ten minutes and has no key to it: the key is in the link alone, and the link works once. It goes the other way too. Under an answer on [orrerynode.com/try](https://orrerynode.com/try), "Continue on another device" gives such a link, and `orrery ask --paid-by orrerynode.com --talk '<the link>'` keeps the talk in a file on your computer and goes on with it.

An answer can go to somebody else as a link:

```bash
npx -y orrery-node ask --paid-by orrerynode.com --link "Can you see the Great Wall from the Moon?"
```

The question, the answer and its signature are in the link itself, which is made on your computer. They stand after the `#`, which a browser doesn't send, so orrerynode.com, where it opens, never gets them. Whoever opens it sees which computer signed the answer and that not a word was changed, and nothing of it when one was. `--talk boss.txt --link` makes one of a whole talk you kept and asks nobody, and `/link` does it after an answer in a conversation. With `--keep-names` it has the stand-ins that were signed, and not the names. Your notes never go into one, and an answer about a file gets none: send the file the talk is kept in. An answer somebody sent you goes on in your terminal with `orrery ask --paid-by orrerynode.com --talk '<the link>' "<your question>"`, as long as its signature holds. Whoever has a link can read it, and so can the app you send it with.

The computer that answers signs its words, with the key in its listing on Solana, and the file keeps the signature. A node on an older version than 1.23.0 does not sign yet. So whoever gets the file from you can see whether an answer is still what that computer said, and needs nobody's word for it:

```bash
npx -y orrery-node verify boss.txt
```

It says of each answer who signed it and when, whether a word was changed since, and whether the question above it is all that was asked: an instruction that went first or a question that was cut out of the file does not stay hidden. orrerynode.com/signed says the same in a browser, without an account. An answer from orrerynode.com/try can also go out as a link, with the signature in it after the `#` that a browser doesn't send, and orrerynode.com/answer shows whoever opens it who signed it. `orrery verify '<the link>'` does that in a terminal, and prints the words only where the signature holds. A signature says which computer gave an answer, and not that the answer is right. An app gets one too: send `"signed": true` with a chat request, and the answer comes back with `signed`, or with one more chunk that has it when it is streamed. The six lines a node signs are in [PROTOCOL.md](docs/PROTOCOL.md#an-answer-its-node-signs).

An agent did something, and you want to know which model told it to. A router can keep that:

```bash
npx -y orrery-node router --paid-by orrerynode.com --record agent.jsonl
```

Every chat answer goes into `agent.jsonl` with the messages that went along, the words, the tools it had the agent run, what it cost, and the signature of the computer that gave it. It works with a wallet of your own too, and for whatever speaks to the router: Claude Code, Codex or your own program. `orrery verify agent.jsonl` checks every line of it: one word, one command or one message that was changed since, and the line is named. It exits with 0 only when every answer in the file is what was signed, so a script can go by it. `grep -n "rm -rf" agent.jsonl` finds a command, and `orrery verify agent.jsonl --line 57` shows that step in full.

The file is plain text and stays on your computer: the computer that answers keeps nothing, and you keep everything. A message is written once, however often the agent sends it again. What a signature covers is the model, the time, the messages, the words and the tools it had run; the cost and the names in a line are your router's own notes. Two things it can't show: that a whole answer was taken out of the file, and that the model was right. An answer of a node older than 1.23.0 stands there without a signature. What `--local` answers is not in the file.

A contract gets read before it is asked about. Pipe in a lease, a job offer or a subscription's terms and up to ten lines of it are printed first: what renews by itself, money to give back, what the other side decides alone, each with its clause number. Your computer finds them by the words such lines are written with, with no AI, in English contracts, and it can miss one. When the contract is too long for one question those lines go along with every question. `orrery ask --look < lease.pdf` prints them and sends nothing.

When it came back with changes, `--was` names the version before. The two are compared on your computer word by word, with no AI, and what was taken out and put in is printed before anything is sent:

```bash
npx -y orrery-node ask --paid-by orrerynode.com --was offer.pdf "Which change is worst for me?" < offer-back.pdf
```

A bank or card statement works the same way: `orrery ask < statement.csv` prints the charges that come back, what went up, and what they come to in a year. Then it asks what you could cancel and sends what it found on that, and none of the lines. A question of your own takes the lines along. When your bank only gives a PDF for each month, put them in a folder: `orrery ask --statements ~/statements` reads them together, and those of a card and an account too. It goes by dates and amounts, so it can miss a charge that changes a lot.

A lab report works the same way, and gives away less. `orrery ask < results.pdf` prints the results of a blood test that are outside the range printed beside them, with what each test measures. What goes with any question is the tests, their numbers and ranges: no other line of the report ever leaves your computer, so nobody's name, date of birth or doctor does. It goes by the way reports in English are laid out, so it can miss a test, and it doesn't know how much a result matters. In a browser it is orrerynode.com/blood-test.

An itemized hospital bill is read here too. `orrery ask < bill.pdf` prints the charges worth asking the billing office about: one that is there twice on a day, more days in a room than nights you stayed, a blood test billed beside the panel it belongs to, a date after you went home, gloves and gowns on lines of their own, and sums that don't come out. It goes by dates, codes and sums, so it doesn't say that a charge is wrong, and it can miss one. With no question it asks what to say to the billing office. Only charges, codes and sums go, with day 1 and day 2 for the dates: no other line of the bill ever leaves your computer. In a browser it is orrerynode.com/hospital-bill.

The amounts of money in an answer about a file are looked up in that file, on your computer. The ones that aren't in it are named under the answer, with how to get to them when there is one way to: `$11,720.00 is 2 × $5,860.00`, `$107 is 5% of $2,140`. One that can't be found or worked out is said first. An agent that asks through `orrery mcp --files` gets the same line. It goes by the numbers, so it can't tell whether an amount that is there is the right one.

What an answer puts in quotation marks is looked up in the file too, word for word. A quote that is a word off is printed beside what the file says, one that is nowhere in it is said first, and a clause number the contract doesn't have is named. A quote can be right and still leave out the sentence after it that matters.

So are its dates. One the contract doesn't name is counted again on your computer, from the dates and the lengths of time it does name: `December 1, 2027 is 61 days before January 31, 2028, and not 60`. A weekday that belongs to another date is named too. Which days count as business days it doesn't know.

A paper in a language you can't read, with names in it you'd rather not hand out? `npx -y orrery-node translate contract.pdf --into English --out contract.html` keeps the names, addresses and account numbers it finds on your computer, sends the rest to the nodes in parts, each sealed, and writes a page with both languages beside each other. Every number, date and name is looked up again when it is back, with no AI, and the paragraphs where one doesn't match are named. It can miss a name, `--look` shows the words as they would go, and whether a sentence says the same is more than it can tell.

`orrery check` does all of that for an answer you already have, from ChatGPT, Claude or any other AI. Copy the answer and name the file: `pbpaste | npx -y orrery-node check lease.pdf`. Every quote, clause number, amount and date in it is looked up on your computer. No AI is in that, nothing is sent, and it needs no wallet and no router. The exit code is 1 when something needs a second look, so a script or a coding agent can act on it (`--json` for the list). The same in a browser: [orrerynode.com/check](https://orrerynode.com/check).

An app gets the same from its router. Send `x-orrery-check: 1` with a request to `/v1/chat/completions`, and the answer comes back with `orrery.check`: how many quotes, amounts, dates and clause numbers in it were looked up in what the app sent, and which of them need a second look, each with where it stands in the answer and what the source has instead. A streamed answer has it in one more chunk before the usage. No AI is in that, it happens on your computer, and the node isn't told.

One question about everything in a folder. `--folder` reads the PDF, Word, email, text and CSV files in it, and in the folders inside it, and searches them on your computer:

```bash
npx -y orrery-node ask --paid-by orrerynode.com --folder ~/Documents/contracts "Which of these renew on their own?"
```

Only the parts that are close to your question are sealed and sent, each file under a number. No file name leaves, and neither does the rest of the folder. The answer has the names of your files in place of the numbers, and its amounts, quotes and dates are looked up in them. `--look` prints what would go and sends nothing. With `--keep-names` your papers help each other: somebody the gym's contract only mentions is the tenant your lease names, so both say `Person A`. No index is kept: every question reads the folder again, and without a question it is a conversation that reads it once. It finds things by their words, so a paper that says it in other words can be missed.

You don't have to ask. `orrery dates` lists what is coming up in those papers, the nearest first: a bill to pay, a price that goes up, and the last day to say no to a contract that renews on its own. Most contracts don't print that day, so your computer counts it and shows how: `July 2, 2027`, with `60 days before August 31, 2027: 12 months from September 1, 2026`.

```bash
npx -y orrery-node dates ~/Documents
```

No AI is in that, and nothing is sent. `--calendar dates.ics` writes the days to a file your calendar opens, each with a reminder before it. When a question to `--folder` is about time, the days counted in the files it goes to are sealed along with it, so the model doesn't have to count them. It goes by the words papers like these are written with, so it can miss a date or take one the wrong way: read the line it shows before you go by it.

To have every file read whole, `--each` asks the same question about every file in a folder, each one sealed and asked about on its own, and puts the answers in one table:

```bash
npx -y orrery-node ask --each ~/invoices --columns "vendor, date, total" --out invoices.csv --budget 0.50
```

What one invoice says can only change its own row. Your computer looks up every number and every date the model wrote in the file it came from, and the last column names the ones that are not there, and a date like 12/10/2026 when nothing in the folder says which way round it goes. It goes through your own router (`orrery router` in another window) and pays from your wallet; `--budget 0.50` is the most all of it may cost. With `--paid-by orrerynode.com` the site pays for five answers every ten minutes. Stopped halfway, or got more invoices? The same command goes on with the ones that have no row yet. `--keep-names` keeps the names on your computer and puts them back into the table, and `--each ~/letters "What does this one want from me?"` works without columns. In a browser, up to five files at a time go to [orrerynode.com/invoices](https://orrerynode.com/invoices).

A file full of requests goes the same way. `orrery batch` takes the file OpenAI's Batch API takes, one request on each line with a `custom_id`, and writes the answers in the lines that API writes:

```bash
npx -y orrery-node batch requests.jsonl --budget 0.50
```

Each request goes through your own router, sealed to the node that answers it, and your wallet pays for the answers. They land in `requests.results.jsonl` as they come. Stopped halfway? The same command asks only what has no answer yet, and tries the ones that failed again. One file can mix models, and chat, responses and embeddings; `--model` asks one for everything. `--keep-names` has the nodes read stand-ins for the names, and `--check` names the answers with an amount, a date or a quote in them that is not in what was sent.

**Nobody has all of it.** Every other AI service reads your whole contract, because there is one of it. Here there are many computers with many owners. `--scatter` gives each piece of a job to the owner who was sent the least of it so far:

```bash
npx -y orrery-node translate contract.pdf --into English --scatter --model glm-5.4,qwen3.6-35b-a3b
```

One model often has one owner, so name two or three, and each piece goes to one of them. At the end it says how that went: `to the computers of 4 owners. The most any one of them was sent is 27% of it`. It goes with `ask --each` and with `batch` too, and your own app gets it from your router with one header on every request of the job, its name, how many pieces it has and which one this is: `x-orrery-scatter: my-contract-1/12/3`. Nobody is ever sent more than half of the pieces, rounded up: with one owner nothing goes out, and when the others are away the rest waits. No owner is asked who takes more than three times the lowest price. An owner is a wallet, and nodes at one internet address count as one, also when they are reached through another node: that one marks which of them dialed in from the same place, and doesn't say from where. Somebody with two wallets and two addresses looks like two owners, and your router can't tell. From 1.25.0.

**A private model for your agent, with nothing set up.** One line gives Claude Code, or any MCP client, a model to ask that no company hosts:

```bash
claude mcp add orrery -- npx -y orrery-node mcp --paid-by orrerynode.com --files ~/Documents/contracts
```

The agent gets three tools. `ask` seals a question on your computer to the node that answers, and the site named with `--paid-by` carries the box and pays: no wallet, no key, no router. `models` lists what that site pays for. `files` lists the folder you named, names and sizes only. When the agent puts a name into `ask`, your computer reads that file and seals it into the question, so the agent gets the answer and never sees the file. It does see its own question and whatever the answer says. The node that answers reads the file, and is not told who asked.

Nothing outside the folder is read, and nothing whose name starts with a dot. A text file is read as it is; the words of a PDF and of a Word file are too, on your computer, and a scan or a locked PDF is refused with the reason. An email saved as an `.eml` file is read too: who sent it, its words, and what your computer finds out from the addresses in it, such as a link that reads one address and opens another. A question with its file is as long as the site carries (16,384 bytes on orrerynode.com, 4,096 on a desk unless its owner raised that). The parts of a longer file closest to the question go, and the agent is told how much of it that was; it can also name a part itself with `lines`. It can ask about a contract that came back changed: it names the version before in `was`, your computer finds the words that were taken out and put in, and the model reads them on top of the newer version. Leave `--files` out and the agent just asks. `--invite` and `--pay <keypair.json>` work as they do for `orrery router --paid-by`.

An agent can pass an answer on, too. `link: true` in `ask` gives it a link with the question, the answer and the signature of the computer that answered in it, for a pull request, a ticket or a message. Whoever opens it on orrerynode.com/answer sees whether a word was changed, and `orrery verify '<the link>'` checks it in a terminal. Your notes stay out of it, and a question about a file, a folder or a page gets none.

The agent can ask about everything in that folder at once, without knowing which file says it: it puts `.` in `folder`, or the name of a folder inside it. Your computer reads and searches every paper in there, up to two thousand, and only the parts closest to the question are sealed and sent, each file under a number. The answer the agent gets names the files each thing is from, so it can go on with one of them. Under it stands how many files were searched, which ones parts went from, which could not be read, and which amounts, quotes and dates in the answer are not in them. What was read stays in the memory of the server while it runs and is written nowhere.

A fourth tool, `dates`, lists what is coming up in the papers of that folder: the last day to say no to a contract that renews on its own, bills to pay, prices that change, terms that end. Your computer reads them and counts the days itself, with no AI, so nothing is sent and nothing is paid. The agent gets each day, how it was counted and the name of the file, and not the line it is from. It can miss a date or take one the wrong way, so read that line before you go by it.

Add `--keep-names` and the agent does not learn who is in the file either. The names, companies, emails, phone numbers, addresses and account numbers in it stay on your computer: the node reads `Person A`, and the answer the agent gets says `Person A` too. A name the agent wrote itself comes back to it as it wrote it. When you need a text with the real names in it, the agent writes it with the stand-ins and hands it to one more tool, `save`: your computer puts the names back and writes a new file into the folder, which the agent is not shown. It never writes over a file. It can miss a name, and an agent that has another tool for reading files can still open the originals, so keep the folder out of its reach.

Web pages work the same way. Start the server with `--web`, and the agent can put the address of a page into `page`: your computer opens it, leaves out the menus and what the page hides, and seals its words in with the question. The model gets no address, and the agent gets the answer without taking in the page. A page can hold orders meant for an agent that reads it. This way they reach a model that can answer and do nothing else. The answer can still repeat them, so the agent is told under it that this is the page speaking and not you. Pages on your computer and in its network are refused, except that the address your router has on the internet looks like any other from here. `--web docs.example.com` allows that site and no other, and behind `--proxy` it takes such a name, because a proxy looks names up by itself. An agent with another tool for reading the web can still use that one, so turn it off if you want it to go this way.

`orrery mcp --notes` gives an agent's questions what `orrery notes` keeps about you. The lines that have to do with a question go into it on your computer, and so do the ones for every question. What seals the question seals them, which with `--paid-by` is always. The agent, which is often a hosted AI, is told how many went and not what they say. The answer can still tell something of them. A question about a file or a page goes without.

**1. Install** (Node.js 22 or newer)

```bash
npm install -g orrery-node
orrery help
```

That is one package and nothing else: orrery-node has no dependencies. The two libraries it uses, `@solana/web3.js` and `bs58`, are inside it as readable files (`dist/vendor`), in the versions its tests ran on, with their licenses.

Stuck on something? `orrery docs "how do I stop my node"` finds what the help and this README say to that, for the release you have installed. The search is on your computer, by the words your question shares with them: no connection, no AI, and nobody learns what you are stuck on. `--json` hands it to a program, so an agent setting Orrery up can look an option up instead of guessing one.

**2. Fund a wallet** with a few USDC (each channel locks a $2 deposit by default; unspent USDC comes back when it closes) and about 0.05 SOL for fees and channel rent.

```bash
orrery wallet new
```

That makes a Solana keypair at `~/.orrery/wallet.json`, readable only by you, and prints its address and what to send it. It never writes over a file that is already there, and the router and `orrery doctor` use it without `--wallet`. A wallet file you already have (from `solana-keygen`, say) works with `--wallet <file>`.

**3. Run the router**

```bash
orrery router --rpc <your RPC URL> --daily-cap 5
```

```
Orrery router on http://127.0.0.1:7171/v1  ·  3 providers  ·  route auto  ·  wallet 7xKXtg…
session key 9WzDXw…AWWM signs vouchers; console at http://127.0.0.1:7171/
```

Already running a model on this computer (Ollama, LM Studio, llama.cpp, vLLM)? Give the router its address and it answers from there first:

```bash
orrery router --rpc <your RPC URL> --daily-cap 5 --local http://127.0.0.1:11434/v1
```

A chat request for a model that server lists goes straight to it, with no channel, no payment and no seal, and never leaves the computer; its receipt says `path=local; sent=0`. Every other model goes to the network. When the local server does not answer and a node serves the model, the request goes to the network; `x-orrery-local: 0` sends one there anyway. With `--local-up-to 4096`, a request whose prompt and `max_tokens` come to more than 4,096 tokens goes to the network too when a node serves the model, so a long one does not land on a small model at home; with no node serving it, it stays here. `/v1/models` gives each local model `local_up_to`.

`orrery router --keep none` writes nothing about your requests to disk: no log of answers (model, node, token counts, price), no list of requests no node answered, no task budgets, no count of what each node was sent. `/orrery/spend`, task budgets and agent caps count in memory until the router stops. Its channels are still kept, since they hold your money.

**4. Point your tools at it** — any API key works.

```python
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:7171/v1", api_key="unused")
reply = client.chat.completions.create(
    model="llama-3.3-70b:cheap",
    messages=[{"role": "user", "content": "Hello from the network"}],
)
print(reply.choices[0].message.content)
```

<details>
<summary><b>TypeScript, streaming</b></summary>

```ts
import OpenAI from 'openai';

const client = new OpenAI({ baseURL: 'http://127.0.0.1:7171/v1', apiKey: 'unused' });
const stream = await client.chat.completions.create({
  model: 'deepseek-v3:fast',
  stream: true,
  messages: [{ role: 'user', content: 'Explain payment channels in two lines' }],
});
for await (const chunk of stream) process.stdout.write(chunk.choices[0]?.delta?.content ?? '');
```
</details>

<details>
<summary><b>curl</b></summary>

```bash
curl http://127.0.0.1:7171/v1/chat/completions -i \
  -H 'content-type: application/json' \
  -d '{"model":"gpt-oss-120b:cheap","messages":[{"role":"user","content":"hi"}]}'
```

Every answer carries who served it and what you paid:

```
x-orrery-provider: 5Tq7…
x-orrery-route: price
x-orrery-cost: 0.000009
x-orrery-billed: 0.000009
x-orrery-listed: 0.000009
```

`x-orrery-billed` is what the node asked and `x-orrery-listed` what the prices it listed on chain come to for the same tokens; the router pays no more than the listed figure.

and the body's `usage` has the same bill: `{"prompt_tokens": 91, "completion_tokens": 102, "total_tokens": 193, "cost": 0.000018}`. Streams end with it when you set `"stream_options": {"include_usage": true}`.
</details>

<details>
<summary><b>Claude Code and Codex CLI</b></summary>

With the router running, one command starts Claude Code on it as one job and prints the job's bill when you quit (from 0.1.12):

```bash
orrery run claude --budget 0.05
```

```
orrery · claude-todo-app-1111-0834
  7 answers · 95,727 tokens (91,156 in, 4,571 out) · $0.004062 of $0.05 budget
  each answer paid from your wallet to the node that served it
```

When some of the job's answers came at your $OREY holder price, the bill says what holding took off it, on a line of its own above the last ("Holding $OREY took $0.000280 off one of these answers: the node that served it charges holders 35% less.").

While Claude Code runs its tools between steps, a busy node that keeps a $OREY holder's place holds your slot for the next one, and the next step goes straight back in (from 1.1.0): every request says more steps are to come (`x-orrery-keep-place: 1`). `--no-keep-place` turns it off.

An app or agent that can only be pointed at the router gets the same from `orrery router --keep-place` (or `ORRERY_KEEP_PLACE=1`): every request asks busy nodes to keep your place, and one that says `x-orrery-keep-place: 0` goes without. An app gets the same with `startRouter({ keepPlace: true })`, and `orrery doctor` and the `status` tool of `orrery mcp` say when it is on and which models your wallet gets a holder price on.

It names the network model outright (`gpt-oss-120b` unless you pass `--model`), tags every request with the job and its budget, and hands Claude Code a placeholder key. A key or token already in your environment is not passed on. Arguments after `--` go to Claude Code. Without `--budget` the job gets a dollar (from 0.1.13; on 0.1.12 always pass `--budget`).

Any other tool that reads `OPENAI_BASE_URL` or `ANTHROPIC_BASE_URL` runs the same way (from 0.1.13): `orrery run --budget 0.25 -- aider --model openai/gpt-oss-120b`. The job and its budget ride in the API key the tool is handed, `orrery/<task>/<budget>`, because a key is the one thing every tool lets you set. You can write such a key yourself in Continue or an SDK and get the same job budget with no wrapper.

By hand, on any version: Claude Code asks for Claude model names, so give the router an alias and point Claude Code at it:

```bash
orrery router --alias 'claude-*=gpt-oss-120b'
ANTHROPIC_BASE_URL=http://127.0.0.1:7171 ANTHROPIC_API_KEY=orrery claude
```

The key is a placeholder: Claude Code will not start without one, and the router ignores it. To bill a job as one and stop it at a limit, add `ANTHROPIC_CUSTOM_HEADERS=$'x-orrery-task: my-job\nx-orrery-task-budget: 0.05'` and read the bill with `orrery spend --by task`.

Codex CLI: `orrery connect codex --write`, then `codex --profile orrery`.

`orrery connect <client>` prints the settings for any of them. It also looks at the router those settings point at: it says when none is answering and how to start one, and when a model you asked for is not listed.
</details>

<details>
<summary><b>Cursor, Continue, Aider, opencode, Open WebUI, LangChain</b></summary>

| Tool | Setting |
|---|---|
| Cursor | its chat goes through Cursor's own servers, which cannot reach an address on your computer. Its agent takes the [MCP tool](https://orrerynode.com/agents) instead |
| Continue | a model with `provider: openai`, `apiBase: http://127.0.0.1:7171/v1`, `model: deepseek-v3` |
| Aider | `orrery connect aider` prints `OPENAI_API_BASE=http://127.0.0.1:7171/v1 OPENAI_API_KEY=orrery aider --model openai/gpt-oss-120b` |
| opencode | `orrery connect opencode` prints an `opencode.jsonc` with the router as an OpenAI-compatible provider |
| Open WebUI | Admin → Connections → OpenAI API: URL `http://127.0.0.1:7171/v1`, any key |
| LangChain | `ChatOpenAI(base_url="http://127.0.0.1:7171/v1", api_key="unused", model="qwen3-235b")` |
</details>

The full guide, with every flag and a troubleshooting table, is at **[orrerynode.com/docs](https://orrerynode.com/docs)**.

## Routes

<p align="center">
  <img src="assets/readme/routes.jpg" width="840" alt="One word after the model name decides the route; the router ranks candidate providers and picks one.">
</p>

| Suffix | Route | Picks |
|---|---|---|
| *(none)* | auto | `0.6 × relative cost + 0.25 × relative first-token time + 0.45 × (1 − reputation)`, among providers above your reputation floor |
| `:cheap` | price | lowest expected cost for this request |
| `:fast` | speed | fastest first token this router has measured (EWMA) |
| `:trusted` | reputation | settled volume 35% · redemptions 15% · age 15% · bonded $OREY 10% · this router's own success rate 25% |
| `:private` | privacy | only providers whose enclave this router verified; the request is sealed, and the answer names the enclave in `x-orrery-enclave`, `x-orrery-enclave-image` and `x-orrery-enclave-verdict`. Start the router with `--private-only` to make every request take this route, whatever it asks for |

The router tries the top three providers in order and rests a failing one, 15 seconds after the first failure and up to 4 minutes after several in a row, so a slow or dead provider is skipped without your tool noticing. If a provider drops a stream mid-answer, the router hands the text so far to the next provider whose manifest says `resume: true` and keeps writing into the same stream; the provider that dropped it is paid nothing for that answer. Pin one with `x-orrery-provider: <address prefix>`, or set the route with `x-orrery-route`.

## Private inference

Add `:private` to any model name and your router seals the prompt to a node running inside a confidential VM (AMD SEV-SNP or Intel TDX), so only that enclave can read it. Before it seals anything, your router reads the chip's own report and checks eight things itself, on your machine: the chip is AMD's or Intel's, its maker has not revoked it, the chip signed this report, the chip is patched, the host is locked out, it runs the image it claims, the key is the enclave's, and the claim on Solana still holds. No account, and no company in the middle you have to trust.

- **Proof on every answer.** Your router writes `x-orrery-sealed: 1` on every answer it sealed to an enclave it verified, and on no other; a node cannot set it. `x-orrery-enclave` and `x-orrery-enclave-checked` say which enclave and when your router last checked it.
- **Never in the clear instead.** A `:private` request no verified enclave can take comes back `503 no_provider`: nothing was sent, nothing is owed.
- **Any client.** The same on `/v1/chat/completions`, `/v1/messages` and `/v1/responses`, streamed or not.
- **Shut for later, too.** A node holds a second key, for ML-KEM-768 (FIPS 203), and every request is sealed to both of its keys, `:private` or not. Somebody who records the box today cannot open it later by breaking one of them, with a quantum computer or without. `orrery doctor` shows which nodes have shown both.
- **Not only chat.** Embeddings on `/v1/embeddings`, reranking on `/v1/rerank`, speech on `/v1/audio/speech` and image generation on `/v1/images/generations` go sealed the same way with `:private` on the model name: the vectors, the scores, the audio and the images come back from inside the enclave, with the same headers.
- **Make it the rule.** `orrery router --private-only` seals every request or refuses it, `--private-models` lists `<model>:private` in `/v1/models` for apps that pick from a menu, `--agent-route inbox=private` seals one agent's work whatever it asks for, and `x-orrery-max-check-age` asks for a more recent check.
- **See what your router checked.** `orrery enclaves` and the Enclaves panel of the router console list every node that claims an enclave and why it passes or not. Both also name the key each one's claim on chain names, by the 16 characters `x-orrery-enclave-key` takes as they are, so a conversation can be held to one enclave from its first request.
- **Serve sealed prompts.** Run the node and the model server inside one confidential VM and set `tee.mode`, `tee.renew`, `tee.sealedOnly`, `upstream.cacheSalt`, `upstream.baseUrl` and `dataDir` (a folder on the VM's own disk, where the node keeps its enclave key) in provider.json. `tee.source` names the public GitHub repository your image was built from, with GitHub's record of the build beside it, and routers check that record before they seal to you. `orrery provider check --config provider.json` says where your sealed prompts go and where the key is kept.

More at [orrerynode.com/private](https://orrerynode.com/private).

## Private AI on your own website

One line puts a question box on a page, with nothing to install and nothing to run:

```html
<script async src="https://orrerynode.com/private.js"></script>
```

Visitors ask about the page they are reading. The box is a frame of orrerynode.com, which a browser keeps apart from your page, so your website can't read the question, and it is sealed to the node that answers, so orrerynode.com can't either. orrerynode.com pays for the answers, about $0.15 a day for all websites together. The page has to come over https. In React or Next.js, which move scripts, say where the box goes with `data-in="#help"`. What stands around the box is your page's, so your visitors have your word that it is the real one. [See it work](https://orrerynode.com/embed).

With your own wallet and your own limits, `orrery desk` puts the box there. Visitors still need no wallet and no account:

```bash
orrery desk --origin https://example.com
```

It opens on this computer first, with a page to try it on. Give it an https address and paste two lines into your site:

```html
<script type="module" src="https://desk.example.com/ask.js"></script>
<orrery-ask></orrery-ask>
```

The box takes the typeface and the colours of the page around it. Say how it should answer with `instructions`, as in `<orrery-ask instructions="You help renters. Answer in under 90 words.">`; they travel in the sealed box, and anybody can read them in your page's source.

The visitor's browser checks that the node signed its own key, seals the question to that key and opens the answer itself. What reaches your server is a box of one size and a bill, so there are no questions in your logs, and none to lose. The node reads the question; what it sees of the sender is your server's address.

You set what it may cost: `--per-answer` (0.01 dollars unless you say otherwise), `--per-day` (1 dollar) and `--per-visitor` (10 questions an hour). It keeps to three nodes while they answer, each with a channel holding $0.50 of USDC (`--deposit`), and what is not spent comes back when you close it. A desk can carry more than a short question: `--longest-question 16` (or 64) is the KB it takes and `--longest-answer 2000` the tokens it pays for, where 4 and 1000 are the usual (400 up to 1.19.0, and where `--per-answer` is under a cent). A question is padded to the smallest of the three sizes that holds it and goes to a node whose model has room for all of it, so `orrery ask "What is wrong here?" --paid-by desk.example.com < report.txt` asks about a whole file. Behind a reverse proxy add `--behind-proxy`, so each visitor is counted and not the proxy. Its channels are kept in `~/.orrery/desk`; up to 1.17.0, keep that folder on a disk that outlives a restart.

A desk needs no disk, so it runs on any host that starts Node 22 and hands it a secret. Put the secret key of a wallet in `ORRERY_WALLET_KEY` (the list from a keypair file, or base58) and start it with `npx -y orrery-node desk --host 0.0.0.0 --behind-proxy --origin https://example.com`; it listens on `PORT` when the host sets one. After a restart it finds the channels it opened before on Solana, asks each node for the last payment it holds and goes on from there, so there is no second deposit. Give it a wallet of its own with only what you mean to spend, since whoever runs the host can read its secrets. Without a disk `--per-day` starts again after a restart. If your host writes the visitor's address in a header of its own, name that one: `--behind-proxy cf-connecting-ip`.

To build your own box, call the script: `const { ask } = await import('https://desk.example.com/ask.js')`, then `await ask(question, { on })`. People at a terminal need no page: `orrery ask --paid-by desk.example.com "<question>"`. A Python program needs one file and nothing else: `curl -sO https://orrerynode.com/ask.py`, then `from ask import ask`; a program written for openai's client changes one line to `from ask import OpenAI` and names the model `auto`. `answer.conversation.save("talk.txt")` keeps the talk with the signature of the computer under each answer, for `orrery verify`. In JavaScript the SDK stays: `new OpenAI(sealed('desk.example.com'))`, with `sealed` from `orrery-node`, seals each request inside the program, and `new Anthropic(sealed('desk.example.com'))` does the same (up to 1.19.0: `{ apiKey: 'none', fetch: sealedFetch('desk.example.com', { model: 'auto' }) }`). Every desk serves the file with its own address in it. Visitors trust your page with what they type into it, as they do any page; the script is served as it was written, so they can read what it does.

An agent written in Python goes the same way. `from ask import AsyncOpenAI` stands where openai’s async client would, inside the OpenAI Agents SDK, LangChain and Pydantic AI, with tools and streaming.

One desk is enough for a whole team. `orrery desk --members ana,bo` answers only the people you name, and `orrery desk invite ana bo --at https://desk.example.com` prints the line to send each of them: `npx -y orrery-node router --paid-by desk.example.com --invite ana.8XcjRrKQ1FzjTJ8NA4J1tn`. They need no wallet, and AI tools use the address they always use, `http://127.0.0.1:7171/v1`: chat in the forms of OpenAI, Claude and Codex, streamed or whole. Each request is sealed on that computer. An invite is made of the desk's wallet and the name, so nothing is stored; start the desk without a name and that invite opens nothing any more. Each person has the `--per-visitor` limit to themselves. Add `--longest-question 64`, the most one request can be; a coding agent that reads whole projects sends more than that and wants a router with a wallet.

A desk can charge instead of giving. `orrery desk --charge 0.01` asks whoever sends a question for a cent in USDC on Solana, with [x402](https://github.com/coinbase/x402): the desk answers HTTP 402 with its price, the client signs one transfer, and the desk sends it once the answer has begun. No answer, no charge. Whoever pays needs USDC and no SOL, no account and no key from you:

```bash
orrery ask --paid-by desk.example.com --pay wallet.json "What is a payment channel?"
orrery router --paid-by desk.example.com --pay wallet.json --per-day 1     # every AI tool on this computer
```

`--most` (0.05 dollars) is the most `ask` pays for one answer, and `--per-day` (1 dollar) is what a router spends in a day. A program of your own pays through any x402 client: `await ask(question, { fetch: wrapFetchWithPayment(fetch, client) })` with the desk's `ask.js`. You pay the node out of what comes in and keep the difference; `--per-answer` cannot go above `--charge`. The network fee of each payment is the desk’s, 0.00001 SOL, so its wallet needs a little of that too. The desk is paid and cannot read the question. The node reads it and is not told who paid. The transfer itself is on Solana, so anybody can see that this wallet paid this desk, and not what for.

A desk can sell answers in advance, as a key. `orrery desk --charge 0.02 --prepaid` sells 50, 250 or 1,000 of them for one payment, and whoever buys gets one line to use like any API key:

```bash
orrery key buy 50 --at desk.example.com --pay wallet.json
orrery router --key <key>     # every AI tool on this computer, with no wallet on it
```

The key is made on the buyer's computer, and your desk never sees it. The desk signs a list of blinded numbers for the payment ([RFC 9497](https://www.rfc-editor.org/rfc/rfc9497)), and one of those numbers comes back with each question. So it can tell that an answer was paid for, and not with which key. A question nobody answers costs none; one that the model thought about until its room was gone counts. The desk shows what it signs with, the same for every buyer, and `orrery key buy` prints it, so two buyers can compare. On a new computer the list is signed once more, and that tells the desk that whoever asks there is the one who bought it. The line works on every computer it is typed on, in `ORRERY_KEY` on a server, and in a program: `new OpenAI(sealed('desk.example.com', { key: process.env.ORRERY_KEY }))`. The purchase is on Solana, and like any website the desk still sees internet addresses. It keeps in `~/.orrery/desk` which keys were paid for and which answers were given, so this one needs a disk that stays.

From 1.25.0 those keys can draw as well. `orrery desk --charge 0.02 --prepaid --pictures` looks for nodes that draw, and a picture takes as many answers of a key as pay for it at `--per-answer` each, five at the most. At 0.01 dollars an answer, a picture for $0.024 takes three. They go together or not at all, and the key keeps them when nobody draws it:

```bash
orrery draw "a paper boat on a flooded street at dawn" --key
```

A desk can answer the holders of a token, any token on Solana. `orrery desk --holders <token address>` gives a wallet with 0.01% of the supply 20 private questions a day, 50 from 0.1% and 100 from 1%, and your wallet pays for the answers, up to `--per-day`. On your page it is one more word:

```html
<script type="module" src="https://desk.example.com/ask.js"></script>
<orrery-ask holders></orrery-ask>
```

```bash
orrery ask --paid-by desk.example.com --holder wallet.json "What is a payment channel?"
orrery router --paid-by desk.example.com --holder wallet.json     # every AI tool on this computer
```

A holder's wallet signs one line of text a day, and nothing moves. The desk reads on Solana what that wallet holds and signs the day's passes blind, the way [RFC 9497](https://www.rfc-editor.org/rfc/rfc9497) describes: it never sees the passes it signs. Each question then comes with one of them, which says that a holder is asking and not which one, and a proof makes sure the desk signed everybody's with the same key. Like any website, the desk still sees the internet address both times, and the fewer holders ask in a day, the smaller the crowd each of them is in. `--holder-questions 0.5:5,2:40` sets shares and questions of your own, and with `--charge` everybody else can pay for an answer.

Part of every payment can go to $OREY. `orrery desk --charge 0.02 --burn 50` buys $OREY on the market with half of each payment and burns it, from the desk's own wallet. It buys once ten cents have come together, so the network fees stay small next to the buy, and no answer waits for it. The market writes that transaction, so the desk has Solana try it first and signs only when no more than the USDC due leaves and the $OREY arrives. The desk's page and its `GET /api/try` list the last five, each with the transaction of the buy and of the burn. The share is yours to choose or to leave out, and the program on Solana still takes 0%. What is left of a payment has to cover `--per-answer`.

A part can also go to the people who hold a token, in USDC. `orrery desk --charge 0.02 --to-holders 20` sets aside 20% of each payment for the holders of $OREY, or of your own token when the desk runs with `--holders <token>`. They sign nothing and claim nothing. Once a day, at a moment nobody is told beforehand, the desk reads from Solana who holds how much and divides what has come together, from a dollar. A wallet is sent its part once it is worth ten cents, into the USDC account it already has; until then it adds up. Pools and program vaults hold tokens for others, so they take no part, and neither does the desk's own wallet. `--not-to <wallet,…>` leaves out others, like an exchange's or your team's, and the desk's page names them. The desk's page and `GET /api/try` list what was sent, each transfer with its transaction. This needs a Solana RPC that lists the holders of a token, and a folder that stays: `~/.orrery/desk` keeps what each wallet is due.

### In a web app, paid by its users

An app in a browser can have private AI with no API key and no server of its own. Its users bring the answers:

```js
import { connect } from 'https://orrerynode.com/app.js';

button.onclick = async () => {
  const ai = await connect({ answers: 20 });
  const { answer } = await ai.ask('What does this clause mean?');
};
```

`connect()` opens a window of orrerynode.com, where the person says how many answers the app may use, from a key they paid for. The app is handed as many signed numbers, each good for one answer, and never sees the key. The question is sealed on the app's page, so neither orrerynode.com nor your server reads it on the way. The OpenAI library takes the same thing: `new OpenAI({ ...ai, dangerouslyAllowBrowser: true })`. orrerynode.com/apps has it at work.

## How payment works

<p align="center">
  <img src="assets/readme/payments.jpg" width="840" alt="A payment channel: a running total signed after every answer, and the 88 bytes of the latest voucher.">
</p>

```mermaid
sequenceDiagram
    autonumber
    participant T as Your tool
    participant R as Router · your computer
    participant P as Provider node · their machine
    participant S as Solana program
    R->>S: open_channel(deposit, session key) · once per provider
    T->>R: POST /v1/chat/completions · llama-3.3-70b:cheap
    R->>P: request + channel + last signed total
    P-->>R: streamed answer + usage record
    R->>P: new voucher: signed running total
    P->>S: redeem(highest total) · whenever it likes
    S-->>P: USDC to the provider's wallet · nothing to anyone else
```

**The voucher** is 88 bytes, signed with ed25519 by a session key that never leaves your computer:

| Bytes | Field |
|---|---|
| 0–15 | `orrery/voucher/1` (domain separator) |
| 16–47 | channel address |
| 48–55 | cumulative amount, u64 little-endian, USDC base units |
| 56–87 | usage hash: `sha256(previous ‖ "requestId\|model\|in\|out\|cost")`, a chain over every answer |

The router prices each answer itself from the provider's published list and pays **the smaller** of its number and the provider's. A provider serves the next request only once the previous one is paid, so it is never owed more than one answer, and you never pay for one you did not get. To redeem, anyone submits `[Ed25519Program check, redeem]` in one transaction; the program reads the instructions sysvar to confirm the check covers exactly this key and these bytes.

`orrery bill` proves what was spent. The usage hash in a voucher is a chain over every answer it pays for, and the program keeps the one a node cashed with. Your router writes each of those answers down as a line on your computer, `orrery bill` makes the hash again from the lines, and says whether it is the one on Solana:

```
$ orrery bill
Attic Mac  channel 5HURjz…
  on Solana     0f3d 0d2b … 56df   $0.043778 cashed
  your bill     0f3d 0d2b … 56df   212 answers, $0.043778
  the same      no line was added and none left out
  since then    2 answers signed for and not cashed yet, $0.000627

$ orrery bill --out bill.json      # the same lines, for whoever has to check them
$ orrery bill --check bill.json    # on their computer: no wallet, no router
```

The file has models, token counts and prices, and no question and no answer. A line that was changed, added or taken out gives another hash, and `--check` names the line and exits 1. Somebody with no terminal can drop it on [orrerynode.com/bill](https://orrerynode.com/bill), which reads it in the browser. `--desk` is the same for what an `orrery desk` paid.

## The program takes 0%

<p align="center">
  <img src="assets/readme/zero.jpg" width="760" alt="The program in the middle takes 0%. Where the rehearsal's 100 USDC went: 97.999864 back with the user, 0.000199 paid to providers, 1.999937 still in open channels.">
</p>

There is no fee field in the program and no third account to send a fee to. In the local rehearsal, 100 USDC went in and 100 USDC is accounted for: back with the user, paid to the providers, or still in open channels. There is no fourth line.

## Holder pricing

A provider can publish holder prices next to its list prices: hold a share of the network token's supply, and that provider charges you less. The token is the mint the program's admin sets once as its bond mint ($OREY), so a tier means the same thing at every provider. That mint is set to `2nB8hRZcSGKbxpfazRd749nXbWRgG27q6yQcasWcThse` ([tx](https://solscan.io/tx/2pDwnjaSZCoZZuGYEYQP6tKr6QhCJdRhcU4urxEMybaQ6CtcDkNwnajwsSJCq1JeKYAd4gWhMtPEmA53rfyQMFir)), so holder prices are on.

| You hold | You pay at a provider with these tiers (the seed provider's) |
|---|---|
| less than 0.1% of $OREY supply | the list price |
| 0.1% or more | 20% less |
| 1% or more | 35% less |

- **Your router** reads your wallet's $OREY balance and the token's supply from chain, ranks providers by the price you will actually pay, and signs at that price.
- **The provider** reads the same two numbers for the wallet that opened the channel and charges the same. Both sides use one integer formula, so they agree without trusting each other.
- **The tiers are part of the price list**, whose sha-256 is on chain. A provider that lists holder prices and does not apply them still gets paid its own number, but every router that sees it counts the miss against its success rate.
- **Nothing is taken from anyone.** The settlement program does not change and still has no fee. A holder price is a discount a provider chooses to give.

Providers add tiers to `provider.json`, in basis points (`share` of supply, `off` the list price):

```jsonc
"holder": { "tiers": [{ "share": 10, "off": 2000 }, { "share": 100, "off": 3500 }] }
```

## Run a provider

<p align="center">
  <img src="assets/readme/providers.jpg" width="840" alt="Providers: every one is someone's own machine.">
</p>

Every provider is someone's own machine. Put a node in front of any OpenAI-compatible server, set your prices, and list it; routers anywhere can then pay you per answer.

**One line, from a computer with nothing on it.** In Terminal on a Mac or Linux, or in PowerShell on Windows:

```bash
curl -fsSL https://orrerynode.com/join.sh | sh     # Mac, Linux
irm https://orrerynode.com/join.ps1 | iex          # Windows
```

It installs what is missing, Ollama and Node.js, and runs `npx -y orrery-node join --paid-by orrerynode.com`. Each step is said before it happens, a computer that already has one of them keeps it, and the two files are short enough to read first ([join.sh](web/public/join.sh), [join.ps1](web/public/join.ps1)). Where Node.js is missing on a Mac or Linux it takes the official build, checks it against the checksum nodejs.org lists, and keeps it in `~/.orrery`; the node's command is then `~/.orrery/orrery`. What you write after `sh -s --` goes to `join`, for example `sh -s -- --paid-by orrerynode.com --always-on`.

**One command, with Ollama and Node.js there.** Install [Ollama](https://ollama.com) and open it, or run any model server, and type `npx -y orrery-node join`. When Ollama has no model in it yet, the command asks once and has Ollama download one that fits the computer's memory and disk (`--yes` answers for you). Then it makes a wallet, writes the settings with prices you can change, and finds a way in: it asks the nodes listed on Solana which of them carry others and dials out to the nearest with room, so there is no port to open, no domain and no certificate. Once it can be reached it asks for about 0.012 SOL, once, with a QR code a phone wallet reads: the rent of the listing, and fee money for the node's payouts. When that arrives it lists itself on Solana and starts answering. Stop it and type it again and it goes on from where it was. `--public-url https://…` lists the computer's own address instead, `--through https://…` goes through another node.

What the node earns is paid in USDC to its own wallet, a file on that computer. `npx -y orrery-node withdraw --to <address>` sends it to any Solana address, such as the wallet on your phone: all of it, or `--amount 12.5` of it. It shows where the money goes and asks first. When the wallet has no SOL, the node's own key pays for the transfer.

To stop for good, `npx -y orrery-node leave` does it in one command: the listing on Solana closes, so routers send nothing new; the node finishes the answers it is giving and stops, and no longer starts with the computer; and everything signed to it is paid out to its wallet. It says so and asks first. Nothing is deleted, and `orrery join` opens the same listing again without paying its rent a second time.

`npx -y orrery-node join --always-on` keeps it on: launchd on a Mac or systemd on Linux starts the node again after a restart and whenever it stops, for your own user, so the window can be closed. It does so on Windows too, with Task Scheduler and without administrator rights. Its log is `~/.orrery/node.log`; `--always-on off` ends it. `npx -y orrery-node@latest join --always-on` moves it to a newer release: it takes along everything the node was started with, and puts the old one back if the new one does not answer. A node that is told to stop, by Ctrl-C or by the computer, finishes the answers it is giving and has each one signed for before it goes, within 18 seconds; Ctrl-C again stops it at once.

Is it on? `https://orrerynode.com/address/<its listing>` opens on any phone and says whether the network reaches the node, when it was last asked, and, when it is off, the line that brings it back. `https://orrerynode.com/api/node/<its listing>` says the same to a program: 200 while the node is on, 503 while it is off or its model server turns questions away, so any uptime monitor can tell you when it goes. A node can be up while the model behind it is not: then its page says so, with since when, and nobody is sent to it until it answers. The site asks every node twice a minute whether it is there, and one that was off is found again within two minutes.

Orrery pays for the listing of the next 20 nodes, so a computer whose owner has no SOL can join: `npx -y orrery-node join --paid-by orrerynode.com`. The node builds the transaction and signs it with its wallet, and orrerynode.com checks that the node answers from outside, pays the rent, opens the wallet's USDC account and gives the node's key the fees of its first payouts. Any site can offer the same: the package names none and asks none by itself, only the one you type. Without `--paid-by` you pay with your own SOL.

The model server may come later: with none on the computer, `join` says what to install, names a model that fits its memory, and goes on by itself once the model is there.

`npx -y orrery-node join --carry`, on a node with an address of its own: lends that address to up to 16 nodes that have none, 5 GB a day at most, and keeps `"carry"` in provider.json. `--carry off` ends it.

**Or hand it to your coding agent.** Tell Claude Code, Codex, Cursor or any agent with a terminal:

```
Read https://orrerynode.com/node.md and make this computer an Orrery node
```

[That guide](https://orrerynode.com/node.md) has it ask you before anything costs money or opens your computer, and never touch the wallet's key.

The same, a step at a time:

```bash
orrery wallet new                                                      # the wallet you are paid to (no Solana tools needed)
orrery provider init                                                   # find Ollama, vLLM, llama.cpp, LM Studio or SGLang and write provider.json
orrery provider register --config provider.json --fund-key             # list on chain and fund the node key, one transaction
orrery provider show     --config provider.json                         # what the chain says, including your node key
orrery provider start    --config provider.json                         # serve, check vouchers, redeem
```

**A new node is asked from its first day.** For its first week on the network, the demo on [orrerynode.com/try](https://orrerynode.com/try) asks it before any older node that serves the same chat model (at up to $0.001 an answer), and every router from 1.13.0 on gives one new conversation in ten to a node in its first week, when it costs no more than the node the route picked. The moment a router pays for its first answer, the node says so once: in its log, in its `notify` webhook, on its console and in `orrery provider status`. What the one command does, what listing takes and the list of every node so far are at [orrerynode.com/run](https://orrerynode.com/run).

**The first payout goes out by itself.** Seconds after a router first pays it for an answer, the node sends the money to your wallet. After that a channel is paid out when it holds $0.05, or once what it holds has waited seven days, from $0.002 up. On a Mac, `orrery provider start` keeps the computer awake for as long as the node runs; on any computer, the node says when it slept and when routers can no longer reach it, in its log and to its `notify` webhook.

`orrery provider init` writes the wallet's address into provider.json and `register` reads it from there, so no step asks for `--wallet`. `--fund-key` sends the node's key its fee money (0.01 SOL unless you give an amount) in the transaction that lists the node, so there is one address to fund. A wallet file you already have works the same way with `--wallet <file>`. On a public cluster, `register` will not list a `publicUrl` only your own network reaches (127.0.0.1, 192.168.x, a .local name); `--private-address` lists it anyway for routers on that network. Where the model server says how much context it serves each model with (vLLM and SGLang report `max_model_len`), `init` lists that, and `provider check` warns when provider.json lists more: a longer request fails at the server and counts against the node. Ollama does not say it in `/models`, so `init` asks Ollama itself: `/api/ps` for a model that is loaded, the `num_ctx` of its Modelfile (`/api/show`) for one that is not, and lists what it reads, with `maxOutput` at a quarter of it up to 4,096; llama.cpp says `n_ctx` in `/props`. A model Ollama says nothing about is listed at 4,096 tokens, with how to raise it (`OLLAMA_CONTEXT_LENGTH`), since Ollama reads only as much of a prompt as its context setting allows and drops the start of the rest without an error. `provider check` asks the same way: it says when provider.json lists less than the server reads (the node could take longer prompts) or more than Ollama reads, and names a model Ollama keeps partly outside GPU memory, which answers slower than one that fits.

A computer that nothing outside can reach can be a node too. `orrery provider init --through https://<a node that carries others>` writes `"through"` into provider.json: the node dials out to that one and is reached there, at `<its address>/n/<your node key>`, which is the address `register` lists. No port to open, no domain, no certificate. A request that comes that way has to be sealed to your node's own key, so the node in the middle sees which node was asked, how much and when, and neither the words nor who asked. When it goes away yours says so in `orrery provider status` and tries again until it is back; to move to another, change `"through"` and run `register`. Any node with an address can carry others: `orrery provider start --carry`, or `"carry": { "nodes": 16, "gbPerDay": 5 }` in provider.json. It lets routers through only to nodes listed on Solana at its address, and carries a new one for a day while it gets listed. A node set up with `orrery join` does not depend on the one that carries it: when that one has stayed away for ten minutes, it asks the other nodes on Solana, dials out to the nearest that takes it, and writes the new address into its listing with its own key paying the fee. If you named the carrier yourself with `--through`, provider.json says `"throughFixed": true` and it is left alone.

A node in an enclave that keeps slots for holders (`"holderSlots"`) keeps them for `:private` requests too, since those go only to enclaves. `/v1/models` counts such nodes apart under `holder_slots.private`, and `orrery models` and the MCP `models` tool say it beside the model: "3 nodes keep slots for $OREY holders: your wallet takes them at 2 · for :private, 1 of them runs in a verified enclave, your wallet takes them there".

A new node can open to $OREY holders first (from 1.1.0): `orrery provider init --holders-first 24` writes `"holdersFirstUntil"` 24 hours ahead, and until then every model answers only wallets that get its holder price, then every wallet. With `--slots`, `--keep-place 10` writes `"keepPlaceSecs"`: a holder whose request says more steps follow keeps its slot for 10 s after each answer, so an agent's next step goes straight back in. `--holders-only qwen2.5:7b` keeps that model for holders from the start (`"holdersOnly": true` on it); name several with commas, by your model server's name or the id on the network.

```jsonc
{
  "name": "My GPU",
  "region": "eu-west",
  "publicUrl": "https://gpu.example.org",
  "rpcUrl": "https://your-rpc.example.com",
  "settleMint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "wallet": "~/.orrery/wallet.json",
  "upstream": { "baseUrl": "http://127.0.0.1:8000/v1" },
  "models": [
    { "id": "llama-3.3-70b", "upstreamModel": "meta-llama/Llama-3.3-70B-Instruct",
      "context": 131072, "maxOutput": 8192,
      "price": { "input": 120000, "output": 300000 } }      // USDC base units per million tokens: $0.12 / $0.30
  ],
  "redeem": { "everySecs": 300, "minUnits": 50000 }
}
```

<details>
<summary><b>Upstreams</b></summary>

| Server | `upstream` |
|---|---|
| vLLM | `"baseUrl": "http://127.0.0.1:8000/v1"` |
| SGLang | `"baseUrl": "http://127.0.0.1:30000/v1"` |
| Ollama | `"baseUrl": "http://127.0.0.1:11434/v1"` |
| llama.cpp | `"baseUrl": "http://127.0.0.1:8080/v1"` |
| OpenRouter or any API | `"baseUrl": "https://openrouter.ai/api/v1", "apiKeyEnv": "OPENROUTER_API_KEY"` |
</details>

<details>
<summary><b>Keep it running with systemd</b></summary>

```ini
[Unit]
Description=Orrery provider node
After=network-online.target

[Service]
ExecStart=/usr/bin/env orrery provider start --config /etc/orrery/provider.json
Environment=OPENROUTER_API_KEY=...
Restart=always
User=orrery

[Install]
WantedBy=multi-user.target
```
</details>

- **See how soon it begins to answer.** A node measures the time from a question reaching it to its first word, for each model (the middle of its last nine), and says it at the end of each `served` line, in `orrery provider status` (and its `--json`) and on the console. The demo on orrerynode.com asks the nodes that begin sooner more often, so where that wait is long the node says what helps.
- **Take agents too.** An agent hands the model its tools with every step, and some model servers turn such a request away whole. A node says which of its models cannot use tools, on `/health`, in `orrery provider check` and in `orrery provider status`: routers send requests with tools to nodes that can, and count nothing against the others. For agents to come to you, use a model with the "tools" tag in Ollama, `--enable-auto-tool-choice` with a `--tool-call-parser` in vLLM, or `--jinja` in llama.cpp.
- **Keep the data folder.** Between redemptions, what routers signed to you exists only in the ledger in `dataDir` (default `~/.orrery/provider`): up to `redeem.minUnits` per channel. In a container, mount a disk there. `orrery provider check` flags a temporary folder or a container's own disk, and the node says so when it starts (0.1.16). `orrery provider check` adds a `kept here` line: what the node holds in that folder, counted from its files (answers served, payouts, refusals, days of books), after reading every line for a prompt or an answer; they hold models, token counts, prices, timings and payouts, and the line fails, naming the file and line, if one carries the words of a request. `orrery provider status` says the same under the last answer, with a ✗ when a line carries them, and `--json` gives `kept: { clean, answers, detail }` for a monitor.
- **List payment inside on chain.** `"paymentInside": true` in `provider.json` puts in your price list, whose hash is on chain, that the node reads the channel and the voucher from inside the seal. Routers then keep payment out of headers from their first request to you, whatever your host or balancer does to `/v1/wire`, and send you nothing in the clear if your wire key goes missing. It changes the list, so run `orrery provider register` again after setting it. `orrery provider init` sets it for a new node, and the node's log line for an answer paid this way names no channel and no running total, since the log goes to whoever hosts the node (0.1.17).
- **Say where your weights come from.** A model in `provider.json` can carry `"weights": { "source": "huggingface.co/meta-llama/Llama-3.3-70B-Instruct", "revision": "6f6073b", "sha256": "<sha256 of the weights file>", "license": "llama3.3" }`, with `"derivedFrom"` naming the original when you serve a quantization or a fine-tune of it. It goes on your price list, whose hash is on chain, so a router reads exactly what your wallet listed. `orrery models`, the router's `/v1/models` and the models tool of `orrery mcp` show, for each model, what the nodes serving it state (the original or what it was derived from, at how many nodes, and how many state nothing), as each node states it. The node refuses to start on a statement it cannot read and names the field. It changes the list, so run `orrery provider register` again after setting it. On the asking side, `llama-3.3-70b:open` goes only to the nodes that state where the model's weights come from, and `llama-3.3-70b:original` only to the nodes that state the original weights; when none does, nothing is sent and the answer says what the nodes state. `orrery provider weights <folder>` hashes the files you serve the model from into one root for `"root"`; anyone with the same files gets the same root, and routers group the nodes that state it. Point it at a Hugging Face snapshot (`~/.cache/huggingface/hub/models--org--name/snapshots/<commit>`) and it prints the whole statement to paste: source, revision, license and root from the folder and its model card, and `derivedFrom` when the card's `base_model` is another maker's. Every answer from a node that states weights for the model carries them in `x-orrery-weights` (`source=…; revision=…; sha256=…; root=…; license=…`, and `derivedFrom=…` for a derived build), and the ask tool of `orrery mcp` puts them on a line under the answer, so you see which weights answered, request by request. The router keeps them beside each answer it paid for, so `orrery spend` counts which weights gave your answers (original, derived, none stated) under its total, and `orrery spend --by weights` gives each build its own row with what it cost; the router console shows the same under its week of spending. On the node side, `orrery provider check` has a weights line: what routers read of each model's statement and which asks (`:open`, `:original`) reach it. `orrery provider status` and the node's console say the same, and `--json` carries it as `weights`.
- **Run it in a container.** `orrery provider compose --config provider.json` writes a `docker-compose.yml` for your node: the official Node image running this package from npm, your config and the node's folder mounted where they already are, the port from your config, restart on failure and a health check. `docker compose up -d` starts it. A model server on the same machine is reached through the host, secrets your config reads from the environment are passed by name, and your wallet is never mounted. Nothing is built and no image of ours is pulled.
- **Your console has a key.** The node's own pages (its console, `/orrery/status`, `/orrery/earnings`) answer only on this computer, and only with the key in `console.key` in `dataDir`. `orrery provider start` prints the console's address with it in a terminal (in a log it names the command instead), and `orrery provider console --config provider.json` prints it again. On a server with no browser, `orrery provider status --config provider.json` prints the same numbers in the terminal, with the SOL your node key has for fees and about how many payouts that pays for (`--json` for a monitor). A balancer or proxy on the same machine that relays without forwarding headers (nginx with its defaults) looks like this computer; without the key it still reads nothing (0.1.17).
- **Your wallet stays cold.** The node runs on its own key (`~/.orrery/provider/node.json`), which can redeem and post enclave claims but can never send what you earn anywhere except your wallet's USDC account. Give it ~0.01 SOL for redemption fees.
- **Private nodes on AMD SEV-SNP.** In `provider.json`, `"tee": { "mode": "snp", "report": "report.bin", "vcek": "vcek.der" }` serves the report your CPU signed for the node's encryption key, with the chip's certificate. The node refuses to start on a report made for another key (it prints the report data to ask for) or on a VM launched with debugging allowed. Routers verify the report themselves against AMD's roots before they seal a prompt to you; check your own with `orrery enclave verify`.
- **Private nodes on Intel TDX.** `"tee": { "mode": "tdx", "quote": "quote.dat" }` serves the quote your CPU signed for the node's encryption key. The image your node claims covers all five measurements in the quote: the firmware (MRTD) and what the VM wrote down as it started (RTMR0 to RTMR3), its kernel and command line included. A VM that wrote down no kernel is refused. `orrery enclave verify --quote quote.dat` prints the image and the five measurements under it, so anybody can pin it with `--enclave-images` or compare it with a build.
- **Say what your enclave runs.** The chip proves which image booted, and nobody can tell from that what the image does with a prompt. Routers ask: `"source": "you/your-image"` and `"build": "build.json"` under `tee` pass on GitHub's record of the build that made it. Build the image in a public repository on a tagged release and sign the record in the same workflow with `actions/attest`, predicate type `https://github.com/orrery-node/orrery/enclave-image/v1` and predicate `{ "images": ["<96 hex>"] }`, where each entry is the image your node claims (`orrery enclave verify --quote` or `--report` prints it; an Intel VM has one for each size it is started in). The node checks the record when it starts. Without one, a router seals to you only when its owner names your image (`--enclave-images`) or takes any (`--any-enclave-image`).
- **Your upstream key is safe.** Only standard chat fields reach your upstream; fallback model lists, plugins, provider routing and `n` are dropped, so a caller cannot spend your key on something your price list does not cover.
- **Holder prices (optional).** Add `holder.tiers` to give wallets that hold $OREY a lower price. See [Holder pricing](#holder-pricing).
- **Change anything** by editing the file and running `register` again: it updates the listing, and routers check the new price list against the hash on chain.

## Architecture

```mermaid
flowchart LR
    subgraph users[Users]
      A[Router A<br/>laptop]:::r
      B[Router B<br/>workstation]:::r
      C[Router C<br/>CI runner]:::r
    end
    subgraph providers[Providers]
      K[Kestrel<br/>GPU co-op]:::p
      I[Ironbridge<br/>rack]:::p
      V[Vault Nine<br/>enclave]:::p
    end
    A -- request · voucher --> K
    A -- request · voucher --> I
    B -- request · voucher --> I
    B -- sealed request --> V
    C -- request · voucher --> K
    S[(Solana program<br/>channels · 0% fee)]:::s
    A & B & C -. open · top up · close .-> S
    K & I & V -. redeem .-> S
    classDef r fill:#1a1030,stroke:#9945ff,color:#f7f7f7
    classDef p fill:#0b1a14,stroke:#14f195,color:#f7f7f7
    classDef s fill:#0c0c0c,stroke:#5f8ff2,color:#f7f7f7
```

Every router talks to every provider directly. The program never sees a prompt or an answer; it only holds deposits and pays out signed totals. Byte layouts, every instruction and the threat table: **[docs/PROTOCOL.md](docs/PROTOCOL.md)**.

## Security model

| If | The most you lose |
|---|---|
| a provider stops answering | nothing: the router moves on, and it signs only after an answer arrives |
| a provider overstates token counts | at most the reservation for that one answer (its listed price for `maxOutput` tokens) |
| your session key leaks | what is left in your open channels, redeemable only by their providers; close them |
| your router misbehaves | at most `--daily-cap` per day |
| a provider's node key leaks | nothing of the provider's: redemptions only go to the listing wallet |
| the admin turns hostile | nothing: the admin cannot move deposits or bonds, list or delist, or add a fee |

What a node learns about you: the prompt (unless you use `:private`, where only a verified enclave can read it), the channel that pays, and the address your router connects from. It does not learn who the end user is: ids that clients attach for an API company's abuse checks (`user`, `safety_identifier`, a cache key, Anthropic `metadata.user_id`, which Claude Code fills with an account, device and session id) are dropped by the router before a request leaves your machine, and a node does not pass `user` on to its model server either (from 0.1.12). The answer then carries `x-orrery-withheld` with the names of what was dropped (never the values), so you can see it happened. Every answer also carries a privacy receipt, `x-orrery-privacy`, of what left your computer for it: how it was sealed (`enclave`, `wire` or `plain`), whether the payment rode inside the seal, the size it was padded to, the IDs dropped, the way it went (`proxy`, `relay`, `lan` or `direct`) and the beat the answer came back on. `orrery mcp` reads it into the line under each answer, and `orrery spend` adds up how a window's answers traveled.

The program has **not been audited yet**. Read [SECURITY.md](SECURITY.md) for what each key can do and how to report a vulnerability privately.

## CLI

| Command | Does |
|---|---|
| `orrery ask "<question>"` | asks a model and prints the answer: through your own router, or with no router and no wallet when a site pays (`--paid-by`) |
| `orrery desk` | private AI for the visitors of your website: their browser seals each question to the node that answers, and your wallet pays, within limits you set; with `--members ana,bo`, for the people you name and nobody else; with `--holders <token>`, for whoever holds that token, so many questions a day; with `--charge 0.01`, whoever asks pays you with x402 |
| `orrery key buy <50, 250 or 1000> --at <site> --pay <keypair.json>` | answers paid for in advance, as one line to use like an API key. The site that sells it never sees it; `orrery key` lists yours |
| `orrery key give <5, 10 or 15>` | takes that many answers off your key and prints a link with them. Whoever has it asks with no account and no wallet: in a browser, or with `--key '<the link>'` |
| `orrery desk invite <name…> --at <address>` | prints the line to send each of those people; nothing is stored |
| `orrery router --wallet <keypair> --rpc <url>` | run the router on `127.0.0.1:7171` |
| `orrery router --paid-by <site>` | the same address with no wallet: that site carries each request, sealed on this computer, and pays |
| `orrery mcp --paid-by <site>` | a private model as a tool for your agent, with no wallet and no router; `--files <folder>` lets it ask about files it never sees, and `--web` about web pages |
| `orrery models` | every model on the network, cheapest price, provider count |
| `orrery provider price --config provider.json [--beat 5] [--floor in/out] [--write]` | undercut the cheapest other listing of each model by a margin, never below your floor |
| `orrery provider check --config provider.json` | is this node ready to earn: model server, public address, the wire key routers read there, listing, fee money, enclave, pledge |
| `orrery enclave verify --node <listing>` | audit a private node: its claim from chain, its report from the node, every check a router runs (`--report --vcek` and `--quote` check a file) |
| `orrery providers` | every listing, what the chain says about it, whether its model server answers, and what your own router saw of it |
| `orrery channels` | your channels: deposit, what you signed, what was redeemed, what is unspent (what closing gives back) |
| `orrery bill` | your bill against the hash the program keeps (`--out <file>` for somebody else, `--check <file>`, `--desk`) |
| `orrery close <channel> --wallet <keypair>` | start closing (the provider gets a grace period to redeem) |
| `orrery close <channel> --wallet <keypair> --finish` | after the grace period, the rest comes back to you |
| `orrery join` | make this computer a node: wallet, settings, a way in, the listing, and serving |
| `orrery provider init` | find a local model server and write a starting provider.json |
| `orrery provider register \| show \| start \| attest \| redeem --config provider.json` | run a provider |

Task budgets: send `x-orrery-task: <name>` on every request of a job and `x-orrery-task-budget: 0.05` on the first. A tool that cannot add headers can say the same in its API key: `orrery/<task>/<budget>` (from 0.1.13). The router keeps one running total per task, answers with `x-orrery-task-spent` and `x-orrery-task-left`, and refuses the next request once the budget is gone with a 402 that carries the same two headers from 0.1.15 (`GET /orrery/tasks` lists them; over MCP, `task` and `task_budget`). Budgets are kept in `~/.orrery/router/tasks.json`, so they survive a restart, and `orrery spend --by task` adds up what each job cost from the router's own log. `orrery sealed` lists every private answer with the enclave the router had verified.

Router flags: `--route`, `--deposit` (2), `--top-up-below` (0.25), `--daily-cap` (5), `--min-reputation` (0.2), `--port` (7171), `--refresh` (60), `--at-once` (1: how many questions one node gets at the same time, each over a channel with its own deposit, where the node says it answers several), `--frame-ms` (100: paced answer frames on sealed requests, `0` turns it off; `x-orrery-frame-ms` on one request), `--peer <url,…>` (other routers' notes on nodes), `--share-notes` (serve this router's notes at `/orrery/notes`, and at `/orrery/peers` the routers it reads), `--meet-peers` (also read the routers your peers read, up to 8, pinned to the key your peer saw), `--relay <port>` (let other routers reach listed nodes through this one), `--relay-per-client` (16: connections one address may have open through the relay at once), `--enclave-images`, `--word-by-word` (take an answer from an enclave behind a node as it is written, not in one piece; the node then sees how long each piece is), `--alias` (`claude-*=llama-3.3-70b`: answer other model names with a network model). Environment: `ORRERY_WALLET`, `ORRERY_RPC_URL`, `ORRERY_HOME` (`~/.orrery`), `ORRERY_ALIASES`, `ORRERY_NO_UPDATE_CHECK` (`1`: no npm update check in `doctor` and `provider check`).

## Router console

The router serves a live console at `http://127.0.0.1:7171/`: every request, the provider that answered, tokens and cost, your providers and your channels.

<p align="center">
  <img src="assets/readme/console.png" width="880" alt="The router console: default route, spent today, providers, open channels, and tables of recent requests, providers and channels.">
</p>

## Build from source

```
program/   Anchor program (Rust) · provider registry, payment channels, ed25519 vouchers, enclave claims, bonds
node/      router + provider node (TypeScript, Node 22) · published to npm as orrery-node
web/       orrerynode.com and its docs (Next.js, three.js)
docs/      protocol specification
assets/    brand and README media
```

```bash
cd program && anchor build --arch v2 && cargo test -p orrery   # 2 unit + 13 LiteSVM tests on the compiled program
cd node && pnpm install && pnpm test                            # 2,456 tests
pnpm e2e                                                        # full local rehearsal, 911 checks
cd web && pnpm install && pnpm dev                              # http://localhost:3870
```

**The package on npm is this source, to the byte.** All 32 releases from 0.1.20 to 1.16.0 were built again from the commits in this repository and compared with what npm serves: 2,754 files, and none differs. To do it for one release, on a Mac or Linux:

```bash
git clone https://github.com/orrery-node/orrery
cd orrery/node && git checkout v<version>
npx -y pnpm@10 install --frozen-lockfile && npm run build
npm diff --diff=orrery-node@<version>
```

The last line prints nothing when what you built and what npm serves are the same, and shows the difference when they are not. Every release has its tag here.

**The rehearsal** (`node/devtools/e2e.ts`) starts a local validator with the program, creates a stand-in network token and sets it as the bond mint, lists four providers in front of mock models (one behind a development enclave, one with holder prices), runs a router whose wallet holds 2% of the token through fourteen requests on every route, switches the cheapest provider off mid-run, redeems on chain, has one provider release its channel, and checks every unit of USDC:

```
  ✓ /v1/models lists the network catalog
  ✓ price route picks the cheapest llama
  ✓ streaming works and only Ironbridge has deepseek
  ✓ privacy route seals the request to the only enclave
  ✓ route header works too
  ✓ speed route settles on the provider with the fastest first token
  ✓ a wallet holding 2% of the network token pays the 1% tier price
  ✓ when the cheapest provider goes dark the request falls through
  ✓ router logged every answered request
  ✓ Kestrel GPU Co-op redeemed exactly what the router signed
  ✓ Ironbridge Compute redeemed exactly what the router signed
  ✓ Vault Nine redeemed exactly what the router signed
  ✓ Halo Compute redeemed exactly what the router signed
  ✓ a provider releasing its channel sends the rest straight back to the user
  ✓ no fee in the program: user + providers + open deposits = 100 USDC
  ✓ program totals agree
  ✓ a provider with many channels redeems them in transactions that fit, skipping one that closed
17/17 checks passed
```

## FAQ

<details>
<summary><b>Do I need an account or an API key?</b></summary>

No. Your Solana wallet is the account. The router accepts any API key string from your tools and pays from your channels.
</details>

<details>
<summary><b>What does a request cost?</b></summary>

Whatever the provider lists, per million input and output tokens, in USDC. `orrery models` shows the cheapest price per model across the network. Nothing is added on top: the program has no fee.
</details>

<details>
<summary><b>What stops a provider from overcharging?</b></summary>

The router recomputes every cost from the provider's published price list (whose hash is on chain) and signs the smaller number, never more than it reserved for that request. Providers that misbehave lose reputation, and the router stops picking them.
</details>

<details>
<summary><b>What stops a user from not paying?</b></summary>

A provider serves the next request only after the previous one is paid by a signed voucher, and the deposit is already locked in the channel. It answers one question at a time on each channel, so somebody who sends a hundred at once gets one answer too. The most a provider can be owed is one answer.
</details>

<details>
<summary><b>Can someone shut a provider down?</b></summary>

No. Anyone can list, and no instruction in the program lets anyone, including the admin, delist a provider.
</details>

<details>
<summary><b>What is $OREY for?</b></summary>

Two things. Holding it lowers your price at every provider that publishes holder prices (at the seed provider: 0.1% of supply for 20% off, 1% for 35% off; see [Holder pricing](#holder-pricing)). And providers can bond it behind their listing, which routers count as 10% of reputation. A bond is never slashed; unbonding returns it after seven days, only to the provider that posted it.
</details>

<details>
<summary><b>Which API does the router speak?</b></summary>

OpenAI Chat Completions (`/v1/chat/completions`, streaming or not), the OpenAI Responses API (`/v1/responses`, streaming or not, function calls included; `orrery connect codex --write` sets up the Codex CLI), `/v1/models`, and the Anthropic Messages API (`/v1/messages`, streaming or not, tool use included, plus `/v1/messages/count_tokens`). For an Anthropic client, set `ANTHROPIC_BASE_URL=http://127.0.0.1:7171` and use a network model id such as `llama-3.3-70b`; Claude Code runs this way with the router's `--alias 'claude-*=<model>'`. Agents can also reach the network over MCP: `orrery mcp` serves twelve tools on stdio in front of your router (`ask`, `agent`, `embed`, `rerank`, `image`, `book`, `quote`, `models`, `status`, `spend`, `sealed`, `peers`). With Claude Code: `claude mcp add orrery -- npx -y orrery-node mcp`. Any other MCP client takes the same command: `{ "mcpServers": { "orrery": { "command": "npx", "args": ["-y", "orrery-node", "mcp"] } } }`. `agent` with `private: true` hands a whole job to nodes in an enclave your router verified. The server is also listed on Glama ([glama.ai/mcp/servers/orrery-node/orrery](https://glama.ai/mcp/servers/orrery-node/orrery)), where you can browse its tools and their schemas before you install it.
</details>

## Roadmap

- [x] Settlement program: registry, channels, ed25519 vouchers, enclave claims, bonds
- [x] Router and provider node, OpenAI-compatible, streaming, fall-through
- [x] Local end-to-end rehearsal on the real program, 911 of 911 checks (end-user ids never reaching a model server, a client started with `orrery run` and billed as one job, requests encrypted to the node's own key, task budgets for agents, a node buying and burning the network token with its pledged share and the router verifying it on chain, every API, quotes before paying, per-request budgets, routers skipping a node whose model server is down and showing it in their status, embeddings, fallbacks, billed usage in streams, bench on chat and embedding models, a router picking its channel back up after losing its records, limits, cache pricing and affinity, 400 parallel answers, Codex CLI and Claude Code, DNS-rebinding refusal, logs that add up to what was signed)
- [x] Holder pricing: tiers by share of $OREY supply, checked by router and provider
- [x] npm package [`orrery-node`](https://www.npmjs.com/package/orrery-node)
- [x] Site and docs at [orrerynode.com](https://orrerynode.com)
- [x] Program deployed on Solana mainnet and initialized (USDC settlement, 1 h close grace, 7 day unbonding, $0.10 minimum deposit)
- [x] Reproducible build: the program on chain hashes to `0880750c…5451`, the same as `solana-verify build` of this repo
- [x] Seed provider live on mainnet (Orrery Seed: llama-3.3-70b, deepseek-v3, qwen3-235b, gpt-oss-120b; holder tiers published), first paid requests settled on chain
- [x] $OREY live on Meteora (`2nB8hRZcSGKbxpfazRd749nXbWRgG27q6yQcasWcThse`), set as the program's bond mint, holder prices on
- [ ] Buyback and burn: a share of what Orrery earns buys $OREY on the market and burns it. It runs outside the settlement program, which keeps no fee; a smaller supply moves every holder toward the next tier
- [ ] Independent audit
- [ ] The program's upgrade key behind a multisig with a timelock: no single key can change the settlement program, and an upgrade waits in the open on chain before it takes effect
- [x] A question said out loud on orrerynode.com: the browser writes it down on the device, and the words leave sealed like typed ones
- [x] The same from a phone whose browser can't: while a computer of the network that listens is up, ours or somebody else's, the page names it, and after your yes that one gets a sealed recording and sends back the words
- [x] A picture drawn from words that orrerynode.com can't read: sealed in the browser like a typed question, drawn by a computer of the network, and opened in the browser again
- [x] Notes about whoever asks, kept in their browser: the lines that have to do with a question go along inside its seal, and the page shows which. They move to another device the way a talk does
- [x] A talk on orrerynode.com goes on on another device: the site holds a locked box for up to ten minutes, and the key is in the link, in the part a browser doesn't send
- [x] The locked history goes the same way, as much of it as fits into 1 MB, and is put together with the one that is there, under that device's own passkey
- [x] The same notes for the terminal and the AI tools you work with, in one file on your own disk: a question takes along the lines that have to do with it, and an agent is told how many went and not which
- [x] Private AI on any website in one line of HTML: the website can't read what is asked in the box, and orrerynode.com can't either
- [ ] Private AI inside other people's apps with one line of code, paid by each user's own wallet or key
- [x] Anthropic Messages API (`/v1/messages`) on the router, tool use included (orrery-node 0.1.3)
- [x] OpenAI Responses API, MCP server, model aliases, resumed streams, `orrery provider init` (orrery-node 0.1.4)
- [x] Codex CLI and Claude Code through the router, checked in the rehearsal; `orrery connect` writes their settings (0.1.4)
- [x] Cached-input prices and prompt-cache affinity for agents that resend their context every turn (0.1.4)
- [x] Parallel requests: one lane per provider, busy providers hand off to the next free one; 400 answers 16 at a time, 0 failed (0.1.4)
- [x] Spending limits for unattended agents: `--max-price`, `--daily-cap`, the channel deposit (0.1.4)
- [x] Router and provider consoles, `orrery doctor` (0.1.4)
- [x] Embeddings (`/v1/embeddings`), routed and paid like chat, priced on input tokens (0.1.5)
- [x] Model fallbacks (`"a|b"` or a `models` array), `orrery bench`, `orrery spend` and `orrery provider earnings`, MCP prices and `max_price` (0.1.5)
- [x] Billed usage in OpenAI's shape with `usage.cost`, benches for embedding models, and routers that pick their channels back up after losing their records (0.1.6)
- [x] Quotes before paying (`orrery quote`, MCP `quote`), a dollar budget per request (`x-orrery-max-cost`, `--max-cost`), `orrery provider compare`, the wallet's channels in `doctor` and `orrery channels`, and nodes that report their model server on `/health`, which routers check every 30 seconds and route around (0.1.7)
- [x] Wallet and node pages read live from the program, with share cards; a live board of every node with its prices, payouts and first-word time
- [x] Routers show each node's model server (console, status, MCP, `orrery providers`); a built-in AMD SEV-SNP verifier and `orrery enclave verify`; private nodes on SEV-SNP; routers verify burn pledges on chain, a `:burn` route and `x-orrery-burn` (0.1.8)
- [x] Built-in hardware verifier for AMD SEV-SNP: the router checks an enclave's report itself, against AMD's roots, with no attestation service (`orrery enclave verify`, 0.1.8)
- [x] Built-in verifier for Intel TDX, checked against a real quote (`orrery enclave verify --quote`), TDX nodes, task budgets for agents, burn pledges that buy on mainnet through Jupiter (`orrery provider burn`), enclave verdicts in `doctor` (0.1.9)
- [x] A receipt on every private answer (`x-orrery-enclave` headers, kept in the router's log, `orrery sealed`), `orrery enclave verify --node` to audit a private node check by check, a `--private-only` router, a bill per job (`orrery spend --by task`, budgets that survive a restart), `orrery provider price` (0.1.10)
- [x] Wire sealing: every request encrypted to the node's own key, signed by the node key on its listing (`x-orrery-wire`), and enclave verifiers that read AMD's and Intel's revocation lists (0.1.11)
- [x] End-user ids dropped by the router before a request leaves (`user`, `safety_identifier`, a cache key, Anthropic `metadata.user_id`), no `user` passed upstream by a node, and `orrery run claude` with a budget and a bill (0.1.12)
- [x] Revocation lists in the built-in verifiers: AMD's and Intel's signed lists are fetched from the chip maker, verified against the pinned roots and checked for the chip's certificates (0.1.13)
- [x] Wire sealing: every request is encrypted to the node's own key (signed by the node key on chain), so a host, load balancer or firewall in front of a node sees ciphertext (0.1.13)
- [x] Intel's patch level (TCB) in the TDX verifier: the platform's microcode and TDX module versions are read from the quote, Intel's signed TCB list for that platform family is fetched and verified against the pinned root, and a platform Intel lists as out of date, revoked or unsupported is refused (`--allow-outdated` to look anyway; 0.1.13)
- [x] AMD's firmware level in the SEV-SNP verifier: the level the report states must be the one the chip key was issued for (AMD derives a different key per level) and the certificate must be for that very chip; `--min-firmware 3.0.8.115` or `ORRERY_SNP_MIN_FIRMWARE` holds it to a minimum of yours (AMD publishes no signed list of current levels; 0.1.13)
- [x] A proxy for everything a router sends (`orrery router --proxy http://host:port`): nodes and the Solana RPC see the proxy's address and not yours, the proxy carries requests it cannot read, transactions are confirmed without the RPC's websocket, and a proxy that is down fails the request instead of letting it out directly (0.1.13)
- [ ] AMD firmware on Turin (its level is laid out differently); NVIDIA GPU attestation
- [x] SOCKS5 proxies (`--proxy socks5://host:port`, with a name and password when given): the proxy is sent the host's name, so the lookup happens there (0.1.14)
- [x] Tunnels through the proxy are kept and reused between requests (0.1.14)
- [x] A node listed by an IPv6 address, through either kind of proxy (0.1.16)
- [x] Payment inside the seal: to a node that says it reads it there, the channel and voucher travel sealed, so a hosting platform in front of the node cannot tell which wallet pays (0.1.16)
- [x] Requests padded to a size class before sealing, so their length on the wire shows the class and not the prompt's length (0.1.16)
- [x] Answer frames padded to whole 256-byte blocks, so their lengths do not spell out the tokens (0.1.16)
- [x] Paced answer frames: on a sealed request the router asks for one frame every 100 ms, and the node sends the first chunk at once, then a frame each beat with whatever came in (or nothing), padded to one 4 KiB block, so how many frames there are follows the time the answer took and not its tokens (`--frame-ms`, `0` turns it off)
- [x] The proxy checked from the far side: a node answers `GET /v1/seen` with the address it saw, and `orrery doctor` asks it through your proxy and prints a `seen as` line, which fails when the node saw one of this computer's own addresses (0.1.15)
- [x] One connection to a node carries answer after answer, with or without a proxy (0.1.15)
- [x] A router that lost its records and cannot reach the node does not open a second channel beside the first (0.1.16)
- [x] A router that lost its records asks the node about its channel sealed, and the answer comes back sealed (0.1.16)
- [x] The 'reads payment inside' flag is signed with the node key, and a router that has seen it keeps to it when it, or the wire key, goes missing (0.1.16)
- [x] `orrery doctor` prints a `sealing` line under each node: request and payment sealed to its own key, payment in headers, or plain; `orrery provider check` reads the node's wire key from its public address (0.1.16)
- [x] A channel the node released or that is closing: the router lets it go and sends again on a fresh one, instead of failing until its own check (0.1.16)
- [x] Through `orrery mcp`, every answer and refusal under a task says what the task has spent and has left, and `status` lists the tasks (0.1.16)
- [x] A router told to stop (Ctrl-C, SIGTERM) lets answers in flight finish and hands over the vouchers still on their way before it exits (0.1.16)
- [x] A node that is away for a moment: the request waits and goes round again (`--patience`, 8 seconds by default, or `x-orrery-patience: <seconds>` on one request), and a cooldown no longer refuses a model's only node (0.1.16)
- [x] A router behind a proxy asks a node what it sees before it pays for anything, shows it on `/orrery/status`, and does not send while the node sees this computer's own public address (0.1.16)
- [x] A node does not redeem dust: with no `redeem.minUnits` set, a channel is redeemed once five cents are waiting on it (0.1.15)
- [x] A new node's first payout goes out at its next round, minutes after its first answer; later payouts wait for `redeem.minUnits` (0.1.20)
- [x] A node finishes the close for a payer: once the grace period of a channel its payer started closing is over and everything is redeemed, the node closes it and the rest and the rent go back to that wallet (`redeem.closeFinished`, on unless `false`)
- [x] A privacy receipt on every answer: `x-orrery-privacy` says how the request was sealed, whether the payment rode inside the seal, the size it was padded to, the client IDs dropped and whether it went through a proxy, a relay or straight; `orrery mcp` and `orrery spend` read it
- [x] Every answer carries what the node billed and what its listed prices come to; `orrery mcp` tells the agent and the router console flags any difference (0.1.20)
- [x] A node lists the context its model server serves, and a router sends a long prompt only to a node that lists enough; longer than every node lists gets `context_length_exceeded` (0.1.21)
- [x] A router keeps its own record of each node across restarts, and `orrery providers` shows it beside what the chain says (0.1.21)
- [x] A request no node answered is kept and shown as paid nothing in `orrery spend`, `orrery doctor`, the router console and the MCP `status` tool (0.1.21)
- [x] A node reads every payout it sends back from the chain and says it arrived, with what the wallet then held; `orrery provider payouts` and the console's "Check against the chain" check the books against the chain (0.1.22)
- [x] A node says when its next payout goes out, channel by channel, and writes the day's books in one line of its log just after midnight UTC; `orrery provider earnings --by day` and the console show the week (0.1.22)
- [x] The books go straight into a spreadsheet (`provider earnings --by day --csv`, `provider payouts --csv`, the console's "Download 90 days as CSV"), each closed day is kept so the books outlast the rolled-over logs, and the console says how much fee money the node key has left for payouts (0.1.23)
- [x] $OREY holders go first on a busy node (`"slots"`), routers keep what holding saved them (`orrery spend`), every new node starts with holder prices (`provider init`), payouts ping a webhook as they land (`"notify"`), and both sides keep books by day and month (0.1.24)
- [x] Agent wallets: a daily limit and a bill per agent (`--agent-cap`, `orrery spend --by agent`), set from `orrery mcp --agent` or `orrery connect --agent`; reranking at `/v1/rerank` and in MCP; a model's `"kind"` in its listing; holder lanes (`"holderSlots"`) and holder-first models (`"holdersOnly"`); routers and nodes draw their month as a card, and nodes close each month in their log (0.1.25)
- [x] Speech (`/v1/audio/speech`) and images (`/v1/images/generations`) next to chat on the same channels, an `image` tool in `orrery mcp`, routers that pay for no more images than came back and count a screenshot as at most 8,192 tokens, `orrery quote` by the text and by the picture, `provider vouchers`, books by kind of work at midnight UTC, and `provider check` refusing free work (0.1.26)
- [x] Privacy you can check (one line in `orrery doctor`, the router console and MCP; every quote prices `:private`; `orrery spend` shows the enclave part of the bill), money a node can follow (every payout added up, a refused round said with why, the webhook told before fee SOL runs out), a `spend` tool for agents, and `orrery connect opencode` / `aider` (0.1.27)
- [x] Answers on a hidden beat: sealed answers come back one 4 KiB frame every 100 ms (`--frame-ms`), the router says which nodes paced theirs, and the router and the node say which release they run and when an update needs a restart (0.1.28)
- [x] Routers share notes on nodes: with `--share-notes` a router serves what it saw of each node (up in so many checks, answering so many requests, nothing about its wallet or spending) and with `--peer` it reads other routers' notes and shows them beside its own; no judge, each router decides. Notes are signed with the router's session key: changed on the way they are refused, and `--peer url#<key>` pins a peer to the key that must sign them. With `--trust-peers`, a router that has not used a node yet starts from what its peers saw it answer, until its own record takes over
- [x] Routers relay for each other: a router opened with `--relay <port>` passes other routers' traffic on to the nodes listed on chain, forwarded or tunnelled, and to nothing else; another router uses it as `--proxy http://<that router>:<port>`, so the node sees the relay and not you, and what it carries is already sealed to the node
- [x] Peer exchange: many RPCs refuse getProgramAccounts; a router on one of them finds the network from the listing addresses its peer routers named, reads each one by address (which every RPC serves) and keeps only what the program owns, so a peer can point at listings but never make one up
- [x] The P2P release, 0.1.29: signed and dated router notes, `--trust-peers`, `--relay`, peer exchange, and the console and `orrery doctor` showing all of it
- [x] 0.1.30: routers introduce each other (`--meet-peers`, `--meet-max`), only signed notes steer `--trust-peers`, relays with limits and load, `--peers-file`, and `orrery peers` (`--watch`, `--json`, an MCP tool)
- [x] 0.1.31: routers go through their peers (`--proxy-via-peers`), relays with books and a daily limit (`--relay-max-mb`), a lane for $OREY holders past it, holder prices from 0.01% at new nodes, and `orrery peers --relays` / `--check` (also in `orrery mcp`)
- [x] 0.1.32: nodes on your own network (`--lan-announce`, `--lan-listen`, `--lan-peers`): the GPU in the next room serves your laptop directly; nodes vouch for nodes (`--knows`); listings an RPC leaves out are read on chain from peers, nodes and the router's own record; `--spread-relays`, twice the connections for $OREY holders on a holder lane and `--relay-holders-only`
- [x] 0.1.33: your own network end to end: requests kept inside it (`--lan-only`, `x-orrery-lan-only`, `:lan`) or asked there first (`--lan-first`); routers in one building share what they hear (`/orrery/lan`); a node sees which routers nearby lean on it (`orrery provider status`, `orrery provider earnings --by network`); `orrery spend --by network`; `--tor` for routers and nodes
- [x] 0.1.34: hold $OREY, own the room: `:near` asks the node on your network that gives you the holder price first; `orrery lan`, `orrery doctor`, both consoles and the MCP tools say where your $OREY gets it; `--lan-share-holders` keeps a router's map of your network for holder routers; models kept for holders are marked in `/v1/models`, `orrery models`, the consoles and the MCP tools, and `orrery spend` and `orrery provider status` count their answers
- [x] 1.0.0: a new version line (features from here ship as 1.1, 1.2 and on), and holders-only on one word: `:holder` on a model name or `orrery router --holder-only` asks only the nodes that give your wallet its $OREY holder price; every answer says what holding did for it; `/v1/models?holder_perks=1` lists only the models where holding gets you something; the router console counts what holding took off today and says when a node starts giving you its holder price; nodes count the answers that went at their holder price, through their holder slot or ahead of the line
- [x] 1.1.0: holders first on a new node, for as long as the node chooses (`orrery provider init --holders-first 24`); keep your place: a busy node keeps a holder's slot between the steps of a long job (`--keep-place`, `orrery run`); the operator tiebreak: when nodes tie at the top of a route, the router asks the one whose operator holds $OREY first; a holder check any app built on Orrery can use (`holderCheckProof`, a wallet signature and the chain); apps without API keys (`startRouter` inside the app, its users paying per answer from their own wallets); and a router without the holder price sees what it would have taken off, on every answer and in `orrery spend`
- [x] 1.2.0: where holding $OREY shows up on the way to an answer, said at each stop: the router console marks answers that came in early from a node open to holders first, won a tie on its operator's $OREY, or went back into a place a busy node kept, and `orrery spend` counts them; a node counts the holders it answered while open to them first and keeps them in its own books (`orrery provider status`, `orrery provider earnings`); `orrery holder-check` tries the holder check apps use, and the router console counts checks by app; a wallet without the holder price sees what holders get in `orrery models`, `/v1/models`, `orrery doctor` and the console; and holder prices and checks read the chain less (the supply once a minute, one read for requests that arrive together, up to 10,000 wallets in memory)
- [x] 1.3.0: more a node can give $OREY holders: longer prompts (`holderContext`) and longer answers (`holderMaxOutput`) on a model, more requests a minute from one wallet (`holderPerWalletPerMinute` beside `perWalletPerMinute`), and every model for holders at set hours of every day (`holderHours`); `/v1/models` (`holder_context`, `holder_max_output`, `holder_wallet_cap`), `orrery models`, `orrery doctor` and the `orrery mcp` tools say where the longer limits and higher caps are and whether your wallet gets them; the router console, `orrery spend --holder`, the node console and `orrery provider earnings` count the answers that went past what other wallets get; an answer from a node open to holders first, or asked first in a tie because its operator holds $OREY, says so; and the holder check apps use says when it read the wallet on chain (`readAt`)
- [x] 1.4.0: open models on your terms: `orrery router --local <url>` answers from the model server on your own computer first and sends only the rest to the network; `weights` in provider.json states where a model's weights come from (source, revision, sha256, license, or the original it was derived from) and `orrery models`, `/v1/models` and the `orrery mcp` models tool show it per model; `:original` and `:open` on a model name ask only the nodes that state the original weights, or where theirs come from; `orrery provider weights <folder>` gives one root for all the files a model is served from (`root` in its weights); every answer carries `x-orrery-privacy`, a receipt of what left your computer; `orrery provider init` and `check` read the context the model server really serves; a node finishes closing a channel for its payer after the grace period; asking from your own wallet on orrerynode.com/try with nothing installed; a card for every answer (`x-orrery-card`); booking a GPU before a job (`POST /orrery/book`, the `book` tool); and holder hours and a model's own holders-first window in view in `/v1/models`, `orrery doctor`, the `orrery mcp` tools and the consoles
- [x] 1.5.0: every answer says which weights gave it (`x-orrery-weights`), and `orrery spend` and the router console split spending by weights; `orrery quote` says what the original weights would cost; `orrery router --weights-models` lists `llama-3.3-70b:original` and `:open` in `/v1/models`; each named agent gets its own route and builds (`--agent-route inbox=private`, `--agent-weights auditor=original`), is quoted as itself (`/orrery/quote?agent=`) and says which models its settings keep it from (`/orrery/status`); `orrery provider weights` fills in a model's weights from a Hugging Face snapshot, and `orrery provider check`, `status` and the node console say them and what the node keeps on disk; `orrery router --keep none` and `--local-up-to`; and orrerynode.com/try as a Solana blink that asks a model and brings back the answer card
- [x] 1.6.0: private inference for whole agent jobs: `orrery agent "<job>"` plans a job in steps and buys each from a small or a big model under one budget, and `--private` keeps the plan and every step on nodes in an enclave the router verified, checked before anything is paid; the `agent` tool of `orrery mcp`; a sealed answer's receipt names its enclave (`x-orrery-receipt: 1` on a stream), a job's bill counts its sealed answers, and `orrery sealed --task`, the console's Jobs table and the `sealed` tool list them; and `gpt-oss-120b:root-1db62946` asks only the nodes that state those weight files, named in `orrery quote`, `orrery doctor`, the console, `/v1/models` (`--weights-models`), the `orrery mcp` tools and the price page, with `orrery spend --by root`
- [x] 1.7.0: a job that stays private: mark a job private once (`x-orrery-task-private: 1`, a key ending `/private`, `orrery run --private`, `orrery agent --private`, or `task_private` in `orrery mcp`) and every later request under it goes sealed to an enclave the router verified, or is refused; `orrery tasks` lists the router's jobs with the private ones marked, `orrery spend --private` is the bill of the private jobs alone, and `orrery sealed --task`, the console and the tools of `orrery mcp` say which answers went sealed
- [x] 1.8.0: private jobs pinned to the enclave images you trust (`x-orrery-task-images`, `orrery agent --enclave-image`, `enclave_image` on the agent tool of `orrery mcp`): every answer goes only to enclaves the router verified that booted one of them, an answer from another ends the job, and an image no enclave booted is refused before anything is sent; `orrery sealed --csv` (and the console and `orrery mcp`) gives one row for each sealed answer with the image whole; `orrery spend --private` counts each job's sealed answers and says why any were not; `orrery tasks --private` says since when each job is private
- [x] 1.10.0: private inference you can see the edges of: the router stops sealing to an enclave the second its claim on chain ends; `orrery enclaves` says until when each claim holds, which enclaves keep each wallet's prompt cache apart and which models no verified enclave serves yet (also in the console); a refused :private request names the models it can reach now (`privateReach`, `x-orrery-private-models`), and the status tool of `orrery mcp` lists the private requests refused; and for providers, `orrery provider check` says until when the enclave claim holds and whether the prompt cache is kept to each wallet, and `orrery provider status` and the node console count the answers sealed to the enclave key, by model and by share of what was billed
- [x] 1.9.0: private inference any client can use, and proof you can keep: `orrery router --private-models`, `orrery connect <client> --private` and `orrery mcp --private` send every request sealed to an enclave the router verified, or refuse it; `--seal-secrets` and `--seal-words` seal a request by what it carries; the router keeps the signed hardware report behind every sealed answer, and `orrery sealed --verify` and `orrery enclave verify --kept` check them again; `--trust-first-image`; `orrery enclaves` and the console's Enclaves panel, with a count of private requests no verified enclave could take; `orrery bench --private`; `--keep-days`; and for providers `tee.sealedOnly`, a prompt cache kept to each wallet, `orrery provider compare --private` and `orrery provider earnings --by sealed`
- [x] 1.11.0: private inference that keeps checking: every sealed answer says when your router last checked its enclave (`x-orrery-enclave-checked`), a router stops sealing on a check older than five reads of the map, and a request can ask for a more recent one with `x-orrery-max-check-age`; `--trust-first-image` holds each enclave to the image it first showed, `orrery enclave verify` runs every check on a computer with no network, and `--private-only` lists only the models a verified enclave serves; for providers, a node in an enclave says where its sealed prompts go, keeps its claim on chain going with `"renew": true`, and says how often routers read its hardware report and when they stop.
- [x] 1.12.0: private inference you can hold to one enclave: every sealed answer names the enclave key its prompt was sealed to (`x-orrery-enclave-key`) and sending it back keeps the next prompt in that enclave; `x-orrery-enclave-image` holds a request to an enclave build, `orrery agent --one-enclave` keeps a whole agent job on one enclave, and `:private:root-<hex>` holds a private prompt to the exact weight files; a node whose enclave started again with a new key refuses prompts sealed to the old one (409 `enclave_key`) and routers check it again and say when; for providers, a node in an enclave says where its key sits and `orrery provider check` names what reaches it sealed
- [x] 1.13.0: who pays stays inside the seal at every end (`x-orrery-payment: inside` on a request, `orrery router --payment-inside`, `"paymentInsideOnly": true` on a node), and both consoles show how each answer traveled; a router gives one new conversation in ten to a node in its first week (`--newcomers`), and a node says its first paid answer once; key files cut off by a crash are named and never replaced by sending in the clear
- [x] 1.14.0: for the machine you leave running at home: the first payout goes out seconds after the first paid answer, a Mac stays awake while its node runs (`keepAwake`), a node says when its computer slept and when routers can no longer reach it, and small amounts are paid out after seven days (`redeem.maxWaitDays`)
- [x] 1.15.0: one command makes a computer a node, `orrery join`: it finds the models, makes the wallet, finds a way in through a node that carries others (`through`, `carry`), and lists itself on Solana when about 0.015 SOL arrives; `--always-on` keeps it on after a restart
- [x] 1.16.0: a node starts with nothing in its wallet, `join --paid-by <site>`: the site that offered pays the listing on Solana, the node signs only the transaction it built; `join` waits for a model server that is not there yet, a node reached through another moves by itself when that one goes away, and `join --carry` lends an address to nodes that have none
- [x] 1.17.0: `orrery ask`, private AI from a terminal with no wallet and no router when a site pays; `orrery desk`, private AI on any website in two lines of HTML; one line from a computer with nothing on it to a node (`join.sh`, `join.ps1`); one package to install instead of 78; `orrery join` has Ollama download the first model; a node on Windows stays on by itself (`--always-on`); `orrery leave` takes a node off the network and pays out what is left; `orrery withdraw` sends what a node earned to a wallet of its operator’s, and the node’s own key pays when that wallet has no SOL; a node told to stop finishes its answers, has them signed for and then goes, and routers count nothing against it; moving a node to a newer release keeps what it was started with and brings the old one back if the new one does not answer; Node.js older than 22 is named before anything starts; records on Windows stay in the home folder
- [x] 1.18.0: on-chain private inference for the tools people have, with no wallet on their computer: `sealedFetch` for any AI SDK in JavaScript, `from ask import OpenAI` in Python, `orrery router --paid-by`, `orrery mcp --paid-by --files`; desks that pay for the people you name or charge a cent with x402, carry whole files and need no disk; `orrery bill`; nodes at home that answer long prompts and keep their model in memory
- [x] 1.19.0: on-chain private inference that pays the people who hold a token: `orrery desk --to-holders`, `--burn` and `--holders`; `from ask import AsyncOpenAI` for Python agents; PDFs and Word files read on the computer that asks; nodes that stay open while new prices wait for the wallet’s signature
- [x] 1.20.0: two locks on every question, X25519 and ML-KEM-768; names kept on your computer with `--keep-names` in `orrery ask` and `orrery mcp`; `sealed()` for JavaScript; what an enclave runs, down to its kernel; agents sent to models that can use tools
- [x] 1.21.0: contracts, bank statements, blood tests and hospital bills read on your own computer before a question goes out with `orrery ask`; two versions of a contract compared word by word with `--was`; one question for a whole folder and one table back with `--each`; an app’s first message read once for all of its visitors with `alike`; several answers from one node at the same time, each over a channel of its own, with `--at-once`
- [x] 1.22.0: one question for everything in a folder, searched on your own computer, with `orrery ask --folder` and in an agent with `orrery mcp --files`; the last day to say no to a contract that renews on its own, counted from its own lines, with `orrery dates`; thousands of requests out of one file with `orrery batch`; the command for a question in your own words with `orrery docs`; dates counted from the end of a contract’s term
- [x] 1.23.0: every answer signed by the computer that gave it, checked with `orrery verify` or at orrerynode.com/signed; talks kept in a file, with `orrery ask --talk`; a signed record of what an agent was told to do, with `orrery router --record`; questions about a web page, opened on your own computer and never named to the model, in the terminal and for an agent with `orrery mcp --web`; whole papers in another language, with `orrery translate`; how long a model thinks, with `--effort`; answers paid for in advance with a key its seller never sees, with `orrery key buy`; a node that moves to a new computer with its folder
- [x] 1.24.0: an answer as a link somebody else can check, with `orrery ask --link`, `link: true` for agents and `orrery verify`; answers of a key as a present, with `orrery key give`; a desk that takes a payment from any Solana wallet
- [ ] A run through Tor itself
- [ ] $OREY bonds live on mainnet

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) lists good places to start. Before opening a pull request, run the program tests, `pnpm test` and `pnpm e2e` in `node/`, and keep the protocol document in step with any change to the program or the wire format. Security issues go through private reporting, not public issues: see [SECURITY.md](SECURITY.md).

## Fonts

The local console pages carry the Latin subsets of [Instrument Sans](https://github.com/Instrument/instrument-sans) and [Geist Mono](https://github.com/vercel/geist-font) inside the page, so opening a console fetches nothing. Both are under the SIL Open Font License 1.1; the files are in `node/assets/fonts`.

## License

[MIT](LICENSE)

<p align="center"><br><img src="assets/brand/mark.svg" width="56" alt="Orrery"><br><sub>Peer to peer. Zero cut in between.</sub></p>
