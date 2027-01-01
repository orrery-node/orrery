// A provider node: sells inference from any OpenAI-compatible upstream (vLLM, SGLang, Ollama, llama.cpp, or an API
// you hold capacity on) to routers on the network. It never sees a wallet signature per request: it checks the
// router's running-total voucher, serves, meters, and redeems the highest voucher on chain when it chooses.
import { rpcConnection } from '../chain/connect.ts';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { markSealingSince, sealedEarnedLine, sealingSince } from './sealed-books.ts';
import { PACKAGE_VERSION } from '../version.ts';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import { decodeChannel, decodeProvider, ins, pda, programId, type ChannelAccount, type ProviderAccount } from '../chain/program.ts';
import { imageChangeLine } from './image-change.ts';
import { snpClaim } from '../tee/snp.ts';
import { keyRestOf, keyRestStartLine, readMounts } from './key-rest.ts';
import { sealedPathOf, sealedPathStartLine } from './sealed-path.ts';
import { NEXT_LIST_PATH, type NextList } from './relist.ts';
import { beginsOf, secs } from './begins.ts';
import { effortOf, NoEffort, refusesEffort } from '../effort.ts';
import { handsTools, NoTools } from './tools.ts';
import { notSealedToEnclave, privateByModelRows, SEALED_ONLY_LINE, SEALED_ONLY_REFUSAL, sealedOnlyLog, type EnclaveAnswers, type SealedOnlyCount } from './sealed-only.ts';
import { PAYMENT_INSIDE_ONLY_LINE, PAYMENT_INSIDE_ONLY_REFUSAL, paymentInsideOnlyLog, paymentNamedInHeaders, type PaymentInsideOnlyCount } from './payment-inside-only.ts';
import { ENCLAVE_KEY_REFUSAL, enclaveKeyLog, type EnclaveKeyMisses } from './enclave-key.ts';
import { readMlkemKey, readSealKey } from './key-file.ts';
import { tdxClaim } from '../tee/tdx.ts';
import { checkSource, type ImageSource } from '../tee/source.ts';
import { burnOnce, loadBook, type BurnReceipt, type Burner, type Fate, type Swapper } from '../burn.ts';
import { sendFresh, sendOne } from '../chain/send.ts';
import { CLAIM_READ_EVERY_MS, claimStale, claimStep, renewedLine, renewFailedLine, replacedLine, replaceFailedLine, routersBackLine, type ClaimState, type ClaimStep } from './claim-renew.ts';
import { decodeVoucher, redeemInstructions, verifyVoucher, type Voucher, encodeVoucher } from '../chain/voucher.ts';
import { expand, home, keepPrivate, loadKeypair, loadOrCreateKeypair, signerOf, writePrivate } from '../keys.ts';
import { announce, cameViaLan, LAN_EVERY_MS, leanOn, listensOnlyHere, listensOnlyLine, networkAddress, signBeacon, type Announcing } from '../lan.ts';
import { knownList, knowsFileLines } from '../known.ts';
import { canonical, checkHolderHours, checkHoldersFirstUntil, checkModelFirstUntil, modelFirstNow, holderContextRefusal, holderHoursEnd, holderHoursRefusal, holdersFirstNow, outCap, IMAGE_TOKENS, imageCount, kindPath, manifestHash, MODEL_KINDS, speechTokens, utcMinute, weightsProblem, weightsStatedLine, type Manifest, type ModelKind, type ModelOffer } from '../manifest.ts';
import { checkTiers, discounted, HolderBook, type HolderTier } from '../holder.ts';
import { OneEach } from './one-each.ts';
import { SIDE_BY_SIDE } from '../router/doors.ts';
import { busyMessage, checkHolderSlots, checkKeepPlaceSecs, checkSlots, Slots } from './slots.ts';
import { PAYOUT_MS, SIGN_MS, STOP_MS, STOPPING, type Left } from './stop.ts';
import { bookingBusy, bookingCap, bookingHoldersOnly, bookingProblem, type Booking } from './booking.ts';
import { checkWalletCap, WalletCap, walletCapMessage } from './wallet-cap.ts';
import { TICKER, USDC_MAINNET } from '../brand.ts';
import { boxInputTokens, costOf, estimateInputTokens, usd } from '../pricing.ts';
import { gathering } from '../record.ts';
import type { Chunk } from '../router/anthropic.ts';
import { hashesOf, signAnswer, type Said } from '../signed.ts';
import { encrypt, enclaveKeyFromSecret, insideMessage, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type EnclaveKey, type SealedBox } from '../seal.ts';
import { PACED_BLOCK, Pacer, paceFrom } from './pace.ts';
import { listenOn } from '../ports.ts';
import { readSse, sseFrame, fetchWithTimeout } from '../sse.ts';
import { firstWordMs, whileItReads, WHOLE_MS } from '../reading.ts';
import { nodeTimingHeader } from '../router/timing.ts';
import { privateFilesNames } from '../router/enclaves.ts';
import { textTokensAtLeast } from '../router/context.ts';
import { nextUsageHash, ZERO_HASH, type UsageRecord } from '../usage.ts';
import { consoleKeyPage, hasConsoleKey, isLocal, providerConsolePage } from './console.ts';
import { booksByDay, booksByDayCsv, booksNotice, dayBooksLine, dayKinds, dayToKeep, keepDay, monthBooksLine, monthNotice, monthSentence, monthSoFar, readDays, utcDay, type DayBooks, type DayKept } from './books.ts';
import { askFirst, FIRST_PAYOUT_AFTER_MS, firstAnswerNotice, firstAnswerSentence, firstPayoutSoon, paidBefore, readFirstAnswer, unpaidNote, writeFirstAnswer, type FirstAnswer } from './firstanswer.ts';
import { appendPayout, arrivalNote, checkPayouts, nextPayout, notifyUrl, payoutCheckLines, payoutNotice, payoutSummary, postNotice, readHeld, readNotice, readPayouts, waitedOut, withChecked, writeHeld, writeNotice, type Landed, type Payout, lowFeesNotice, payoutFailedNotice, type NoticeSent } from './payouts.ts';
import { SLEEP_LOOK_MS, SleepGap, sleptNotice, sleptSentence, type Slept } from './awake.ts';
import { KeepLoaded } from './loaded.ts';
import { EnclaveSource, type EnclavedConfig } from './enclave-source.ts';
import { DAY_MS, enclaveRefusal, LeftOpen, leftUnpaid, TOOLS_NOT_SOLD, toolsLine } from './enclave-relay.ts';
import { after, askerOf, OneStore, ownCached, ownServer, plainUsage, takesSalt, type Usage } from './apart.ts';
import { OutsideGap, outsideNotice, outsideSentence, Reach, ReadGap, firstReachNote, quietNote, firstEnclaveReadNote, type OutsideChange } from './reach.ts';
import { appendRefused, readRefused, refusal, refusedCounts, type RefusalKind } from './refusal.ts';
import { beforeDrawing, mayDraw, NOT_DRAWN, NOT_READ, readFirstProblem } from './before-drawing.ts';
import { NotDrawn, Painter, picturesProblem, type DrawnWith, type PictureApp } from './pictures.ts';
import { answersAgain, ModelsTurnedAway, turnsAwayNotice, turnsAwaySentence } from './turns-away.ts';
import { seenFrom } from '../seen.ts';
import { addressThrough, DOOR_PATH, DOOR_SEALED, doorPasses, DoorSocket, isDoorWork, throughPath } from '../wire-door.ts';
import { Carry, type CarryConfig } from './carry.ts';
import { carrierUrl, Through } from './through.ts';
import type { Short } from './window.ts';
import { folderWarning } from './folder.ts';
import { appendTrip, firstWindowAnswers, firstWindowNodeLine, heldGivenLine, holderAskedNodeLine, holderAskedSpend, heldOnly, heldOnlyNodeLine, keptSlotAnswers, keptSlotNodeLine, placeResumedAnswers, placeResumedNodeLine, tiebreakAnswers, tiebreakNodeLine, roomierAnswers, roomierNodeLine, longerAnswers, longerNodeLine, wentAhead, wentAheadNodeLine, heldSaved, lanHeld, lanHeldSaved, lanSpend, pacedAnswers, paidInside, readTrips, rowsByKind, summarize, windowMs } from '../spend.ts';

/** `readFirstBy`: on an image model, the chat model on the same model server that reads each request before it is drawn
 * (before-drawing.ts). `drawnWith` and `workflow`: how the program in `pictures` draws with it (pictures.ts). None of them
 * goes on the price list. */
export type ProviderOffer = ModelOffer & { upstreamModel?: string; readFirstBy?: string; drawnWith?: DrawnWith; workflow?: string };

export type ProviderConfig = {
  name: string;
  region?: string;
  listen: number;
  host?: string;
  publicUrl: string;
  /** For a computer nothing outside can reach: the address of a node that carries others (`carry`). This node dials out to
   * it and is reached through it, at <that address>/n/<node key>, which takes the place of `publicUrl`. */
  through?: string;
  /** The operator named that node: `orrery join` does not look for another when it stays away. */
  throughFixed?: boolean;
  /** Lend this node's address to nodes that have none: true, or how many and how much a day. */
  carry?: boolean | CarryConfig;
  rpcUrl: string;
  settleMint: string;
  authority?: string;
  wallet?: string;
  nodeKey?: string;
  nodeKeyEnv?: string;
  dataDir?: string;
  /** cacheSalt: the model server takes vLLM's cache_salt. Each chat request then carries a salt the node makes for the
   * channel it is paid from, so a wallet's prompts share cached prefixes only with that wallet's own. Left out, the node
   * looks for itself (vLLM and SGLang say who they are), and in front of another server of the operator's own it answers a
   * prompt somebody else had sent no sooner than a new one; false does neither. */
  /** The program on this computer that draws for the image models: ComfyUI or Stable Diffusion WebUI. Unset, the model
   * server draws them. */
  pictures?: PictureApp;
  upstream: { baseUrl: string; apiKey?: string; apiKeyEnv?: string; headers?: Record<string, string>; body?: Record<string, unknown>; cacheSalt?: boolean };
  models: ProviderOffer[];
  /** Models this node sells from an enclave somebody else runs: it takes the payment and carries the sealed question, and
   * cannot read either side of it (enclave-source.ts). A node may sell only these, with no model server of its own. */
  enclaved?: EnclavedConfig;
  /** `source` (owner/name on GitHub) and `build` (a file: GitHub's record of the build) say what the enclave's image was
   * built from; routers check both before they seal to it. `buildRoots` is for the `dev` stand-in alone. */
  /** `dev` is a software stand-in for local testing. `snp` serves the report this machine's AMD CPU signed for the
   * node's encryption key (`report`, raw bytes) and the chip's certificate (`vcek`, DER), which routers verify themselves. */
  tee?: ({ mode: 'dev'; kind?: number } | { mode: 'snp'; report: string; vcek: string } | { mode: 'tdx'; quote: string }) & { sealedOnly?: boolean; renew?: boolean; source?: string; build?: string; buildRoots?: { fulcio: string[]; rekor: string } };
  /** How often to redeem, and the smallest amount on a channel worth redeeming, in USDC base units. A redemption is a
   * transaction and costs its fee whatever it moves, so small amounts wait (default 50,000 = five cents). A channel
   * that is closing is redeemed whatever it holds. */
  /** closeFinished: close a channel for its payer once its grace period is over and everything paid is redeemed (on unless false). */
  /** maxWaitDays: an amount under minUnits goes out anyway once it has waited this many days (7 when absent, 0 never). */
  redeem?: { everySecs?: number; minUnits?: number; closeFinished?: boolean; maxWaitDays?: number };
  /** Holder pricing: hold `share` basis points of the network token's supply, pay `off` basis points less. */
  holder?: { tiers: HolderTier[] };
  /** Set when the upstream continues a final assistant message (assistant prefill), so routers may resume through this node. */
  resume?: boolean;
  /** List in the price list (pinned on chain) that this node reads payment inside the seal, so a router keeps the channel out
   * of headers from its very first request, whatever the front of this node does to /v1/wire. It changes the list: run
   * provider register again after setting it. */
  paymentInside?: boolean;
  /** Serve a request only when the router sent the channel and the voucher inside the sealed body; one that names its
   * channel in headers is refused before it is served or owed (403 payment_inside_only), and its router goes elsewhere. */
  paymentInsideOnly?: boolean;
  /** Burn on every answer: spend `share` basis points of every USDC this node redeems on buying the network token and
   * burning it. `minUnits` is the smallest buy worth its fee, in USDC base units (default 10,000 = one cent). */
  burn?: { share: number; minUnits?: number };
  /** A webhook to tell when money reaches the wallet: each payout's arrival, as read back from the chain, is posted
   * there as one line (Slack and Discord show it as a message). `urlEnv` names an environment variable holding it. */
  notify?: { url?: string; urlEnv?: string };
  /** On a Mac, `orrery provider start` keeps the computer from falling asleep while the node runs, unless this is false. */
  keepAwake?: boolean;
  /** An answer is signed with the node key when whoever asks wants it to be (signed.ts), unless this is false. */
  signAnswers?: boolean;
  /** Ollama puts a model out of memory after five quiet minutes. The node keeps the one it sells there while it runs,
   * unless this is false (loaded.ts). */
  keepLoaded?: boolean;
  /** Says where this node is on its own network (--lan-announce): every 15 seconds, signed with the node key, to `announce`
   * (`host:port`: one router's address, or the network's broadcast address), so routers there reach it directly. `url`
   * is where they reach it: this computer's network address and the listen port unless given. */
  lan?: { announce: string; url?: string };
  /** Other nodes' listings this node names at /orrery/known (--knows): nodes its operator vouches for. A router that reads
   * this node learns of them and checks each on chain by address. */
  knows?: string[];
  /** A file of listings this node also names at /orrery/known (--knows-file), one a line, # for notes; read again at
   * every request, so the list changes without a restart. A file that cannot be read adds none. */
  knowsFile?: string;
  /** How many answers the node streams from its model server at once. When all are taken, a request waits for the next
   * free one, and a wallet that gets the holder price goes ahead of those that do not (the larger discount first). One
   * that waits 30 seconds is turned away as busy before anything is owed, and its router asks the next node. Unset: no
   * limit, every request goes straight to the model server. */
  slots?: number;
  /** Holder lanes: how many of the slots only answer wallets that get the holder price. Requests without one use the
   * rest, so the node keeps room for holders when it is full for everyone else. Needs "slots" and "holder". */
  holderSlots?: number;
  /** Open to $OREY holders first: until this time (ISO 8601, UTC) every model answers only wallets that get the holder
   * price. It goes into the price list, so routers see it too. Needs "holder". */
  holdersFirstUntil?: string;
  /** Holder hours: every model kept for wallets that get the holder price from "from" to "to" (UTC) every day. */
  holderHours?: { from: string; to: string };
  /** Keep your place: after an answer to a wallet that gets the holder price and said more steps follow
   * (x-orrery-keep-place), its slot stays held for it this many seconds, so its next step goes straight back in. Needs
   * "slots" and "holder". */
  keepPlaceSecs?: number;
  /** How many requests the node takes from one wallet a minute. One past it is turned away as busy before anything is
   * owed, so its router asks the next node. Unset: no cap. */
  perWalletPerMinute?: number;
  /** A higher number of requests a minute for a wallet that gets the holder price. Needs "perWalletPerMinute" and
   * "holder". */
  holderPerWalletPerMinute?: number;
};

/** How far behind an RPC server may be with a payout that was just confirmed. */
const RPC_BEHIND_MS = 60_000;
type Entry = {
  channel: ChannelAccount;
  checkedAt: number;
  owed: bigint;
  best?: Voucher;
  usageHash: Buffer;
  unpaid: (UsageRecord & { owedAfter: bigint })[];
  redeemed: bigint;
  /** When the amount now waiting to be redeemed began to wait (ms). */
  since?: number;
  /** When this node's last payout from it was confirmed (ms). */
  paidAt?: number;
};

const json = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
};

const fail = (res: ServerResponse, status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  json(res, status, { error: { code, message, ...extra } });

async function readBody(req: IncomingMessage, limit = 4 * 1024 * 1024): Promise<Buffer> {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > limit) throw new Error('body too large');
    parts.push(c as Buffer);
  }
  return Buffer.concat(parts);
}

/** The address of the wallet a node is listed under. The node only ever needs the address; a missing file gets the
 * two ways on in words, not the file system's error. */
function walletAddress(path: string): PublicKey {
  if (!existsSync(path)) throw new Error(`there is no keypair at ${path}, where this provider.json says your wallet is. The node only needs the wallet's address to find its listing: point "wallet" at your keypair file, or put its address in "authority" and keep the wallet off this machine. The wallet itself signs once, for orrery provider register. No wallet yet? orrery wallet new --out ${path} makes one (any Solana wallet works); it needs a little SOL to pay for the listing.`);
  return loadKeypair(path).publicKey;
}

// Only standard chat fields reach the upstream. A gateway upstream (OpenRouter and the like) reads extra fields such
// as fallback model lists, plugins or provider routing, any of which would let a caller spend the operator's key on
// something the price list does not cover. `n` is dropped for the same reason: it multiplies the output. `user` is
// not passed on either: a caller's end-user id is nobody's business upstream, even when an older router sends one.
const UPSTREAM_FIELDS = [
  'messages', 'temperature', 'top_p', 'stop', 'seed', 'presence_penalty', 'frequency_penalty', 'response_format',
  'tools', 'tool_choice', 'parallel_tool_calls', 'logit_bias', 'logprobs', 'top_logprobs',
] as const;

export function upstreamBody(body: Record<string, unknown>, model: string, maxOut: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of UPSTREAM_FIELDS) if (body[k] !== undefined) out[k] = body[k];
  const effort = effortOf(body.reasoning_effort);
  if (effort) out.reasoning_effort = effort;
  return { ...out, model, stream: true, stream_options: { include_usage: true }, max_tokens: maxOut };
}

/** The cache_salt for one channel: a keyed hash of its address under a secret the node holds in memory, made anew at
 * each start, so the salt names no wallet and nobody outside the node can work one out or send it. */
export function cacheSaltFor(secret: Buffer, channel: string): string {
  return createHmac('sha256', secret).update(`orrery/cache-salt/1/${channel}`).digest('base64url');
}

function secretFromEnv(name: string, what: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${what}: environment variable ${name} is not set`);
  return v;
}

/** Under this much SOL a node key is running low on redeem fees: about 400 payouts at Solana's base fee. */
export const FEE_FLOOR_LAMPORTS = 2_000_000;

/** What one redeem transaction pays when nothing is added on top: Solana's base fee for its one signature. */
export const REDEEM_FEE_LAMPORTS = 5_000;
/** The size of a token account; its rent is what opening the wallet's USDC account costs the first payout. */
export const TOKEN_ACCOUNT_BYTES = 165;

const sol4 = (n: number) => (n / 1e9).toFixed(4);

/** Why a payout failed, when it is the node key's money: the rent of the wallet's USDC account the first payout opens
 * (`openingRent`, null when the account is there), or no SOL for the fee. Empty when the key has enough for both. */
export function payoutFailureNote(o: { lamports: number; openingRent: number | null; nodeKey: string }): string {
  if (o.openingRent && o.lamports < o.openingRent + 10_000) return `; the first payout also opens your wallet’s USDC account, which takes about ${sol4(o.openingRent)} SOL from the node key, and it has ${sol4(o.lamports)} SOL: send a little SOL to ${o.nodeKey}. What routers signed is safe and is redeemed once the key can pay`;
  if (o.lamports < 10_000) return `; the node key has ${(o.lamports / 1e9).toFixed(6)} SOL for fees: send a little SOL to ${o.nodeKey}. What routers signed is safe and is redeemed once the key can pay`;
  return '';
}

/** The fee money line of `provider status`: what the key holds and about how many payouts that is, after the one that
 * opens the wallet's USDC account when it has to. */
export function feesLine(o: { lamports: number; openingRent: number | null; nodeKey: string }): string {
  const payouts = Math.floor(Math.max(0, o.lamports - (o.openingRent ?? 0)) / REDEEM_FEE_LAMPORTS);
  const low = o.lamports < FEE_FLOOR_LAMPORTS + (o.openingRent ?? 0);
  return `${sol4(o.lamports)} SOL on the node key, about ${payouts.toLocaleString('en-US')} payouts${o.openingRent ? '; the first also opens your wallet’s USDC account' : ''}${low ? `; running low, send a little SOL to ${o.nodeKey}` : ''}`;
}

/** The smallest amount worth a redemption's fee when the operator names none: five cents. */
export const REDEEM_MIN_UNITS = 50_000;
/** How long a smaller amount waits before it goes out anyway, when the operator names no other time. */
export const REDEEM_MAX_WAIT_DAYS = 7;

/** The orrery-node release this process runs, from its own package.json (the same path from src/ and from dist/). */
export const NODE_VERSION: string | null = PACKAGE_VERSION;

/** Whether a channel is redeemed now: it has something waiting, and either enough to be worth the fee, or the user is
 * closing it (after the grace period what was not redeemed goes back to them), or the node has never been paid out on
 * chain (its first payout goes out at once, so a new operator sees money land seconds after the first answer), or it has
 * waited long enough (waitedOut), so a node that is asked now and then is paid too. */
export function worthRedeeming(pending: bigint, minUnits: bigint, closing: boolean, firstPayout = false, overdue = false): boolean {
  return pending > 0n && (pending >= minUnits || closing || firstPayout || overdue);
}

/** Whether this node may close a channel for its payer: the payer started closing it, the grace period is over (so the
 * payer could close it too), and nothing paid to this node on it is left to redeem. */
export function finishedChannel(e: { channel: { closingAt: bigint; deposit: bigint }; best?: { cumulative: bigint }; redeemed: bigint }, nowSecs: bigint): boolean {
  if (e.channel.closingAt === 0n || nowSecs < e.channel.closingAt) return false;
  const paid = e.best ? (e.best.cumulative < e.channel.deposit ? e.best.cumulative : e.channel.deposit) : 0n;
  return paid <= e.redeemed;
}

/** Whether any channel has a signed total ahead of what is redeemed: the only time a payout round has anything to do. */
export function anythingWaiting(entries: Iterable<{ best?: { cumulative: bigint }; redeemed: bigint }>): boolean {
  for (const e of entries) if (e.best && e.best.cumulative > e.redeemed) return true;
  return false;
}

/** The box of a question sealed to the enclave behind this node, out of what the router sent; null when it is not one. */
function boxOf(body: Record<string, unknown>): { enc: string; box: Buffer; whole: boolean } | null {
  const b = body.enclaved as { enc?: unknown; box?: unknown; whole?: unknown } | undefined;
  if (typeof b?.enc !== 'string' || !/^[0-9a-f]{64}$/i.test(b.enc) || typeof b.box !== 'string') return null;
  const box = Buffer.from(b.box, 'base64');
  return box.length ? { enc: b.enc, box, whole: b.whole === true } : null;
}

export class ProviderNode {
  readonly conn: Connection;
  readonly node: Keypair;
  readonly authority: PublicKey;
  readonly pda: PublicKey;
  readonly mint: PublicKey;
  readonly manifest: Manifest;
  readonly manifestBytes: Buffer;
  private vcek: Buffer | null = null;
  /** The enclave behind this node, whose models it sells and cannot read. */
  readonly behind: EnclaveSource | null;
  /** Wallets whose sealed question used a paid tool in there, which no model price covers: turned away for a day. */
  private readonly usedTools = new Map<string, number>();
  private readonly leftOpen = new LeftOpen();
  readonly enclave: EnclaveKey | null;
  /** The node's own encryption key for requests on the wire, signed with the node key (see seal.ts wireMessage). */
  readonly wire: EnclaveKey;
  /** What the image was built from, as provider.json says it and this node checked it, and what it passes on of it. */
  readonly built: { source: ImageSource; served: { source: string; build: unknown; buildRoots?: { fulcio: string[]; rekor: string } } } | null;
  readonly attestation: { kind: number; measurement: Buffer; report: Buffer; reportHash: Buffer } | null;
  private readonly apiKey: string | undefined;
  private readonly holders: HolderBook | null;
  /** The time in the last booking this node took from each channel: a booking is taken once. */
  private bookedAt = new Map<string, number>();
  /** How many answers stream from the model server at once, from `slots`; null when provider.json sets no limit. */
  private readonly slots: Slots | null;
  /** How many requests one wallet may send a minute, and one with the holder price, from provider.json; null: no cap. */
  private readonly walletCap: WalletCap | null;
  private ledger = new Map<string, Entry>();
  private served: { at: number; model: string; firstMs?: number; channel: string; inputTokens: number; outputTokens: number; cost: bigint; off: number; sealed: boolean; wire?: boolean; inside?: boolean; ahead?: number; keptSlot?: boolean; placeResumed?: boolean; booked?: boolean; firstWindow?: boolean; holderAsked?: boolean; tiebreak?: boolean; longerThan?: number; roomierThan?: number }[] = [];
  private answers = 0;
  private readonly reach = new Reach();
  /** When something outside last checked this node, to say when that stops and when it is back. */
  private readonly outside = new OutsideGap();
  /** Whether the computer this node runs on has been asleep, and the last time it was. */
  private readonly sleep = new SleepGap();
  private lastSlept: Slept | null = null;
  // Reads of the hardware report from outside this computer: routers make one at every read of their map.
  private readonly enclaveReads = new Reach();
  private readonly readGap = new ReadGap();
  private readonly payoutsOnChain = new Map<string, Landed>();
  private quietTimer: NodeJS.Timeout | null = null;
  private booksTimer: NodeJS.Timeout | null = null;
  private sleepTimer: NodeJS.Timeout | null = null;
  private loaded: KeepLoaded | null = null;
  private claimTimer: NodeJS.Timeout | null = null;
  /** The end of the enclave claim this node last said was running out, so it says so once per claim. */
  private claimWarnedFor: number | string | null = null;
  private claimState: ClaimState | null = null;
  private lanStop: (() => void) | null = null;
  /** The nodes this one carries, with `carry`; and the way to the node that carries this one, with `through`. */
  private carry: Carry | null = null;
  private through: Through | null = null;
  private announcing: Announcing | null = null;
  private listingRead: { at: number; onChain: { payouts: number; settled: string } | null; fees: { line: string; low: boolean } | null } | null = null;
  private booksDay = utcDay(Date.now());
  private warnedNoCount = false;
  private warnedNoCacheReport = false;
  private server: Server | null = null;
  private timer: NodeJS.Timeout | null = null;
  private warnedLowFees = false;
  private consoleKeyValue: string | null = null;
  /** Where each payout's arrival is posted, from `notify`; checked when the node is made, so a bad address stops it at start. */
  readonly notifyTo: string | null;
  /** Where this node keeps its keys and its ledger of what routers signed to it. */
  readonly dir: string;
  /** The machine's mount table, read to say which kind of folder enclave.key sits in (key-rest.ts). */
  mountTable = '/proc/mounts';
  /** Every line this node says; `short` is the same thing for a window (window.ts), null when a window leaves it out. */
  log: (line: string, short?: Short) => void = (l) => console.log(l);
  /** Key files other accounts on this computer could read, narrowed to the owner as this node loaded them: said when it starts. */
  readonly keysNarrowed: string[] = [];
  private narrow(path: string) {
    const said = keepPrivate(path);
    if (said) this.keysNarrowed.push(said);
  }

  constructor(readonly cfg: ProviderConfig) {
    this.conn = rpcConnection(cfg.rpcUrl);
    this.dir = expand(cfg.dataDir ?? home('provider'));
    this.node = cfg.nodeKeyEnv
      ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secretFromEnv(cfg.nodeKeyEnv, 'node key'))))
      : loadOrCreateKeypair(expand(cfg.nodeKey ?? `${this.dir}/node.json`), (l) => this.keysNarrowed.push(l));
    // Reached through another node: that is the address it lists, and nothing outside needs to reach this computer.
    if (cfg.through) {
      if (cfg.carry) throw new Error('a node reached "through" another has no address of its own to lend: take "carry" out of provider.json');
      cfg.through = carrierUrl(cfg.through);
      cfg.publicUrl = addressThrough(cfg.through, this.node.publicKey.toBase58());
    }
    this.behind = cfg.enclaved ? new EnclaveSource(cfg.enclaved, cfg.enclaved.apiKey ?? (cfg.enclaved.apiKeyEnv ? process.env[cfg.enclaved.apiKeyEnv] : undefined)) : null;
    // A node that sells only from the enclave needs no model server of its own, and nothing here ever asks one.
    if (this.behind) { cfg.models ??= []; cfg.upstream ??= { baseUrl: '' }; }
    this.apiKey = cfg.upstream.apiKey ?? (cfg.upstream.apiKeyEnv ? secretFromEnv(cfg.upstream.apiKeyEnv, 'upstream key') : undefined);
    // In a container made by provider compose the wallet file is not there; its address comes in ORRERY_AUTHORITY.
    const given = cfg.authority ?? process.env.ORRERY_AUTHORITY;
    this.authority = given ? new PublicKey(given) : walletAddress(expand(cfg.wallet ?? `${this.dir}/wallet.json`));
    this.pda = pda.provider(this.authority);
    this.mint = new PublicKey(cfg.settleMint);
    this.notifyTo = notifyUrl(cfg.notify);
    const wirePath = `${this.dir}/wire.key`;
    this.narrow(wirePath);
    this.wire = existsSync(wirePath) ? readSealKey(wirePath, 'wire') : newEnclaveKey();
    if (!existsSync(wirePath)) writePrivate(wirePath, this.wire.secret.toString('hex'));
    // Its second key, with a file of its own: made apart from the first, so that whoever breaks one still lacks the other.
    const mlkemPath = `${this.dir}/wire-mlkem.key`;
    this.narrow(mlkemPath);
    this.wire.mlkem = existsSync(mlkemPath) ? readMlkemKey(mlkemPath) : mlkemKey();
    if (!existsSync(mlkemPath)) writePrivate(mlkemPath, this.wire.mlkem.seed.toString('hex'));
    if (cfg.tee) {
      const keyPath = `${this.dir}/enclave.key`;
      this.narrow(keyPath);
      this.enclave = existsSync(keyPath) ? readSealKey(keyPath, 'enclave') : newEnclaveKey();
      if (!existsSync(keyPath)) writePrivate(keyPath, this.enclave.secret.toString('hex'));
      this.enclave.mlkem = this.wire.mlkem;
      if (cfg.tee.mode === 'snp') {
        const report = readFileSync(expand(cfg.tee.report));
        const { measurement, debug } = snpClaim(report, this.enclave.publicKey);
        if (debug) throw new Error('this VM was launched with debugging allowed; routers refuse it. Launch it with the debug policy bit off.');
        this.vcek = readFileSync(expand(cfg.tee.vcek));
        this.attestation = { kind: 2, measurement, report, reportHash: createHash('sha256').update(report).digest() };
      } else if (cfg.tee.mode === 'tdx') {
        const quote = readFileSync(expand(cfg.tee.quote));
        const { measurement, debug } = tdxClaim(quote, this.enclave.publicKey);
        if (debug) throw new Error('this VM was launched with debugging allowed; routers refuse it.');
        this.attestation = { kind: 1, measurement, report: quote, reportHash: createHash('sha256').update(quote).digest() };
      } else {
        const kind = cfg.tee.kind ?? 1;
        const measurement = createHash('sha384').update(`orrery-dev-image:${this.node.publicKey.toBase58()}`).digest();
        const report = Buffer.from(JSON.stringify({ dev: true, note: 'software stand-in for a hardware quote; routers must not treat it as verified', kind, measurement: measurement.toString('hex'), enclaveKey: this.enclave.publicKey.toString('hex'), node: this.node.publicKey.toBase58() }));
        this.attestation = { kind, measurement, report, reportHash: createHash('sha256').update(report).digest() };
      }
      this.built = this.statedSource(cfg.tee, this.attestation.measurement);
    } else {
      this.enclave = null;
      this.attestation = null;
      this.built = null;
    }
    this.manifest = {
      v: 1,
      name: cfg.name,
      authority: this.authority.toBase58(),
      nodeKey: this.node.publicKey.toBase58(),
      region: cfg.region,
      models: cfg.models.map(({ upstreamModel: _u, readFirstBy: _r, drawnWith: _d, workflow: _w, ...o }) => o),
      sealedModels: this.behind?.offers,
      tee: this.enclave ? { kind: this.attestation!.kind, enclaveKey: this.enclave.publicKey.toString('hex') } : undefined,
      holder: cfg.holder ? { tiers: checkTiers(cfg.holder.tiers) } : undefined,
      burn: cfg.burn ? { share: cfg.burn.share } : undefined,
      resume: cfg.resume ? true : undefined,
      inside: cfg.paymentInside ? true : undefined,
      holdersFirstUntil: cfg.holdersFirstUntil,
      holderHours: cfg.holderHours,
    };
    this.holders = cfg.holder ? new HolderBook(this.conn) : null;
    // A holder-first model with no holder tiers would be open to nobody: refused at start, with what to set.
    for (const m of cfg.models) {
      if (m.holdersOnly !== undefined && m.holdersOnly !== true) throw new Error(`"holdersOnly" for ${m.id} is true or left out`);
      if (m.holdersOnly && !cfg.holder) throw new Error(`${m.id} is set "holdersOnly", which opens it to wallets that get your holder price: set "holder" tiers too`);
      if (m.holderMaxOutput !== undefined && (!Number.isSafeInteger(m.holderMaxOutput) || m.holderMaxOutput <= m.maxOutput)) throw new Error(`"holderMaxOutput" for ${m.id} is a whole number of tokens above its "maxOutput" (${m.maxOutput}), or left out`);
      if (m.holderMaxOutput !== undefined && !cfg.holder) throw new Error(`${m.id} is set "holderMaxOutput", which gives longer answers to wallets that get your holder price: set "holder" tiers too`);
      if (m.holderContext !== undefined && (!Number.isSafeInteger(m.holderContext) || m.holderContext <= m.context)) throw new Error(`"holderContext" for ${m.id} is a whole number of tokens above its "context" (${m.context}), or left out`);
      if (m.holderContext !== undefined && !cfg.holder) throw new Error(`${m.id} is set "holderContext", which takes longer prompts from wallets that get your holder price: set "holder" tiers too`);
      checkModelFirstUntil(m, !!cfg.holder);
      const readsWrong = readFirstProblem(m);
      if (readsWrong) throw new Error(readsWrong);
      const weightsWrong = weightsProblem(m.weights);
      if (weightsWrong) throw new Error(`"weights" for ${m.id}: ${weightsWrong}`);
      if (m.kind !== undefined && !(MODEL_KINDS as readonly string[]).includes(m.kind)) throw new Error(`"kind" for ${m.id} is ${MODEL_KINDS.map((k) => `"${k}"`).join(' or ')}, or left out for a chat model`);
    }
    const drawnWrong = picturesProblem(cfg);
    if (drawnWrong) throw new Error(drawnWrong);
    this.painter = cfg.pictures ? new Painter(cfg.pictures, cfg.models, (path) => expand(path)) : null;
    checkHoldersFirstUntil(cfg.holdersFirstUntil, !!cfg.holder);
    checkHolderHours(cfg.holderHours, !!cfg.holder);
    checkKeepPlaceSecs(cfg.keepPlaceSecs, cfg.slots, !!cfg.holder);
    const slots = checkSlots(cfg.slots);
    this.slots = slots ? new Slots(slots, 30_000, checkHolderSlots(cfg.holderSlots, slots, !!cfg.holder)) : null;
    if (!slots) checkHolderSlots(cfg.holderSlots, slots, !!cfg.holder);
    const walletCap = checkWalletCap(cfg.perWalletPerMinute, cfg.holderPerWalletPerMinute, !!cfg.holder);
    this.walletCap = walletCap ? new WalletCap(walletCap.perMinute, walletCap.holders) : null;
    // On the price list too, so routers know it before they ask.
    if (walletCap) this.manifest.perWallet = { perMinute: walletCap.perMinute, ...(walletCap.holders > walletCap.perMinute ? { holders: walletCap.holders } : {}) };
    this.manifestBytes = canonical(this.manifest);
    this.load();
  }

  /** What provider.json says the image was built from, checked here first: routers refuse a record that does not hold,
   * so a node that passed one on would sell nothing sealed and not know why. */
  private statedSource(tee: NonNullable<ProviderConfig['tee']>, image: Buffer): ProviderNode['built'] {
    if (tee.source === undefined && tee.build === undefined) return null;
    const build = tee.build === undefined ? undefined : JSON.parse(readFileSync(expand(tee.build), 'utf8')) as unknown;
    const roots = tee.mode === 'dev' ? tee.buildRoots : undefined;
    const { source, problem } = checkSource({ source: tee.source, build }, image, roots);
    if (!source) throw new Error(`"source" and "build" under tee: ${problem}; routers refuse it`);
    return { source, served: { source: source.repo, build, ...(roots ? { buildRoots: roots } : {}) } };
  }

  get manifestHash(): Buffer {
    return manifestHash(this.manifestBytes);
  }

  private ledgerPath() {
    return `${this.dir}/ledger.json`;
  }

  private load() {
    if (!existsSync(this.ledgerPath())) return;
    const raw = JSON.parse(readFileSync(this.ledgerPath(), 'utf8')) as Record<string, { owed: string; best?: string; usageHash: string; redeemed: string; since?: number; channel: string; unpaid: (Omit<UsageRecord, 'cost'> & { cost: string; owedAfter: string })[] }>;
    let begun = false;
    for (const [k, v] of Object.entries(raw)) {
      this.raw.set(k, Buffer.from(v.channel, 'base64'));
      this.ledger.set(k, {
        channel: decodeChannel(Buffer.from(v.channel, 'base64')),
        checkedAt: 0,
        owed: BigInt(v.owed),
        best: v.best ? decodeVoucher(v.best) : undefined,
        usageHash: Buffer.from(v.usageHash, 'hex'),
        redeemed: BigInt(v.redeemed),
        unpaid: v.unpaid.map((r) => ({ ...r, cost: BigInt(r.cost), owedAfter: BigInt(r.owedAfter) })),
        since: v.since,
      });
      // A ledger from before the node kept this: what waits there starts its wait now.
      const e = this.ledger.get(k)!;
      if (!e.since && e.best && e.best.cumulative > e.redeemed) {
        e.since = Date.now();
        begun = true;
      }
      if (this.goesOnFrom(e)) begun = true;
    }
    if (begun) this.save();
  }

  /** A router signs only for answers it has had, so what it signed for is the least it owed. A node whose own books say less
   * (its folder was lost, or put back from an older copy) goes on counting from there. Otherwise it would answer for
   * nothing until it had given that much again. */
  private goesOnFrom(e: Entry): boolean {
    if (!e.best || e.best.cumulative <= e.owed) return false;
    e.owed = e.best.cumulative;
    e.unpaid = [];
    return true;
  }

  private raw = new Map<string, Buffer>();

  private save() {
    const out: Record<string, unknown> = {};
    for (const [k, e] of this.ledger) {
      out[k] = {
        owed: e.owed.toString(), best: e.best ? encodeVoucher(e.best) : undefined, usageHash: e.usageHash.toString('hex'), redeemed: e.redeemed.toString(), since: e.since,
        channel: (this.raw.get(k) ?? Buffer.alloc(0)).toString('base64'),
        unpaid: e.unpaid.map((r) => ({ ...r, cost: r.cost.toString(), owedAfter: r.owedAfter.toString() })),
      };
    }
    writePrivate(this.ledgerPath(), JSON.stringify(out));
  }

  private async entry(address: string, force = false): Promise<Entry> {
    const have = this.ledger.get(address);
    if (have && !force && Date.now() - have.checkedAt < 30_000) return have;
    const info = await this.conn.getAccountInfo(new PublicKey(address));
    if (!info) throw Object.assign(new Error('channel not found on chain'), { code: 'unknown_channel', status: 404 });
    if (!info.owner.equals(programId())) throw Object.assign(new Error('not a channel'), { code: 'unknown_channel', status: 400 });
    const ch = decodeChannel(info.data);
    if (!ch.provider.equals(this.pda)) throw Object.assign(new Error('channel is for another provider'), { code: 'wrong_provider', status: 400 });
    if (!ch.mint.equals(this.mint)) throw Object.assign(new Error('channel is in another mint'), { code: 'wrong_mint', status: 400 });
    this.raw.set(address, Buffer.from(info.data));
    // Two questions can come at once on a channel seen for the first time. Both read it on chain, and the second to come
    // back goes on with the books the first one opened: with its own it would drop what the first was answered for.
    const e = this.ledger.get(address) ?? have ?? { channel: ch, checkedAt: 0, owed: 0n, usageHash: ZERO_HASH, unpaid: [], redeemed: ch.redeemed };
    e.channel = ch;
    e.checkedAt = Date.now();
    // The chain says what was taken. Only for a moment after a payout may the RPC that is asked not have it yet.
    if (ch.redeemed > e.redeemed || Date.now() - (e.paidAt ?? 0) > RPC_BEHIND_MS) e.redeemed = ch.redeemed;
    if (e.best && e.best.cumulative > e.redeemed) e.since ??= Date.now();
    this.ledger.set(address, e);
    return e;
  }

  /** Whether what waits on this channel has waited redeem.maxWaitDays and is worth the fee. */
  private waitedOut(pending: bigint, e: Entry): boolean {
    return waitedOut(pending, e.since, this.cfg.redeem?.maxWaitDays ?? REDEEM_MAX_WAIT_DAYS);
  }

  private accept(address: string, e: Entry, v: Voucher): void {
    if (!verifyVoucher(e.channel.sessionKey, new PublicKey(address), v)) throw Object.assign(new Error('voucher signature does not match the channel session key'), { code: 'bad_voucher', status: 401 });
    if (!e.best || v.cumulative > e.best.cumulative) {
      if (!e.best || e.best.cumulative <= e.redeemed) e.since = Date.now();
      e.best = v;
      e.unpaid = e.unpaid.filter((r) => r.owedAfter > v.cumulative);
      if (this.goesOnFrom(e)) this.log(`a router showed what it has signed to this node so far, $${usd(v.cumulative)}, which is more than its books here say: counting goes on from there`);
      if (v.cumulative >= e.owed) this.unsignedYet.delete(address);
      this.payFirstSoon();
    }
  }

  /** What this node has earned: signed to it by routers, redeemed on chain, waiting to be redeemed. */
  /** Since the node started, for each model it keeps for $OREY holders: requests answered for holders, and turned away. */
  private holderFirst = new Map<string, { answered: number; refused: number }>();
  /** Since the node started, while it is open to $OREY holders first: requests answered for holders, and turned away. */
  private firstWindow = { answered: 0, refused: 0 };
  /** Since the node started, in its holder hours: requests answered for holders, and turned away. */
  private hoursCount = { answered: 0, refused: 0 };
  /** Since the node started, with tee.sealedOnly: answers sealed to the enclave key, and requests refused by how they came. */
  private sealedOnlyCount: SealedOnlyCount = { sealed: 0, plain: 0, wire: 0 };
  /** Since the node started, with paymentInsideOnly: answers paid inside the seal, and requests refused for naming their channel in headers. */
  private paymentInsideOnlyCount: PaymentInsideOnlyCount = { inside: 0, headers: 0 };
  /** Since the node started, in an enclave: requests sealed to an enclave key it does not hold, refused with 409. */
  private enclaveKeyMisses: EnclaveKeyMisses = { count: 0, last: null };
  /** Since the node started, in an enclave: its answers by how the request came. */
  private enclaveAnswers: EnclaveAnswers = { enclave: 0, wire: 0, plain: 0 };
  /** Since the node started, in an enclave: its answers sealed to the enclave key, by model. */
  private privateByModel = new Map<string, number>();
  private holderFirstCount(model: string, what: 'answered' | 'refused'): void {
    const c = this.holderFirst.get(model) ?? { answered: 0, refused: 0 };
    c[what] += 1;
    this.holderFirst.set(model, c);
  }

  status() {
    let signed = 0n, redeemed = 0n;
    const channels = [...this.ledger.entries()].map(([channel, e]) => {
      const s = e.best?.cumulative ?? 0n;
      signed += s;
      redeemed += e.redeemed;
      return { channel, deposit: usd(e.channel.deposit), signed: usd(s), redeemed: usd(e.redeemed), waiting: usd(s > e.redeemed ? s - e.redeemed : 0n), unsigned: e.unpaid.length };
    });
    return {
      provider: this.pda.toBase58(), name: this.manifest.name, answers: this.answers,
      // The price list this process serves: what routers read, whatever provider.json says by now.
      manifestHash: this.manifestHash.toString('hex'),
      ...(this.next ? { nextHash: this.next.hash } : {}),
      signed: usd(signed), redeemed: usd(redeemed), waiting: usd(signed > redeemed ? signed - redeemed : 0n),
      channels, recent: this.served.slice().reverse().map((r) => ({ ...r, cost: usd(r.cost) })),
      // From a question reaching this node to the first word it sent back, by model, since the start.
      begins: beginsOf(this.served.slice().reverse()),
      ...(this.noTools.list().length ? { noTools: this.noTools.list() } : {}),
      // Models whose last questions the model server all turned away: nobody is paid for those now.
      ...(this.notRunning.list().length ? { turnsAway: this.notRunning.list() } : {}),
      // What the model server turned away in the last day, by kind: kept in refused.jsonl, so a restart keeps it.
      refused: refusedCounts(readRefused(`${this.dir}/refused.jsonl`), 86_400_000),
      // With tee.sealedOnly, since the node started: answers sealed to the enclave key, and what it refused, by how it came.
      ...(this.cfg.tee?.sealedOnly && this.enclave ? { sealedOnly: { ...this.sealedOnlyCount } } : {}),
      // With paymentInsideOnly, since the node started: answers paid inside the seal, and requests refused for naming their channel in headers.
      ...(this.cfg.paymentInsideOnly ? { paymentInsideOnly: { ...this.paymentInsideOnlyCount } } : {}),
      // In an enclave and not sealed only, since the node started: its answers by how the request came.
      ...(!this.cfg.tee?.sealedOnly && this.enclave ? { enclaveAnswers: { ...this.enclaveAnswers } } : {}),
      // In an enclave, since the node started: what its answers sealed to the enclave key were for, by model.
      ...(this.enclave ? { privateByModel: privateByModelRows(this.privateByModel) } : {}),
      // In an enclave: the names that reach it sealed and held to the weight files its price list states, as routers name them.
      ...(this.enclave ? { privateFiles: privateFilesNames(this.cfg.models) } : {}),
      // In an enclave, since the node started: requests sealed to an enclave key it does not hold, refused with 409.
      ...(this.enclave ? { enclaveKeyMisses: { ...this.enclaveKeyMisses } } : {}),
      // In an enclave: what the node last read of its claim on chain (claimTick, at start and hourly).
      ...(this.enclave && this.cfg.tee ? { claim: this.claimState } : {}),
      ...(this.enclave && this.cfg.tee ? { heldKey: this.enclave.publicKey.toString('hex') } : {}),
      // In an enclave: where the prompts it opens go, from upstream.baseUrl (the same reading as provider check).
      ...(this.enclave && this.cfg.tee ? { sealedPath: sealedPathOf(this.cfg) } : {}),
      // In an enclave: which kind of folder enclave.key sits in, from the mount table (the same reading as provider check).
      ...(this.enclave && this.cfg.tee ? { keyRest: keyRestOf(this.dir, readMounts(this.mountTable)) } : {}),
      // The last payout to the wallet and the last day's, from payouts.jsonl: null until the first one.
      payouts: withChecked(payoutSummary(readPayouts(`${this.dir}/payouts.jsonl`)), this.payoutsOnChain),
      // The node this one is reached through, and the nodes it carries.
      ...(this.through ? { through: this.through.state() } : {}),
      ...(this.carry ? { carry: this.carry.status() } : {}),
      // How often something outside this computer checked this node in the last hour.
      reach: this.reach.read(),
      // The last time this computer was asleep since the node started; null when it has not been.
      slept: this.lastSlept,
      // In an enclave: how often routers outside this computer read its hardware report in the last hour.
      ...(this.enclave ? { enclaveReads: this.enclaveReads.read() } : {}),
      // What the next payout round sends and what keeps waiting under redeem.minUnits.
      nextPayout: nextPayout([...this.ledger.values()].map((e) => {
        const paid = e.best ? (e.best.cumulative < e.channel.deposit ? e.best.cumulative : e.channel.deposit) : 0n;
        const pending = paid > e.redeemed ? paid - e.redeemed : 0n;
        return { pending, closing: e.channel.closingAt !== 0n, overdue: this.waitedOut(pending, e) };
      }), BigInt(this.cfg.redeem?.minUnits ?? REDEEM_MIN_UNITS), this.cfg.redeem?.everySecs ?? 60, this.paidOutChecked && !this.paidOut, this.cfg.redeem?.maxWaitDays ?? REDEEM_MAX_WAIT_DAYS),
      // The first answer a router paid this node for: null until one, and for a node older than the record.
      firstAnswer: readFirstAnswer(`${this.dir}/first.json`),
      // Set while no router has paid it for any: its operator can have it asked now.
      ...(this.askFirst() ? { unpaid: true } : {}),
      // What the wallet held right after the last payout the node read back from the chain; null until one.
      wallet: readHeld(`${this.dir}/held.json`),
      // Where payout notices go (the webhook's host only: its path is a secret) and what the last one got back.
      notify: this.notifyTo ? { host: new URL(this.notifyTo).host, last: readNotice(`${this.dir}/notice.json`) } : null,
      // Where this node says it is on its own network (--lan-announce), and how many beacons went out. Null: it does not.
      lan: this.announcing ? { ...this.announcing, ...(this.announcing.leaning ? { leaning: this.announcing.leaning.map((r) => ({ ...r })) } : {}) } : null,
      // What this node gives $OREY holders, from its settings: holder prices, slots, the models kept for them, and until
      // when every model is theirs alone while the node opens to holders first.
      forHolders: this.cfg.holder ? { tiers: this.cfg.holder.tiers, slots: this.slots?.state.size ?? null, holderSlots: this.slots?.state.holderSlots || null, models: this.cfg.models.filter((m) => m.holdersOnly || modelFirstNow(m)).map((m) => m.id), ...(this.cfg.models.some((m) => m.holderContext) ? { room: this.cfg.models.filter((m) => m.holderContext).map((m) => ({ model: m.id, upTo: m.holderContext!, others: m.context })) } : {}), ...(this.cfg.models.some((m) => m.holderMaxOutput) ? { longer: this.cfg.models.filter((m) => m.holderMaxOutput).map((m) => ({ model: m.id, upTo: m.holderMaxOutput!, others: m.maxOutput })) } : {}), ...(holdersFirstNow(this.cfg) ? { firstUntil: this.cfg.holdersFirstUntil } : {}), ...(this.cfg.holderHours ? { hours: this.cfg.holderHours } : {}), ...(this.walletCap && this.walletCap.holders > this.walletCap.perMinute ? { perMinute: { holders: this.walletCap.holders, others: this.walletCap.perMinute } } : {}) } : null,
      // Until when this node opens to $OREY holders first, and what it answered and turned away in that window.
      ...(this.cfg.holder && this.cfg.holdersFirstUntil ? { holdersFirst: { until: this.cfg.holdersFirstUntil, ...this.firstWindow } } : {}),
      // The hours of every day this node keeps every model for $OREY holders, and what it answered and turned away in them.
      ...(this.cfg.holder && this.cfg.holderHours ? { holderHours: { from: this.cfg.holderHours.from, to: this.cfg.holderHours.to, ...this.hoursCount } } : {}),
      // What this node has read on chain for holder prices since it started: the supply, and paying wallets' balances.
      ...(this.holders ? { holderReads: { ...this.holders.reads, kept: this.holders.walletsKept } } : {}),
      // The models this node keeps for $OREY holders, with what they answered and turned away since the node started.
      ...(this.cfg.models.some((m) => m.holdersOnly) ? { holdersOnly: this.cfg.models.filter((m) => m.holdersOnly).map((m) => ({ model: m.id, ...(this.holderFirst.get(m.id) ?? { answered: 0, refused: 0 }) })) } : {}),
      // How many other nodes this node names at /orrery/known (--knows, --knows-file), and the file if one is given.
      knows: { count: knownList(this.knows(), this.pda.toBase58()).length, file: this.cfg.knowsFile ?? null },
      // What this node's price list states of each model's weights and which asks that lets in, as provider check says it.
      weights: weightsStatedLine(this.cfg.models),
      // How many answers stream at once and who is waiting; holders go first when every slot is taken. Null: no limit.
      slots: this.slots ? { ...this.slots.state, ...(this.cfg.keepPlaceSecs && this.cfg.holder ? { bookSecs: this.cfg.keepPlaceSecs, bookCap: bookingCap(this.slots.holderSlots) } : {}), ...(this.slots.holdersKept ? { holdersKept: this.slots.holdersKept } : {}), ...(this.slots.placesResumed ? { placesResumed: this.slots.placesResumed } : {}), ...(this.slots.turnedAwayKeptFree ? { turnedAwayKeptFree: this.slots.turnedAwayKeptFree } : {}) } : null,
      // How many requests the node takes from one wallet a minute, and from a holder, and what that did since start.
      walletCap: this.walletCap ? this.walletCap.state : null,
      // The last payout round that failed and why, until one goes through: without it the money only looks stuck.
      payoutFailed: this.payoutFailed,
      // Which release is running, for provider check to set beside the newest on npm.
      version: NODE_VERSION,
    };
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://x');
    try {
      // For a node this one carries: passed down its own connection, unread.
      const onward = this.carry ? throughPath(req.url ?? '/') : null;
      if (onward) return await this.carry!.pass(req, res, onward.node, onward.path);
      // Came through the node that carries this one: only what routers ask, whatever the carrier lets by.
      if (req.socket instanceof DoorSocket && !doorPasses(req.method ?? 'GET', url.pathname)) return fail(res, 404, 'not_found', 'no such route');
      // A computer with no address asks this before it dials in (orrery join); a node that carries nobody has no such page.
      if (req.method === 'GET' && url.pathname === DOOR_PATH && this.carry) {
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        return void res.end(JSON.stringify(this.carry.room()));
      }
      if (req.method === 'GET' && url.pathname === '/v1/manifest') {
        res.writeHead(200, { 'content-type': 'application/json', 'x-orrery-manifest-sha256': this.manifestHash.toString('hex') });
        return void res.end(this.manifestBytes);
      }
      if (req.method === 'GET' && url.pathname === NEXT_LIST_PATH) {
        if (!this.next) return fail(res, 404, 'no_next', 'this node has no new price list waiting: /v1/manifest is the one it sells by');
        this.nextAsked?.();
        res.writeHead(200, { 'content-type': 'application/json', 'x-orrery-manifest-sha256': this.next.hash, 'cache-control': 'no-store' });
        return void res.end(this.next.bytes);
      }
      if (req.method === 'GET' && url.pathname === '/v1/attestation') {
        if (!this.attestation || !this.enclave) return fail(res, 404, 'no_tee', 'this node does not run in an enclave');
        if (!isLocal(req) && !req.headers['x-orrery-own-check']) {
          if (this.enclaveReads.note()) this.log(firstEnclaveReadNote(this.enclaveReads.read().upMs));
          const back = this.readGap.seen();
          if (back) this.log(back);
        }
        return json(res, 200, { kind: this.attestation.kind, measurement: this.attestation.measurement.toString('hex'), enclaveKey: this.enclave.publicKey.toString('hex'), report: this.attestation.report.toString('base64'), reportHash: this.attestation.reportHash.toString('hex'), ...(this.built?.served ?? {}), ...(this.vcek ? { vcek: this.vcek.toString('base64') } : {}) });
      }
      // The papers of the enclave behind this node, for a router to check before it seals a question to it. They are the
      // enclave's own; this node only passes them on, and cannot change a byte of them without failing the check.
      if (req.method === 'GET' && url.pathname === '/v1/enclave') {
        if (!this.behind) return fail(res, 404, 'no_enclave', 'this node sells nothing from an enclave behind it');
        const papers = await this.behind.evidence(url.searchParams.get('fresh') === '1' && Date.now() - this.freshPapersAt > 5_000 && !!(this.freshPapersAt = Date.now())).catch((e: Error) => { this.log(`could not read the papers of ${this.behind!.source.name}: ${e.message}`); return null; });
        return papers ? json(res, 200, papers, { 'cache-control': 'no-store' }) : fail(res, 503, 'enclave_away', `${this.behind.source.name} could not be read just now`);
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/orrery/status')) {
        if (!isLocal(req)) return fail(res, 404, 'not_found', 'no such route');
        if (!hasConsoleKey(req, url, this.consoleKey())) {
          if (url.pathname !== '/') return fail(res, 404, 'not_found', 'no such route');
          res.writeHead(403, { 'content-type': 'text/html; charset=utf-8' });
          return void res.end(consoleKeyPage());
        }
        if (url.pathname === '/') {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
          return void res.end(providerConsolePage());
        }
        return json(res, 200, this.status());
      }
      // The console's "check against the chain": the payouts it lists, each beside what the chain's record of its
      // transaction says reached the wallet. Asked for by the operator, not polled; one found as kept is not asked again.
      if (req.method === 'GET' && url.pathname === '/orrery/payouts/check') {
        if (!isLocal(req) || !hasConsoleKey(req, url, this.consoleKey())) return fail(res, 404, 'not_found', 'no such route');
        const kept = readPayouts(`${this.dir}/payouts.jsonl`).sort((a, b) => b.at - a.at);
        const rows = await checkPayouts(this.conn, kept.slice(0, 12), this.authority.toBase58(), this.mint.toBase58(), this.payoutsOnChain);
        return json(res, 200, { rows: rows.map(({ p, chain }) => ({ tx: p.tx, state: chain?.state ?? 'unchecked', units: chain?.state === 'landed' ? chain.units.toString() : null })), line: rows.length ? payoutCheckLines(this.cfg.name, rows, kept.length).at(-1) : null });
      }
      if (req.method === 'GET' && url.pathname === '/orrery/earnings') {
        if (!isLocal(req) || !hasConsoleKey(req, url, this.consoleKey())) return fail(res, 404, 'not_found', 'no such route');
        const since = url.searchParams.get('since') ?? '24h';
        const served = readTrips(`${this.dir}/served.jsonl`);
        const { rows, total } = summarize(served, 'model', windowMs(since));
        const out = (r: { key: string; answers: number; inputTokens: number; outputTokens: number; units: bigint }) => ({ key: r.key, answers: r.answers, inputTokens: r.inputTokens, outputTokens: r.outputTokens, usd: usd(r.units) });
        // What has already landed: the listing's own count of payouts to this node's wallet and the total they settled.
        // The console asks every two seconds; the chain is read at most once a minute.
        if (!this.listingRead || Date.now() - this.listingRead.at > 60_000) {
          const listing = await this.conn.getAccountInfo(this.pda).catch(() => undefined);
          // The fee money with it: every payout is a transaction the node key pays for, so payouts stop when it runs out.
          const lamports = await this.conn.getBalance(this.node.publicKey).catch(() => null);
          const openingRent = lamports === null ? null : await this.payoutAccountRent();
          const fees = lamports === null ? null : { line: feesLine({ lamports, openingRent, nodeKey: this.node.publicKey.toBase58() }), low: lamports < FEE_FLOOR_LAMPORTS + (openingRent ?? 0) };
          if (listing !== undefined) this.listingRead = { at: Date.now(), onChain: listing ? ((p) => ({ payouts: Number(p.redeems), settled: usd(p.settled) }))(decodeProvider(listing.data)) : null, fees };
        }
        // The answers at the holder price, and what they came to below the list prices.
        const held = heldSaved(served, windowMs(since));
        // And the same rows by the kind of work each model does in this node's listing: chat, embeddings, rerank.
        // The answers routers on this node's own network asked at its address there, and what they were billed.
        const lanPart = lanSpend(served, windowMs(since));
        // On a node in an enclave: what share of that billing came sealed to its enclave key, as earnings --by sealed says it.
        const sealedLine = this.cfg.tee && this.enclave ? sealedEarnedLine({ name: this.cfg.name, since, trips: served, sinceMs: windowMs(since), recordedFrom: sealingSince(this.dir) }) : null;
        return json(res, 200, { since, ...(sealedLine ? { sealed: { line: sealedLine } } : {}), rows: rows.map(out), kinds: rowsByKind(rows, this.cfg.models).map(out), total: out(total), network: { answers: lanPart.answers, usd: usd(lanPart.units), ...(lanHeld(served, windowMs(since)) ? { held: lanHeld(served, windowMs(since)) } : {}), ...(lanHeldSaved(served, windowMs(since)) > 0n ? { saved: usd(lanHeldSaved(served, windowMs(since))) } : {}) }, paidInside: paidInside(served, windowMs(since)), paced: pacedAnswers(served, windowMs(since)), holders: { answers: held.answers, usd: usd(held.units), off: held.offs, line: heldGivenLine(held, total.answers) }, ...(heldOnly(served, windowMs(since)) ? { holdersOnly: { answers: heldOnly(served, windowMs(since)), line: heldOnlyNodeLine(heldOnly(served, windowMs(since))) } } : {}), ...(firstWindowAnswers(served, windowMs(since)) ? { firstWindow: { answers: firstWindowAnswers(served, windowMs(since)), line: firstWindowNodeLine(firstWindowAnswers(served, windowMs(since))) } } : {}), ...(wentAhead(served, windowMs(since)).answers ? { ahead: { ...wentAhead(served, windowMs(since)), line: wentAheadNodeLine(wentAhead(served, windowMs(since))) } } : {}), ...(keptSlotAnswers(served, windowMs(since)) ? { keptSlot: { answers: keptSlotAnswers(served, windowMs(since)), line: keptSlotNodeLine(keptSlotAnswers(served, windowMs(since))) } } : {}), ...(placeResumedAnswers(served, windowMs(since)) ? { placeResumed: { answers: placeResumedAnswers(served, windowMs(since)), line: placeResumedNodeLine(placeResumedAnswers(served, windowMs(since))) } } : {}), ...(holderAskedSpend(served, windowMs(since)).answers ? { holderAsked: { answers: holderAskedSpend(served, windowMs(since)).answers, line: holderAskedNodeLine(holderAskedSpend(served, windowMs(since)).answers) } } : {}), ...(tiebreakAnswers(served, windowMs(since)) ? { tiebreak: { answers: tiebreakAnswers(served, windowMs(since)), line: tiebreakNodeLine(tiebreakAnswers(served, windowMs(since))) } } : {}), ...(roomierAnswers(served, windowMs(since)) ? { roomier: { answers: roomierAnswers(served, windowMs(since)), line: roomierNodeLine(roomierAnswers(served, windowMs(since))) } } : {}), ...(longerAnswers(served, windowMs(since)) ? { longer: { answers: longerAnswers(served, windowMs(since)), line: longerNodeLine(longerAnswers(served, windowMs(since))) } } : {}), onChain: this.listingRead?.onChain ?? null, fees: this.listingRead?.fees ?? null });
      }
      // The books day by day (UTC), from the node's own files: what each day billed and paid out. No chain call.
      if (req.method === 'GET' && url.pathname === '/orrery/books') {
        if (!isLocal(req) || !hasConsoleKey(req, url, this.consoleKey())) return fail(res, 404, 'not_found', 'no such route');
        const since = url.searchParams.get('since') ?? '7d';
        const b = booksByDay(readTrips(`${this.dir}/served.jsonl`), readPayouts(`${this.dir}/payouts.jsonl`), windowMs(since), Date.now(), readDays(`${this.dir}/days.jsonl`));
        // The console's "Download CSV": the same rows as provider earnings --by day --csv, saved as a file.
        if (url.searchParams.get('format') === 'csv') {
          res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="orrery-books.csv"', 'cache-control': 'no-store' });
          return void res.end(`${booksByDayCsv(b)}\n`);
        }
        const out = (r: DayBooks) => ({ day: r.day, answers: r.answers, billed: usd(r.billed), payouts: r.payouts, paid: usd(r.paid) });
        // This UTC month so far, whatever the window: the line under the console's books.
        const month = monthSoFar(readTrips(`${this.dir}/served.jsonl`), readPayouts(`${this.dir}/payouts.jsonl`), Date.now(), readDays(`${this.dir}/days.jsonl`));
        return json(res, 200, { since, rows: b.rows.map(out), total: out(b.total), month: { ...out(month), line: monthSentence(month) } });
      }
      if (req.method === 'GET' && url.pathname === '/health') {
        // Something outside this computer asked: the operator's own provider check says it is theirs.
        if (!isLocal(req) && !req.headers['x-orrery-own-check']) {
          if (this.reach.note()) this.log(firstReachNote(this.reach.read().upMs), null);
          this.sayOutside(this.outside.seen());
        }
        const upstream = await this.upstreamUp(), noTools = this.noTools.list();
        return json(res, 200, { ok: true, upstream: upstream.up ? 'up' : 'down', upstreamMs: upstream.ms, ...(this.behind ? { enclave: (await this.behind.up()) ? 'up' : 'down' } : {}), provider: this.pda.toBase58(), models: this.manifest.models.length + (this.manifest.sealedModels?.length ?? 0), channels: this.ledger.size, ...(this.slots ? { slots: this.slots.size, ...(this.slots.holderSlots ? { holderSlots: this.slots.holderSlots } : {}) } : this.salts ? { atOnce: SIDE_BY_SIDE } : {}), ...(noTools.length ? { noTools } : {}) });
      }
      // The other nodes this node names (--knows): public, like the price list; a router checks each on chain.
      if (req.method === 'GET' && url.pathname === '/orrery/known') return json(res, 200, { known: knownList(this.knows(), this.pda.toBase58()) });
      if (req.method === 'GET' && url.pathname === '/v1/seen') {
        // What this node learned about where the request came from. A router that reaches nodes through a proxy asks,
        // and so checks the proxy from this end instead of trusting its own setting.
        return json(res, 200, seenFrom(req), { 'cache-control': 'no-store' });
      }
      if (req.method === 'GET' && url.pathname === '/v1/wire') {
        // The key routers encrypt requests to, signed with the node key that this listing carries on chain.
        // `inside`: this node reads the channel and the voucher from inside the sealed body, so a router need not send
        // them where the node's hosting platform can read them. Signed with the node key (insideSig), so the platform
        // cannot claim it, and a router that has seen it once keeps to it when the platform takes it away.
        // `mlkem`: a second key to seal to beside the first, so a box kept today does not open when X25519 is broken.
        const sign = signerOf(this.node);
        return json(res, 200, { key: this.wire.publicKey.toString('hex'), sig: Buffer.from(sign(wireMessage(this.wire.publicKey))).toString('hex'), node: this.node.publicKey.toBase58(), inside: true, insideSig: Buffer.from(sign(insideMessage(this.wire.publicKey))).toString('hex'), mlkem: this.wire.mlkem!.ek.toString('base64'), mlkemSig: Buffer.from(sign(mlkemMessage(this.wire.publicKey, this.wire.mlkem!.ek))).toString('hex') });
      }
      if (req.method === 'GET' && url.pathname === '/orrery/burns') {
        // What this node pledged and every buy-and-burn it has made, with the transactions a router can check on chain.
        const book = loadBook(this.burnPath());
        return json(res, 200, { provider: this.pda.toBase58(), share: this.cfg.burn?.share ?? 0, spent: book.spent, burned: book.burned, receipts: book.receipts });
      }
      if (req.method === 'GET' && url.pathname === '/orrery/channel') {
        // Where a channel stands on this node: the latest total its router signed (the voucher itself, so a router that
        // lost its own state can check the signature and carry on from there) and what this node is owed.
        const address = url.searchParams.get('address') ?? '';
        try {
          new PublicKey(address);
        } catch {
          return fail(res, 400, 'bad_request', 'address is not a Solana address');
        }
        const e = await this.entry(address);
        return json(res, 200, { channel: address, voucher: e.best ? encodeVoucher(e.best) : null, paid: e.best?.cumulative ?? 0n, owed: e.owed });
      }
      if (req.method === 'POST' && url.pathname === '/orrery/channel') {
        // The same question, sealed, from a router that knows this node reads payment inside the seal. The answer goes
        // back sealed as well: whatever sits in front of this process sees neither the channel nor its voucher.
        let opened: { plaintext: Buffer; key: Buffer };
        try {
          opened = openRequest(this.wire, JSON.parse((await readBody(req)).toString('utf8')) as SealedBox);
        } catch {
          return fail(res, 409, 'wire_key', 'this question was encrypted to another key; read /v1/wire again');
        }
        const address = String((JSON.parse(opened.plaintext.toString('utf8')) as { address?: unknown }).address ?? '');
        try {
          new PublicKey(address);
        } catch {
          return fail(res, 400, 'bad_request', 'address is not a Solana address');
        }
        const e = await this.entry(address);
        const answer = JSON.stringify({ channel: address, voucher: e.best ? encodeVoucher(e.best) : null, paid: e.best?.cumulative ?? 0n, owed: e.owed }, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
        return json(res, 200, { box: encrypt(opened.key, padFrame(answer)).toString('base64') });
      }
      if (req.method === 'POST' && url.pathname === '/orrery/voucher') {
        let b = JSON.parse((await readBody(req)).toString('utf8')) as { channel: string; voucher: string; wire?: number };
        // A router that knows this node reads payment inside the seal hands the voucher over sealed as well, and the
        // answer goes back sealed: the running total in it would let the front chain one channel's answers together.
        let replyKey: Buffer | null = null;
        if (b.wire) {
          try {
            const opened = openRequest(this.wire, b as unknown as SealedBox);
            b = JSON.parse(opened.plaintext.toString('utf8'));
            replyKey = opened.key;
          } catch {
            return fail(res, 409, 'wire_key', 'this voucher was encrypted to another key; read /v1/wire again');
          }
        }
        const e = await this.entry(b.channel);
        this.accept(b.channel, e, decodeVoucher(b.voucher));
        this.save();
        const standing = { paid: e.best?.cumulative ?? 0n, owed: e.owed };
        if (!replyKey) return json(res, 200, standing);
        return json(res, 200, { box: encrypt(replyKey, padFrame(JSON.stringify(standing, (_, v) => (typeof v === 'bigint' ? v.toString() : v)))).toString('base64') });
      }
      // Told to stop: nothing new is taken. What is still paid for the last answers (a voucher, above) is.
      if (this.stopping && req.method === 'POST' && (isDoorWork(url.pathname) || url.pathname === '/orrery/book')) return fail(res, 503, 'stopping', STOPPING);
      if (req.method === 'POST' && url.pathname === '/orrery/book') return await this.book(req, res);
      if (req.method === 'POST' && isDoorWork(url.pathname)) return await this.answer(req, res, url.pathname);
      return fail(res, 404, 'not_found', 'no such route');
    } catch (err) {
      const e = err as Error & { code?: string; status?: number };
      if (!res.headersSent) return fail(res, e.status ?? 500, e.code ?? 'internal', e.message);
      res.end();
    }
  }

  /** Answers this node is giving now: from the request being read until the last of the answer has left. */
  private answering = 0;
  /** One answer at a time on each channel: what a node is owed at most is one of them. */
  private readonly oneEach = new OneEach();
  private readonly ends = new WeakMap<ServerResponse, () => void>();
  private async answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    const left = new Promise((r) => { res.once('finish', r); res.once('close', r); });
    this.answering += 1;
    const work = this.complete(req, res, path === '/v1/embeddings' ? 'embeddings' : path === '/v1/rerank' ? 'rerank' : path === '/v1/audio/speech' ? 'speech' : path === '/v1/images/generations' ? 'image' : 'chat');
    void Promise.allSettled([work, left]).then(() => (this.answering -= 1));
    // An answer is over when it is in the books, however long ago its router left.
    return work.finally(() => this.ends.get(res)?.());
  }

  /** Set once this node is told to stop (stop.ts). */
  private stopping = false;
  /** The channels of answers that ended a moment ago and are not signed for yet, and when they ended. */
  private unsignedYet = new Map<string, number>();
  /** How many of them still have their router's signature on the way: signed ones and ones waited for long enough go. */
  private signing(now = Date.now()): number {
    for (const [channel, at] of this.unsignedYet) {
      const e = this.ledger.get(channel);
      if (!e || (e.best?.cumulative ?? 0n) >= e.owed) this.unsignedYet.delete(channel);
      else if (now - at < SIGN_MS) return this.unsignedYet.size;
    }
    return 0;
  }

  /** How many answers a node told to stop now has to finish: the ones it is giving, not the ones waiting for a slot. */
  toFinish(): number {
    return this.answering - (this.slots?.state.waiting ?? 0) + (this.carry?.passing() ?? 0);
  }

  /** Called before the node goes: takes nothing new from here on, and waits, for at most `maxMs`, until the answers it is
   * giving have ended, each router has signed for its own, and a payout on its way has landed. Gives what was still open.
   * A node that carries others does the same for theirs. */
  async drain(maxMs = STOP_MS): Promise<Left> {
    const from = Date.now();
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    if (this.firstPayoutTimer) clearTimeout(this.firstPayoutTimer);
    this.slots?.turnAway();
    this.carry?.leave();
    const open = () => this.answering > 0 || this.signing() > 0 || (this.carry?.finishing() ?? false) || (this.paying && Date.now() - from < PAYOUT_MS);
    while (open() && Date.now() - from < maxMs) await new Promise((r) => setTimeout(r, 25));
    this.signing();
    return { answers: this.answering + (this.carry?.passing() ?? 0), unsigned: this.unsignedYet.size };
  }

  /** Signed to this node by routers and not paid out yet. */
  toPayOut(): bigint {
    let units = 0n;
    for (const e of this.ledger.values()) if ((e.best?.cumulative ?? 0n) > e.redeemed) units += e.best!.cumulative - e.redeemed;
    return units;
  }

  /** Book the GPU before the job: a holder's router, signing with its channel's session key, has a free slot held for
   * the channel for keepPlaceSecs, so the job's first request goes straight in. Nothing is owed for a booking. */
  private async book(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!this.slots || !this.cfg.keepPlaceSecs || !this.cfg.holder) return fail(res, 404, 'no_booking', 'this node does not book slots ahead of a job');
    let b = JSON.parse((await readBody(req)).toString('utf8')) as Booking & { wire?: number };
    if (b.wire) {
      try {
        b = JSON.parse(openRequest(this.wire, b as unknown as SealedBox).plaintext.toString('utf8'));
      } catch {
        return fail(res, 409, 'wire_key', 'this booking was encrypted to another key; read /v1/wire again');
      }
    }
    try {
      new PublicKey(String(b.channel));
    } catch {
      return fail(res, 400, 'bad_request', 'channel is not a Solana address');
    }
    const e = await this.entry(b.channel);
    const problem = bookingProblem(b, e.channel.sessionKey, this.pda, Math.floor(Date.now() / 1000), this.bookedAt.get(b.channel));
    if (problem) return fail(res, 401, 'bad_booking', problem);
    const off = this.holders ? await this.holders.off(this.cfg.holder.tiers, e.channel.payer) : 0;
    if (!off) return fail(res, 403, 'holders_only', bookingHoldersOnly(Math.min(...this.cfg.holder.tiers.map((t) => t.share)), TICKER));
    this.bookedAt.set(b.channel, b.at);
    const cap = bookingCap(this.slots.holderSlots);
    const got = this.slots.book(b.channel, off, this.cfg.keepPlaceSecs * 1_000, cap);
    if (got === 'full' || got === 'capped') return fail(res, 503, 'busy', bookingBusy(got, this.slots.size, cap));
    const holdSecs = Math.max(0, Math.round((got.until - Date.now()) / 1000));
    if (!got.already) this.log(`holder (−${off / 100}%) booked a slot ahead of a job, held ${this.cfg.keepPlaceSecs} s`);
    return json(res, 200, { booked: true, holdSecs, until: new Date(got.until).toISOString(), ...(got.already ? { already: true } : {}) });
  }

  private async complete(req: IncomingMessage, res: ServerResponse, kind: 'chat' | ModelKind = 'chat'): Promise<void> {
    // Which channel pays, and the voucher for what came before: as headers from an older router, or inside the sealed
    // body, where nothing in front of this process (a hosting platform's balancer) can read them.
    let address = String(req.headers['x-orrery-channel'] ?? '');
    let voucherText = req.headers['x-orrery-voucher'] ? String(req.headers['x-orrery-voucher']) : '';
    let body = JSON.parse((await readBody(req)).toString('utf8')) as Record<string, unknown>;
    // Through a carrier, a prompt in the clear could have been read on the way: refused before anything is owed.
    if (req.socket instanceof DoorSocket && isDoorWork(req.url ?? '') && !body.wire && !body.sealed) return fail(res, 403, 'door_sealed', DOOR_SEALED);
    let sealKey: Buffer | null = null;
    let wired = false;
    // This node's own stages, put on the answer (Server-Timing) so whoever asked can see what the node added.
    const arrived = performance.now();
    const lanNow = cameViaLan(req.headers.host, this.announcing) ? this.announcing : null;
    if (body.wire) {
      // Sealed to this node's own key: the request and the answer are ciphertext to everything between the router and
      // this process.
      let opened: { plaintext: Buffer; key: Buffer };
      try {
        opened = openRequest(this.wire, body as unknown as SealedBox);
      } catch {
        // Encrypted to a key this node no longer holds (it restarted with a new one): the router fetches /v1/wire again.
        return fail(res, 409, 'wire_key', 'this request was encrypted to another key; read /v1/wire again');
      }
      body = JSON.parse(opened.plaintext.toString('utf8'));
      sealKey = opened.key;
      wired = true;
    } else if (body.sealed) {
      if (!this.enclave) return fail(res, 400, 'no_tee', 'sealed request to a node without an enclave');
      let opened: { plaintext: Buffer; key: Buffer };
      try {
        opened = openRequest(this.enclave, body as unknown as SealedBox);
      } catch {
        // Sealed to an enclave key this node does not hold: refused before anything is owed, logged and counted.
        this.enclaveKeyMisses = { count: this.enclaveKeyMisses.count + 1, last: new Date().toISOString() };
        this.log(enclaveKeyLog(this.claimState));
        return fail(res, 409, 'enclave_key', ENCLAVE_KEY_REFUSAL);
      }
      body = JSON.parse(opened.plaintext.toString('utf8'));
      sealKey = opened.key;
    }
    // tee.sealedOnly: only a request sealed to the enclave key is served; anything else is refused before it is owed.
    const notSealed = notSealedToEnclave({ sealedOnly: this.cfg.tee?.sealedOnly, enclave: !!this.enclave, sealed: !!sealKey, wired });
    if (notSealed) {
      this.sealedOnlyCount[notSealed] += 1;
      this.log(sealedOnlyLog(notSealed));
      return fail(res, 403, 'sealed_only', SEALED_ONLY_REFUSAL);
    }
    const inside = (sealKey && body.orrery && typeof body.orrery === 'object' ? body.orrery : null) as { channel?: unknown; voucher?: unknown } | null;
    // What a refusal says about this channel's payments (totals, unpaid answers, the deposit) goes back sealed to a router
    // that sent payment inside the seal: totals chain one wallet's requests together, and a deposit names its channel on
    // chain. The code stays readable, so the router knows what to do.
    const payFail = (status: number, code: string, message: string, extra: Record<string, unknown>) =>
      fail(res, status, code, message, inside && sealKey ? { box: encrypt(sealKey, padFrame(JSON.stringify(extra))).toString('base64') } : extra);
    if (inside) {
      if (typeof inside.channel === 'string') address = inside.channel;
      if (typeof inside.voucher === 'string') voucherText = inside.voucher;
      delete body.orrery;
    }
    // paymentInsideOnly: a request that names its channel in headers is refused before anything is owed.
    if (paymentNamedInHeaders({ insideOnly: this.cfg.paymentInsideOnly, inside: !!inside })) {
      this.paymentInsideOnlyCount.headers += 1;
      this.log(paymentInsideOnlyLog(!!sealKey));
      return fail(res, 403, 'payment_inside_only', PAYMENT_INSIDE_ONLY_REFUSAL);
    }
    if (!address) return fail(res, 402, 'channel_required', 'open a channel to this provider and send x-orrery-channel');
    const afterOpen = performance.now();
    const offer: ProviderOffer | undefined = this.cfg.models.find((m) => m.id === body.model) ?? this.behind?.offers.find((m) => m.id === body.model);
    // A model answered in the enclave behind this node takes only a box sealed to that enclave: a question this node
    // could read is refused before anything is owed, so nobody sends one by mistake.
    const boxed = offer?.enclave ? boxOf(body) : null;
    if (offer?.enclave && !boxed) return fail(res, 400, 'enclave_only', `${offer.id} is answered inside ${this.behind!.source.name}'s enclave; read /v1/enclave and seal the question to the key it names`);
    if (!offer) return fail(res, 404, 'model_not_offered', `this node does not serve ${String(body.model)}`);
    // A model listed for one kind of request takes only that kind, refused before anything is owed.
    if (offer.kind !== undefined && offer.kind !== kind) return fail(res, 400, 'wrong_kind', `${offer.id} on this node is listed for ${offer.kind}; send it to /v1/${kindPath(offer.kind)}`);
    const e = await this.entry(address);
    const off = this.holders ? await this.holders.off(this.cfg.holder!.tiers, e.channel.payer) : 0;
    // A holder-first model, or any model while the node is open to holders first, answers only wallets that get the
    // holder price; anyone else is told so, and until when, before anything is owed.
    const openingFirst = !offer.holdersOnly && holdersFirstNow(this.cfg);
    // Holder hours: at the hours of every day the node lists, every model answers only wallets that get the holder price.
    const hoursUntil = !offer.holdersOnly && !openingFirst ? holderHoursEnd(this.cfg.holderHours) : null;
    // A new model the node opens to holders first: until its own time it answers only wallets that get the holder price.
    const modelFirst = !openingFirst && !hoursUntil && modelFirstNow(offer);
    if ((offer.holdersOnly || openingFirst || hoursUntil || modelFirst) && !off) {
      if (offer.holdersOnly || modelFirst) this.holderFirstCount(offer.id, 'refused');
      else if (openingFirst) this.firstWindow.refused += 1;
      else if (hoursUntil) this.hoursCount.refused += 1;
      const first = Math.min(...this.cfg.holder!.tiers.map((t) => t.share));
      if (hoursUntil) return fail(res, 403, 'holders_only', holderHoursRefusal(this.cfg.holderHours!, first, hoursUntil, TICKER));
      if (modelFirst) return fail(res, 403, 'holders_only', `${offer.id} on this node is open to $${TICKER} holders first, from ${first / 100}% of the supply, until ${utcMinute(offer.holdersFirstUntil!)}`);
      return fail(res, 403, 'holders_only', openingFirst ? `this node is open to $${TICKER} holders first, from ${first / 100}% of the supply, until ${utcMinute(this.cfg.holdersFirstUntil!)}` : `${offer.id} on this node is open to $${TICKER} holders only, from ${first / 100}% of the supply`);
    }
    // Longer prompts for holders: on a model that lists holderContext, a wallet without the holder price sends at most
    // the context everyone gets, and a prompt clearly past it is refused before anything is owed.
    const tooLongHere = boxed ? null : holderContextRefusal(offer, off, textTokensAtLeast(body), TICKER);
    if (tooLongHere) return fail(res, 400, 'context_length_exceeded', tooLongHere);
    const price = discounted(offer.price, off);
    const now = BigInt(Math.floor(Date.now() / 1000));
    if (e.channel.closingAt !== 0n && now > e.channel.closingAt - 120n) return fail(res, 409, 'channel_closing', 'channel is closing; open a new one');
    if (voucherText) {
      const v = decodeVoucher(voucherText);
      if (v.cumulative > e.channel.deposit) await this.entry(address, true);
      this.accept(address, e, v);
    }
    const end = await this.oneEach.take(address, () => res.destroyed || res.writableEnded);
    if (!end) return fail(res, 503, 'busy', 'this channel has a question open here already. A node answers one at a time on each channel');
    this.ends.set(res, end);
    const paid = e.best?.cumulative ?? 0n;
    if (paid < e.owed) return payFail(402, 'payment_required', 'previous requests are not paid for', { owed: e.owed.toString(), paid: paid.toString(), unpaid: e.unpaid.map((r) => ({ ...r, cost: r.cost.toString(), owedAfter: r.owedAfter.toString() })) });
    const askedOut = Number(body.max_completion_tokens ?? body.max_tokens ?? offer.maxOutput);
    // A wallet that gets the holder price may ask for up to the model's holderMaxOutput; everyone else up to maxOutput.
    const capOut = outCap(offer, off);
    const maxOut = kind === 'image' ? imageCount(body) * IMAGE_TOKENS : kind !== 'chat' ? 0 : Math.max(1, Math.min(Number.isFinite(askedOut) ? askedOut : offer.maxOutput, capOut));
    const maxCost = costOf(price, boxed ? boxInputTokens(boxed.box.length, offer.context) : estimateInputTokens(body), maxOut);
    const payer = e.channel.payer.toBase58();
    if (boxed && (this.usedTools.get(payer) ?? 0) > Date.now()) return fail(res, 403, 'tools_not_sold', TOOLS_NOT_SOLD);
    const open = boxed ? this.leftOpen.tooMuch(payer, paid) : null;
    if (open) return fail(res, 403, 'left_unpaid', leftUnpaid(usd(open)));
    if (e.owed + maxCost > e.channel.deposit) {
      await this.entry(address, true);
      if (e.owed + maxCost > e.channel.deposit) return payFail(402, 'channel_exhausted', 'not enough deposit left for this request', { owed: e.owed.toString(), deposit: e.channel.deposit.toString(), need: maxCost.toString() });
    }
    // A node that caps what one wallet sends it a minute turns a request past it away as busy before anything is owed,
    // and its router asks the next node; a wallet that gets the holder price has the higher cap.
    let pastCap = 0;
    if (this.walletCap) {
      const a = this.walletCap.admit(e.channel.payer.toBase58(), off);
      if (!a.ok) {
        res.setHeader('retry-after', String(a.retryAfterS));
        res.setHeader('x-orrery-wallet-cap', String(a.cap));
        if (!off && this.walletCap.holders > this.walletCap.perMinute) res.setHeader('x-orrery-holder-wallet-cap', String(this.walletCap.holders));
        return fail(res, 503, 'busy', walletCapMessage(a.sent, off > 0, this.walletCap.perMinute, this.walletCap.holders));
      }
      // A holder let in past the number everyone else gets: the answer says so, and that number.
      if (a.past) pastCap = this.walletCap.perMinute;
    }
    // Every slot answering: wait for the next free one, a holder ahead of those without a holder price. Nothing is
    // owed yet, so a request turned away here costs its router nothing and it asks the next node.
    let ahead = 0;
    let keptSlot = false;
    // Keep your place: a holder whose request says more steps follow keeps its slot for keepPlaceSecs after this answer.
    const placeSecs = off > 0 && this.slots && this.cfg.keepPlaceSecs && (inside ? (inside as { keepPlace?: unknown }).keepPlace === true : String(req.headers['x-orrery-keep-place'] ?? '') === '1') ? this.cfg.keepPlaceSecs : 0;
    let placeResumed = false;
    let booked = false;
    if (this.slots && !boxed) {
      const slot = await this.slots.take(off, address);
      if (!slot && this.stopping) return fail(res, 503, 'stopping', STOPPING);
      if (!slot) {
        // Turned away beside a free holder lane: the refusal says the room was there for $OREY holders.
        const keptFree = off === 0 ? this.slots.keptFree : 0;
        if (keptFree) res.setHeader('x-orrery-holder-slot-free', String(keptFree));
        return fail(res, 503, 'busy', busyMessage(this.slots.size, this.slots.holderSlots, keptFree, this.slots.waitMs / 1000));
      }
      if (res.destroyed || res.writableEnded) return slot.give();
      res.once('close', slot.give);
      res.once('finish', slot.give);
      ahead = slot.passed;
      keptSlot = slot.kept;
      placeResumed = slot.resumed;
      booked = slot.booked;
      if (placeSecs) slot.keep(address, placeSecs * 1_000);
      if (slot.booked) this.log(`holder request (−${off / 100}%) went straight into the slot it booked ${(slot.heldMs / 1000).toFixed(1)} s before${slot.passed ? `, ahead of ${slot.passed} waiting without a holder price` : ''}`);
      else if (slot.resumed) this.log(`holder request (−${off / 100}%) went straight back into the place kept for it since its last step, ${(slot.heldMs / 1000).toFixed(1)} s later${slot.passed ? `, ahead of ${slot.passed} waiting without a holder price` : ''}`);
      else if (slot.kept && !slot.passed) this.log(`holder request (−${off / 100}%) went straight into a slot kept for holders while the node was full for everyone else`);
      else if (slot.passed && slot.waitedMs === 0) this.log(`holder request (−${off / 100}%) went straight into a holder lane while ${slot.passed} waited without a holder price`);
      else if (slot.passed) this.log(`holder request (−${off / 100}%) took the next free slot ahead of ${slot.passed} waiting without a holder price, after ${(slot.waitedMs / 1000).toFixed(1)} s`);
    }

    // The beat a router asked for on a sealed chat answer (pace.ts): the answer goes out paced, and the log and the
    // node's own record of the answer say so.
    const paceMs = sealKey && kind === 'chat' ? paceFrom(req.headers['x-orrery-frame-ms']) : null;
    // A router that asked only nodes giving it its holder price says so (x-orrery-holder-only, or holderOnly beside the
    // payment inside the seal): the books count those answers.
    const holderAsked = off > 0 && (inside ? (inside as { holderOnly?: unknown }).holderOnly === true : String(req.headers['x-orrery-holder-only'] ?? '') === '1');
    // A router that asked this node first because it tied at the top of the route and its operator holds $OREY says so
    // (x-orrery-operator-tiebreak, or tiebreak beside the payment inside the seal): the books count those answers.
    const tiebreak = inside ? (inside as { tiebreak?: unknown }).tiebreak === true : String(req.headers['x-orrery-operator-tiebreak'] ?? '') === '1';
    // A model server that can keep prompts apart gets a salt for the wallet that pays: its cached prefixes are shared with that
    // wallet's own requests only, whichever of its channels they came over, so another wallet cannot time a guess.
    const asker = askerOf(payer, body);
    const cacheSalt = kind === 'chat' && (this.cfg.upstream.cacheSalt ?? this.salts) ? cacheSaltFor(this.saltSecret, asker) : null;
    const settle = (send: (data: string, event?: string) => void, inputTokens: number, outputTokens: number, cachedTokens: number, firstMs?: number) => {
      const cost = costOf(price, inputTokens, outputTokens, cachedTokens);
      this.answeredFor(offer.id);
      const record: UsageRecord = { requestId: randomUUID(), model: offer.id, inputTokens, outputTokens, cost: cost > maxCost ? maxCost : cost };
      e.owed += record.cost;
      e.usageHash = nextUsageHash(e.usageHash, record);
      e.unpaid.push({ ...record, owedAfter: e.owed });
      if (record.cost > 0n) this.unsignedYet.set(address, Date.now());
      this.save();
      send(JSON.stringify({ ...record, cost: record.cost.toString(), owed: e.owed.toString(), usageHash: e.usageHash.toString('hex'), off }), 'orrery');
      res.write(sseFrame('[DONE]'));
      res.end();
      this.answers += 1;
      const first = this.firstPaid(offer.id, record.cost);
      // At a holder price the log keeps the discount and what it came to: the list prices for the same tokens, less
      // the holder price, so the operator's books say what holder pricing gave away.
      const listed = off ? costOf(offer.price, inputTokens, outputTokens, cachedTokens) : 0n;
      const given = listed > cost ? listed - cost : 0n;
      if (lanNow) {
        lanNow.answered = (lanNow.answered ?? 0) + 1;
        leanOn(lanNow, e.channel.sessionKey.toBase58(), Date.now(), off, given);
      }
      if (this.cfg.tee?.sealedOnly && sealKey && !wired) this.sealedOnlyCount.sealed += 1;
      if (this.cfg.paymentInsideOnly && inside) this.paymentInsideOnlyCount.inside += 1;
      if (this.enclave) this.enclaveAnswers[wired ? 'wire' : sealKey ? 'enclave' : 'plain'] += 1;
      if (this.enclave && sealKey && !wired) this.privateByModel.set(offer.id, (this.privateByModel.get(offer.id) ?? 0) + 1);
      this.served.push({ at: Date.now(), model: offer.id, ...(firstMs === undefined ? {} : { firstMs }), channel: address, inputTokens, outputTokens, cost: record.cost, off, sealed: !!sealKey && !wired, ...(wired ? { wire: true } : {}), ...(inside ? { inside: true } : {}), ...(openingFirst ? { firstWindow: true } : {}), ...(ahead ? { ahead } : {}), ...(keptSlot ? { keptSlot: true } : {}), ...(placeResumed ? { placeResumed: true } : {}), ...(booked ? { booked: true } : {}), ...(holderAsked ? { holderAsked: true } : {}), ...(tiebreak ? { tiebreak: true } : {}), ...(off && offer.holderMaxOutput && outputTokens > offer.maxOutput ? { longerThan: offer.maxOutput } : {}), ...(off && offer.holderContext && inputTokens > offer.context ? { roomierThan: offer.context } : {}) });
      appendTrip(`${this.dir}/served.jsonl`, { at: Date.now(), model: offer.id, provider: address, providerName: address.slice(0, 8), inputTokens, outputTokens, cost: usd(record.cost), ...(sealKey && !wired ? { sealed: true } : {}), ...(inside ? { inside: true } : {}), ...(off ? { off, saved: usd(given) } : {}), ...(paceMs ? { paced: paceMs } : {}), ...(lanNow ? { lan: true } : {}), ...(offer.holdersOnly ? { holdersOnly: true } : {}), ...(openingFirst ? { firstWindow: true } : {}), ...(ahead ? { ahead } : {}), ...(keptSlot ? { keptSlot: true } : {}), ...(placeResumed ? { placeResumed: true } : {}), ...(booked ? { booked: true } : {}), ...(holderAsked ? { holderAsked: true } : {}), ...(tiebreak ? { tiebreak: true } : {}), ...(off && offer.holderContext && inputTokens > offer.context ? { roomierThan: offer.context } : {}), ...(off && offer.holderMaxOutput && outputTokens > offer.maxOutput ? { longerThan: offer.maxOutput } : {}) });
      if (this.served.length > 50) this.served.splice(0, this.served.length - 50);
      // The log goes to whoever hosts the node. Paid inside the seal, the channel and its running total were kept from
      // that party on the wire, so they stay off this line too; the console (behind its key) still shows them.
      const paidBy = inside ? '  paid inside the seal' : `  channel ${address.slice(0, 6)}  owed $${usd(e.owed)}`;
      if (offer.holdersOnly || modelFirst) this.holderFirstCount(offer.id, 'answered');
      else if (openingFirst) this.firstWindow.answered += 1;
      else if (hoursUntil) this.hoursCount.answered += 1;
      this.log(`served ${offer.id} ${inputTokens}+${outputTokens} tok  $${usd(record.cost)}${paidBy}${off ? `  holder −${off / 100}%` : ''}${boxed ? `  sealed to ${this.behind!.source.name}, not readable here` : wired ? '  wire' : sealKey ? '  sealed' : ''}${cacheSalt ? '  cache per wallet' : ''}${paceMs ? `  paced ${paceMs} ms` : ''}${lanNow ? '  this network' : ''}${firstMs === undefined ? '' : `  first word ${secs(firstMs)}`}`,
        ['answered', `${offer.id}, ${inputTokens} tokens in, ${outputTokens} out, $${usd(record.cost)}${sealKey ? ', sealed' : ''}`]);
      if (first) this.sayFirstPaid(first);
    };
    if (kind !== 'chat') {
      // Embeddings, reranking and speech ride the same envelope as a chat stream: one data event with the upstream's
      // answer, then the usage record, so a router pays for them exactly like any other answer, on input tokens only. A
      // rerank goes to the model server's /rerank, in the query-and-documents shape vLLM and Infinity serve; speech to
      // its /audio/speech, the shape Kokoro-FastAPI and other OpenAI-compatible speech servers serve.
      const afterChecks = performance.now();
      const upModel = offer.upstreamModel ?? offer.id;
      const opt = (k: string) => (body[k] !== undefined ? { [k]: body[k] } : {});
      const upBody = kind === 'rerank'
        ? { model: upModel, query: body.query, documents: body.documents, ...opt('top_n'), ...opt('return_documents') }
        : kind === 'speech'
          ? { model: upModel, input: body.input, ...opt('voice'), ...opt('response_format'), ...opt('speed') }
          : kind === 'image'
            ? { model: upModel, prompt: body.prompt, n: imageCount(body), ...opt('size'), ...opt('aspect_ratio'), ...opt('quality'), ...opt('output_format'), ...opt('output_compression'), response_format: 'b64_json' }
          : { model: upModel, input: body.input, ...(body.encoding_format ? { encoding_format: body.encoding_format } : {}), ...(body.dimensions ? { dimensions: body.dimensions } : {}) };
      if (kind === 'image' && offer.readFirstBy) {
        const may = await this.askModel('chat/completions', { ...(this.cfg.upstream.body ?? {}), ...beforeDrawing(offer.readFirstBy, String(body.prompt ?? '')) }, estimateInputTokens(body), 'chat', res)
          .then(async (r) => (r.ok ? mayDraw(await r.json()) : null)).catch(() => null);
        if (res.destroyed) return;
        if (!may) {
          this.log(may === null ? `${offer.readFirstBy} did not say whether a ${offer.id} request may be drawn, so it was not` : `a ${offer.id} request was turned down before it was drawn`);
          return may === null ? fail(res, 503, 'busy', NOT_READ) : fail(res, 400, 'picture_refused', NOT_DRAWN);
        }
      }
      const up = kind === 'image' && this.painter ? await this.drawHere(this.painter, offer, body, res) : await this.askModel(kindPath(kind), { ...(this.cfg.upstream.body ?? {}), ...upBody }, estimateInputTokens(body), kind, res);
      if (up instanceof NotDrawn) {
        this.log(up.message);
        this.turnedAway(offer.id, up.kind);
        if (up.kind === 'busy') res.setHeader('x-orrery-busy', 'server');
        return up.kind === 'busy' ? fail(res, 503, 'busy', 'the program that draws did not answer') : fail(res, 502, 'upstream_error', 'the program that draws could not draw this');
      }
      if (!up.ok) {
        const why = refusal(up.status, (await up.text().catch(() => '')).slice(0, 4_000), offer);
        this.log(why.log);
        this.turnedAway(offer.id, why.kind);
        if (why.kind === 'busy') res.setHeader('x-orrery-busy', 'server');
        return fail(res, why.status, why.code, why.message);
      }
      // Speech comes back as audio, which a model server does not count in tokens: it travels base64 in the one data
      // event, with its type, and is billed on its text.
      const audio = kind === 'speech' ? Buffer.from(await up.arrayBuffer()) : null;
      const j = audio
        ? { object: 'audio.speech', contentType: up.headers.get('content-type') ?? 'audio/mpeg', bytes: audio.length, audio: audio.toString('base64') } as Record<string, unknown> & { usage?: undefined }
        : (await up.json()) as { usage?: { prompt_tokens?: number; total_tokens?: number } } & Record<string, unknown>;
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-orrery-sealed': sealKey ? '1' : '0', ...(ahead ? { 'x-orrery-ahead': String(ahead) } : {}), ...(keptSlot ? { 'x-orrery-kept-slot': '1' } : {}), ...(pastCap ? { 'x-orrery-past-wallet-cap': String(pastCap) } : {}), ...(placeSecs ? { 'x-orrery-place-held': String(placeSecs) } : {}), ...(placeResumed ? { 'x-orrery-place-resumed': '1' } : {}), ...(booked ? { 'x-orrery-booked': '1' } : {}), 'server-timing': nodeTimingHeader({ open: afterOpen - arrived, check: afterChecks - afterOpen, upstream: performance.now() - afterChecks }) });
      const sendE = (data: string, event?: string) => res.write(sseFrame(sealKey ? encrypt(sealKey, padFrame(data)).toString('base64') : data, event));
      sendE(JSON.stringify({ ...j, model: offer.id }));
      // An image is billed as 1,000 output tokens, for the images that came back (never more than were asked for), and
      // its prompt like speech, one input token per 4 characters.
      const images = kind === 'image' ? Math.min(Array.isArray(j.data) ? j.data.length : 0, imageCount(body)) : 0;
      if (kind === 'image') settle(sendE, speechTokens(body.prompt), images * IMAGE_TOKENS, 0);
      else settle(sendE, audio ? speechTokens(body.input) : j.usage?.prompt_tokens || j.usage?.total_tokens || estimateInputTokens(body), 0, 0);
      return;
    }

    if (boxed) {
      // Carried in and out unread. The enclave holds the box to the model and the length it was paid for, whatever is
      // written inside, and says beside the sealed answer how many tokens it read and wrote: the bill is that count.
      const source = this.behind!, afterChecks = performance.now(), left = new AbortController(), leaves = () => left.abort(new Error('the router left before the first word'));
      res.once('close', leaves);
      const answer = await whileItReads((signal) => source.ask({ model: offer.id, enc: boxed.enc, box: boxed.box, maxOut, signal: AbortSignal.any([signal, left.signal]) }), { mostMs: (boxed.whole ? WHOLE_MS : firstWordMs(boxInputTokens(boxed.box.length, offer.context), kind)) + 10_000, left: left.signal })
        .catch((err: Error) => { this.log(`${source.source.name} did not answer a ${offer.id} question: ${err.message}`); return null; });
      if (!answer || answer.status !== 200 || !answer.nonce) {
        res.off('close', leaves);
        if (left.signal.aborted) this.leftOpen.left(payer, maxCost);
        // A new key in there: the papers are read again now, so the router that asks next finds the ones that go with it.
        if (answer?.stale) void source.evidence(true).catch(() => undefined);
        const why = await enclaveRefusal(answer, source.source.name, offer.id);
        this.log(why.log);
        if (why.kind) this.turnedAway(offer.id, why.kind);
        if (why.code === 'busy') res.setHeader('x-orrery-busy', 'server');
        return fail(res, why.status, why.code, why.message, why.sealed ? { enclaved: why.sealed } : {});
      }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-orrery-sealed': sealKey ? '1' : '0', 'x-orrery-enclaved': source.source.id, ...(pastCap ? { 'x-orrery-past-wallet-cap': String(pastCap) } : {}), 'server-timing': nodeTimingHeader({ open: afterOpen - arrived, check: afterChecks - afterOpen, upstream: performance.now() - afterChecks }) });
      const block = paceMs ? PACED_BLOCK : 256;
      const send = (data: string, event?: string) => res.write(sseFrame(sealKey ? encrypt(sealKey, padFrame(data, block)).toString('base64') : data, event));
      const pacer = paceMs && sealKey ? new Pacer(paceMs, (frame) => send(frame)) : null, out = (o: object) => (pacer ? pacer.push({ enclaved: o }) : send(JSON.stringify({ enclaved: o })));
      out({ nonce: answer.nonce });
      try {
        for await (const piece of answer.body) out({ data: Buffer.from(piece).toString('base64') });
      } catch (err) {
        pacer?.stop();
        throw err;
      }
      pacer?.end();
      res.off('close', leaves);
      const count = answer.usage();
      if (!count) this.log(`${source.source.name} did not say how long a ${offer.id} answer was, so this one is not billed`);
      if (count?.toolCalls) {
        this.usedTools.set(payer, Date.now() + DAY_MS);
        this.log(toolsLine(source.source.name));
      }
      settle(send, count?.prompt ?? 0, Math.min(count?.completion ?? 0, maxOut), count?.cached ?? 0);
      return;
    }

    // A model still being read into memory: asked now, its server would hold the question past the time a router waits.
    this.loaded?.asked(offer.upstreamModel ?? offer.id);
    if (this.loaded && !(await this.loaded.ready(offer.upstreamModel ?? offer.id))) {
      this.log(`turned a ${offer.id} request away: the model is still being read into memory`);
      res.setHeader('x-orrery-busy', 'loading');
      return fail(res, 503, 'busy', 'the model is still being read into memory');
    }
    if (res.destroyed || res.writableEnded) return;
    const afterChecks = performance.now();
    // Where a server keeps one store of prompts for everybody, a prompt it knows from somebody else is answered no sooner
    // than one it has never read, on a server of this node's own (apart.ts). What this asker sent here itself comes at once.
    const promptTokens = estimateInputTokens(body), turn = cacheSalt !== null || this.cfg.upstream.cacheSalt === false ? null
      : this.oneStore.turn(payer, offer.upstreamModel ?? offer.id, body, promptTokens, ownServer(this.cfg.upstream.baseUrl) ? firstWordMs(promptTokens, kind) / 2 : 0);
    if (turn) res.once('close', turn.close);
    const effort = effortOf(body.reasoning_effort), put = (request: Record<string, unknown>) => this.askModel('chat/completions', { ...(this.cfg.upstream.body ?? {}), ...upstreamBody(request, offer.upstreamModel ?? offer.id, maxOut), ...(cacheSalt ? { cache_salt: cacheSalt } : {}) }, promptTokens, kind, res);
    const usual = { ...body, reasoning_effort: undefined }, says = effort !== null && !this.noEffort.has(offer.id, effort);
    // What the server said is read only to tell what kind of refusal it was; it goes no further.
    const refused = async (r: Response) => (r.ok ? '' : (await r.text().catch(() => '')).slice(0, 4_000));
    let upstream = await put(says ? body : usual), text = await refused(upstream);
    // It would answer this if only it were not told how long to think. It has worked nothing yet, so asking again costs nobody.
    if (says && refusesEffort(upstream.status, text) && !res.destroyed) {
      upstream = await put(usual);
      text = await refused(upstream);
      if (upstream.ok) {
        this.noEffort.mark(offer.id, effort);
        this.log(`the model server does not take "${effort}" for how long ${offer.upstreamModel ?? offer.id} thinks: asked without it, here and from now on`);
      }
    }
    if (!upstream.ok || !upstream.body) {
      const why = refusal(upstream.status, text, offer, handsTools(body));
      this.log(why.log);
      if (why.kind === 'tools') this.noTools.mark(offer.id);
      this.turnedAway(offer.id, why.kind);
      if (why.kind === 'busy') res.setHeader('x-orrery-busy', 'server');
      return fail(res, why.status, why.code, why.message);
    }
    if (handsTools(body)) this.noTools.clear(offer.id);

    const events = readSse(upstream.body)[Symbol.asyncIterator](), first = turn ? await events.next() : null;
    if (turn && !(await turn.firstWord(() => res.destroyed || res.writableEnded))) return void events.return(undefined).catch(() => undefined);
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-orrery-sealed': sealKey ? '1' : '0', ...(cacheSalt ? { 'x-orrery-cache': 'per-wallet' } : {}), ...(ahead ? { 'x-orrery-ahead': String(ahead) } : {}), ...(keptSlot ? { 'x-orrery-kept-slot': '1' } : {}), ...(pastCap ? { 'x-orrery-past-wallet-cap': String(pastCap) } : {}), ...(placeSecs ? { 'x-orrery-place-held': String(placeSecs) } : {}), ...(placeResumed ? { 'x-orrery-place-resumed': '1' } : {}), ...(booked ? { 'x-orrery-booked': '1' } : {}), 'server-timing': nodeTimingHeader({ open: afterOpen - arrived, check: afterChecks - afterOpen, upstream: performance.now() - afterChecks }) });
    // Each sealed frame is padded to whole blocks: its length on the way says nothing about the token in it.
    // A router that asked for paced frames on a sealed request gets evenly timed frames of one size (pace.ts), the
    // closing usage frame included.
    const block = paceMs ? PACED_BLOCK : 256;
    const send = (data: string, event?: string) => res.write(sseFrame(sealKey ? encrypt(sealKey, padFrame(data, block)).toString('base64') : data, event));
    const pacer = paceMs && sealKey ? new Pacer(paceMs, (frame) => send(frame)) : null;
    let usage: Usage | null = null;
    // What the server had already read is told, and billed at the cached price, only as far as it is this wallet's own.
    const own = { salted: cacheSalt !== null, share: price.cachedInput !== undefined ? turn?.share ?? 0 : null };
    let chars = 0, firstMs: number | undefined;
    // Its words are signed, and the tools it has the asker run. Several answers to one request come mixed, and go without.
    const asks = body.signed === true && this.cfg.signAnswers !== false && !(Number(body.n) > 1) ? await hashesOf((Array.isArray(body.messages) ? body.messages : []) as Said[]) : null;
    const said = gathering();
    try {
      for await (const ev of after(first, events)) {
        if (ev.data === '[DONE]') break;
        let chunk: Record<string, unknown>;
        try {
          chunk = JSON.parse(ev.data);
        } catch {
          continue;
        }
        if (chunk.usage) {
          usage = chunk.usage as Usage;
          chunk.usage = plainUsage(usage, ownCached(usage, own));
        }
        delete chunk.timings;
        for (const c of (chunk.choices as { delta?: Record<string, unknown> & { content?: string } }[] | undefined) ?? []) {
          chars += c.delta?.content?.length ?? 0;
          // Words, a tool to call or a thought: whatever comes first. The empty piece that opens a stream is none of them,
          // nor is an empty list of tools.
          if (Object.entries(c.delta ?? {}).some(([k, v]) => k !== 'role' && (Array.isArray(v) ? v.length > 0 : !!v))) firstMs ??= Math.round(performance.now() - arrived);
        }
        if (asks) said.take(chunk as Chunk);
        chunk.model = offer.id;
        if (pacer) pacer.push(chunk);
        else send(JSON.stringify(chunk));
      }
      if (asks && !said.empty && !said.several) {
        const last = { model: offer.id, choices: [], signed: await signAnswer({ key: this.node.publicKey.toBytes(), sign: signerOf(this.node) }, offer.id, asks, said.text, undefined, said.calls) };
        if (pacer) pacer.push(last);
        else send(JSON.stringify(last));
      }
    } catch (e) {
      pacer?.stop();
      throw e;
    }
    pacer?.end();
    // Some servers count nothing now and then and say 0. No prompt has no tokens, and words are never none: such an answer
    // is billed by its length, as one from a server that never counts is. One that said nothing, and counted nothing, is not.
    const uncounted = !!usage && !usage.prompt_tokens && !usage.completion_tokens;
    const inputTokens = usage?.prompt_tokens || (uncounted && !chars ? 0 : estimateInputTokens(body));
    const outputTokens = Math.min(usage?.completion_tokens || Math.ceil(chars / 4), maxOut);
    if (uncounted && chars && !this.warnedNoCount) {
      this.warnedNoCount = true;
      this.log(`the model server counted no tokens for an answer of ${offer.id} that had words in it; it is billed by its length`);
    }
    if (price.cachedInput !== undefined && usage && !usage.prompt_tokens_details && !this.warnedNoCacheReport) {
      this.warnedNoCacheReport = true;
      this.log(`${offer.id} lists a cached-input price but the model server reported no cache hits (usage.prompt_tokens_details); vLLM needs --enable-prompt-tokens-details, SGLang --enable-cache-report`);
    }
    turn?.read(usage);
    settle(send, inputTokens, outputTokens, ownCached(usage, own), firstMs);
  }

  /** Has the program on this computer draw, for as long as a picture may take. One nobody waits for any more is taken out of
   * its list. */
  private async drawHere(painter: Painter, offer: ProviderOffer, body: Record<string, unknown>, res: ServerResponse): Promise<Response | NotDrawn> {
    const left = new AbortController(), leaves = () => left.abort(new Error('the router left before the picture'));
    res.once('close', leaves);
    try {
      return Response.json(await whileItReads((signal) => painter.draw(offer, body, AbortSignal.any([signal, left.signal])), { mostMs: firstWordMs(0, 'image') + 10_000, left: left.signal }));
    } catch (e) {
      if (e instanceof NotDrawn) return e;
      throw e;
    } finally {
      res.off('close', leaves);
    }
  }

  /** Asks the model server, and waits as long as a prompt of this length may take, a little longer than the router does.
   * When the router leaves before the first word the model stops as well: nobody would pay for the rest. */
  private async askModel(path: string, body: Record<string, unknown>, tokens: number, kind: ModelKind | 'chat', res: ServerResponse): Promise<Response> {
    const left = new AbortController(), leaves = () => left.abort(new Error('the router left before the first word'));
    res.once('close', leaves);
    try {
      return await whileItReads((signal) => fetchWithTimeout(`${this.cfg.upstream.baseUrl.replace(/\/$/, '')}/${path}`, {
        method: 'POST', signal, body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}), ...(this.cfg.upstream.headers ?? {}) },
      }), { mostMs: firstWordMs(tokens, kind) + 10_000, left: left.signal });
    } finally {
      res.off('close', leaves);
    }
  }

  private freshPapersAt = 0;
  /** What draws here, when it is not the model server. */
  readonly painter: Painter | null;
  private upstreamCheck: { at: number; up: boolean; ms: number } | null = null;
  /** The secret behind each paying wallet's cache_salt: made at start, held in memory, never written or sent. */
  private saltSecret = randomBytes(32);
  /** Whether the model server said it is one that takes a salt, from the last look at its /models list. */
  private salts = false;
  private readonly oneStore = new OneStore();
  /** The models its server cannot let use tools: said on /health, so requests with tools go to nodes that can. */
  private readonly noTools = new NoTools();
  private readonly noEffort = new NoEffort();
  private readonly notRunning = new ModelsTurnedAway();

  /** Whether the model server behind this node answers (its /models list), checked at most every 15 seconds, so a node
   * whose model server is down says so on /health before a router pays for a request that cannot be served. */
  private async upstreamUp(): Promise<{ up: boolean; ms: number }> {
    if (this.upstreamCheck && Date.now() - this.upstreamCheck.at < 15_000) return this.upstreamCheck;
    const t0 = Date.now();
    const headers = { ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}), ...(this.cfg.upstream.headers ?? {}) };
    const up = this.behind && !this.cfg.models.length ? await this.behind.up() : await fetchWithTimeout(`${this.cfg.upstream.baseUrl.replace(/\/$/, '')}/models`, { headers, timeoutMs: 3_000 }).then(async (r) => {
      if (r.ok) this.salts = takesSalt(await r.json().catch(() => null));
      return r.ok;
    }).catch(() => false);
    if (!up) this.noTools.forget(), this.noEffort.forget();
    this.upstreamCheck = { at: Date.now(), up, ms: Date.now() - t0 };
    return this.upstreamCheck;
  }

  /** Redeem every channel whose best voucher is ahead of what is on chain, a few channels per transaction. */
  /** Redeems every channel whose signed total is ahead of what is redeemed. Channels are re-read from chain first
   * (a closed one leaves the ledger), packed into transactions that fit Solana's 1232-byte limit, and a batch that
   * fails is retried one channel at a time so one bad channel never holds up the rest. */
  async redeemDue(minUnits = BigInt(this.cfg.redeem?.minUnits ?? REDEEM_MIN_UNITS), o: { firstPayout?: boolean } = {}): Promise<{ channel: string; amount: bigint; tx: string }[]> {
    const due: [string, Entry][] = [];
    for (const [k, e] of [...this.ledger]) {
      if (!e.best || e.best.cumulative <= e.redeemed) continue;
      try {
        await this.entry(k, true);
      } catch (err) {
        if ((err as { code?: string }).code === 'unknown_channel') {
          this.ledger.delete(k);
          this.raw.delete(k);
          this.save();
          this.log(`channel ${k.slice(0, 6)} is closed; dropped from the ledger`);
        }
        continue;
      }
      const pending = (e.best.cumulative < e.channel.deposit ? e.best.cumulative : e.channel.deposit) - e.redeemed;
      const closing = e.channel.closingAt !== 0n;
      if (worthRedeeming(pending, minUnits, closing, o.firstPayout, this.waitedOut(pending, e))) due.push([k, e]);
    }
    const ixs = (batch: [string, Entry][]) => batch.flatMap(([k, e]) => redeemInstructions({ caller: this.node.publicKey, providerAuthority: this.authority, channel: new PublicKey(k), mint: this.mint, sessionKey: e.channel.sessionKey, voucher: e.best! }));
    const fits = (batch: [string, Entry][]) => {
      try {
        const tx = new Transaction({ feePayer: this.node.publicKey, recentBlockhash: '11111111111111111111111111111111' }).add(...ixs(batch));
        return tx.serializeMessage().length + 65 <= 1232;
      } catch {
        return false;
      }
    };
    const groups: [string, Entry][][] = [];
    let cur: [string, Entry][] = [];
    for (const d of due) {
      if (cur.length && !fits([...cur, d])) {
        groups.push(cur);
        cur = [];
      }
      cur.push(d);
    }
    if (cur.length) groups.push(cur);
    const done: { channel: string; amount: bigint; tx: string }[] = [];
    for (const g of groups) {
      if (!(await this.redeemBatch(g, ixs, done)) && g.length > 1) for (const one of g) await this.redeemBatch([one], ixs, done);
    }
    if (done.length) await this.feeHeadsUp();
    return done;
  }

  /** The key the node's own pages ask for, kept in console.key in its folder (made on first use, readable only by its
   * owner). The console's address carries it: http://127.0.0.1:<port>/?key=… */
  consoleKey(): string {
    if (this.consoleKeyValue) return this.consoleKeyValue;
    const path = `${this.dir}/console.key`;
    const kept = existsSync(path) ? readFileSync(path, 'utf8').trim() : '';
    if (/^[0-9a-f]{32}$/.test(kept)) return (this.consoleKeyValue = kept);
    const made = randomBytes(16).toString('hex');
    writePrivate(path, `${made}\n`);
    return (this.consoleKeyValue = made);
  }

  /** The rent of the wallet's USDC account when the first payout still has to open it; null when it is there (or the
   * RPC did not say). */
  async payoutAccountRent(): Promise<number | null> {
    const acct = await this.conn.getAccountInfo(pda.ata(this.authority, this.mint)).catch(() => undefined);
    return acct === null ? await this.conn.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_BYTES).catch(() => null) : null;
  }

  /** Says once, while payouts still go through, that the node key is running low on SOL for their fees. */
  private async feeHeadsUp(): Promise<void> {
    const lamports = await this.conn.getBalance(this.node.publicKey).catch(() => null);
    if (lamports === null) return;
    if (lamports >= FEE_FLOOR_LAMPORTS) {
      this.warnedLowFees = false;
      return;
    }
    if (this.warnedLowFees || lamports < 10_000) return;
    this.warnedLowFees = true;
    const payoutsLeft = Math.floor(lamports / REDEEM_FEE_LAMPORTS);
    const line = `the node key is running low on SOL for redeem fees: ${(lamports / 1e9).toFixed(6)} SOL, about ${payoutsLeft} more payouts. Send a little SOL to ${this.node.publicKey.toBase58()} before it runs out`;
    this.log(line);
    // The webhook hears it too, once, before payouts stop: an operator not watching the log can still top up in time.
    void this.notice(lowFeesNotice(this.cfg.name, line, { lamports, payoutsLeft, nodeKey: this.node.publicKey.toBase58() }), 'payout');
  }

  /** Reads a payout's transaction back from the chain once it is sent and says in the log what reached the wallet, so
   * the operator sees the money arrive, not only leave. One lookup, tried again a few seconds later when the RPC has
   * no record yet; the console's "on chain" column shows it from then on. */
  private async confirmArrival(p: Payout): Promise<void> {
    for (let i = 0; i < 3; i++) {
      const [r] = await checkPayouts(this.conn, [p], this.authority.toBase58(), this.mint.toBase58(), this.payoutsOnChain);
      if (r?.chain && r.chain.state !== 'missing') {
        if (r.chain.state === 'landed' && r.after !== null) writeHeld(`${this.dir}/held.json`, { at: Date.now(), units: r.after.toString(), tx: p.tx });
        this.log(arrivalNote(p, r.chain, r.after), r.chain.state === 'landed' && r.chain.units === BigInt(p.units) ? ['paid', `$${usd(r.chain.units)} arrived in your wallet, tx ${p.tx.slice(0, 12)}…`] : undefined);
        return this.notice(payoutNotice(this.cfg.name, p, r.chain, r.after), 'payout');
      }
      await new Promise((done) => setTimeout(done, 2000 * (i + 1)).unref());
    }
  }

  /** Whether this node's first paid answer is behind it: read from its folder once, at the first priced answer. */
  private firstPaidDone = false;
  /** This answer, when it is the first a router ever paid this node for; null for every other. */
  private firstPaid(model: string, cost: bigint): FirstAnswer | null {
    if (this.firstPaidDone || cost <= 0n) return null;
    this.firstPaidDone = true;
    if (this.everPaid()) return null;
    this.paidOnce = true;
    return { at: Date.now(), model, units: cost.toString() };
  }

  private paidOnce: boolean | null = null;
  /** Whether a router ever paid this node for an answer: read from its folder once, then kept. */
  private everPaid(): boolean {
    return (this.paidOnce ??= existsSync(`${this.dir}/first.json`) || paidBefore(readTrips(`${this.dir}/served.jsonl`), [...this.ledger.values()].map((e) => e.redeemed)));
  }

  /** How a node nobody has paid yet gets its first question now; null once one has, and on a chain where the demo's
   * dollars are not this node's. */
  askFirst(): string | null {
    return this.mint.toBase58() === USDC_MAINNET && !this.everPaid() ? askFirst(this.pda.toBase58()) : null;
  }

  /** Says it in the log and to the webhook, and keeps it for `provider status` and the console. */
  private sayFirstPaid(f: FirstAnswer): void {
    writeFirstAnswer(`${this.dir}/first.json`, f);
    const said = firstAnswerSentence(f, this.cfg.redeem?.everySecs ?? 60, this.paidOutChecked && !this.paidOut);
    this.log(said, null);
    void this.notice(firstAnswerNotice(this.cfg.name, said, f), 'answer');
  }

  /** Posts a notice to the `notify` webhook, when there is one; a webhook that fails is said in the log, nothing more.
   * What it answered is kept in notice.json for `provider status` and the console. */
  private async notice(body: unknown, kind: NoticeSent['what']): Promise<void> {
    if (!this.notifyTo) return;
    const status = await postNotice(this.notifyTo, body);
    writeNotice(`${this.dir}/notice.json`, { at: Date.now(), what: kind, status });
    if (status === null || status < 200 || status > 299) this.log(`the notify webhook ${status === null ? 'could not be reached' : `answered ${status}`}; ${kind === 'payout' ? 'the payout' : kind === 'answer' ? 'the first paid answer' : kind === 'outside' ? 'what changed' : kind === 'asleep' ? 'how long it slept' : kind === 'model' ? 'what the model server did' : 'the day’s books'} is in this log and the console all the same`);
  }

  private async redeemBatch(batch: [string, Entry][], ixs: (b: [string, Entry][]) => TransactionInstruction[], done: { channel: string; amount: bigint; tx: string }[]): Promise<boolean> {
    try {
      // What this transaction carries. Routers go on paying while it is on its way, and what they sign then is not in it.
      const sent = new Map<string, bigint>();
      const sig = await sendFresh(this.conn, () => {
        for (const [k, e] of batch) sent.set(k, e.best!.cumulative < e.channel.deposit ? e.best!.cumulative : e.channel.deposit);
        return new Transaction().add(...ixs(batch));
      }, [this.node]);
      let units = 0n, paidFrom = 0;
      for (const [k, e] of batch) {
        const before = e.redeemed;
        const paid = sent.get(k)!;
        await this.entry(k, true).catch(() => undefined);
        e.redeemed = e.channel.redeemed > paid ? e.channel.redeemed : paid;
        e.since = e.best!.cumulative > e.redeemed ? Date.now() : undefined;
        e.paidAt = Date.now();
        const amount = e.redeemed - before;
        done.push({ channel: k, amount, tx: sig });
        if (amount > 0n) {
          units += amount;
          paidFrom++;
        }
        this.log(`redeemed $${usd(amount)} from channel ${k.slice(0, 6)}  tx ${sig.slice(0, 12)}…`, null);
      }
      // Kept beside the ledger, so `provider status` can say when money last landed and what the day came to.
      if (units > 0n) {
        const payout = { at: Date.now(), units: units.toString(), channels: paidFrom, tx: sig };
        appendPayout(`${this.dir}/payouts.jsonl`, payout);
        void this.confirmArrival(payout);
      }
      // The listing's count of payouts just changed; the console's next read of it goes to the chain.
      this.listingRead = null;
      this.payoutFailed = null;
      this.save();
      return true;
    } catch (err) {
      // The usual reason a redeem fails for good is a node key with no SOL for the fee, and the chain says it in its own
      // words. Say it plainly, with the address: to an operator it otherwise looks like the payments stopped.
      const lamports = await this.conn.getBalance(this.node.publicKey).catch(() => null);
      // A wallet with no USDC account yet has it opened by the first payout, at the node key's cost.
      const openingRent = lamports === null ? null : await this.payoutAccountRent();
      const broke = lamports === null ? '' : payoutFailureNote({ lamports, openingRent, nodeKey: this.node.publicKey.toBase58() });
      const said = (err as Error).message.split('\n')[0].trim().replace(/[.\s]+$/, '');
      this.log(`redeem failed for ${batch.map(([k]) => k.slice(0, 6)).join(', ')}: ${said}${broke}`);
      // The webhook hears it when payouts start failing, once: rounds run every minute, and the console keeps the latest.
      const first = !this.payoutFailed;
      this.payoutFailed = { at: Date.now(), said: `${said}${broke}` };
      if (first) void this.notice(payoutFailedNotice(this.cfg.name, this.payoutFailed), 'payout');
      return false;
    }
  }

  /** The last payout round that failed since one went through, in the chain's words; null when none has. */
  payoutFailure(): { at: number; said: string } | null {
    return this.payoutFailed;
  }

  /** The chip certificate an SEV-SNP node serves, if it has one. */
  vcekDer(): Buffer | null {
    return this.vcek;
  }

  /** The price list its wallet has not signed yet, when provider.json has one: offered, not sold by (relist.ts). */
  next: NextList | null = null;
  /** Someone asked for it, so it may just have been signed. */
  nextAsked: (() => void) | null = null;

  /** How this node buys the network token and burns it. Unset, a pledge is listed but nothing runs. */
  burnHooks: { swap: Swapper; burn: Burner; fate?: Fate } | null = null;

  private burnPath() {
    return `${this.dir}/burns.json`;
  }

  /** Buys and burns what the pledge owes on everything redeemed so far, read from the provider's account on chain. */
  async burnDue(): Promise<BurnReceipt | null> {
    if (!this.cfg.burn || !this.burnHooks) return null;
    const info = await this.conn.getAccountInfo(this.pda);
    if (!info) return null;
    const redeemed = decodeProvider(info.data).settled;
    try {
      const r = await burnOnce({ path: this.burnPath(), redeemed, shareBps: this.cfg.burn.share, minUnits: BigInt(this.cfg.burn.minUnits ?? 10_000), ...this.burnHooks });
      if (r) this.log(`burned ${r.burned} token units bought with $${usd(BigInt(r.usdc))}  swap ${r.swapTx.slice(0, 12)}…  burn ${r.burnTx.slice(0, 12)}…`);
      return r;
    } catch (err) {
      this.log(`burn failed: ${(err as Error).message.split('\n')[0]}`);
      return null;
    }
  }

  registerInstruction(wallet: PublicKey) {
    return ins.registerProvider(wallet, this.node.publicKey, this.cfg.publicUrl, this.manifestHash);
  }

  updateInstruction(wallet: PublicKey) {
    return ins.updateProvider(wallet, { nodeKey: this.node.publicKey, endpoint: this.cfg.publicUrl, manifestHash: this.manifestHash, active: true });
  }

  /** What posting this node's claim does to the enclave image its listing states on chain, said when it changes it. */
  claimImageChange(listing: Pick<ProviderAccount, 'teeKind' | 'teeMeasurement'> | null): string | null {
    if (!this.attestation) return null;
    return imageChangeLine({ was: listing ? { kind: listing.teeKind, measurement: listing.teeMeasurement } : null, now: this.attestation.measurement, address: this.pda.toBase58() });
  }

  attestInstruction(validSecs = 7 * 86_400, nowSecs = Math.floor(Date.now() / 1000)) {
    if (!this.attestation || !this.enclave) throw new Error('no enclave configured');
    return ins.attest(this.node.publicKey, this.authority, {
      kind: this.attestation.kind,
      measurement: this.attestation.measurement,
      reportHash: this.attestation.reportHash,
      teeKey: this.enclave.publicKey,
      expiresAt: BigInt(nowSecs + validSecs),
    });
  }

  /** Reads this node's listing for the end of its enclave claim; inside the claim's last day it posts a new one itself
   * with tee.renew, or says once in the log when the claim runs out (claim-renew.ts). */
  async claimTick(now = Date.now()): Promise<ClaimStep & { until?: number }> {
    if (!this.enclave || !this.cfg.tee) return { act: 'none', line: null };
    const info = await this.conn.getAccountInfo(this.pda);
    const listing = info ? decodeProvider(info.data) : null;
    const end = listing && listing.teeKind !== 0 ? Number(listing.teeExpiresAt) * 1000 : null;
    const stale = listing && listing.teeKind !== 0 && this.attestation ? claimStale({ chainKey: listing.teeKey, chainReportHash: listing.teeReportHash, key: this.enclave.publicKey, reportHash: this.attestation.reportHash, chainImage: listing.teeMeasurement, image: this.attestation.measurement }) : null;
    const step = claimStep({ renew: this.cfg.tee.renew === true, end, now, warnedFor: this.claimWarnedFor, stale });
    this.claimState = { until: end, stale, renew: this.cfg.tee.renew === true, readAt: now, chainKey: listing && listing.teeKind !== 0 ? Buffer.from(listing.teeKey).toString('hex') : null };
    if (step.act === 'warn') {
      this.claimWarnedFor = step.mark ?? end;
      this.log(step.line!);
    }
    if (step.act !== 'renew' || end === null) return step;
    const nowSecs = Math.floor(Date.now() / 1000);
    const validSecs = 7 * 86_400;
    try {
      const tx = await sendOne(this.conn, new Transaction().add(this.attestInstruction(validSecs, nowSecs)), [this.node]);
      const until = (nowSecs + validSecs) * 1000;
      this.claimState = { until, stale: null, renew: true, readAt: Date.now(), chainKey: this.enclave.publicKey.toString('hex') };
      const changed = this.claimImageChange(listing);
      const line = step.stale ? replacedLine({ stale: step.stale, until, tx }) : renewedLine({ was: end, until, tx });
      this.log(line);
      if (step.stale) this.log(routersBackLine(step.stale));
      if (changed) this.log(changed);
      return { act: 'renew', line: changed ? `${line}\n${changed}` : line, until };
    } catch (err) {
      const error = (err as Error).message.split('\n')[0];
      const line = step.stale ? replaceFailedLine({ stale: step.stale, error }) : renewFailedLine({ was: end, now, error });
      this.log(line);
      return { act: 'renew', line };
    }
  }

  async listen(): Promise<Server> {
    this.behind?.needsKey();
    this.stopping = false;
    this.server = createServer((req, res) => void this.handle(req, res));
    // A port already in use is said in words (ports.ts), not as Node's stack trace, and nothing below starts.
    // Reached through another node, this one listens to its own computer only unless it is told otherwise.
    await listenOn(this.server, this.cfg.listen, this.cfg.host ?? (this.cfg.through ? '127.0.0.1' : '0.0.0.0'), 'node');
    for (const l of this.keysNarrowed) this.log(l);
    if (this.cfg.carry) this.startCarry();
    if (this.cfg.through) this.startThrough(this.cfg.through);
    // From here on each answer in the log says whether it came sealed to the enclave key: earnings --by sealed reads it.
    markSealingSince(this.dir);
    if (this.cfg.lan) this.startLan(this.cfg.lan.announce, this.cfg.lan.url);
    if (this.cfg.tee?.sealedOnly && this.enclave) this.log(SEALED_ONLY_LINE);
    if (this.cfg.paymentInsideOnly) this.log(PAYMENT_INSIDE_ONLY_LINE);
    // Where the prompts it opens go: said once here, so the operator reads it without running provider check.
    const sealedPath = this.enclave ? sealedPathStartLine(sealedPathOf(this.cfg)) : null;
    if (sealedPath) this.log(sealedPath);
    // Where the key that opens sealed prompts sits: said once here too, so a key in a folder the host shares in is seen
    // before the first sealed prompt comes in.
    const keyRest = this.enclave && this.cfg.tee ? keyRestStartLine(keyRestOf(this.dir, readMounts(this.mountTable))) : null;
    if (keyRest) this.log(keyRest);
    // What is waiting to be redeemed exists only in the ledger file: say so once when the folder may not stay.
    const warning = folderWarning(this.dir, this.status().waiting);
    if (warning) this.log(warning);
    void this.feeHeadsUp();
    // Whether the next payout is this node's first: the status and console say when money goes out from the start.
    void this.paidOutBefore();
    const every = (this.cfg.redeem?.everySecs ?? 60) * 1000;
    this.timer = setInterval(() => void this.payRound(), every);
    // Three minutes in, an operator watching this log learns whether anything outside has found the node yet.
    this.quietTimer = setTimeout(() => {
      const ask = this.askFirst();
      if (!this.reach.ever) this.log(quietNote(this.reach.read().upMs, ask ?? undefined));
      else if (ask) this.log(unpaidNote(this.pda.toBase58()));
    }, 180_000);
    this.quietTimer.unref?.();
    // Just after midnight UTC, the day that ended in one line: billed, paid out, what the wallet then held.
    this.booksDay = utcDay(Date.now());
    this.sleep.look();
    this.sleepTimer = setInterval(() => this.sleepLook(), SLEEP_LOOK_MS);
    this.sleepTimer.unref?.();
    this.loaded = this.keepsLoaded();
    this.loaded?.start();
    // Whether the model server can keep each wallet's prompts apart is known before the first question.
    void this.upstreamUp().catch(() => undefined);
    this.booksTimer = setInterval(() => {
      // First, so time asleep is not taken for routers staying away.
      this.sleepLook();
      this.booksTick();
      this.readGapTick();
      this.sayOutside(this.outside.tick());
    }, 60_000);
    this.booksTimer.unref?.();
    // In an enclave: once at start and then every hour, the end of the claim on chain, renewed or said in time.
    if (this.enclave && this.cfg.tee) {
      void this.claimTick().catch(() => undefined);
      this.claimTimer = setInterval(() => void this.claimTick().catch(() => undefined), CLAIM_READ_EVERY_MS);
      this.claimTimer.unref?.();
    }
    return this.server;
  }

  /** Whether this node's listing has been paid out on chain at least once. Read until it has, then remembered. */
  private paidOut = false;
  /** The last payout round that failed, in the chain's words: shown until a round goes through. */
  private payoutFailed: { at: number; said: string } | null = null;
  private paidOutChecked = false;
  async paidOutBefore(): Promise<boolean> {
    if (this.paidOut) return true;
    const info = await this.conn.getAccountInfo(this.pda).catch(() => null);
    // Not listed, or not read: keep the usual floor rather than spend a fee on a guess.
    if (!info) return true;
    this.paidOutChecked = true;
    this.paidOut = decodeProvider(info.data).redeems > 0n;
    return this.paidOut;
  }

  /** The timer that sends the first payout, set once by the first signed payment. */
  private firstPayoutTimer: ReturnType<typeof setTimeout> | null = null;

  /** A node never paid out on chain does not wait for its next round: seconds after a router first signs for an answer
   * the money is on its way to the wallet. Once a run; if it does not go through, the rounds try again. */
  private payFirstSoon(): void {
    if (this.stopping || this.paidOut || this.firstPayoutTimer || !this.timer || !firstPayoutSoon(this.cfg.redeem?.everySecs ?? 60)) return;
    this.firstPayoutTimer = setTimeout(() => void this.payRound(), FIRST_PAYOUT_AFTER_MS);
    this.firstPayoutTimer.unref?.();
  }

  private paying = false;
  /** A payout round and what the pledge owes after it; one at a time, so two never send the same payment. */
  private async payRound(): Promise<void> {
    if (this.paying) return;
    this.paying = true;
    try {
      await this.redeemRound();
      await this.burnDue();
    } catch {
      // the next round tries again
    } finally {
      this.paying = false;
    }
  }

  /** One round of the node's own payouts. The first payout of a node never paid out on chain goes out as soon as
   * anything is waiting; after that, payouts wait for redeem.minUnits. */
  async redeemRound(nowSecs = BigInt(Math.floor(Date.now() / 1000))): Promise<{ channel: string; amount: bigint; tx: string }[]> {
    const waiting = anythingWaiting(this.ledger.values());
    // Nothing waiting and no channel to finish closing, nothing to ask the chain: an idle node makes no RPC calls between answers.
    if (!waiting && !this.toClose(nowSecs).length) return [];
    let done: { channel: string; amount: bigint; tx: string }[] = [];
    if (waiting) {
      const first = !(await this.paidOutBefore());
      done = await this.redeemDue(undefined, { firstPayout: first });
      if (first && done.length) {
        this.paidOut = true;
        const floor = BigInt(this.cfg.redeem?.minUnits ?? REDEEM_MIN_UNITS), maxWait = this.cfg.redeem?.maxWaitDays ?? REDEEM_MAX_WAIT_DAYS;
        this.log(`first payout: $${usd(done.reduce((n, d) => n + d.amount, 0n))} went out at once so you can see it land in your wallet; later payouts wait for $${usd(floor, 2)} each (redeem.minUnits)${maxWait > 0 ? `, or ${maxWait === 1 ? 'a day' : `${maxWait} days`}` : ''}`,
          ['payouts', `this first one goes at once. Later ones wait for $${usd(floor, 2)}${maxWait > 0 ? ` or ${maxWait === 1 ? 'a day' : `${maxWait} days`}` : ''}`]);
      }
    }
    await this.closeFinished(nowSecs);
    return done;
  }

  /** Channels this node will not close for their payers again until it restarts: the payer's USDC account was gone, or
   * the close did not go through. */
  private closeLeft = new Set<string>();

  private toClose(nowSecs: bigint): [string, Entry][] {
    if (this.cfg.redeem?.closeFinished === false) return [];
    return [...this.ledger].filter(([k, e]) => !this.closeLeft.has(k) && finishedChannel(e, nowSecs));
  }

  /** Closes for their payers the channels that are done (finishedChannel), each in its own transaction from the node key:
   * the rest of the deposit and the rent of the channel's accounts go back to the wallet that opened it, which signs
   * nothing more. Each channel is read again first, so one its payer already closed just leaves the ledger. */
  async closeFinished(nowSecs = BigInt(Math.floor(Date.now() / 1000))): Promise<{ channel: string; back: bigint; tx: string }[]> {
    const done: { channel: string; back: bigint; tx: string }[] = [];
    for (const [k, e] of this.toClose(nowSecs)) {
      try {
        await this.entry(k, true);
      } catch (err) {
        if ((err as { code?: string }).code === 'unknown_channel') {
          this.ledger.delete(k);
          this.raw.delete(k);
          this.save();
          this.log(`channel ${k.slice(0, 6)} is closed; dropped from the ledger`);
        }
        continue;
      }
      if (!finishedChannel(e, nowSecs)) continue;
      const payerTokens = await this.conn.getAccountInfo(pda.ata(e.channel.payer, this.mint)).catch(() => undefined);
      if (payerTokens === undefined) continue;
      if (payerTokens === null) {
        this.closeLeft.add(k);
        this.log(`left channel ${k.slice(0, 6)} for its payer to close: the payer's USDC account is gone, and opening it again would cost this node rent`);
        continue;
      }
      const back = e.channel.deposit - e.channel.redeemed;
      try {
        const tx = await sendFresh(this.conn, () => new Transaction().add(ins.closeChannel(this.node.publicKey, this.authority, new PublicKey(k), e.channel.payer, this.mint)), [this.node]);
        this.ledger.delete(k);
        this.raw.delete(k);
        this.save();
        this.log(`closed channel ${k.slice(0, 6)} for its payer after the grace period: $${usd(back)} this node did not redeem and the account rent went back to the wallet that opened it  tx ${tx}`);
        done.push({ channel: k, back, tx });
      } catch (err) {
        this.closeLeft.add(k);
        this.log(`could not close channel ${k.slice(0, 6)} for its payer (${(err as Error).message.slice(0, 160)}); left for the payer to close`);
      }
    }
    return done;
  }

  /** The day's books in one line, from the files the node keeps; null when nothing was served or paid out that day. */
  /** What each model is for, from this node's listing: the day's books say what each kind billed when there were two. */
  private kindOfModel = (model: string): string => {
    const o = this.cfg.models.find((m) => m.id === model);
    return o ? (o.kind ?? (o.price.output === 0 ? 'embeddings' : 'chat')) : 'chat';
  };

  /** What the notify webhook is sent for a closed UTC day: the line, the day's totals, and what each kind of work billed. */
  booksNoticeBody(day: string, kept: DayKept | null): ReturnType<typeof booksNotice> | null {
    const line = this.booksLine(day);
    return line ? booksNotice(this.cfg.name, line, kept, dayKinds(day, readTrips(`${this.dir}/served.jsonl`), this.kindOfModel)) : null;
  }

  booksLine(day: string): string | null {
    return dayBooksLine(day, readTrips(`${this.dir}/served.jsonl`), readPayouts(`${this.dir}/payouts.jsonl`), readHeld(`${this.dir}/held.json`), this.kindOfModel);
  }

  /** Once the UTC date has moved on, say the day that ended. */
  /** In an enclave: says once when routers stop reading the hardware report long enough to stop sealing here. */
  /** Says once how long this computer was asleep, when it is awake again: in the log and to the webhook, so an operator who
   * left a node running at home learns of the hours it was not. */
  /** Only a model server of the operator's own is asked to keep a model in memory, never a hosted API. */
  private keepsLoaded(): KeepLoaded | null {
    const { baseUrl, headers } = this.cfg.upstream;
    if (this.cfg.keepLoaded === false || !ownServer(this.cfg.upstream.baseUrl)) return null;
    const chat = this.cfg.models.filter((m) => this.kindOfModel(m.id) === 'chat'), models = chat.map((m) => m.upstreamModel ?? m.id);
    const canUseTools = (model: string, can: boolean) => { for (const m of chat) if ((m.upstreamModel ?? m.id) === model) can ? this.noTools.clear(m.id) : this.noTools.mark(m.id); };
    return new KeepLoaded({ baseUrl, models, canUseTools, headers: { ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}), ...(headers ?? {}) }, log: (l) => this.log(l) });
  }

  /** Keeps what the model server turned away, and says once when one model has been turned away every time. */
  private turnedAway(model: string, kind: RefusalKind): void {
    appendRefused(`${this.dir}/refused.jsonl`, { at: Date.now(), model, kind });
    const row = this.notRunning.refused(model, kind);
    if (row) this.sayModel(turnsAwaySentence([row])!, model, false);
  }

  private answeredFor(model: string): void {
    if (this.notRunning.answered(model)) this.sayModel(answersAgain(model), model, true);
  }

  private sayModel(said: string, model: string, answers: boolean): void {
    this.log(said, ['model', answers ? said : `${model} answers nobody: your model server turns its questions away. orrery provider check shows what it says`]);
    void this.notice(turnsAwayNotice(this.cfg.name, said, model, answers), 'model');
  }

  private sleepLook(now = Date.now()): void {
    const { missed, slept } = this.sleep.look(now);
    if (missed) {
      this.outside.slept(missed);
      this.readGap.slept(missed);
    }
    if (!slept) return;
    this.lastSlept = slept;
    const said = sleptSentence(slept);
    this.log(said);
    void this.notice(sleptNotice(this.cfg.name, said, slept), 'asleep');
  }

  /** Says once that routers stopped checking this node, and once that they are back: in the log and to the webhook, so an
   * operator whose address stopped working hears of it without watching. */
  private sayOutside(c: OutsideChange | null): void {
    if (!c) return;
    const said = outsideSentence(c, this.cfg.publicUrl);
    this.log(said);
    void this.notice(outsideNotice(this.cfg.name, said, c), 'outside');
  }

  private readGapTick(now = Date.now()): void {
    if (!this.enclave) return;
    const quiet = this.readGap.tick(now);
    if (quiet) this.log(quiet);
  }

  private booksTick(now = Date.now()): void {
    const day = utcDay(now);
    if (day === this.booksDay) return;
    const line = this.booksLine(this.booksDay);
    // The closed day's totals go into days.jsonl, which does not roll over: the books by day keep it after the logs do not.
    const kept = dayToKeep(this.booksDay, readTrips(`${this.dir}/served.jsonl`), readPayouts(`${this.dir}/payouts.jsonl`));
    if (kept) keepDay(`${this.dir}/days.jsonl`, kept);
    if (line) {
      this.log(line);
      void this.notice(this.booksNoticeBody(this.booksDay, kept) ?? booksNotice(this.cfg.name, line, kept), 'books');
    }
    // And when the day that ended was its month's last, the month that ended: its days added up, kept days included.
    if (day.slice(0, 7) !== this.booksDay.slice(0, 7)) {
      const month = monthSoFar(readTrips(`${this.dir}/served.jsonl`), readPayouts(`${this.dir}/payouts.jsonl`), Date.parse(`${this.booksDay}T23:59:59.999Z`), readDays(`${this.dir}/days.jsonl`));
      const said = monthBooksLine(month);
      if (said) {
        this.log(said);
        void this.notice(monthNotice(this.cfg.name, said, month), 'books');
      }
    }
    this.booksDay = day;
  }

  /** The listings this node names: --knows, then the lines of --knows-file as the file reads now. */
  knows(): string[] {
    let fromFile: string[] = [];
    if (this.cfg.knowsFile) {
      try {
        fromFile = knowsFileLines(readFileSync(this.cfg.knowsFile, 'utf8'));
      } catch {
        fromFile = [];
      }
    }
    return [...(this.cfg.knows ?? []), ...fromFile];
  }

  /** Says where this node is on its network (--lan-announce), from now on: see ProviderConfig.lan. */
  startLan(to: string, given?: string): string {
    const port = (this.server?.address() as { port: number } | null)?.port ?? this.cfg.listen;
    const url = (given ?? `http://${networkAddress() ?? '127.0.0.1'}:${port}`).replace(/\/$/, '');
    const sign = signerOf(this.node);
    this.lanStop?.();
    const bound = (this.server?.address() as { address: string } | null)?.address ?? this.cfg.host ?? '0.0.0.0';
    const a: Announcing = { to, url, sent: 0, at: null, answered: 0, listensOnly: listensOnlyHere(bound, url) ? bound : null };
    this.announcing = a;
    this.lanStop = announce(to, () => signBeacon(this.pda.toBase58(), url, Date.now(), sign), LAN_EVERY_MS, () => {
      a.sent++;
      a.at = Date.now();
    });
    this.log(`saying where this node is on its network to ${to} every ${LAN_EVERY_MS / 1000} s, signed with the node key: routers there reach it at ${url}`);
    if (a.listensOnly) this.log(listensOnlyLine(a.listensOnly, url));
    return url;
  }

  /** Lends this node's address to nodes that have none, from now on (carry.ts). */
  private startCarry(): void {
    this.carry = new Carry({
      url: this.cfg.publicUrl, config: this.cfg.carry, log: (l) => this.log(l), secret: this.node.secretKey, edge: process.env.RENDER === 'true',
      listedAs: async (listing) => {
        const info = await this.conn.getAccountInfo(new PublicKey(listing));
        if (!info) return null;
        const p = decodeProvider(info.data);
        return { nodeKey: p.nodeKey.toBase58(), active: p.active, endpoint: p.endpoint };
      },
    });
    this.server!.on('upgrade', (req, socket, head) => void this.carry!.open(req, socket, head).catch(() => socket.destroy()));
    this.log(`carrying nodes that have no address of their own: up to ${this.carry.max}, ${Math.round(this.carry.bytesPerDay / 1024 ** 3)} GB a day. They set "through": "${this.cfg.publicUrl.replace(/\/+$/, '')}"`);
  }

  /** Waits until this node is reached through its carrier, or for this long; at once when it has an address of its own. */
  async throughUp(ms: number): Promise<void> {
    const until = Date.now() + ms;
    while (this.through && !this.through.state().open && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
  }

  /** Whether the node that carries this one is doing so now; true for a node with an address of its own. */
  reachedThrough(): boolean {
    return !this.through || this.through.state().open > 0;
  }

  /** Dials out to the node that carries this one, from now on (through.ts). */
  private startThrough(carrier: string, carried = 0): void {
    this.through = new Through({ carrier, carried, listing: this.pda.toBase58(), node: this.node.publicKey.toBase58(), sign: signerOf(this.node), server: () => this.server, log: (l, short) => this.log(l, short) });
    this.through.start();
  }

  /** Reached through another node from now on. That one is given `ms` to take this node; when it does not, the one before
   * is dialed again and nothing has changed. The listing is the caller's to bring up to date (updateInstruction). */
  async moveThrough(to: string, ms = 20_000): Promise<boolean> {
    const was = this.cfg.through, carrier = carrierUrl(to);
    if (!was || !this.through) throw new Error('this node has an address of its own: nothing carries it');
    const carried = this.through.state().carried;
    this.through.stop();
    this.startThrough(carrier, carried);
    await this.throughUp(ms);
    if (!this.reachedThrough()) {
      this.through.stop();
      this.startThrough(was, carried);
      return false;
    }
    this.cfg.through = carrier;
    this.cfg.publicUrl = addressThrough(carrier, this.node.publicKey.toBase58());
    return true;
  }

  stopLan(): void {
    this.lanStop?.();
    this.lanStop = null;
    this.announcing = null;
  }

  /** Ends this node so another can take its port on this same computer: what it was doing is finished first. */
  async handOver(): Promise<void> {
    await this.drain();
    const closed = this.close();
    this.server?.closeAllConnections();
    await closed;
  }

  close(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (this.firstPayoutTimer) clearTimeout(this.firstPayoutTimer);
    this.stopLan();
    this.through?.stop();
    this.carry?.close();
    if (this.quietTimer) clearTimeout(this.quietTimer);
    if (this.booksTimer) clearInterval(this.booksTimer);
    if (this.sleepTimer) clearInterval(this.sleepTimer);
    this.loaded?.stop();
    if (this.claimTimer) clearInterval(this.claimTimer);
    return new Promise((r) => (this.server ? this.server.close(() => r()) : r()));
  }
}
