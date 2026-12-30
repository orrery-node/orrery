# Orrery protocol

The code is the source of truth: the program in `program/programs/orrery/src/lib.rs` and `voucher.rs`, the client in `node/src/chain/program.ts`. If this document and the code disagree, the code is right.

## 1. Accounts

| Account | Seeds | Holds |
|---|---|---|
| Config | `config` | admin and pending admin, settlement mint (USDC), bond mint (set once), close grace period (10 min to 7 days), unbonding delay (1 hour to 30 days), minimum deposit, running totals of providers, channels and settled units |
| Provider | `provider` + wallet | wallet (authority and payee), node key (hot key), endpoint (http/https, at most 120 chars), price list sha-256 and sequence, active flag, enclave claim (kind, 48-byte measurement, report hash, encryption key, expiry), bond, unbonding amount and time, settled units, redemptions, channels, registration time, last settlement |
| Channel | `channel` + user + provider + id (u64 LE) | user, provider, session key, mint, deposit, redeemed, usage hash head, opened at, closing at |
| Channel vault | associated token account of the channel PDA | the deposit; only the channel can move it |
| Bond vault | associated token account of the provider PDA for the bond mint | the bond; it can only go back to the provider's wallet |

## 2. Instructions

| Instruction | Who | What |
|---|---|---|
| initialize | the program's upgrade authority only | creates Config (so nobody can race the deploy) |
| set_params / propose_admin / accept_admin | admin | within fixed bounds only; admin transfer takes two steps |
| set_bond_mint | admin, once | after the token exists |
| register_provider | anyone | no approval, no stake |
| update_provider | that provider's wallet | endpoint, price list hash, node key, active |
| attest | the provider's wallet or node key | posts or clears (kind 0) an enclave claim |
| bond / unbond / withdraw_bond | that provider's wallet | withdrawal after the delay, to the wallet only |
| open_channel(id, deposit, session key) | user | active provider, at least the minimum deposit |
| top_up | user | not while closing |
| redeem(cumulative, usage hash) | **anyone** | needs an ed25519 check of the session key over the voucher in the same transaction; pays `min(cumulative, deposit) − redeemed` to the provider wallet's token account and nowhere else |
| request_close | user | starts the grace period |
| close_channel | user (after the grace period) or provider (any time) | the rest of the deposit and the account rent go back to the user |

There is no fee anywhere. No instruction has a third recipient.

## 3. Vouchers

```
message (88 B) = "orrery/voucher/1" (16) ‖ channel (32) ‖ cumulative u64 LE (8) ‖ usage_hash (32)
signature      = ed25519(session_key, message)
```

A redemption transaction is `[Ed25519Program check over (public key, signature, message), redeem]`. The program scans the instructions sysvar zero-copy for a check that covers exactly this key and these bytes. One transaction can carry several checks and several redeems. The provider node packs as many channels as fit in Solana's 1,232-byte transaction limit: a one-channel redeem is 817 bytes and a two-channel one 1,148, so in practice two per transaction.

Usage hash chain: `h_n = sha256(h_{n-1} ‖ "requestId|model|in|out|cost")`, `h_0 = 0`. Router and provider build the same chain from the same records; the head is stored on the channel at each redemption.

## 4. One request

1. The router ranks candidates (§6). If it has no channel with the chosen provider, the wallet signs `open_channel` (2 USDC by default).
2. `POST {endpoint}/v1/chat/completions` with `x-orrery-channel` and `x-orrery-voucher` (the total so far), and no other header from the client. Before sending, the router drops the fields that say who the end user is (`user`, `metadata`, `safety_identifier`, `prompt_cache_key`; an Anthropic `metadata.user_id` is not converted into `user`), and names them back to the client in `x-orrery-withheld`. On the private route the body is sealed (§7).
3. The provider reads the channel from chain and checks that it is its own and in USDC, verifies the voucher signature, waits for an answer still open on that channel (from 1.21.0: one at a time on each channel, so questions sent at once are not all answered before the first is paid; after 30 seconds, or with four waiting already, 503 `busy`; a router that wants several answers from one node at the same time opens a channel for each, and does so only where the node's `/health` names how many it answers, as `slots` or, for a model server known to answer many side by side, `atOnce`), refuses with 402 `payment_required` unless **paid ≥ owed so far** (attaching the unpaid records), refuses with 402 `channel_exhausted` unless **owed + this request's maximum cost ≤ deposit**, then streams from its upstream and collects `usage`. Only standard chat fields reach the upstream, and `user` is not one of them. `reasoning_effort` is one from 1.23.0, when it is `none`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max`; a model server that refuses a request over it (400 or 422, and it says so) is asked once more without it, and that word is left out for that model for six hours.
4. At the end the provider computes the cost (capped at the maximum), sends the record as `event: orrery`, then `[DONE]`.
5. The router recomputes the cost from the same price list and pays **the smaller** of the two: it raises the total, signs a new voucher, and posts it to `/orrery/voucher` at once (it also rides on the next request).
6. The provider redeems the highest voucher when it chooses (`redeem.everySecs`, minimum amount). Closing channels are redeemed regardless of amount.

Cost = `ceil((input tokens × input price + output tokens × output price) / 1e6)` USDC base units, with prices in base units per million tokens ($0.60/M = 600000). A model may also list `cachedInput`, a price at or below its input price for input tokens the model server served from a prompt cache (the provider reads `usage.prompt_tokens_details.cached_tokens` from its upstream, and counts only what the same asker had sent it before). Those tokens are billed at `cachedInput` and the rest at `input`. The router still signs the lower of the bill and its own full-price figure, so a cache report can only lower what a provider is paid, and the usage record and voucher are unchanged.

The counts are the model server's own. When it gives none, or says 0 for an answer that had words in it, the node counts by length: the prompt as the router estimates it, and a token for every four characters of the answer (saying 0 is read this way from 1.19.0). An answer with no words from a server that counted nothing costs nothing.

The router times this path and says so on every answer: a standard `Server-Timing` header with `route` (choosing the node from listings already read), `channel` (making sure a channel is open: a transaction the first time, a lookup in memory after), `seal`, `node` (from sending to the node's first event) and `sign` (the new voucher). No stage sends a transaction once a channel is open; the provider's read of the channel in step 3 is kept for 30 seconds, so most requests do not touch the chain at all.

## 5. What can go wrong

| Situation | Result |
|---|---|
| Provider inflates token counts | The router signs the smaller of its own calculation and the provider's, capped at the request's maximum cost. Forged counts themselves are not provable on chain; reputation, local success rate and the router's own estimate are the defense |
| Provider swaps in a cheaper model | Not visible on chain. Enclaves (the measurement covers the model image) and reputation are the defense |
| Router stops paying | The provider loses at most one request's maximum cost; the next request gets 402 |
| Provider disappears | The user calls request_close and recovers the rest after the grace period (1 hour by default) |
| User disappears | The provider can redeem at any time, including during the grace period |
| Session key leaks | Bounded by what is left in open channels plus the router's daily cap ($5 by default) |
| Voucher replay on another cluster | Needs the same channel address, and channel ids are random |
| Swapped price list | The router compares its sha-256 with the hash on chain and skips the provider if they differ |

## 6. Routing

| Route | Model suffix | Order |
|---|---|---|
| auto (default) | none | among providers above the reputation floor (0.2 by default): `0.6 × relative cost + 0.25 × relative first-token time + 0.45 × (1 − reputation)` |
| price | `:cheap`, `:floor` | expected cost, ascending |
| speed | `:fast` | observed first-token time (EWMA; 1.5 s if unknown) |
| reputation | `:trusted` | reputation, descending |
| privacy | `:private` | verified enclaves only, then by price |

When the router's wallet earns a holder price at a provider (§9), the expected cost above is computed at that price.

Reputation (0 to 1) = settled volume 35% (log, saturating at $1,000) + redemptions 15% (1,000) + age 15% (90 days) + bond 10% (√ of share of the network maximum) + this router's own success rate 25% (starts at 0.6). A failing provider rests for 15 seconds, twice as long after each further failure in a row, up to 4 minutes, and until its next answer at the longest. The router tries the top three in order. `x-orrery-provider: <address prefix>` pins one provider; `x-orrery-route` overrides the route.

### Nodes on the same network

A node started with `--lan-announce host:port` sends a UDP datagram every 15 seconds to a router's `--lan-listen` address or to the network's broadcast address: `{ "lan": 1, "listing", "url", "at", "sig" }`, where `sig` is the ed25519 signature of the node key on its listing over `orrery/lan/1` followed by `{"listing","url","at"}` as JSON in that key order. A router reads the listing on chain by address (even when its RPC's list of the program leaves it out) and believes the beacon only if the node key on that listing signed it and `at` is within two minutes. It then reaches the node at `url`: the price list read there must still match the hash on chain and the wire key must still carry the node key's signature, so the address is the only thing that changes. Requests to a node on the network go directly, never through `--proxy` or a peer's relay; a relay this router opens for others still reaches only the addresses on chain. A router keeps at most 256 listings heard this way and refreshes for a newly heard one at most every 15 seconds.

## 7. Sealing (private route)

The router makes an ephemeral X25519 key, does ECDH with the provider's enclave key, derives with HKDF-SHA256 (salt = ephemeral public key ‖ enclave public key, info `orrery/seal/1`) and encrypts with AES-256-GCM. The body becomes `{sealed: 1, epk, box}`; response SSE frames are sealed with the same key. Outside the enclave (the operator's host, the network) only ciphertext is visible. That the enclave key was generated inside the enclave is vouched for by the hardware report, which the router fetches and checks against the on-chain claim before sealing anything.

### Wire sealing (every other route)

A node without an enclave still holds an X25519 key of its own (`wire.key` in its data folder). It serves `GET /v1/wire` → `{ key, sig, node }`, where `sig` is the node key's ed25519 signature over `orrery/wire/1 ‖ key`; the node key is the one on the provider's account, so a router accepts the wire key only from the node that is listed. The router then sends `{wire: 1, epk, box}` built exactly like a sealed body, and the node answers in sealed SSE frames. The operator can read the prompt (only an enclave prevents that); nothing between the router and the node process can, which matters because a hosting platform ends TLS in front of the node and may inspect, log or refuse what it sees. A node with no `/v1/wire` (older than this) is sent plain JSON, and a node accepts plain JSON from older routers.

**A second key.** From 1.20.0 a node also holds an ML-KEM-768 key (FIPS 203), so that a request somebody records today stays shut if X25519 is broken later, by a quantum computer or otherwise. It is made from 64 random bytes of its own (`wire-mlkem.key`), never from the first key: whoever works the first one out must not have the second. `GET /v1/wire` then also carries `mlkem` (the 1,184-byte key, base64) and `mlkemSig`, the node key's signature over `orrery/wire-mlkem/1 ‖ key ‖ mlkem`. A router that finds both, and a good signature, encapsulates to that key as well and sends `{wire: 1, epk, kem, box}`, with the 1,088-byte ciphertext in `kem` (base64). The key is HKDF-SHA256 over both shared secrets, X25519's first (salt = `epk ‖ key ‖ kem ‖ mlkem`, all as bytes, info `orrery/seal/2`), so the box opens only for somebody who can undo both, and is never weaker than X25519 alone. A `mlkem` without a good signature is passed over, and a request without `kem` is opened as before, so older routers, older nodes and other clients go on working. A site or a desk that carries sealed questions passes `kem` on as it is.

The private route uses it too. A router that seals to the key an enclave's report vouches for also encapsulates to the node's `mlkem`, and sends `{sealed: 1, epk, kem, box}` with the same derivation. The report does not name that second key, so against whoever runs the node it adds nothing; it is there against somebody who only records.

What it does not cover: payments and claims are signed with ed25519, as everything on Solana is, and a signature is no use to somebody who reads old traffic. Whoever sits in front of a node can take the second key out of the node's answer while it passes; requests are then sealed to the first alone, and `orrery provider check` says so. The box that only an enclave behind a node opens is made with that enclave's own protocol and X25519; the box around it, to the node, has both.

### An enclave behind a node

From 1.20.0 a node can sell a model that is answered in an enclave somebody else runs, without being able to read the question or the answer. It lists those models under `sealedModels` in its manifest, each with `enclave: { by, model }`: whose enclave, and that enclave's own name for the model. A router older than 1.20.0 does not know the list and leaves it alone.

**Papers.** `GET /v1/enclave` on the node returns `{ by, report, vcek, build }`: the enclave's SEV-SNP report, the certificate of the chip that signed it, and the Sigstore record of the build that made its image. The node only passes them on. The router checks every link itself and asks no other server: the build record's certificate chains to the Fulcio root this version carries and names the source repository, its release workflow, a tag and a GitHub-hosted runner; the record is in the Rekor log (its signed promise, its inclusion proof and the log's signature on the tree); the report is signed by a genuine AMD chip at or above the firmware floor, with debugging off, no migration agent, asked for at VMPL 0; the measurement in it is the one that build produced; and the X25519 key is the second half of its report data. Which repositories count is written in the package (`src/tee/enclaved.ts`), so a node cannot bring an enclave of its own under a known name. The build record says which source made the image. It does not say what that source does: that is for whoever reads the repository. When that program hands the question to other machines, as one that serves many models does, it is the program that checks them and not your router: whom it accepts is part of the source your router checked.

**The question.** The router writes the request for the enclave, pads it to its size class (Request length, below) and seals it with the enclave's own protocol, EHBP: HPKE base mode (X25519, HKDF-SHA256, AES-256-GCM, info `ehbp request`), one sealed chunk after another, each with a 4-byte length in front. That box goes to the node inside the node's wire seal, with the model, the most tokens it pays for, and the payment. The node reads those three, the size class, whether the answer comes in one piece, and who pays. It carries the box to the enclave with headers that hold it to that model, that length and one answer, whatever is written inside.

**The answer.** The enclave seals its answer in chunks under keys derived from the request's own secret and a nonce. The node passes the nonce and the chunks on in its paced frames. Each chunk's nonce is its place in the order, so a chunk left out, repeated, moved or changed does not open, and an answer whose end is missing is a failure and not a short answer. The router asks for the answer in one piece (`stream: false` inside the box, `whole: true` beside it), and a client that streams gets it as soon as all of it is there. An enclave that streams seals each word on its own, and the lengths of those pieces, in order, are enough to guess at a text nobody can open; in one piece the node learns the length of the whole, which it is paid by anyway. `orrery router --word-by-word` takes the pieces as they are written, for whoever would rather have the first word soon.

**The bill.** The node bills the tokens the enclave counted, which it reads in a header beside the sealed answer. The router reads the same count inside the answer, where the node cannot change it, and pays for no more than that. For the node's advance check a box counts as a quarter of its bytes, at most the model's context.

**When something is off.** A question sealed to a key the enclave no longer holds comes back 409 `enclave_key`: the router reads the papers again, checks them, and seals to the new key within the same request. An enclave's refusal is sealed to the asker (`enclave_refused`); the operator learns only its status. Nothing is owed for an answer the router did not wait for, but the enclave charges the node for it: a wallet that leaves questions worth more than ten cents and what it has paid there, within a day, gets 403 `left_unpaid` until the day is over. A question that would use something the enclave charges for on its own (its web search, for one) is not sent, since no model price covers it.

### A router that lost its records

A router that still has its session key but not its channel file looks on chain for an open channel from its wallet to the node under that key, asks the node for the latest voucher it holds (`GET /orrery/channel?address=`), and carries on from that voucher only if the signature is its own and the node is owed nothing beyond it. When there is no such channel it opens one. When there is one and the node does not answer, the router does **not** open another: the request fails for that node and the next one asks again, since a second channel would lock a second deposit beside the first. The search on chain is tried twice before the router falls back to opening a channel (some RPCs never list program accounts). A node that answers and is owed more than its last voucher cannot be resumed by a router without records, which has no way to check the claim, and gets a new channel; the old one is the user's to close. That state arises when a router goes away between an answer and the voucher for it, so a router that is told to stop (SIGINT, SIGTERM) first lets answers in flight finish and hands over the vouchers still on their way, for at most 20 seconds. A router that is killed outright can still leave it.

The other way round, a node that has lost its own books (or got an older copy of them back) goes on counting from the first voucher a router shows it. A router signs only for answers it has had, so the total in a voucher is the least that was owed when it was signed (from 1.19.0).

### Payment inside the seal

A node that answers `GET /v1/wire` with `inside: true` reads the channel and the voucher from inside the sealed body: the router adds `orrery: { channel, voucher }` to the request before it seals it, sends no `x-orrery-channel` or `x-orrery-voucher` header, and hands over the voucher after the answer sealed to the same key (`POST /orrery/voucher` with `{wire: 1, epk, box}`). A hosting platform in front of the node then sees neither which channel a request is paid from nor, through it, which wallet. A node that does not say `inside` gets headers as before, and a node that says it still reads headers from older routers. The flag counts only with `insideSig`, the node key's signature over `orrery/wire-inside/1` followed by the wire key, so nothing in front of a node can claim it for one. A router that has read a signed flag from a node keeps the node key in `router/pins.json` and keeps to it: if the flag later goes missing it still puts payment inside, and if the wire key goes missing it sends that node nothing in the clear (no request, and no question about a channel) until the key shows again. A node can also list it: `inside: true` in its manifest, whose hash is on chain (`paymentInside` in `provider.json`). A router keeps to a listed node from its first request, before any `/v1/wire` answer, so a platform that strips the flag or hides the wire key from the start gets nothing more; for a node that does not list it, a platform that strips both before a router has ever reached the node still gets headers from that router. A router that lost its records and picks a channel back up asks such a node `POST /orrery/channel` with `{wire: 1, epk, box}` sealing `{address}`, and the node answers `{box}`, the channel, its latest voucher and what is owed, sealed with the same key and padded to whole 256-byte blocks; an older node is asked `GET /orrery/channel?address=` in the clear, as before. A node answers 409 `wire_key` when the question was sealed to a key it no longer holds, and the router reads the key again and asks once more.

### Request length

Before a request is sealed (or sent, to a node with neither an enclave nor a wire key) the router pads its JSON with spaces to a size class: 1 KiB, doubling up to 64 KiB, then every 64 KiB. Sealing keeps the length of what it seals, and length is what the network, a proxy and a node's balancer see of a request, so they learn the class and not the length of the prompt. JSON ignores the spaces; a node opens and parses the request as before, and bills by the model server's own token count.

A node pads each sealed frame of an answer the same way, to whole 256-byte blocks. A streamed answer goes out about a token per frame, so unpadded frame lengths spell out the length of each token, which is enough to guess at the text. A one-token frame fits one block. A router of any version reads the padded frames, since it parses each one as JSON. What still shows: how many frames an answer has, and when each one goes out.

### What one asker can tell about another

A model server keeps the start of the prompts it has just read, answers one it knows sooner, and reports how many tokens it had read already (`usage.prompt_tokens_details.cached_tokens`). From 1.19.0 a node lets neither say anything about somebody else's prompt.

- **Who is asking** is the channel that pays. Where one wallet pays for many people, a client puts a random word, `apart` (up to 64 characters), beside `messages`, inside the seal. A node keeps two words under one channel as far apart as two channels. It never goes to the model server, and a node older than 1.19.0 ignores it.
- **What an app says to everybody.** An app that puts the same first message in front of every question can say so: `alike: 1` beside `apart` means that the first message, and any tools before it, are the app's own words (from 1.21.0; `alike: 2` for the first two, and so on). A node that has read them for one of the app's visitors lets the next one's answer begin without waiting for them. Everything after them is still one asker's own, and a client that marks more than the app's words finds only what others marked too. An app marks nothing that differs from one person to the next. Without `apart`, `alike` means nothing; older nodes ignore it, and it never goes to the model server.
- **A server that keeps prompts apart** (vLLM and SGLang, by what their own `/models` list says, or `upstream.cacheSalt: true`) gets a `cache_salt` on every chat request: a keyed hash of the asker, under a secret made when the node starts.
- **A server with one store for everybody** gets no salt. The node remembers the starts of prompts each asker sent as keyed hashes, in memory alone. Where the start of a prompt came from somebody else, the first word is handed on when a prompt nobody had sent would have had it, going by how long new prompts took there. A node that has just started learns that from the first three it reads. This is done for a model server on the operator's own computer or network.
- **The count** is passed on, and billed at `cachedInput`, only as far as the asker sent those tokens here itself. Times and costs a model server adds to its answer are not passed on.

### An answer its node signs

A chat request may carry `signed: true` beside `messages` (from 1.23.0). It is inside the seal like the rest, a node older than that ignores it, and it never goes to the model server. The node then sends one more chunk after the last word: `{ model, choices: [], signed: { at, asked, last, key, sig } }`. `sig` is the node key's ed25519 signature over six lines joined by `\n`:

```
orrery/answer/1
<model, as listed>
<at: unix seconds>
<asked: SHA-256 of the messages, as JSON.stringify writes them>
<last: SHA-256 of the newest message>
<SHA-256 of the answer>
```

The hashes are lowercase hex. The newest message (when it is text) and the answer are hashed with line ends as `\n` and without the spaces around them, so an editor or a mail program that changes those breaks nothing. `key` is the node key in hex: whoever checks compares it with `node_key` in the provider account, because a signature by itself only proves that somebody has some key.

- It proves which computer returned these words, to that question, and when by that computer's clock. It does not prove that the words are right, nor which weights or which server produced them.
- `asked` covers every message, the instructions before a question too. Whoever checks a saved talk puts the messages together again from what the file has; when only `last` fits, something went with the question that the file does not show, and `orrery verify` says so.
- It names nobody who asked: neither the wallet nor the channel is in it. A question somebody can guess can be tried against `last`, so a signature is as private as the question it goes with.
- Whoever asks checks it at once, against the key the question was sealed to and the messages that were sent, and drops one that does not fit. The answer stands without it.
- An answer that has tools run is signed too. Its first line is `orrery/calls/1`, so that no words can pass for a call, and its last is SHA-256 of `JSON.stringify([answer, [name, arguments], ...])`: the words, line ends and spaces treated as above, and then every call in the order of its `index`, `arguments` as the string the model wrote. A call's id is not in it: a router may write a new one for an app.
- There is none under an answer without a word or a call, under several answers to one request (`n` above 1), under one that came from an enclave behind the node, and where the owner set `signAnswers: false`.
- An owner can change a node's key (`update_provider`). A signature made with the one before then no longer matches the listing.

### The address a node sees

A node learns the wallet that pays it, the request, and the address the request came from. A router started with `--proxy http://host:port` (or `ORRERY_PROXY`) sends everything it sends to nodes through that HTTP proxy: `CONNECT host:443` and TLS to the node inside the tunnel for an https endpoint, a forwarded request for an http one. With `--proxy socks5://host:port` it asks a SOCKS5 proxy for a tunnel instead (RFC 1928, and RFC 1929 when the address carries a name and password), by host name when the node has one, so the proxy does the lookup, or by the address itself when the node is listed by address (IPv4, or IPv6 as its 16 bytes), and speaks TLS or plain HTTP inside it. An HTTP proxy is asked for an IPv6 node in brackets (`CONNECT [2001:db8::5]:443`). The node sees the proxy's address. The proxy sees which node, when and how many bytes; the body is already sealed to the node's key (above), so it reads none of it. The router never goes around a proxy that is set: if it does not answer, the request fails. The Solana RPC is reached the same way: calls go through the proxy, the RPC's websocket is pointed at an address nothing listens on, and a transaction is confirmed by asking for its status until it lands or its blockhash expires. The chip makers' certificate and revocation lists go through it too, so a router behind a proxy connects to the proxy and to nothing else.

A node says what it saw. `GET /v1/seen` answers `{ address, socket, forwarded }`: `socket` is the other end of the connection the node accepted, `forwarded` is what a balancer or a forwarding proxy on the way wrote into `X-Forwarded-For` (oldest first, addresses only), and `address` is the earliest of them, the one an operator's log would call the caller. Once any of these is public, the private ones (10/8, 172.16/12, 192.168/16, 100.64/10, loopback, link-local, fc00::/7) are left out and `socket` is empty when it is one of them: they are hops of the network in front of the node, such as a hosting balancer, or of the caller's own network, and a caller across the internet has no use for them. When all of them are private (one machine, one network) they are given as they are. `orrery doctor` asks the first node that answers, through the proxy when one is set, and prints the answer, so the proxy is checked from the far side and not by the router's own setting. The line fails when a proxy is set and an address the node saw is one of this computer's own interface addresses: a forwarding HTTP proxy added it in a header (a SOCKS5 proxy, or a `CONNECT` tunnel to an https node, cannot), or the proxy sends from this computer. An address doctor cannot place is printed for the reader to compare with their own; a computer behind a home router does not know its public address without asking someone.

A router started with a proxy asks the same question before it pays for anything, prints the answer in its first lines, shows it on `GET /orrery/status` as `proxySeen` (`node`, `address`, `also`, `givenAway`, `checkedAt`), and asks again on every registry refresh. When a node saw an address that is one of this computer's own interface addresses **and** that the internet routes to, the proxy hides nothing: `orrery router` does not start, and a router already running answers every request 503 `proxy_gives_address_away` and sends nothing until a later check comes back clean. A matching private address (10/8, 172.16/12, 192.168/16, 100.64/10, link-local, loopback, fc00::/7) does not stop a router, since a node's own balancer may use the same one; doctor's line still shows it. A check that no node answers changes nothing.

## 8. What the admin cannot do

List or delist providers, move channel deposits, move bonds, or charge a fee. The admin can tune the grace period, the unbonding delay and the minimum deposit within the bounds above, set the bond mint once, and hand over the admin role in two steps.

## 9. Holder pricing

A manifest may carry `resume: true` when the node's upstream continues a partial answer given to it as a final assistant message (assistant prefill). A router whose stream from one provider breaks after some text, with no tool call in it, may send the same request plus that text as an assistant message to the next such provider and keep streaming; the provider that broke the stream wrote no usage record, so the router signs nothing for it.

A manifest may carry `holder: { tiers: [{ share, off }, …] }`, at most four tiers, `share` in basis points of the network token's supply (1 to 10,000) and `off` in basis points of the list price (1 to 9,000), each tier larger than the one before on both. The network token is `Config.bond_mint`; until the admin sets it, no tier applies.

- A wallet's standing is the balance of its associated token account for that mint, against the mint's supply, both read from chain. Its discount is the largest `off` whose `balance × 10,000 ≥ supply × share`.
- The holder price of a model is `floor(price × (10,000 − off) / 10,000)` for input and output separately; the cost formula (§4) is unchanged.
- The provider computes the discount for the channel's payer and reports the `off` it applied in the `event: orrery` record. The router computes the discount for its own wallet, ranks with it (§6), and pays the smaller of its cost and the provider's at the discount the provider reported, provided that discount is one the manifest lists.
- If the provider applied less than the router expected, the router still pays the provider's number (so the channel never stalls) and counts the request against that provider's local success rate.
- The tiers are inside the manifest, so they are covered by the sha-256 on chain. The program itself does not change.

