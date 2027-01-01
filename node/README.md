<p align="center">
  <a href="https://orrerynode.com"><img src="https://raw.githubusercontent.com/orrery-node/orrery/main/assets/brand/social-preview.png" alt="Orrery — Private AI, peer to peer. Zero cut in between." width="100%"></a>
</p>

<h1 align="center">orrery-node</h1>

<h3 align="center">Private AI, peer to peer. Zero cut in between.</h3>

<p align="center">
  The router and provider node for <a href="https://orrerynode.com">Orrery</a>, a peer-to-peer AI inference network on Solana.<br>
  Your computer sends each request straight to someone else's machine and pays it per answer, directly on chain.<br>
  No server in the middle. No account. No API key to buy. The program takes nothing.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/orrery-node"><img src="https://img.shields.io/npm/v/orrery-node?style=for-the-badge&color=9945ff&labelColor=0c0c0c&label=npm" alt="npm version"></a>
  <a href="https://github.com/orrery-node/orrery/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-14f195?style=for-the-badge&labelColor=0c0c0c" alt="MIT license"></a>
  <a href="https://github.com/orrery-node/orrery"><img src="https://img.shields.io/badge/GitHub-orrery--node%2Forrery-f7f7f7?style=for-the-badge&logo=github&logoColor=white&labelColor=0c0c0c" alt="GitHub"></a>
  <img src="https://img.shields.io/badge/program%20fee-0%25-14f195?style=for-the-badge&labelColor=0c0c0c" alt="0% program fee">
</p>

<p align="center">
  <a href="https://orrerynode.com"><b>Website</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://orrerynode.com/run"><b>Run a node</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://orrerynode.com/docs"><b>Docs</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://github.com/orrery-node/orrery"><b>GitHub</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://github.com/orrery-node/orrery/blob/main/docs/PROTOCOL.md"><b>Protocol</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://github.com/orrery-node/orrery/blob/main/SECURITY.md"><b>Security</b></a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/orrery-node/orrery/main/assets/readme/hero.gif" width="760" alt="Your router at the core, providers on its orbits, other routers in the sky, requests and payments crossing directly between them.">
</p>

---

## Install

```bash
npm install -g orrery-node      # Node.js 22 or newer
orrery help
```

or run it once with `npx -y orrery-node router`.

Stuck on something? `orrery docs "how do I stop my node"` finds what the help and this README say to that, for the release you have installed. The search is on your computer, by the words your question shares with them: no connection, no AI, and nobody learns what you are stuck on. `--json` hands it to a program, so an agent setting Orrery up can look an option up instead of guessing one.

## Ask first, with nothing set up

From 1.17.0, one line asks a computer somebody runs at home and prints what it says:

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

It says of each answer who signed it and when, whether a word was changed since, and whether the question above it is all that was asked: an instruction that went first or a question that was cut out of the file does not stay hidden. orrerynode.com/signed says the same in a browser, without an account. A signature says which computer gave an answer, and not that the answer is right. An app gets one too: send `"signed": true` with a chat request, and the answer comes back with `signed`, or with one more chunk that has it when it is streamed. The six lines a node signs are in [PROTOCOL.md](https://github.com/orrery-node/orrery/blob/main/docs/PROTOCOL.md#an-answer-its-node-signs).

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

What one invoice says can only change its own row. Your computer looks up every number and every date the model wrote in the file it came from, and the last column names the ones that are not there, and a date like 12/10/2026 when nothing in the folder says which way round it goes. It goes through your own router (`orrery router` in another window) and pays from your wallet; `--budget 0.50` is the most all of it may cost. With `--paid-by orrerynode.com` the site pays for five answers every ten minutes. Stopped halfway, or got more invoices? The same command goes on with the ones that have no row yet. `--keep-names` keeps the names on your computer and puts them back into the table (also somebody whom one file only mentions and another introduces), and `--each ~/letters "What does this one want from me?"` works without columns. In a browser, up to five files at a time go to [orrerynode.com/invoices](https://orrerynode.com/invoices).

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

From 1.25.0 it draws as well. The words go to the computer that draws in a sealed box, and the picture comes back in one:

```bash
npx -y orrery-node draw --paid-by orrerynode.com --out boat.jpg "a paper boat on a flooded street at dawn"
```

orrerynode.com pays for three a day from one address and has neither the words nor the picture. `--shape tall` or `square` changes the frame, `.png` in the name asks for a PNG, and nothing is written over. An agent has the same as the `draw` tool of `orrery mcp --paid-by orrerynode.com`, and with your own router running you leave out `--paid-by` and pay for each picture from your wallet.

## Private AI on your own website

One line puts a question box on a page, with nothing to install and nothing to run:

```html
<script async src="https://orrerynode.com/private.js"></script>
```

Visitors ask about the page they are reading. The box is a frame of orrerynode.com, which a browser keeps apart from your page, so your website can't read the question, and it is sealed to the node that answers, so orrerynode.com can't either. orrerynode.com pays for the answers, about $0.15 a day for all websites together. The page has to come over https. In React or Next.js, which move scripts, say where the box goes with `data-in="#help"`. What stands around the box is your page's, so your visitors have your word that it is the real one. [See it work](https://orrerynode.com/embed).

With your own wallet and your own limits, `orrery desk` (from 1.17.0) puts the box there. Visitors still need no wallet and no account:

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

To build your own box, call the script: `const { ask } = await import('https://desk.example.com/ask.js')`, then `await ask(question, { on })`. People at a terminal need no page: `orrery ask --paid-by desk.example.com "<question>"`. Visitors trust your page with what they type into it, as they do any page; the script is served as it was written, so they can read what it does.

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

## Use the network in 30 seconds

```bash
orrery wallet new                                  # once: send it a few USDC and a little SOL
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

Point anything that speaks the OpenAI API at `http://127.0.0.1:7171/v1`. Any API key works: your wallet is the account.

The wallet is a Solana keypair file holding a little SOL and the USDC you want to spend. `orrery wallet new` makes one at `~/.orrery/wallet.json`, readable only by you, and prints its address and what to send it; the router uses it without `--wallet`. A wallet file you already have works with `--wallet <file>`.

```python
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:7171/v1", api_key="unused")
reply = client.chat.completions.create(
    model="llama-3.3-70b:cheap",          # :cheap  :fast  :trusted  :private
    messages=[{"role": "user", "content": "Hello from the network"}],
)
```

Works unchanged with **Continue, Aider, Open WebUI, LangChain** and the **OpenAI SDKs**. Every answer comes back with `x-orrery-provider`, `x-orrery-route` and `x-orrery-cost`, plus `x-orrery-billed` and `x-orrery-listed` (what the node asked, and what the prices it listed on chain come to; the router pays no more than the list), and its `usage` carries the tokens the router paid for and `cost` in USDC (the field OpenRouter calls `usage.cost`). A stream ends with that usage chunk when the request sets `stream_options.include_usage`, as OpenAI's does, and has no usage chunk otherwise.

Embeddings work the same way: the router serves `/v1/embeddings`, routed to a provider that lists the embedding model and paid from the same channel, priced on input tokens (a provider lists an input price and an output price of 0).

Clients that speak the newer OpenAI Responses API work too: the router serves `/v1/responses` at the same base URL, streamed or not, with function calls.

The Codex CLI is one of them. One command writes a Codex profile for your router, beside your own `config.toml` and without touching it:

```bash
npx -y orrery-node connect codex --write      # writes ~/.codex/orrery.config.toml
codex --profile orrery
```

`orrery quote <model> --in 12000 --out 800` prices one request at every provider of a model from the lists on chain, cached rate included, without sending or paying anything, and ends with what the same request costs with `:private`. For a speech model give the text (`--text "..."`), for an image model how many pictures (`--images 2`). With your router running it asks the router instead: nothing is read from the chain, and the quote also gives your $OREY holder price beside the list price (`--chain` reads the lists anyway).

`orrery bench <model> --n 3` asks every provider of a model a few short questions through your router, one provider at a time, and compares first-token time, total time and cost per answer against each listed price. An embedding model (listed on input tokens only) is asked through `/v1/embeddings`. Every ask is a real, paid request.

`orrery spend --since 24h --by model|provider` sums what your router paid, from the log it keeps of every answer it signs for (`~/.orrery/router/trips.jsonl`). The rehearsal checks that the log adds up to exactly what the router signed.

`orrery doctor` checks a setup without changing anything: it times the RPC, reads the program's config, fetches every listing's price list and checks it against the hash on chain, pings each node's `/health`, reads a wallet's SOL and USDC (`--wallet` or just `--address`) and looks for a local router. With a router running it also prints that router's own record of each node: the checks it made, the requests the node answered and, how fast it started answering (`speed`, the median time to the first token over the last 24 hours by the router's clock). It names the release the running router runs, and says when that is older than the one installed on the same machine. It also asks npm whether a newer release is out; `ORRERY_NO_UPDATE_CHECK=1` turns that off, for `provider check` too.

A request can name fallbacks: `"model": "deepseek-v3|qwen3-32b"` or an OpenRouter-style `"models": [...]` (up to four). When no provider of one model can answer (none lists it, none fits the price ceiling, all cooling down or all failed before the first token) the router moves to the next, and logs why. The daily cap and bad requests still stop the request.

A model reads the whole prompt before its first word, and a computer without a graphics card takes a minute or more for a long one. A router waits by the length of the prompt: 20 seconds for a question, up to four minutes for what a coding agent sends. From the twentieth second on it looks every 15 seconds whether the node is still there. A request that is called off before the first word stops the model and costs nothing.

Four limits keep an unattended agent in bounds: `--max-price 0.50/1.50` (never route above a price per million tokens, after holder discounts; a request can set its own with `x-orrery-max-price`), `x-orrery-max-cost: 0.001` or `--max-cost` for every request (a dollar budget per request: only providers whose worst case, the full prompt plus every output token allowed, fits it are used), `--daily-cap` (refuse requests once the day's spending would pass it) and the channel deposit itself (a session key cannot sign past it).

`orrery provider compare --config provider.json` puts your price list next to every other listing of the same models on chain and says where each one stands on a typical request (cheapest of N, how far under the next, or that nobody else lists it), before you register or change prices.

On the provider side, `orrery provider earnings --config provider.json --since 24h` sums what the node billed, by model or by channel, from the log it keeps of every answer it serves (`served.jsonl` in its data directory). Routers sign the lower of a bill and their own math, so the console's signed total is the number that redeems. `orrery provider payouts --config provider.json` checks the other end: each payout the node kept (`payouts.jsonl`), beside what the chain's record of its transaction says reached your wallet's USDC account.

Both sides get a local console. The router serves one at `http://127.0.0.1:7171/` (every answer, its provider, cost and why it went there), and a provider node serves one at its own port: answers served, totals signed by routers, what is redeemed on chain and what is waiting. The provider page answers only on that computer, and a request relayed by a proxy on the same machine gets a 404.

Coding agents resend their whole context every turn, and a provider's prompt cache only helps if the next turn comes back to it. The router remembers which provider last served each conversation prefix (for five minutes, about how long prompt caches last) and prices that provider's offer with the prefix as cached input. A provider that lists a cached-input price keeps the session when the cache makes it the cheaper choice.

Claude Code works the same way through the Anthropic API. Run the router with `--alias 'claude-*=gpt-oss-120b'` (any network model) and start Claude Code against it:

```bash
ANTHROPIC_BASE_URL=http://127.0.0.1:7171 ANTHROPIC_API_KEY=orrery claude
```

The router has no API key, so any value works. `orrery connect claude|opencode|aider|openai|anthropic|mcp|cursor` prints what each client needs (for Cursor, whose chat goes through its own servers, a tool its agent can use). It also looks at the router those settings point at: it says when none is answering and how to start one, and when a model you asked for is not listed. The rehearsal runs Codex CLI 0.167.0 and Claude Code 2.1.301 through the router (`E2E_CODEX=1 E2E_CLAUDE=1 npx tsx devtools/e2e.ts`) and checks each answer was paid for.

Anthropic clients work too. The router serves the Anthropic Messages API at the same address, streamed or not, with tool use:

```python
from anthropic import Anthropic

client = Anthropic(base_url="http://127.0.0.1:7171", api_key="unused")
msg = client.messages.create(model="llama-3.3-70b", max_tokens=300,
                             messages=[{"role": "user", "content": "Explain a payment channel in two sentences."}])
print(msg.content[0].text)
```

Ask for a network model by name. Tool calls go to the provider as function calls and come back as `tool_use` blocks; payment is the same per-answer voucher.

If a client only sends its own model names, map them on the router: `orrery router --alias 'claude-*=llama-3.3-70b'` (comma-separate several, or set `ORRERY_ALIASES`).

### Agents: Orrery as an MCP server

`orrery mcp` runs an MCP server on stdio in front of your running router, so an agent can hand work to models on the network. It has eleven tools: `ask` (a model and a prompt, answered and paid per answer; an optional `max_price` like `0.50/1.50` caps what that call may pay per million tokens), `agent` (a whole job, the way `orrery agent` runs it: a model plans it in steps, each step is bought from a small or a big model under one task and its budget, and the tool returns the last answer, the plan and every step's receipt; `private: true` keeps the plan and every step on nodes in an enclave your router checked, each receipt naming it), `embed` (vectors from an embedding model on the network, paid per call), `rerank` (documents ordered by a reranker), `image` (pictures from an image model, returned as MCP image content), `quote` (what a request would cost at every node before it is sent, images and speech included), `models` (each model's lowest listed price, cached rate, context length and where `:private` can go), `book` (for holders, a GPU slot held before a job starts), `status`, `spend` (the router's bill from its own log, by model, provider, task, agent, kind, network, weights, root or day), and `peers` (the router's P2P side).

```json
{ "mcpServers": { "orrery": { "command": "npx", "args": ["-y", "orrery-node", "mcp"] } } }
```

Claude Code: `claude mcp add orrery -- npx -y orrery-node mcp`. Keep `orrery router` running; `--router <url>` points the MCP server at another one. With `--files <folder>` the agent can put a file of that folder into a question by its name, without reading it: this computer reads it, the node you pay gets it, and the agent sees the answer. Add `--private` and only an enclave your router verified can read it.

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

With `--near` (or `ORRERY_NEAR=1` in the server's environment) every call the agent makes goes to a node on your own network first, without the agent naming a route; a route on the model name (`:cheap`, `:fast`, `:lan`) still decides.

## One word picks the route

| Suffix | Picks |
|---|---|
| *(none)* | a blend of expected cost, first-token time and reputation |
| `:cheap` | lowest expected cost for this request |
| `:fast` | fastest first token this router has measured |
| `:trusted` | most USDC settled on chain, redemptions, age, bonded $OREY, local success rate |
| `:private` | only providers whose hardware enclave was verified; the prompt is sealed (X25519 → HKDF → AES-256-GCM) |
| `:near` | a node on your own network first (`--lan-listen`), then the fastest; the rest still answer a model no node there serves |

The router tries the top three providers in order, so a slow or dead one is skipped without your tool noticing.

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

## Pay per answer, not per account

- **One signature opens a channel.** Your wallet locks a small USDC deposit (`--deposit`, default 2) in an account only the channel controls.
- **Every answer is a signed running total.** A session key on your computer signs an 88-byte ed25519 voucher. The router prices each answer from the provider's published list and pays the smaller of its number and the provider's.
- **A router that loses its records picks its channels back up.** Keep `~/.orrery/router/session.json` and the rest can go (`orrery channels --wallet <keypair.json>` lists what the chain holds for you, including channels you have no record of): on first contact the router finds its open channel to that provider on chain, asks the node for the last voucher it holds (`GET /orrery/channel`), checks the signature is its own and that nothing beyond it is owed, and carries on from that total. Anything else and it opens a new channel.
- **Nobody is ever owed more than one answer.** A provider serves the next request only once the last is paid.
- **The rest comes back.** `orrery close <channel> --wallet <keypair>`, then `--finish` after the grace period.
- **`--daily-cap`** (default $5) stops all spending for the day.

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

## Sell inference from your own machine

Put a node in front of any OpenAI-compatible server — **vLLM, SGLang, Ollama, llama.cpp**, or API capacity you hold — set your prices, and list it. Routers anywhere can then pay you per answer. No application, no stake, and nothing in the program can delist you.

**One line, from a computer with nothing on it.** From 1.17.0, `curl -fsSL https://orrerynode.com/join.sh | sh` on a Mac or Linux, or `irm https://orrerynode.com/join.ps1 | iex` in PowerShell, installs the Ollama and the Node.js that are missing and runs the command below. It says each step before it does it, and both files can be opened and read first.

**One command.** `npx -y orrery-node join` finds the model server on your computer (with none there yet, it says what to install and waits for it; from 1.17.0, when Ollama runs with no model in it, it asks once and has Ollama download one that fits the computer's memory and disk), makes a wallet, writes the settings with prices you can change, and finds a way in: it asks the nodes listed on Solana which of them carry others and dials out to the nearest with room, so there is no port to open, no domain and no certificate. Once it can be reached it lists itself on Solana and starts answering. It asks for about 0.012 SOL for that, once, with a QR code a phone wallet reads. With `--paid-by orrerynode.com` Orrery pays for the next nodes and nobody sends anything: the node builds the transaction and signs it with its wallet, and the site pays the rent, opens the wallet's USDC account and gives the node's key the fees of its first payouts. Any site can offer the same; the package names none and asks none by itself, only the one you type. Stop it and type it again and it goes on from where it was. `--public-url https://…` lists the computer's own address instead, `--through https://…` goes through another node. On a node with an address of its own, `orrery join --carry` lends it to up to 16 nodes that have none, 5 GB a day at most, and keeps that in the settings (`--carry off` ends it).

**What it does on your computer.** `orrery join` makes a new wallet for the node; it asks for no seed phrase and for no key of a wallet you have. The wallet, the node's key, the settings and the money records are all in `~/.orrery`, and the node writes no question and no answer to disk. When another node carries yours, it listens to your own computer only and dials out. Ctrl-C ends it; nothing starts by itself unless you ask for that with `--always-on`.

**What npm gives you is the source you can read.** Every release builds to the same bytes from its tag in the [public repository](https://github.com/orrery-node/orrery). To check one, on a Mac or Linux:

```bash
git clone https://github.com/orrery-node/orrery
cd orrery/node && git checkout v<version>
npx -y pnpm@10 install --frozen-lockfile && npm run build
npm diff --diff=orrery-node@<version>
```

The last line prints nothing when the two are the same.

**One package, nothing else.** orrery-node has no dependencies, so installing it fetches no other package. The two libraries it uses, `@solana/web3.js` and `bs58`, are inside it as readable files in `dist/vendor`, in the versions its tests ran on, with their licenses. Every part in them says which package, version and file it came from.

**It can draw as well.** From 1.25.0, `orrery join --pictures` finds ComfyUI or Stable Diffusion WebUI (started with `--api`) on your computer and sells what it draws, at $0.003 a picture until you change it. FLUX.1 schnell and SDXL 1.0 are listed by themselves; any other model goes in with a ComfyUI workflow of yours. A chat model on your model server reads each request first and turns down what must not be drawn. [How it works](https://orrerynode.com/docs#pictures).

**A step at a time**, without `join`:

```bash
orrery wallet new                                                      # the wallet you are paid to (no Solana tools needed)
orrery provider init                                                   # find Ollama, vLLM, llama.cpp, LM Studio or SGLang and write provider.json
orrery provider register --config provider.json --fund-key             # list on chain and fund the node key, one transaction
orrery provider start    --config provider.json                         # serve, check vouchers, redeem
```

**A new node is asked from its first day.** For its first week on the network, the demo on [orrerynode.com/try](https://orrerynode.com/try) asks it before any older node that serves the same chat model (at up to $0.001 an answer), and every router from 1.13.0 on gives one new conversation in ten to a node in its first week, when it costs no more than the node the route picked. The moment a router pays for its first answer, the node says so once: in its log, in its `notify` webhook, on its console and in `orrery provider status`. The four steps, what listing takes and the list of every node so far are at [orrerynode.com/run](https://orrerynode.com/run).

**The first payout goes out by itself.** Seconds after a router first pays it for an answer, the node sends the money to your wallet. After that a channel is paid out when it holds $0.05, or once what it holds has waited seven days, from $0.002 up. On a Mac, `orrery provider start` keeps the computer awake for as long as the node runs; on any computer, the node says when it slept and when routers can no longer reach it, in its log and to its `notify` webhook.

**How soon it begins to answer.** The node measures the time from a question reaching it to its first word, for each model (the middle of its last nine), and says it at the end of each `served` line, in `orrery provider status` (and its `--json`) and on the console. The demo on orrerynode.com asks the nodes that begin sooner more often, so where that wait is long the node says what helps.

**Take agents too.** An agent hands the model its tools with every step, and some model servers turn such a request away whole. A node says which of its models cannot use tools, on `/health`, in `orrery provider check` and in `orrery provider status`: routers send requests with tools to nodes that can, and count nothing against the others. For agents to come to you, use a model with the "tools" tag in Ollama, `--enable-auto-tool-choice` with a `--tool-call-parser` in vLLM, or `--jinja` in llama.cpp.

**From there to a wallet of yours.** The node is paid in USDC to its own wallet, a file on that computer. From 1.17.0 `orrery withdraw --to <address>` sends it to any Solana address, such as the wallet on your phone: all of it, or `--amount 12.5` of it. It shows where the money goes and asks before it sends. When the wallet has no SOL, the node's own key pays for the transfer.

**To stop for good.** `orrery leave` closes the listing on Solana, so routers send nothing new, finishes the answers the node is giving, pays out everything signed to it and stops it. It says so and asks first. Nothing is deleted, and `orrery join` opens the same listing again without paying its rent a second time.

`orrery provider init` writes the wallet's address into provider.json and `register` reads it from there, so no step asks for `--wallet`. `--fund-key` sends the node's key its fee money (0.01 SOL unless you give an amount) in the transaction that lists the node, so there is one address to fund. A wallet file you already have works the same way with `--wallet <file>`. On a public cluster, `register` will not list a `publicUrl` only your own network reaches (127.0.0.1, 192.168.x, a .local name); `--private-address` lists it anyway for routers on that network. Where the model server says how much context it serves each model with (vLLM and SGLang report `max_model_len`), `init` lists that, and `provider check` warns when provider.json lists more: a longer request fails at the server and counts against the node. Ollama does not say it in `/models`, so `init` asks Ollama itself: `/api/ps` for a model that is loaded, the `num_ctx` of its Modelfile (`/api/show`) for one that is not, and lists what it reads, with `maxOutput` at a quarter of it up to 4,096; llama.cpp says `n_ctx` in `/props`. A model Ollama says nothing about is listed at 4,096 tokens, with how to raise it (`OLLAMA_CONTEXT_LENGTH`), since Ollama reads only as much of a prompt as its context setting allows and drops the start of the rest without an error. `provider check` asks the same way: it says when provider.json lists less than the server reads (the node could take longer prompts) or more than Ollama reads, and names a model Ollama keeps partly outside GPU memory, which answers slower than one that fits.

A computer that nothing outside can reach can be a node too. `orrery provider init --through https://<a node that carries others>` writes `"through"` into provider.json: the node dials out to that one and is reached there, at `<its address>/n/<your node key>`, which is the address `register` lists. No port to open, no domain, no certificate. A request that comes that way has to be sealed to your node's own key, so the node in the middle sees which node was asked, how much and when, and neither the words nor who asked. When it goes away yours says so in `orrery provider status` and tries again until it is back; to move to another, change `"through"` and run `register`. Any node with an address can carry others: `orrery provider start --carry`, or `"carry": { "nodes": 16, "gbPerDay": 5 }` in provider.json. It lets routers through only to nodes listed on Solana at its address, and carries a new one for a day while it gets listed.

`orrery provider check` ends with a `kept here` line: what the node holds in its data folder (default `~/.orrery/provider`), counted from its files (answers served, payouts, refusals, days of books), after reading every line for a prompt or an answer. They hold models, token counts, prices, timings and payouts; the line fails, naming the file and line, if one carries the words of a request.

A model in provider.json can say where its weights come from: `"weights": { "source": "huggingface.co/meta-llama/Llama-3.3-70B-Instruct", "revision": "6f6073b", "sha256": "<sha256 of the weights file>", "license": "llama3.3" }`, with `"derivedFrom"` naming the original for a quantization or a fine-tune. It goes on the price list, whose hash is on chain; `orrery models`, the router's `/v1/models` and the models tool of `orrery mcp` show what the nodes serving each model state, as each node states it. Run `orrery provider register` again after setting it. On the asking side, `llama-3.3-70b:open` goes only to the nodes that state where the model's weights come from, and `llama-3.3-70b:original` only to the nodes that state the original weights; when none does, nothing is sent and the answer says what the nodes state. `orrery provider weights <folder>` hashes the files the model is served from (every file under the folder, or the one file given; names starting with a dot are left out) into one root: put it in the weights as `"root"`, and routers group the nodes that state the same root. Anyone with the same files gets the same root, so a statement can be checked by downloading the published weights and running the command; `--root <root>` says whether they match. Each file is a leaf, sha256(0x00, sha256 of its path, its size as 8 bytes big-endian, its sha256); leaves are sorted by path and each pair is hashed as sha256(0x01, left, right), an odd one carried up.

For vLLM and SGLang, `init` also lists a cached-input price (a quarter of the input price to start) for the prompt prefixes agents resend every turn. Turn on the server's cache report so hits reach Orrery: `--enable-prompt-tokens-details` for vLLM, `--enable-cache-report` for SGLang. Without a report every token is billed at the input price; a report can only lower a bill.

```jsonc
{
  "name": "My GPU", "region": "eu-west", "publicUrl": "https://gpu.example.org",
  "rpcUrl": "https://your-rpc.example.com", "settleMint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "wallet": "~/.orrery/wallet.json",
  "upstream": { "baseUrl": "http://127.0.0.1:8000/v1" },
  "models": [{ "id": "llama-3.3-70b", "context": 131072, "maxOutput": 8192,
               "price": { "input": 120000, "output": 300000 } }]     // USDC base units per million tokens
}
```

Only standard chat fields reach your upstream, so a caller can never spend your key on models or tools your price list does not cover. The node runs on its own key, which can redeem but never send your earnings anywhere except your wallet.

## Hold $OREY, pay less

Providers can publish holder prices: hold a share of the network token's supply and they charge you less. Your router reads your balance and the supply from chain, ranks providers by the price you will actually pay, and signs at it; the provider checks the same numbers for the wallet that opened the channel. The seed provider's tiers: 0.1% of supply for 20% off, 1% for 35% off. `orrery spend` says what holding took off, on its own line for the answers from nodes on your own network. One request can go only to the nodes that give your wallet its holder price: `:holder` on the model name (`gemma-3-27b:holder`), `x-orrery-holder-only: 1`, or `holder_only` on the ask tool in `orrery mcp`; when none serving the model does, the router refuses it (403 `holder_only`) instead of paying the list price. A quote asked the same way (`/orrery/quote?model=gemma-3-27b:holder`) prices only those nodes, at your holder price beside the list price. With `orrery router --holder-models`, `/v1/models` lists `<model>:holder` for each model where your wallet gets that price, priced at it, so a client that picks from the list can choose it. A long job keeps its place: send `x-orrery-keep-place: 1` (or `keep_place` on the ask tool) with a step that has more after it, and a busy node that sets `keepPlaceSecs` holds your slot for those seconds after the answer; your router sends the next step for that model back there, and it goes straight in, ahead of anyone who arrived meanwhile. Node operators who hold $OREY win ties: when two nodes cost the same for a request and answer as fast, the router asks the one whose operator holds $OREY first (`x-orrery-operator-tiebreak: 1`). An app can open its own features to holders with the same check: the user's wallet signs `orrery-holder-check|<app>|<time in ms>`, and `POST /orrery/holder-check` with `{ wallet, app, at, signature }` answers whether that wallet holds $OREY, from chain. From JavaScript, `holderCheckProof(wallet, 'notes-app')` and `checkHolder(routerUrl, proof)` from `orrery-node` make the proof and ask.

A node in an enclave that keeps slots for holders (`"holderSlots"`) keeps them for `:private` requests too, since those go only to enclaves. `/v1/models` counts such nodes apart under `holder_slots.private`, and `orrery models` and the MCP `models` tool say it beside the model: "3 nodes keep slots for $OREY holders: your wallet takes them at 2 · for :private, 1 of them runs in a verified enclave, your wallet takes them there".

An app that uses an AI SDK already needs one option and no router. `import { sealed } from 'orrery-node'`, then `new OpenAI(sealed('desk.example.com'))` (up to 1.19.0: `new OpenAI({ apiKey: 'none', fetch: sealedFetch('desk.example.com', { model: 'auto' }) })`): each request is sealed inside the app to the key in a node's listing on Solana, the site named there carries a box it cannot open and pays, and the SDK gets the answer in the shape it expects. OpenAI's and Anthropic's SDKs both take it. orrerynode.com pays for a few questions from each visitor, to try it with; an app names a desk of its own (`orrery desk`). Where the site charges, `pay: wallet` pays each answer in USDC with x402, up to `perDay` dollars. The package brings its TypeScript types. `holder: wallet` asks a desk for the holders of a token (`orrery desk --holders`): the wallet signs one line a day, which moves nothing, and that project pays for the answers.

Apps without API keys: an app can ship the router inside itself. `import { startRouter } from 'orrery-node'` starts one with the app user's own wallet on a free port (`await startRouter({ wallet, home, rpc })` gives `{ url, wallet, close }`); point any OpenAI client at `url`, and every answer is paid from that wallet, so the developer holds no key and sends no invoice. `await r.holder()` tells the app what its user gets for holding $OREY (whether they hold it, their share, the best holder price and where, and the sentence `orrery status` says), to show them, and `startRouter({ ..., holderOnly: true })` keeps every answer at nodes that give the user's wallet its holder price, as `orrery router --holder-only` does.

```jsonc
"holder": { "tiers": [{ "share": 10, "off": 2000 }, { "share": 100, "off": 3500 }] }   // basis points
```

## Peer to peer

Routers help each other without a company in the middle, and every claim they pass on is signed and checked on chain.

- **Notes:** `orrery router --share-notes` serves what your router saw of each node (up, answering); `--peer <url>#<key>` reads another router's notes, pinned to the key that signs them, and `--meet-peers` meets the routers your peers read.
- **Relays:** `--relay <port>` carries other routers' traffic to listed nodes only; `--proxy-via-peers` sends your requests through a signed peer's relay, and `--spread-relays` spreads your nodes over all of them, so no single peer sees all of your traffic. `orrery peers --relays` lists what your peers offer.
- **A map no single RPC controls:** listings your peers name, listings nodes vouch for (`orrery provider start --knows <listing,…>`) and listings in your router's own record are each read on chain by address, so an RPC that leaves one out cannot hide it.
- **Your own network:** `orrery provider start --lan-announce <host:port>` says where a node is on your network, signed with its node key (several addresses, comma separated, where the network drops broadcasts); `orrery router --lan-listen` reaches it there directly. With `--share-notes --lan-announce` routers in one building find each other, and `--lan-peers` reads them as pinned peers. Add `--lan-first` and a node on your network is asked first for every model it serves. With `--lan-only`, requests never leave your network: a model no node there serves is refused. One request can ask the same with `x-orrery-lan-only: 1` (`lan_only` on the `ask` tool in `orrery mcp`), or a client that only sets a model name with `:lan` (`llama-3.3-70b:lan`); `--lan-models` lists those names in `/v1/models` for clients that pick from it.
- **One view of the room:** a router that says where it is on your network (`--lan-announce`) serves the nodes' own signed beacons at `/orrery/lan`, and the routers that met it there (`--lan-peers`) reach those nodes directly too; each beacon is still checked against the node key on chain, and `orrery peers` says which router passed which node on. Add `--lan-share-holders` and that view goes only to routers whose wallet signs that it holds $OREY (0.01% of the supply); a holder's router shows the proof by itself, and `orrery lan`, `orrery doctor` and the router console name the routers that let it in. On the node's side, `orrery provider status` names the routers on its network that lean on it, by the key they sign their beacons with, and `orrery provider earnings --by network` splits what they were billed there from the rest (`orrery spend --by network` does the same for your router).
- **$OREY holders:** on a relay with a holder lane, twice the connections and a ride past its daily limit; `--relay-holders-only` keeps a relay for holders alone.

`orrery lan`, `orrery peers`, `orrery doctor` and the router console show where each piece stands; `--watch` on `orrery lan` or `orrery peers` draws it again every 5 s, and `--json` gives it as data.

## Common questions

### Can I run a node on a laptop, and what happens when it goes to sleep?

Yes. While the computer sleeps, questions go to other nodes, and your listing and what you earned stay as they are. Once it wakes, the node connects again by itself, is asked as soon as it passes the next check, and says how long it was away. A Mac stays awake for as long as its node runs, and only closing the lid puts it to sleep. On Windows and Linux, turn off sleep in the power settings.

### How do I move my node to a new computer?

Stop it on the old one, with Ctrl-C or `npx orrery-node join --always-on off`. Copy the folder `~/.orrery` into the home folder of the new one, and type `npx orrery-node join` there. It is the same node: the same listing on Solana, the same wallet, the same prices, and no listing to pay for a second time. The new computer needs a model server that has the models your node lists; take one it does not have out of `"models"` in `~/.orrery/provider.json`. A node whose old computer still runs it says so and does not start, because two at once would share its questions out between them.

### Can a node run on a server, or in Docker?

Yes. `orrery join --always-on` keeps it on after you close the window and after a restart, and `orrery provider compose` writes a docker-compose file that runs it in a container.

### How much does a node earn?

Whatever routers pay for its answers, at the prices you set. Nobody can say beforehand how much that is: it depends on how many questions come for the models you have. `orrery provider check` shows how your price for each model stands next to the other nodes that have it, and `orrery provider earnings` adds up what came in.

### Who can read my question or see my prompt?

The computer that answers it, since it could not answer otherwise. A site that pays for you, and a node that carries another, pass on a sealed box. To keep the question from the owner of the answering computer as well, put `:private` on the model name: it goes to a node in an enclave your router has checked, or it is refused.

### What does Orrery store on my computer, and how do I turn off the log?

Your router notes which node answered, how many tokens that took and what it cost, and never the question or the answer unless you started it with `--record`. `orrery router --keep none` turns that log off, and `--keep-days 7` deletes what is older than a week.

### How much does an answer cost, and who takes a fee?

The price is the one asked by whoever runs the computer that answers, in USDC per million tokens in and out, and nobody takes a part of that: the program on Solana has no fee. `orrery models` shows the cheapest price for each model, and `orrery quote <model> --in 2000 --out 500` what one request would cost at every node, without sending it. To list a node of your own takes about 0.012 SOL, once.

### Do I pay for a failed or empty answer?

No. Your router signs for an answer once it is there. When a node breaks off in the middle, another one that can goes on from that word, and the first is paid nothing for it. A question that is called off before the first word costs nothing.

### Do I pay in USDC or in SOL?

In USDC, out of a wallet file of your own. That wallet needs a little SOL too, for opening and closing payment channels on Solana. Where a site charges, `orrery ask --pay` needs USDC and no SOL. What you have not spent comes back with `orrery close`.

### How do I back up my wallet and my keys?

Copy the folder `~/.orrery` to a place only you can open. All of them are kept there. The wallet is a file in it, `wallet.json`, and whoever has that file has the money in it. A wallet Orrery made has no seed phrase, and there is no account to get it back with.

### Can I choose which node answers?

One word on the model name picks by price, speed or privacy (`:cheap`, `:fast`, `:private`). To ask one node and no other, send the header `x-orrery-provider` with the first characters of its address. `orrery router --max-price 0.50/1.50` leaves out every node that charges more for a million tokens in and out.

### Does it work with the app I already use?

If you can set the address of its OpenAI API, yes: `http://127.0.0.1:7171/v1`, with anything as the API key. For an app that speaks to Anthropic it is `http://127.0.0.1:7171`. `orrery connect` prints the settings for the tools people use most.

## Commands

| Command | Does |
|---|---|
| `orrery ask "<question>"` | asks a model and prints the answer: through your own router, or with no router and no wallet when a site pays (`--paid-by`) |
| `orrery desk` | private AI for the visitors of your website: their browser seals each question, your wallet pays (`--origin`, `--per-answer`, `--per-day`, `--per-visitor`, `--model`); with `--members ana,bo`, for the people you name and nobody else; with `--holders <token>`, for whoever holds that token, so many questions a day; with `--charge 0.01`, whoever asks pays you with x402 |
| `orrery key buy <50, 250 or 1000> --at <site> --pay <keypair.json>` | answers paid for in advance, as one line to use like an API key. The site that sells it never sees it; `orrery key` lists yours |
| `orrery key give <5, 10 or 15>` | takes that many answers off your key and prints a link with them. Whoever has it asks with no account and no wallet: in a browser, or with `--key '<the link>'` |
| `orrery desk invite <name…>` | prints the line to send each of those people (`--at` your desk's address); nothing is stored |
| `orrery mcp` | an MCP server on stdio for agents, in front of your running router (`--router`) |
| `orrery mcp --paid-by <site>` | the same for an agent on a computer with no wallet and no router: a site pays for `ask`, and `--files <folder>` lets the agent ask about files it never sees, and `--web` about web pages |
| `orrery router` | run the router on `127.0.0.1:7171` (`--wallet`, `--rpc`, `--route`, `--deposit`, `--daily-cap`, `--alias`, `--port`) |
| `orrery router --paid-by <site>` | the same address with no wallet: that site carries each request, sealed on this computer, and pays (`--model`, `--port`) |
| `orrery models` | every model on the network, cheapest price, provider count; with your router running it asks the router (nothing read from the chain) and marks where your $OREY gets its holder price |
| `orrery providers` | every listing, what the chain says about it, whether its model server answers, and what your own router saw of it; with your router running it asks the router (nothing read from the chain, no node asked) and marks each node where your $OREY gets its holder price |
| `orrery channels` | your channels: deposit, what you signed, what was redeemed, what is unspent (what closing gives back) |
| `orrery bill` | your bill against the hash the program keeps (`--out <file>` for somebody else, `--check <file>`, `--desk`) |
| `orrery close <channel> [--finish]` | close a channel; the rest comes back to you |
| `orrery join` | make this computer a node: wallet, settings, a way in, the listing, and serving |
| `orrery provider init \| register \| show \| start \| attest \| redeem` | run a provider (`init` finds a local model server and writes provider.json) |
| `orrery withdraw` | send what your node earned to a wallet of yours (`--to`, `--amount`, `--token usdc\|orey`) |
| `orrery leave` | take your node off the network: the listing closes, the answers under way are finished, and what is signed to it is paid out |

The router also serves a live console at `http://127.0.0.1:7171/` with every request, the provider that answered and what it cost.

## How it fits together

```
your tool ──► router (your computer) ──────────────► provider's machine
                 │       request · answer · signed total        │
                 └──── Solana program: channel deposit · redeem ─┘
```

The Solana program (`7UHevY47LgbJv9hz4iymecR8FURy27jX55KYb1sxytZS`) only holds channel deposits and pays out signed totals. It has no fee field and no third recipient, and nobody, including the admin, can delist a provider. Byte layouts and the threat table are in the [protocol spec](https://github.com/orrery-node/orrery/blob/main/docs/PROTOCOL.md).

## Links

- Website: https://orrerynode.com
- Run a node: https://orrerynode.com/run
- Docs: https://orrerynode.com/docs
- Source: https://github.com/orrery-node/orrery
- X: https://x.com/OrreryNode
- Security: https://github.com/orrery-node/orrery/blob/main/SECURITY.md

## Fonts

The local console pages carry the Latin subsets of Instrument Sans and Geist Mono inside the page, so opening a console fetches nothing from another computer. Both typefaces are under the SIL Open Font License 1.1.

MIT licensed.
