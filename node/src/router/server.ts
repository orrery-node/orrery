// The router: an OpenAI-compatible endpoint on 127.0.0.1. Point any tool at http://127.0.0.1:7171/v1 and it picks a
// provider per request, pays it through a channel, and falls back to the next provider if one fails.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { apiPath } from './api-path.ts';
import { fitting, textTokensAtLeast, tooLong } from './context.ts';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Connection } from '@solana/web3.js';
import { discounted, holderSlotsAt, keepHolderPerks, knownOff, sharePct, standingLine, tierOff, type HolderBook, type Standing } from '../holder.ts';
import { askedText, type AnswerCard, type CardNone } from '../card.ts';
import { TICKER } from '../brand.ts';
import { bookedBackLine, bookedLine, bookNoHolderNode, bookNoneTook, type BookAnswer, type BookTry } from './book.ts';
import { signBooking } from '../provider/booking.ts';
import { handsTools } from '../provider/tools.ts';
import { PACKAGE_VERSION } from '../version.ts';
import { costOf, estimateInputTokens, usd } from '../pricing.ts';
import { type ModelOffer, holderContextNote, holderHoursEnd, holdersFirstNow, IMAGE_TOKENS, imageCount, inCap, kindPath, outCap, speechTokens, walletCapFor, weightsHeader, type ModelKind, type Weights } from '../manifest.ts';
import { decrypt, padRequest, sealRequest, sealToNode } from '../seal.ts';
import { identityIn, withoutIdentity } from './identity.ts';
import { TEE_KINDS } from '../chain/program.ts';
import { claimLapsedLine, enclaveRows, enclavesLine, endingModels, noEnclaveModels } from './enclaves.ts';
import { privateChangeLines, settledKeyMoves, type EnclaveAtStart } from './private-start.ts';
import { expireChecks, staleAfterMs } from './stale-check.ts';
import { MAX_CHECK_AGE_HEADER, checkedWithin, parseMaxCheckAge, tooOldLine } from './check-age.ts';
import { PrivateRefusals, privateReach, privateRefusedLine } from './private-refused.ts';
import { keepReport, readReport, type HeldReport, type KeptReport } from './reports.ts';
import { credentialIn, listedIn, refusedForLine, refusedForListedLine, sealedForLine, sealedForListedLine, type SealTerm } from './secrets.ts';
import { resentSealedLine } from '../provider/sealed-only.ts';
import { ENCLAVE_KEY_MOVED, EnclaveKeyMoved, enclaveKeyMovedLine, nextReadSecs } from './enclave-moved.ts';
import { EnclavedAnswer, NotSoldHere, sealedReason, sealQuestion } from './behind.ts';
import { INSIDE_ONLY_SKIPPED, InsideOnlyNodes, insideOnlyLine, PaidInHeadersRefused, paysInside } from './inside-only.ts';
import { forgetOlder, forgotLine, keepDaysLine } from './forget.ts';
import { answerEvents, drop, finish, sseFrame } from '../sse.ts';
import { AskerLeft, firstWordMs, whileItReads, WHOLE_MS } from '../reading.ts';
import { ProxyRefused, fetchNode, fetchPeer, nodeProxy, parseProxy, relayFor, setNodeRelays } from '../proxy.ts';
import { frameMsFrom } from '../provider/pace.ts';
import { listenOn } from '../ports.ts';
import { keptPeerNotes, readRelayHoldersOnly, relayOrder, MEET_MAX, MET_WEIGHT, NOTES_MAX_AGE_MS, notesFrom, peerBackoffMs, peerFreshness, peersFileNames, peerPrior, readIntroductions, readPeerNotes, readRelayFull, readRelayHolders, readRelayOpen, readRelayPort, signNotes, sumPeers, type Note } from './notes.ts';
import { ed25519Verify, signerOf } from '../keys.ts';
import { LAN_HOLDERS_ONLY, lanHolderProofMessage, lanShareSigned, signLanShare } from './lanshare.ts';
import { announce, LAN_EVERY_MS, LanListener, networkAddress, signRouterBeacon, type Announcing, lanListenHereLine, readLanShare } from '../lan.ts';
import { allowedTargets, HOLDER_HEADER, holderProofMessage, plainAddress, Relay, RELAY_PER_CLIENT } from './relay.ts';
import { clockOffsetMs, passClockLine, peersOffsetMs } from './clock.ts';
import { PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { askSeen, givenAway, isPublic, ownAddresses, seenAddresses, seenSays } from '../seen.ts';
import { away, nextWait, patienceFrom, couldNotConnect } from './patience.ts';
import { nodeSaid, roundMs, serverTiming, type Timing } from './timing.ts';
import type { UsageRecord } from '../usage.ts';
import { Channels, PayerProblem } from './channels.ts';
import { Doors, numberOf } from './doors.ts';
import { apiKeyOf, TaskBook, taskFromKey } from './tasks.ts';
import { privateJobsLine, privateJobsSealedLine, privateOnlySpendLine, noPrivateJobsLine, privateSinceLine } from '../spend.ts';
import { AgentBook, agentBlocked, agentFromKey, agentQuoteLine, strictestWeights } from './agents.ts';
import { HAD_HALF, oneOwnerLine, ownersOf, readScatter, SCATTER_HEADER, Scattered, TIMES, within } from './scatter.ts';
import { privateFitAt, privateModelRows, privateOnlyModelRows, asksKeepPlace, holderOnlyModelRows, holderPriceNews, holderPriceQuoteLine, holderQuoteLine, holderSlotsQuoteLine, ROUTES, applyAlias, burning, openTo, parseCeiling, parseModel, rank, Stats, stripWeights, underCeiling, weightsFit, weightsQuoteLine, weightsRefusal, stripRoot, rootFits, rootRefusal, privateRootRefusal, rootQuoteLine, type Alias, type Candidate, type Ceiling, type Route, type WeightsAsk, nearFirst, stripNear, nearQuoteLine, holderModelRows, weightsModelRows, type WeightsFitAt, rootModelRows, type RootFitAt, holderOnlyQuoteLine, holderOnlyRefusal, keptForHoldersRefusal, earliestAt, nodeOpensToAllAt, opensToAllAt, lanOnlyRefusal, LAN_ONLY_NOT_LISTENING, stripHolder, stripLan, lanQuoteLine, lanModelRows, lanOnlyGone, lanJustListening, operatorFirst, tiedAtTop, TIEBREAK_ROUTES } from './policy.ts';
import { LOOK_AGAIN_SECS, modelOpenedLine, openedLine, Registry, rpcLeftOutLine, type ProviderEntry } from './registry.ts';
import { consolePage } from './console.ts';
import { AnthropicStream, anthropicError, toMessage, toOpenAI, type Chunk } from './anthropic.ts';
import { ResponsesStream, responsesToChat } from './responses.ts';
import { Affinity, prefixes } from './affinity.ts';
import { countHolderCheck, holderCheckAnswer, holderCheckApps, NewWalletBudget, readHolderCheck } from './holdercheck.ts';
import { traveled, traveledLine, weightsSpend, weightsSpendLine, type AnsweredWeights } from '../spend.ts';
import { KEEP_NONE_LINE, KEPT_IN_MEMORY, keepNoneFrom } from './kept.ts';
import { gathering, recordLine, type Recorder } from '../record.ts';
import type { LoggedTrip, Unanswered } from '../spend.ts';
import { bootedPinned, pinnedImages as validPins } from '../spend.ts';
import { sourceName } from '../tee/source.ts';
import { ENCLAVE_IMAGE_HEADER, bootedOneOf, imagePinRefusedLine, parseImagePin } from './image-pin.ts';
import { ENCLAVE_KEY_HEADER, holdsOneOf, keyPinRefusedLine, parseKeyPin } from './key-pin.ts';
import { PAYMENT_HEADER, parsePaymentAsk, paymentInsideRefusal, readsInside } from './payment-ask.ts';
import { appendTrip, bills, couldLogNote, couldSave, couldSaveLine, firstOpenAnswers, firstOpenLine, holderHeader, holderLines, holderAskedLine, holderAskedSpend, heldOnly, heldOnlyLine, keptSlotAnswers, keptSlotAt, keptSlotAtLine, keptSlotLine, placeResumedAnswers, placeResumedAt, placeResumedAtLine, placeResumedLine, rodeRelayLane, rodeRelayLaneLine, wentAhead, wentAheadAt, wentAheadAtLine, wentAheadLine, heldSaved, heldSavedLine, lanHeld, lanHeldSaved, lanSpend, lanSpendLine, privateSpend, privateSpendLine, readTrips, jobSealedLine, sealedTrips, skipped, speeds, spendCsv, spentMonthLine, spentThisMonth, summarize, windowMs, type Bills, type Speed, appendUnanswered, readUnanswered, unansweredIn, spendCsvName, sealedByKey, sealedCsv, sealedCsvName } from '../spend.ts';
import { recordLines, sawText } from './watched.ts';
import { quote, quoteKind, renderQuote } from '../quote.ts';
import { capped, workCap } from './workcap.ts';
import { privacySentence, receiptHeader, type Path, type Seal } from '../privacy.ts';
import { effortOf, refusesEffort } from '../effort.ts';
import { LOCAL_RECEIPT, LocalServer, localSize } from './local.ts';
import { inFirstDays, mayOpenToNewcomer, newcomerFirst, NEWCOMER_DEPOSIT, NEWCOMER_ROUTES, opensConversation } from './newcomers.ts';
import { answerCheck, asksCheck, checkFrame, checkHeaders, checkLine, withCheck, type AnswerCheck } from './answercheck.ts';
import { asksReceipt, receiptFrame } from './streamreceipt.ts';
import { home } from '../keys.ts';

/** Which API the client spoke, when it is not chat completions: the answer is translated back into that shape. */
type Shape = { kind: 'anthropic' | 'responses' | ModelKind; id: string; withheld?: string[] };

/** The kind of work a request is, when it is not chat: embeddings, rerank or speech, each paid on input tokens only. */
const workOf = (a: Shape | null | undefined): ModelKind | null => (a?.kind === 'embeddings' || a?.kind === 'rerank' || a?.kind === 'speech' || a?.kind === 'image' ? a.kind : null);

/** The output a request of that kind can be billed for: images at 1,000 tokens each, nothing for the other kinds. */
const workOut = (a: Shape | null | undefined, body: Record<string, unknown>): number => (a?.kind === 'image' ? imageCount(body) * IMAGE_TOKENS : 0);

/** How often a router reads the map of nodes again unless told otherwise (--refresh): each read re-checks every
 * enclave, so a claim that ran out or a node that left the chain stops getting sealed prompts by the next one. */
export const DEFAULT_REFRESH_SECS = 60;

export type RouterOptions = {
  port: number;
  host?: string;
  route: Route;
  minReputation: number;
  registry: Registry;
  channels: Channels;
  conn: Connection;
  refreshSecs?: number;
  /** How long a request whose nodes are all away may stay open while the router waits and goes round again (default
   * 8 seconds; 0 fails at once, as before). */
  patienceMs?: number;
  /** How many questions this router may ask of one node at the same time, each on a payment channel of its own
   * (doors.ts). Default 1. Only a node that says it answers several at once is asked so. */
  atOnce?: number;
  /** Paced answer frames from nodes on sealed requests, every so many ms (pace.ts); 0 turns it off. Default 100. */
  frameMs?: number;
  /** Keeps every chat answer in a file, signed by the computer that gave it (record.ts). Off unless asked. */
  record?: Recorder;
  /** Take the answer of an enclave behind a node word by word and not in one piece (behind.ts). Default off. */
  wordByWord?: boolean;
  /** Other routers whose notes on nodes this router reads (GET <peer>/orrery/notes) and shows beside its own record. */
  peers?: string[];
  /** A file of peer routers, one address a line (url or url#<key>), read again on every refresh: peers are added or
   * dropped by editing it, without a restart. Read beside `peers`. */
  peersFile?: string;
  /** Serve this router's own notes on nodes at /orrery/notes, for other routers to read. Off unless asked. */
  shareNotes?: boolean;
  /** For a node this router has not asked yet, start from what its peers saw it answer (notes.ts) instead of the neutral
   * guess. This router's own record replaces it as soon as there is one. Off unless asked: each router decides. */
  trustPeers?: boolean;
  /** Also read the routers its peers read (their /orrery/peers, up to MEET_MAX), each pinned to the key the peer saw
   * sign their notes. Off unless asked. */
  meetPeers?: boolean;
  /** How many routers --meet-peers may add (MEET_MAX unless told, 0 to 32). */
  meetMax?: number;
  /** Open a relay on this port (relay.ts): other routers reach listed nodes through it as their --proxy. Off unless asked. */
  relayPort?: number;
  /** Where the relay listens; every interface unless told otherwise. */
  relayHost?: string;
  /** How many connections one address may have open through the relay at once (16 unless told). */
  relayPerClient?: number;
  /** How many bytes a day the relay carries for other routers before it turns new connections away (--relay-max-mb);
   * no limit unless told. */
  relayMaxBytes?: number;
  /** Requests to nodes go through the least busy relay a signed peer offers (not full for today), looked at again at each
   * refresh and kept unless another is clearly less busy (STICKY_OPEN); with none, the nodes are reached as without it. Reads of the peers themselves never use the relay. */
  proxyViaPeers?: boolean;
  /** With --proxy-via-peers, requests to nodes are spread over every relay the signed peers offer (up to SPREAD_MAX), each
   * node always through the same one, so no single peer carries all of this router's traffic. */
  spreadRelays?: boolean;
  /** Listens on this UDP `[host:]port` for nodes on the same network saying where they are (--lan-listen). A node whose
   * listing's node key signed that is reached there, directly, and a listing heard this way is read on chain by address
   * even when the RPC's list leaves it out. */
  lanListen?: string;
  /** Says where this router's shared notes are on its own network (--lan-announce, with --share-notes): every 15 seconds,
   * signed with its session key, to this `host:port`, so routers there can read them. `lanUrl` is the address they read
   * it at: this computer's network address and the router's port unless given. */
  lanAnnounce?: string;
  lanUrl?: string;
  /** With --lan-listen, the routers heard on this network (each signed with its own key) are read as peers, pinned to that
   * key and counted like a router met through a peer (MET_WEIGHT), at most as many as --meet-max (--lan-peers). */
  lanPeers?: boolean;
  /** --lan-share-holders: GET /orrery/lan answers only routers that show they hold $OREY, the wallet's signature over this
   * router's key and a recent time with HOLDER_LANE_BP of the supply on chain; anyone else gets 403 holders_only. */
  lanShareHolders?: boolean;
  /** --lan-first: a node reached on this network is asked first for every model it serves. */
  lanFirst?: boolean;
  /** --newcomers <n>: one new conversation in n goes first to a node in its first days that costs no more than the
   * route's pick (newcomers.ts). None unless given here; orrery router and the embedded router give 10. */
  newcomers?: number;
  /** How many days a node counts as new for that: 7. */
  newcomerDays?: number;
  /** --local <url>: the model server on this computer (local.ts). A chat request for a model it lists is answered
   * there, with no channel, payment or seal; every other model goes to the network. */
  local?: string;
  /** --local-up-to <tokens>: a chat request bigger than this (prompt and max_tokens) goes to the network instead when a
   * node serves its model, so a long one does not land on a small model at home. */
  localUpTo?: number | string;
  /** --lan-only: requests go only to nodes reached on this network; with none for a model, the request is refused. */
  lanOnly?: boolean;
  /** --lan-models: /v1/models also lists `<model>:lan` for each model a node on this network serves, for clients that pick from the list. */
  lanModels?: boolean;
  /** --holder-models: /v1/models also lists `<model>:holder` for each model where this wallet gets its holder price, for clients that pick from the list. */
  holderModels?: boolean;
  /** --weights-models: /v1/models also lists `<model>:original` (and `<model>:open` where a node states a derived build) for each chat model whose weights a node states, and `<model>:root-<hex>` for each files root two or more nodes state, for clients that pick from the list. */
  weightsModels?: boolean;
  /** --private-models: /v1/models also lists `<model>:private` for each chat model a node in an enclave this router verified serves, for clients that pick from the list. */
  privateModels?: boolean;
  /** --holder-only: every request asks only the nodes that give this wallet its holder price, as if each named `:holder`;
   * a request with `x-orrery-holder-only: 0` goes past it. */
  holderOnly?: boolean;
  /** --keep-place: every request asks a busy node that keeps $OREY holders' places to hold this wallet's slot for its
   * next step, as if each said `x-orrery-keep-place: 1`; a request with `x-orrery-keep-place: 0` goes without. */
  keepPlace?: boolean;
  /** The relay carries traffic only from the addresses of this router's peers (--peer, --peers-file), as they resolve at
   * each refresh. Off unless asked: a relay is open to anyone who knows its port. */
  relayPeersOnly?: boolean;
  /** The relay carries only routers that show they hold $OREY (a wallet signature, checked on chain). */
  relayHoldersOnly?: boolean;
  log?: (line: string) => void;
  holders?: HolderBook;
  aliases?: Alias[];
  /** Never route to a listing above this, after any holder discount. A request can set its own with x-orrery-max-price. */
  maxPrice?: Ceiling;
  /** A dollar budget for every request that does not send its own x-orrery-max-cost. */
  maxCost?: string;
  /** Agent wallets: a spending limit per UTC day for each named agent (x-orrery-agent or the key agent/<name>), in
   * USDC base units. */
  agentCaps?: Map<string, bigint>;
  /** The models each named agent may use (--agent-models); an agent not named may use any. */
  agentModels?: Map<string, Set<string>>;
  /** The route each named agent's requests go by, whatever the request asks (--agent-route); --private-only still
   * comes first. */
  agentRoutes?: Map<string, Route>;
  /** The builds each named agent may be answered by (--agent-weights): original or open, as if its every request ended
   * in that suffix; a request asking for more keeps its own. */
  agentWeights?: Map<string, WeightsAsk>;
  /** How often to ask each node whether its model server answers (default 30 seconds). */
  healthSecs?: number;
  /** Private only: every request is sealed to an enclave this router verified, or refused. No route suffix or header
   * can turn it off, so a tool pointed at this router cannot send a prompt in the clear. */
  privateOnly?: boolean;
  /** --payment-inside: every request goes only to a node that reads the channel and the voucher inside the seal, or is
   * refused; no header can turn it off. */
  paymentInsideOnly?: boolean;
  /** --seal-secrets: a request whose text carries what looks like a credential (an API key, an access token, a private
   * key) goes sealed to an enclave this router verified, or is not sent. The value is never logged. */
  sealSecrets?: boolean;
  /** --seal-words: a request whose text mentions a term on this list goes sealed to a verified enclave, or is not sent. */
  sealWords?: SealTerm[];
  /** --keep none: the router writes no record of requests to disk: no log of answers (model, node, token counts, price),
   * no list of requests no node answered, no task budgets, no count of what each node was sent. Spend, task budgets and
   * agent caps count in memory while it runs. Its channels are kept, since they hold the money. */
  keep?: string;
  /** --keep-days: what the router writes about requests is deleted once it is older than this many days. */
  keepDays?: number;
  /** Where the router keeps its own count of each node (router/observed.json in its home), so a restart goes on from it. */
  observedPath?: string;
  /** Where the router keeps the notes its peers sent last (peer-notes.json), so that after a restart a peer that does not
   * answer at once still counts with what it signed, until those notes are an hour old. */
  peerNotesPath?: string;
};

/** What one client stream has seen so far, kept across providers so a dropped stream can be resumed. */
type StreamState = { started: boolean; stream: AnthropicStream | ResponsesStream | null; text: string; tools: boolean; id?: string; created?: number; routeMs?: number; frameMs?: number; drops?: { from: string; chars: number }[] };

/** Whether what keeps a node's models for $OREY holders right now is its holder hours of the day, not a holders-first
 * window. */
function inHolderHoursNow(e: Parameters<typeof opensToAllAt>[0], now: number): boolean {
  const listed = e.listedManifest;
  return !!listed && !holdersFirstNow(listed, now) && holderHoursEnd(listed.holderHours, now) !== null;
}

const isoOrNull = (at: string | null): string | null => {
  const t = at ? Date.parse(at) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

/** When a node in its holders-first window opens this model to every wallet, as an ISO time, or null. Null too when
 * it is the node's holder hours that keep it: that is hoursUntilOf. */
export function firstUntilOf(e: Parameters<typeof opensToAllAt>[0], model: string, now = Date.now()): string | null {
  return inHolderHoursNow(e, now) ? null : isoOrNull(nodeOpensToAllAt(e, model, now));
}

/** For a model a node keeps for $OREY holders only because it is in its holder hours: when they end and it opens to
 * every wallet again (ISO), or null. A node open to holders first is firstUntilOf instead. */
export function hoursUntilOf(e: Parameters<typeof opensToAllAt>[0], model: string, now = Date.now()): string | null {
  return inHolderHoursNow(e, now) ? isoOrNull(nodeOpensToAllAt(e, model, now)) : null;
}

export type Trip = {
  at: number;
  model: string;
  route: Route;
  provider: string;
  providerName: string;
  inputTokens: number;
  outputTokens: number;
  cost: string;
  ttftMs: number;
  totalMs: number;
  /** Which of the router's channels to the node paid for it, when that was not the first (doors.ts). */
  door?: number;
  /** Where the time went on this machine, stage by stage (see timing.ts). */
  ms?: Timing;
  sealed: boolean;
  /** For a sealed answer: the hardware this router verified before it encrypted the prompt, and the image it booted. */
  enclave?: { kind: string; image: string; verdict: string; checkedAt?: string; report?: string };
  /** The job an agent named for this request with x-orrery-task. */
  task?: string;
  /** The agent named for this request (x-orrery-agent or the key agent/<name>). */
  agent?: string;
  /** What kind of work the answer was, when it was not chat: embeddings, rerank or speech. */
  kind?: ModelKind;
  /** The request and answer were encrypted to the node's own key, so nothing between the two machines could read them. */
  wire?: boolean;
  /** How the request traveled and the way it went, as the answer's receipt says (x-orrery-privacy). */
  seal?: Seal;
  path?: Path;
  /** Which weights gave the answer, as the node states them for the model on its price list; 'none' when it states none. */
  weights?: AnsweredWeights;
  /** The root of the weight files the node states for the model; 'none' when it states none. */
  filesRoot?: string;
  /** The payment rode inside the seal. */
  inside?: boolean;
  /** Answered by a node at its address on this router's own network (--lan-listen), not at the one on chain. */
  lan?: boolean;
  /** Answered by a model the node keeps for $OREY holders (holdersOnly in its price list). */
  holdersOnly?: boolean;
  /** For an answer from a node in its holders-first window: when it opens to every wallet (ISO). */
  firstUntil?: string;
  /** For an answer from a node in its holder hours: when they end and it opens to every wallet (ISO). */
  hoursUntil?: string;
  /** How many requests without a holder price this one went ahead of at a busy node (its x-orrery-ahead). */
  ahead?: number;
  /** Carried by a peer relay past its daily limit because this wallet holds $OREY (the relay's x-orrery-relay-lane). */
  relayLane?: boolean;
  /** Answered in a slot the node keeps for $OREY holders while every other slot was answering (its x-orrery-kept-slot). */
  keptSlot?: boolean;
  /** Let in past the requests a minute a node takes from other wallets, for holding $OREY: that number (its
   * x-orrery-past-wallet-cap). */
  pastCap?: number;
  /** Sent a prompt past the context the node gives other wallets on the model, for holding $OREY: that context. */
  roomierThan?: number;
  /** Got an answer past the tokens out the node gives other wallets on the model, for holding $OREY: that number. */
  longerThan?: number;
  /** Answered by a node that keeps this wallet's place for its next step, for this many seconds (its x-orrery-place-held). */
  placeHeld?: number;
  /** Went back into a place a busy node kept for this wallet since its last step (its x-orrery-place-resumed). */
  placeResumed?: boolean;
  /** Asked first because it tied at the top of the route and its operator holds $OREY (x-orrery-operator-tiebreak). */
  operatorTiebreak?: boolean;
  /** Asked first because it was in its first week on the network and cost no more than the route's pick (x-orrery-newcomer). */
  newcomer?: boolean;
  /** Asked for with :holder on the model name (or x-orrery-holder-only): only nodes at this wallet's holder price could take it. */
  holderAsked?: boolean;
  /** Identifying fields the client attached and the router did not send on (names only, never the values). */
  withheld?: string[];
  fellThrough: number;
  resumed?: boolean;
  cacheKept?: boolean;
  off: number;
  /** What the node billed for this answer, and what the prices it listed on chain come to for the same tokens. */
  billed?: string;
  listed?: string;
  /** What the holder price took off this answer: the node's listed prices for the same tokens, less the holder price. */
  saved?: string;
  /** Paid in full at a node that lists a $OREY holder price: its top discount, and what that would have taken off. */
  couldOff?: number;
  couldSave?: string;
};

/** Private refusals that are not counted among the requests that found no verified enclave serving their model: a
 * :private request held by :root-… to files no enclave states, while an enclave does serve the model. */
const NOT_COUNTED = new WeakSet<Error>();

class Unserved extends Error {
  /** Headers that go out with the refusal, for what a caller should be able to read without parsing the message. */
  constructor(message: string, readonly status = 502, readonly code = 'no_provider', readonly headers: Record<string, string> = {}, readonly extra: Record<string, unknown> = {}) {
    super(message);
  }
}

/** A node whose every slot was answering turned the request away (503 busy) before anything was owed. Nothing went
 * wrong at that node: it is full for now, so the router asks the next one and counts nothing against it. `keptFree`:
 * slots it keeps for $OREY holders that stood free meanwhile, as the node said (x-orrery-holder-slot-free). `cap`: the
 * requests a minute the node takes from this wallet, when that is why it said busy (x-orrery-wallet-cap). */
class NodeFull extends Error {
  constructor(message: string, readonly keptFree = 0, readonly cap: { perMinute: number; holders: number } | null = null, readonly said: string | null = null) {
    super(message);
  }
}

/** A node that was told to stop turned the request away (503 stopping) before anything was owed: it is finishing the answers
 * it has. Nothing is counted against it; the next node is asked, and with no other the request waits as for a node that
 * restarts. */
class NodeStopping extends Error {}
/** The node took the request and its model server turned it away: only that model is rested. */
class ModelTurnedAway extends Error {}
/** The model server behind the node cannot let this model use tools, and the request hands it some. */
class NoToolsThere extends Error {}

/** The relay this router reaches nodes through (--proxy) turned the request away before any node saw it: busy, or not
 * listing that node yet. Nothing the node did, so nothing is counted against it and it is not cooled down. */
class RelayRefused extends Error {}

/** How long a node that said it was full is asked after the others, on every route. */
export const FULL_MS = 30_000;
/** How long questions for a node wait in one line after no other channel to it could be opened. */
const ONE_DOOR_MS = 10 * 60_000;

/** A wallet holding at least this share of $OREY's supply (basis points, 0.01%) rides a peer relay's holder lane. */
export const HOLDER_LANE_BP = 1n;
/** How long a router trusts what it read of a node operator's $OREY holding, for breaking a tie. */
export const OPERATOR_HOLDS_MS = 30 * 60_000;
/** How long a peer relay that could not be reached is passed over by --proxy-via-peers. */
export const RELAY_DOWN_MS = 5 * 60_000;
/** At most this many peer relays at once under --spread-relays. */
export const SPREAD_MAX = 8;
/** --proxy-via-peers moves off the relay in use only for one with at least this many fewer connections open. */
export const STICKY_OPEN = 2;
/** The relay choice after a relay could not be reached: matches no real choice, so the next refresh always chooses again. */
const RELAY_RECHOOSE = '\u0000rechoose';

/** What a job has spent and has left, as the headers every answer and every budget refusal under it carries. */
const taskHeaders = (t: { budget: bigint; spent: bigint; private?: boolean; images?: string[] }): Record<string, string> => ({
  'x-orrery-task-spent': usd(t.spent), 'x-orrery-task-left': usd(t.budget > t.spent ? t.budget - t.spent : 0n), ...(t.private ? { 'x-orrery-task-private': '1' } : {}),
  ...(t.images?.length ? { 'x-orrery-task-images': t.images.join(',') } : {}),
});
/** What an agent has spent today (UTC) and has left of its limit, on every answer and refusal under it. */
const agentHeaders = (a: { cap: bigint; spent: bigint }): Record<string, string> => ({
  'x-orrery-agent-spent': usd(a.spent), 'x-orrery-agent-left': usd(a.cap > a.spent ? a.cap - a.spent : 0n),
});

/** A node's name from its price list, as a header can carry it: printable ASCII as is (up to 80 characters), anything
 * else percent-encoded, so a name with a line break or an accent cannot break the answer. */
export function nameHeader(name: string | undefined): string {
  const n = (name ?? '').slice(0, 80);
  return /^[\x20-\x7e]*$/.test(n) && !n.includes('%') ? n : encodeURIComponent(n);
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/** The host part of a Host header: "localhost:7171" → "localhost", "[::1]:7171" → "[::1]". */
export function hostname(h: string | undefined): string {
  if (!h) return '';
  if (h.startsWith('[')) return h.slice(0, h.indexOf(']') + 1);
  return h.replace(/:\d+$/, '').toLowerCase();
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > 8 * 1024 * 1024) throw new Unserved('request too large', 413, 'too_large');
    parts.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}');
}

const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
};

/** What a peer met on this router's own network says it was met through. */
export const LAN_VIA = 'this network';

/** --proxy-via-peers with --proxy or --tor set: the peers' relays stand aside, so nothing goes straight to one. */
/** What the router says when --proxy-via-peers passes over the relays of routers met on this network: they share this
 * network's public address, so the nodes would see it anyway. */
export function lanRelaysLine(n: number): string {
  return `nodes: passed over ${n === 1 ? 'the relay' : `${n} relays`} of ${n === 1 ? 'a router' : 'routers'} met on this network: ${n === 1 ? 'it shares' : 'they share'} this network's public address, so the nodes would see it anyway`;
}

export function relaysAsideLine(label: string): string {
  return `--proxy-via-peers stands aside while ${label} is set: requests to nodes leave through it, never straight to a peer's relay, which would see this computer`;
}

/** A node that stopped answering at its address on this router's own network. */
export function lanDownLine(name: string, url: string, listed: string): string {
  return `${name} stopped answering on this network at ${url}: reached as listed (${listed}) for the next 5 min, then tried on this network again`;
}

/** How many slots kept for $OREY holders a busy node said stood free (x-orrery-holder-slot-free): a whole number, or 0. */
export function holderSlotsFree(header: string | null): number {
  const n = Number(header ?? '');
  return Number.isInteger(n) && n > 0 && n <= 1_024 ? n : 0;
}

/** The requests a minute a node takes from this wallet, when that is why it turned the request away as busy
 * (x-orrery-wallet-cap), and the higher number it takes from a wallet with its $OREY holder price
 * (x-orrery-holder-wallet-cap; 0 when it said none); null when it said neither. */
export function walletCapOf(perMinute: string | null, holders: string | null): { perMinute: number; holders: number } | null {
  const n = Number(perMinute ?? '');
  if (!Number.isInteger(n) || n < 1 || n > 100_000) return null;
  const h = Number(holders ?? '');
  return { perMinute: n, holders: Number.isInteger(h) && h > n && h <= 100_000 ? h : 0 };
}

/** "this wallet reached the 2 requests a minute the node takes from one wallet (5 from a wallet that gets its $OREY
 * holder price)". */
export function walletCapWhy(cap: { perMinute: number; holders: number }): string {
  return `this wallet reached the ${cap.perMinute.toLocaleString('en-US')} ${cap.perMinute === 1 ? 'request' : 'requests'} a minute the node takes from one wallet${cap.holders ? ` (${cap.holders.toLocaleString('en-US')} from a wallet that gets its $OREY holder price)` : ''}`;
}

/** Why a node without a full house said busy (x-orrery-busy): its model was not in memory yet, or its model server had
 * no room. Any other word is not passed on. */
export function busySaid(header: string | null): string | null {
  return header === 'loading' ? 'its model was still being read into memory' : header === 'server' ? 'its model server had no room for one more' : null;
}

/** Why a busy node turned the request away: every slot, every slot open to every wallet while slots kept for $OREY
 * holders stood free, or the requests a minute it takes from this wallet. */
export function nodeFullSaid(keptFree: number, cap: { perMinute: number; holders: number } | null = null, said: string | null = null): string {
  if (said) return `provider answered 503 (busy): ${said}`;
  if (cap) return `provider answered 503 (busy): ${walletCapWhy(cap)}`;
  if (!keptFree) return 'provider answered 503 (busy): every slot was answering';
  return `provider answered 503 (busy): every slot open to every wallet was answering, while ${keptFree === 1 ? 'a slot' : `${keptFree} slots`} kept for $OREY holders stood free`;
}

/** Added to a refusal when busy nodes kept a slot free for $OREY holders: where a wallet with the holder price had room. */
export function holderRoomNote(names: string[]): string {
  if (!names.length) return '';
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `; ${list} kept a slot free for wallets that get ${names.length === 1 ? 'its' : 'their'} $OREY holder price`;
}

/** A node first reached on this router's own network. */
export function lanLine(name: string, url: string, listed: string): string {
  return `${name} is on this network: its requests go to ${url} directly (listed on chain at ${listed}), checked by the node key on its listing`;
}

/** The key of an enclave this router has verified, and an error rather than a key for one it has not. */
function verifiedKey(e: ProviderEntry): Buffer {
  if (!e.tee?.verified) throw new Error('enclave not verified');
  return e.tee.enclaveKey;
}

export class Router {
  readonly stats: Stats;
  readonly affinity = new Affinity();
  readonly trips: Trip[] = [];
  private server: Server | null = null;
  private timer: NodeJS.Timeout | null = null;
  private healthTimer: NodeJS.Timeout | null = null;
  private tasks: TaskBook;
  /** --keep none: the answers and unanswered requests held in memory instead of written to disk. */
  private readonly keepNone: boolean;
  private answersInMemory: LoggedTrip[] = [];
  private unansweredInMemory: Unanswered[] = [];
  /** --keep none: the hardware reports answers were sealed under, held in memory instead of written to disk. */
  private reportsInMemory = new Map<string, KeptReport>();
  private taskOf = new WeakMap<ServerResponse, string>();
  private agents: AgentBook | null = null;
  private agentOf = new WeakMap<ServerResponse, string>();
  private holderAskedOf = new WeakSet<ServerResponse>();
  /** Requests sent with x-orrery-keep-place: 1, more steps of a long job to come: the node is asked to keep the place. */
  private keepPlaceOf = new WeakSet<ServerResponse>();
  private receiptOf = new WeakSet<ServerResponse>();
  /** Requests sent with x-orrery-card: 1, by the question they asked: the answer comes back with a signed card. */
  private cardAskedOf = new WeakMap<ServerResponse, string>();
  /** Requests sent with x-orrery-check: 1: the answer comes back held against what was sent with it (answercheck.ts). */
  private checkAskedOf = new WeakSet<ServerResponse>();
  /** Places nodes keep for this wallet's next step, by model: the node, and until when (from the end of the answer). */
  private places = new Map<string, { address: string; until: number; booked?: boolean }>();
  /** What the node said about the place, for the request that was just answered: read once the answer is done. */
  private placeSaid = new WeakMap<ServerResponse, { model: string; address: string; held: number }>();
  /** Whether the wallet that runs a node holds $OREY, by operator, and when that was read. */
  private operatorHeld = new Map<string, { holds: boolean; at: number }>();
  private operatorReading = new Map<string, Promise<boolean>>();
  /** Which owner was sent how much of a job that is to be read by several (x-orrery-scatter). */
  private scattered = new Scattered();
  /** The pairs whose tie the log has already explained, so it says each once. */
  private tieSaid = new Set<string>();
  /** Holder checks answered for apps since the router started, and how many found a holder. */
  private holderChecks = { answered: 0, holders: 0 };
  private newWallets = new NewWalletBudget();
  private holderChecksByApp = new Map<string, { answered: number; holders: number }>();
  /** The node a request went to first because its operator holds $OREY, when that broke a tie. */
  private tieWonOf = new WeakMap<ServerResponse, string>();
  /** The node in its first days a new conversation was put to ahead of the route's own pick. */
  private newcomerOf = new WeakMap<ServerResponse, string>();
  /** The kind of credential a request carried when --seal-secrets sealed it for that (anthropic-key, private-key, …). */
  private credentialOf = new WeakMap<ServerResponse, string>();
  /** Requests --seal-secrets sent sealed, and refused for want of a verified enclave, since the router started. */
  private secretsSealed = 0;
  private secretsRefused = 0;
  /** The line of the --seal-words list a request mentioned when that sealed it, and the counts as for --seal-secrets. */
  private listedOf = new WeakMap<ServerResponse, number>();
  private wordsSealed = 0;
  private wordsRefused = 0;
  /** Requests that had to go sealed and found no verified enclave serving their model, by model, since the router started. */
  private privateRefused = new PrivateRefusals();
  /** Nodes that turned away a request paid in headers since the last read of the map ("paymentInsideOnly": true). */
  private insideOnly = new InsideOnlyNodes();
  /** For each enclave node, what its last sealed chat answer since start said of its prompt cache: kept per wallet or not. */
  private promptCache = new Map<string, boolean>();
  /** What a node last said it sees of this router, asked through the proxy. Null with no proxy, or before asking. */
  private farSide: { node: string; address: string; also: string[]; givenAway: string | null; line: string; checkedAt: number } | null = null;
  private burnTimer: NodeJS.Timeout | null = null;
  private lookTimer: NodeJS.Timeout | null = null;
  private inflight = new Map<string, bigint>();
  /** Vouchers on their way to nodes: each is handed over right after its answer, without holding the answer up. */
  private handing = new Set<Promise<unknown>>();
  /** Requests for an answer that are being served now. */
  private answering = 0;
  /** One request at a time on each payment channel: its gate needs every earlier answer on it signed first. A router that
   * asks one node several questions at once (--at-once) does it on that many channels. */
  private readonly doors = new Doors((address) => this.atOnce(address));
  /** Nodes no other channel could be opened to a moment ago, and until when their questions wait in line instead. */
  private oneDoorUntil = new Map<string, number>();

  /** What keeps this router's prompts apart from other routers' in an enclave behind a node (behind.ts). */
  private readonly whose = randomBytes(32);

  /** How many questions this router asks of this node at once: as many as it was told to, where the node says it answers
   * that many, and one until the node has answered and been paid here once. */
  atOnce(address: string): number {
    const most = this.o.atOnce ?? 1;
    if (most < 2 || (this.oneDoorUntil.get(address) ?? 0) > Date.now()) return 1;
    const room = this.o.registry.entries.get(address)?.room ?? 1;
    return room > 1 && (this.o.channels.get(address)?.cumulative ?? 0n) > 0n ? Math.min(most, room) : 1;
  }

  /** Runs one question at a node's door, behind whoever is there already. `fn` is told which door, and pays there. */
  async inLane<T>(address: string, fn: (door: string) => Promise<T>): Promise<T> {
    if (this.busy(address)) this.sayRoom(address);
    for (;;) {
      const door = await this.doors.take(address);
      try {
        if (door === address || this.o.channels.get(door) || (await this.openDoor(address, door))) return await fn(door);
      } finally {
        this.doors.leave(door);
      }
    }
  }

  private readonly roomSaid = new Set<string>();
  /** The first time a question waits for a node that would have answered it beside the others, what to set is said. */
  private sayRoom(address: string): void {
    const e = this.o.registry.entries.get(address), room = e?.room ?? 1;
    if ((this.o.atOnce ?? 1) > 1 || room < 2 || this.roomSaid.has(address)) return;
    this.roomSaid.add(address);
    this.log(`a question waits for ${e!.manifest?.name ?? address.slice(0, 6)}, which says it answers ${room} at once: with --at-once ${Math.min(room, 4)} it would not, for another channel to that node with its own deposit`);
  }

  /** Opens another channel to a node that is answering on every one there is. False when it could not: no money for one,
   * or the node did not say where an old one stands. The question then waits its turn like before. */
  private async openDoor(address: string, door: string): Promise<boolean> {
    const name = this.o.registry.entries.get(address)?.manifest?.name ?? address.slice(0, 6);
    try {
      const ch = await this.o.channels.ensure(door, 1n);
      this.log(`${name} answers several questions at once: this router now has ${numberOf(door)} channels to it, $${usd(ch.deposit)} in the new one`);
      return true;
    } catch (e) {
      this.oneDoorUntil.set(address, Date.now() + ONE_DOOR_MS);
      this.log(`${name}: another channel to it could not be opened (${(e as Error).message.split('\n')[0].slice(0, 160)}); questions for it wait in line`);
      return false;
    }
  }

  private busy(address: string) {
    return this.doors.full(address);
  }
  /** Nodes that said every slot was answering, and until when they are asked after the others. */
  private fullUntil = new Map<string, number>();
  /** Per node that lists a cap on requests per wallet, when this router had each answer from it in the last minute. */
  private answeredBy = new Map<string, number[]>();
  /** How many answers this router had from a node in the last minute. */
  private answeredLastMinute(address: string, now = Date.now()): number {
    const a = this.answeredBy.get(address);
    if (!a) return 0;
    while (a.length && a[0] <= now - 60_000) a.shift();
    return a.length;
  }
  /** Per node, whether the last sealed answer it was asked to pace came back paced (pace.ts). */
  private pacedBy = new Map<string, boolean>();
  /** What each peer router said about the nodes, by the peer's address, as last read. */
  private peerNotes = new Map<string, Note[]>();
  /** Routers met through a peer (--meet-peers), as `url#key`, with the peer that introduced each. */
  private met = new Map<string, string>();
  /** Whether the last read of --peers-file failed, so the failure is said once and not on every refresh. */
  private peersFileUnread = false;
  /** The names --peers-file gives its peers, as it read last. */
  private peerNames = new Map<string, string | null>();
  /** The addresses this router's given peers resolve to, for --relay-peers-only. */
  private peerHosts = new Set<string>();
  /** The relay port each given peer says it runs (its /orrery/peers), by the peer's address. */
  private peerRelay = new Map<string, number | null>();
  /** How many connections each given peer's relay said it had open, at the last read. */
  private peerRelayOpen = new Map<string, number | null>();
  /** Whether each peer's relay says it is full for today. */
  private peerRelayFull = new Map<string, boolean | null>();
  /** Whether each peer's relay says it keeps carrying $OREY holders when full for today. */
  private peerRelayHolders = new Map<string, boolean | null>();
  /** Peer relays that carry $OREY holders only. */
  private peerRelayHoldersOnly = new Map<string, boolean | null>();
  /** The peer relay requests to nodes go through now (--proxy-via-peers), as its --proxy address, or null. */
  private usingPeerRelay: string | null = null;
  private usingPeerRelays: string[] = [];
  private asideSaid = false;
  /** Relays offered by routers met on this network that --proxy-via-peers passed over, and the count last logged. */
  private lanRelaysPassed = 0;
  private lanRelaysSaid = 0;
  /** --proxy-via-peers, or --spread-relays, which needs it. */
  private get viaPeers(): boolean {
    return !!(this.o.proxyViaPeers || this.o.spreadRelays);
  }
  private usingPeerRelayKey: string | null = null;
  /** Peer relays that could not be reached, and until when they are passed over. */
  private relayDownUntil = new Map<string, number>();
  /** When each peer was last tried, for the wait after missed reads (peerBackoffMs). */
  private peerTried = new Map<string, number>();
  /** How long each peer took to answer its notes the last time it answered, in ms. */
  private peerMs = new Map<string, number>();
  /** How far each peer's clock is from this router's, from the Date header on its notes (peer minus this router, in ms). */
  private peerClock = new Map<string, number>();
  /** Each peer's notes as they arrived, kept in --peerNotesPath so a restart picks them up again. */
  private peerRaw = new Map<string, unknown>();
  private peerRawSaved = '';
  private notesKept = false;
  /** Peers counted with the notes kept from before the restart, until they answer again. */
  private peerKept = new Set<string>();
  /** Who signed each peer's notes, and whether they were refused, for the status page. */
  private peerSaid = new Map<string, { by: string | null; signed: boolean; nodes: number; refused: string | null; at: number; missed: number }>();
  /** Sets what a peer said and logs the change when it is a different kind of answer from before (answering, refused,
   * not answering): one line when a peer starts answering, is refused, goes quiet or comes back, not one a refresh. */
  private setPeer(given: string, now: { by: string | null; signed: boolean; nodes: number; refused: string | null; at: number; missed: number }): void {
    const was = this.peerSaid.get(given);
    this.peerSaid.set(given, now);
    const kind = (p: typeof now | undefined) => (!p ? 'none' : p.refused ? `refused:${p.refused}` : p.at === 0 ? 'never' : p.missed > 0 ? 'quiet' : `ok:${p.by ?? ''}`);
    if (kind(was) === kind(now)) return;
    const url = given.split('#')[0];
    const via = this.met.get(given);
    const who = via ? `peer ${url} (met through ${via})` : `peer ${url}`;
    if (now.refused) this.log(`${who} refused: ${now.refused}`);
    else if (now.at === 0) this.log(`${who} has not answered yet`);
    else if (now.missed > 0) this.log(`${who} did not answer; its last notes are kept for up to an hour`);
    else this.log(`${who} answers: ${now.signed && now.by ? `signed by ${now.by.slice(0, 4)}\u2026${now.by.slice(-4)}` : 'unsigned'}, notes on ${now.nodes} node${now.nodes === 1 ? '' : 's'}`);
  }
  /** The relay other routers reach nodes through, when one was opened. */
  private relay: Relay | null = null;
  /** The model server on this computer, with --local. */
  private local: LocalServer | null = null;
  private log: (line: string) => void;

  constructor(private o: RouterOptions) {
    this.keepNone = keepNoneFrom(o.keep);
    this.stats = new Stats(this.keepNone ? undefined : o.observedPath);
    this.tasks = new TaskBook(1_000, this.keepNone ? null : home('router', 'tasks.json'));
    this.agents = new AgentBook(o.agentCaps ?? new Map(), this.keepNone ? null : home('router', 'trips.jsonl'));
    this.log = o.log ?? ((l) => console.log(l));
    if (o.localUpTo !== undefined && o.localUpTo !== '' && !o.local) throw new Error('--local-up-to goes with --local <url>, the model server it keeps long requests off');
    this.local = o.local ? new LocalServer(o.local, undefined, o.localUpTo) : null;
    o.registry.onLapsed ??= (e, ended) => this.log(claimLapsedLine(e.manifest?.name ?? e.address, ended));
    o.registry.onOpened ??= (e, until, model) => this.log(model ? modelOpenedLine(e.manifest?.name ?? e.address, model, until) : openedLine(e.manifest?.name ?? e.address, until, e.listedManifest?.holderHours));
    // Channels asks a node about a channel it lost track of sealed when the node reads payment inside the seal.
    o.channels.wireOf ??= (p) => {
      const e = o.registry.entries.get(p);
      return e?.wire ? { key: e.wire, inside: !!e.wireInside, mlkem: e.wireMlkem } : o.registry.pinned(p) ? 'missing' : null;
    };
    o.channels.rewire ??= (p) => o.registry.refreshWire(p);
    o.channels.note ??= (l) => this.log(l);
    // Peer exchange: the listings the peer routers named, for an RPC that will not list the program's accounts.
    o.registry.peerListings ??= () => [...this.peerNotes.values()].flat().map((n) => n.address);
    o.registry.onLanDown ??= (e) => {
      this.log(lanDownLine(e.manifest?.name ?? e.address, e.lan?.url ?? '?', e.lan?.listed ?? e.account.endpoint));
      this.lanSaid.delete(e.address);
      this.soonRefresh();
    };
  }

  /** Says once when the RPC's list of the program starts leaving out listings the peers named, and again when the count
   * changes. */
  private leftOutSaid = 0;
  private noteLeftOut(): void {
    const n = this.o.registry.rpcLeftOut;
    if (n === this.leftOutSaid) return;
    this.leftOutSaid = n;
    if (n) this.log(rpcLeftOutLine(n));
  }

  /** Nodes on this router's own network (--lan-listen), and the refresh a newly heard one brings forward. */
  private lan: LanListener | null = null;
  private lanTimer: NodeJS.Timeout | null = null;
  private lanRefreshedAt = 0;
  private lanSaid = new Set<string>();
  /** Requests answered by nodes at their address on this network since the router started. */
  private lanAnswered = 0;
  /** Of those, how many came at this wallet's $OREY holder price. */
  private lanHeld = 0;
  private lanSaved = 0n;
  /** Requests kept to this network (--lan-only, x-orrery-lan-only, :lan) refused because no node here could take them. */
  private lanRefused = 0;
  /** When this router started listening on its network (--lan-listen). */
  private lanSince = 0;
  /** Listings that routers met on this network passed on at the last read of them (GET /orrery/lan), still fresh here. */
  private lanShared = 0;
  /** Beacons routers met on this network passed on, at the last read, for listings not on this router's map: not taken. */
  private lanSharedUnlisted = 0;
  /** Shares read from routers met on this network, at the last read, not signed by the key each is pinned to: not taken. */
  private lanSharedRefused = 0;
  /** The routers met on this network whose last list was not signed by the key each is pinned to. */
  private lanShareRefusedBy = new Set<string>();
  private lanShareHoldersOnlyBy = new Set<string>();
  /** Routers met on this network that keep their map for $OREY holders and let this router's wallet in, at the last read. */
  private lanHolderInBy = new Set<string>();
  private lanHolderShared = 0;
  private lanHolderRefused = 0;
  /** Requests asked with the near route since the router started, and how many a node on this network answered. */
  private nearAsked = 0;
  private nearHere = 0;
  /** For each router met on this network: how many beacons it passed on at the last read of /orrery/lan, null when it did not answer. */
  private lanSharedBy = new Map<string, number | null>();
  /** Of those answered on this network, how many each node answered. */
  private lanAnsweredBy = new Map<string, number>();
  /** Of those, how many each node answered at this wallet's $OREY holder price. */
  private lanHeldBy = new Map<string, number>();
  private lanSavedBy = new Map<string, bigint>();

  /** Starts listening for nodes on this network, and refreshes the listings a second after a node is first heard (or at a
   * new address), so it is used without waiting for the next refresh; never more often than every 15 seconds, however
   * much the network says. */
  async startLan(spec: string): Promise<string> {
    const lan = new LanListener();
    const at = await lan.listen(spec);
    this.lan = lan;
    this.lanSince = Date.now();
    this.o.registry.lanBeacons = () => lan.fresh();
    lan.onRouter = () => {
      if (this.o.lanPeers) void this.readPeers();
    };
    lan.onNew = () => this.soonRefresh();
    this.log(`listening on ${at} (UDP) for nodes on this network: one whose listing's node key signs where it is gets its requests there, directly`);
    const hereOnly = lanListenHereLine(at);
    if (hereOnly) this.log(hereOnly);
    return at;
  }

  /** Stops listening for nodes on this network; the next refresh reaches them as listed again. */
  async stopLan(): Promise<void> {
    if (this.lanTimer) clearTimeout(this.lanTimer);
    this.lanTimer = null;
    this.lan?.close();
    this.lan = null;
    this.o.registry.lanBeacons = () => [];
    await this.o.registry.refresh().catch(() => undefined);
    this.o.registry.lanBeacons = undefined;
  }

  private lanAnnounceStop: (() => void) | null = null;
  private lanAnnouncing: Announcing | null = null;

  /** Says where this router's shared notes are on its network, from now on (see RouterOptions.lanAnnounce). Returns the
   * URL it gives, or null when it shares no notes. */
  startLanAnnounce(to: string, given?: string): string | null {
    if (!this.o.shareNotes) {
      this.log('--lan-announce says where this router\u2019s shared notes are, so it needs --share-notes; nothing is said on this network');
      return null;
    }
    const port = (this.server?.address() as { port: number } | null)?.port ?? this.o.port;
    const url = (given ?? `http://${networkAddress() ?? '127.0.0.1'}:${port}`).replace(/\/$/, '');
    const key = this.o.channels.session.publicKey.toBase58();
    const sign = signerOf(this.o.channels.session);
    this.lanAnnounceStop?.();
    const a: Announcing = { to, url, sent: 0, at: null };
    this.lanAnnouncing = a;
    this.lanAnnounceStop = announce(to, () => signRouterBeacon(key, url, Date.now(), sign), LAN_EVERY_MS, () => {
      a.sent++;
      a.at = Date.now();
    });
    const local = !given && /^(127\.|localhost$)/.test(this.o.host ?? '127.0.0.1');
    this.log(`saying where this router\u2019s notes are on its network to ${to} every ${LAN_EVERY_MS / 1000} s, signed with its key: routers there read them at ${url}${local ? ' (this router listens on this computer only: start it with --host 0.0.0.0 so they can)' : ''}`);
    return url;
  }

  stopLanAnnounce(): void {
    this.lanAnnounceStop?.();
    this.lanAnnounceStop = null;
    this.lanAnnouncing = null;
  }

  /** Refreshes the listings a second from now, and never more often than every 15 seconds: for what this network says. */
  private soonRefresh(): void {
    if (this.lanTimer) return;
    this.lanTimer = setTimeout(() => {
      this.lanTimer = null;
      this.lanRefreshedAt = Date.now();
      void this.o.registry.refresh().then(() => { this.noteLan(); this.notePrivate(); }, () => undefined);
    }, Math.max(1_000, this.lanRefreshedAt + 15_000 - Date.now()));
    this.lanTimer.unref?.();
  }

  /** The enclaves on the map as this router judged them at its last refresh, to say what changed at the next. */
  private privSeen: EnclaveAtStart[] | null = null;

  /** After each refresh of the map: says each node that started or stopped passing this router's checks for :private,
   * and where that leaves private inference. The first refresh only sets what the next is compared with. */
  private notePrivate(): void {
    const now: EnclaveAtStart[] = this.o.registry.offering().map((e) => ({ address: e.enclaved ? `${e.address}/${e.enclaved.by}` : e.address, name: e.manifest?.name ?? e.address.slice(0, 8), models: (e.manifest?.models ?? []).map((m) => m.id), tee: e.tee ? { verified: e.tee.verified, reason: e.tee.reason } : null }));
    if (this.privSeen) for (const line of privateChangeLines(this.privSeen, now, this.o.registry.keyMoved)) this.log(line);
    for (const k of settledKeyMoves(this.o.registry.keyMoved, now)) this.o.registry.keyMoved.delete(k);
    this.privSeen = now;
  }

  /** When reads of the map keep failing, the enclave checks this router holds grow old: past STALE_AFTER_READS missed
   * reads, an enclave that passed fails until a read works, and the change is said like any other. */
  private expireOldChecks(now = Date.now()): void {
    if (expireChecks(this.o.registry.everyEntry(), now, staleAfterMs(this.o.refreshSecs ?? DEFAULT_REFRESH_SECS))) this.notePrivate();
  }

  /** Says once for each node first reached on this network, with where it is listed. */
  private noteLan(): void {
    for (const e of this.o.registry.entries.values()) {
      if (!e.lan || this.lanSaid.has(e.address)) continue;
      this.lanSaid.add(e.address);
      this.log(lanLine(e.manifest?.name ?? e.address, e.lan.url, e.lan.listed));
    }
  }

  async start(): Promise<Server> {
    if (this.o.record) this.log(recordLine(this.o.record.path));
    if (this.keepNone) this.log(KEEP_NONE_LINE);
    else if (this.o.keepDays) {
      this.log(keepDaysLine(this.o.keepDays));
      this.forgetOld();
      this.forgetTimer = setInterval(() => this.forgetOld(), 3_600_000);
      this.forgetTimer.unref?.();
    }
    if (this.local) {
      await this.local.refresh();
      this.log(this.local.startLine());
    }
    if (this.o.lanListen) await this.startLan(this.o.lanListen);
    // The peers first: their notes name listings the first refresh can fall back on.
    await this.readPeers();
    await this.o.registry.refresh().catch((e) => this.log(`registry refresh failed: ${(e as Error).message}`));
    this.notePrivate();
    if (this.o.registry.discovery === 'peers') this.log(`this RPC does not list the program's accounts; found ${this.o.registry.entries.size} listings from the peer routers' notes, each read and checked on chain`);
    this.noteLan();
    if (this.o.registry.discovery === 'record') this.log(`this RPC does not list the program's accounts; found ${this.o.registry.entries.size} listings from this router's own record of the nodes it watched before, each read and checked on chain`);
    this.noteLeftOut();
    // The same tick reads this wallet's holder standing again, so a request finds it in memory and never waits for it.
    this.timer = setInterval(() => {
      void this.o.registry.refresh().then(() => { this.noteLeftOut(); this.noteLan(); this.notePrivate(); }, () => undefined).then(() => this.expireOldChecks());
      // The local model server's list is read again too: a model pulled into it is answered from the next tick.
      void this.local?.refresh();
      void this.standing(true);
      // The proxy is asked about again on the same tick: what it does to a request can change while the router runs.
      if (nodeProxy()) void this.checkProxy().catch(() => undefined);
      // And what the peer routers saw since the last tick.
      void this.readPeers();
    }, (this.o.refreshSecs ?? DEFAULT_REFRESH_SECS) * 1000);
    void this.readPeers();
    void this.o.registry.checkHealth().catch(() => undefined);
    void this.o.registry.checkBurnsFromConfig().catch(() => undefined);
    this.burnTimer = setInterval(() => void this.o.registry.checkBurnsFromConfig().catch(() => undefined), 5 * 60_000);
    this.healthTimer = setInterval(() => void this.o.registry.checkHealth().catch(() => undefined), (this.o.healthSecs ?? 30) * 1000);
    // A reading of the list asks every node who it is. Where that is seldom, the ones that were off are asked in between.
    if ((this.o.refreshSecs ?? DEFAULT_REFRESH_SECS) > LOOK_AGAIN_SECS) {
      this.lookTimer = setInterval(() => void this.o.registry.lookAgain().then((back) => {
        for (const a of back) this.log(`${this.o.registry.entries.get(a)?.manifest?.name ?? a.slice(0, 6)} answers again`);
      }, () => undefined), LOOK_AGAIN_SECS * 1000);
    }
    this.server = createServer((req, res) => void this.handle(req, res));
    await listenOn(this.server, this.o.port, this.o.host ?? '127.0.0.1', 'router');
    if (this.o.relayPort !== undefined) await this.startRelay(this.o.relayPort, this.o.relayHost);
    if (this.o.lanAnnounce) this.startLanAnnounce(this.o.lanAnnounce, this.o.lanUrl);
    return this.server;
  }

  /** Opens the relay: a listener apart from the router's own API, passing other routers' traffic on to the nodes listed
   * on chain and to nothing else. Returns the port it listens on. */
  async startRelay(port: number, host = '0.0.0.0'): Promise<number> {
    const relay = new Relay({ allowed: () => allowedTargets([...this.o.registry.entries.values()].filter((e) => e.account.active).map((e) => e.lan?.listed ?? e.account.endpoint)), perClient: () => this.o.relayPerClient ?? RELAY_PER_CLIENT, maxBytes: () => this.o.relayMaxBytes ?? 0, holder: (proof) => this.holderProof(proof), holdersOnly: () => !!this.o.relayHoldersOnly && !!this.o.holders, clientAllowed: (address) => !this.o.relayPeersOnly || this.peerHosts.has(address), log: (l) => this.log(l) });
    await listenOn(relay.server, port, host, 'router');
    this.relay = relay;
    const bound = (relay.server.address() as { port: number }).port;
    this.log(`relay open on ${host}:${bound}: other routers can reach the listed nodes through it with --proxy http://<this computer>:${bound} (up to ${relay.perClient} connections at a time for one address)`);
    return bound;
  }

  /** Reads every peer's notes on nodes (through the proxy when one is set). A peer that does not answer keeps what it
   * said last time and counts the reads it missed (`missed`); one that has never answered is shown with `at` 0, so a
   * mistyped or unreachable peer is said and not left out. One that answers with something that is not notes is
   * dropped. Nothing here changes routing: the notes are shown beside this router's own record, and each router
   * decides for itself. */
  async readPeers(): Promise<void> {
    await this.askPeers();
    if (this.o.relayPeersOnly) this.peerHosts = await this.resolvePeerHosts();
    const all = [...new Set([...this.givenPeers(), ...this.met.keys()])];
    // A peer no longer given (or no longer introduced) is forgotten, notes and all.
    const given = new Set(all);
    for (const k of [...this.peerNotes.keys()]) if (!given.has(k)) this.peerNotes.delete(k);
    for (const k of [...this.peerSaid.keys()]) if (!given.has(k)) this.peerSaid.delete(k);
    for (const k of [...this.peerTried.keys()]) if (!given.has(k)) this.peerTried.delete(k);
    for (const k of [...this.peerMs.keys()]) if (!given.has(k)) this.peerMs.delete(k);
    for (const k of [...this.peerClock.keys()]) if (!given.has(k)) this.peerClock.delete(k);
    for (const k of [...this.peerRaw.keys()]) if (!given.has(k)) this.peerRaw.delete(k);
    for (const k of [...this.peerKept]) if (!given.has(k)) this.peerKept.delete(k);
    if (!this.notesKept) {
      this.notesKept = true;
      this.keepFromBefore(all);
    }
    await Promise.all(all.map(async (given) => {
      // A peer that has missed three reads in a row is tried again only after a wait that grows with each miss.
      const wait = peerBackoffMs(this.peerSaid.get(given)?.missed ?? 0);
      if (wait && Date.now() - (this.peerTried.get(given) ?? 0) < wait) return;
      this.peerTried.set(given, Date.now());
      // A peer given as url#<key> is pinned to that router: its notes must be signed by that key.
      const [peer, pinned] = given.split('#');
      const t0 = performance.now();
      const sent = Date.now();
      const clock: { off: number | null } = { off: null };
      const j = await fetchPeer(`${peer.replace(/\/$/, '')}/orrery/notes`, { timeoutMs: 3_000 }).then((r) => {
        clock.off = clockOffsetMs(r.headers.get('date'), sent, Date.now());
        return r.ok ? r.json() : undefined;
      }).catch(() => undefined);
      if (j !== undefined) this.peerMs.set(given, Math.round(performance.now() - t0));
      if (j !== undefined && clock.off !== null) this.peerClock.set(given, clock.off);
      else this.peerClock.delete(given);
      if (j === undefined) {
        const was = this.peerSaid.get(given);
        this.setPeer(given, was ? { ...was, missed: was.missed + 1 } : { by: null, signed: false, nodes: 0, refused: null, at: 0, missed: 1 });
        return;
      }
      const read = readPeerNotes(j, pinned || undefined);
      if ('refused' in read) {
        this.peerNotes.delete(given);
        this.peerRaw.delete(given);
        this.peerKept.delete(given);
        this.setPeer(given, { by: null, signed: false, nodes: 0, refused: read.refused, at: Date.now(), missed: 0 });
        return;
      }
      this.peerNotes.set(given, read.nodes);
      this.peerRaw.set(given, j);
      this.peerKept.delete(given);
      this.setPeer(given, { by: read.by, signed: read.signed, nodes: read.nodes.length, refused: null, at: Date.now(), missed: 0 });
    }));
    // A peer that has not answered for over an hour: what it said last is let go of.
    for (const [given, said] of this.peerSaid) {
      if (said.refused === null && said.at > 0 && Date.now() - said.at > NOTES_MAX_AGE_MS) {
        this.peerNotes.delete(given);
        this.peerRaw.delete(given);
        this.peerKept.delete(given);
        this.setPeer(given, { ...said, nodes: 0, refused: 'no answer for over an hour; its last notes are let go of' });
      }
    }
    this.savePeerNotes();
    await this.choosePeerRelay();
  }

  /** On the first read after a start: the notes each peer sent before the restart, from --peerNotesPath, checked again
   * and used while under an hour old, so a peer that is down right now still counts with what it signed. */
  private keepFromBefore(all: string[]): void {
    const path = this.o.peerNotesPath;
    if (!path || !existsSync(path)) return;
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      return;
    }
    const kept = keptPeerNotes(text, all);
    for (const [given, k] of kept) {
      this.peerRaw.set(given, k.raw);
      this.peerNotes.set(given, k.read.nodes);
      this.peerKept.add(given);
      this.setPeer(given, { by: k.read.by, signed: k.read.signed, nodes: k.read.nodes.length, refused: null, at: k.at, missed: 0 });
    }
    if (kept.size) this.log(`peers: picked up the notes of ${kept.size} peer${kept.size === 1 ? '' : 's'} from before the restart, signatures checked again; each is let go of an hour after its peer wrote it`);
  }

  /** Keeps each peer's notes as they arrived in --peerNotesPath, written only when they changed. */
  private savePeerNotes(): void {
    const path = this.o.peerNotesPath;
    if (!path) return;
    const text = JSON.stringify(Object.fromEntries(this.peerRaw));
    if (text === this.peerRawSaved || (!this.peerRaw.size && !existsSync(path))) return;
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(`${path}.tmp`, text);
      renameSync(`${path}.tmp`, path);
      this.peerRawSaved = text;
    } catch (e) {
      this.log(`peers: could not keep their notes in ${path}: ${(e as Error).message}`);
    }
  }

  /** A router's proof that it holds $OREY, sent to this router's relay: its wallet's signature over this router's key and a
   * time within two minutes, and the wallet holding at least HOLDER_LANE_BP of the supply on chain. */
  private async holderProof(proof: string, message: (key: string, ms: number) => Uint8Array = holderProofMessage): Promise<boolean> {
    if (!this.o.holders) return false;
    const [wallet, msText, sig] = proof.split('.');
    const ms = Number(msText);
    if (!wallet || !sig || !Number.isFinite(ms) || Math.abs(Date.now() - ms) > 120_000) return false;
    try {
      if (!ed25519Verify(bs58.decode(wallet), message(this.o.channels.session.publicKey.toBase58(), ms), Buffer.from(sig, 'base64url'))) return false;
      const s = await this.o.holders.standing(new PublicKey(wallet));
      return !!s && s.balance > 0n && s.balance * 10_000n >= s.supply * HOLDER_LANE_BP;
    } catch {
      return false;
    }
  }

  /** --proxy-via-peers: the least busy relay a signed peer offers and that is not full for today, as http://<the peer's
   * host>:<relay port>, becomes the route to the nodes; the router logs each change once. */
  private async choosePeerRelay(): Promise<void> {
    type Pick = { url: string; peer: string; open: number | null; ms: number | null; by: string | null; holderLane: boolean; prove: boolean };
    let pick: Pick | null = null;
    let picks: Pick[] = [];
    // With --proxy or --tor set, requests leave through it and never straight to a peer's relay, which would see this
    // computer: --proxy-via-peers stands aside, and the router says so once.
    const aside = this.viaPeers && !!nodeProxy();
    if (aside && !this.asideSaid) this.log(relaysAsideLine(nodeProxy()!.label));
    this.asideSaid = aside;
    if (!this.viaPeers || aside) this.lanRelaysPassed = 0;
    if (this.viaPeers && !aside) {
      const held = await this.standing();
      const holder = !!held && held.balance > 0n && held.balance * 10_000n >= held.supply * HOLDER_LANE_BP;
      let passedOnLan = 0;
      const offers = [...this.peerSaid].flatMap(([given, p]) => {
        const base = given.split('#')[0].replace(/\/$/, '');
        const port = this.peerRelay.get(base);
        const full = !!this.peerRelayFull.get(base);
        const lane = holder && !!this.peerRelayHolders.get(base);
        const onlyHolders = !!this.peerRelayHoldersOnly.get(base);
        if (!port || p.refused || p.at === 0 || !p.signed || (full && !lane) || (onlyHolders && !holder)) return [];
        if (this.met.get(given) === LAN_VIA) {
          passedOnLan++;
          return [];
        }
        let host: string;
        try {
          host = new URL(base).hostname;
        } catch {
          return [];
        }
        if ((this.relayDownUntil.get(`http://${host}:${port}`) ?? 0) > Date.now()) return [];
        return [{ url: `http://${host}:${port}`, peer: base, open: this.peerRelayOpen.get(base) ?? null, ms: this.peerMs.get(given) ?? null, by: p.by, holderLane: full && lane, prove: lane || onlyHolders }];
      });
      this.lanRelaysPassed = passedOnLan;
      if (passedOnLan && passedOnLan !== this.lanRelaysSaid) this.log(lanRelaysLine(passedOnLan));
      this.lanRelaysSaid = passedOnLan;
      offers.sort(relayOrder);
      picks = offers.slice(0, this.o.spreadRelays ? SPREAD_MAX : 1);
      // One relay at a time stays with the relay in use while it can still take the router, unless another is clearly less
      // busy: the fewer peers ever carry this router's traffic, the less any of them can piece together.
      const inUse = !this.o.spreadRelays && this.usingPeerRelay ? offers.find((o) => o.url === this.usingPeerRelay) : undefined;
      if (inUse && picks[0] && inUse !== picks[0] && inUse.holderLane === picks[0].holderLane && (inUse.open ?? 0) - (picks[0].open ?? 0) < STICKY_OPEN) picks = [inUse];
      pick = picks[0] ?? null;
    }
    const next = picks.length ? picks.map((p) => `${p.url}${p.holderLane ? ' (holders)' : ''}`).join(', ') : null;
    if (next === this.usingPeerRelayKey) return;
    const was = this.usingPeerRelay;
    this.usingPeerRelayKey = next;
    this.usingPeerRelay = pick?.url ?? null;
    this.usingPeerRelays = picks.map((p) => p.url);
    const signer = this.o.channels.walletSigner();
    const owner = this.o.channels.owner()?.toBase58();
    const proofFor = (by: string | null) => (signer && owner && by ? () => {
      const ms = Date.now();
      return { [HOLDER_HEADER]: `${owner}.${ms}.${Buffer.from(signer(holderProofMessage(by, ms))).toString('base64url')}` };
    } : undefined);
    setNodeRelays(picks.map((p) => ({ ...parseProxy(p.url), ...(p.prove && proofFor(p.by) ? { extra: proofFor(p.by)! } : {}) })), (relay, err) => this.relayDown(`http://${relay.host}:${relay.port}`, err.message.replace(/^.*?: /, '')));
    if (picks.length > 1) this.log(`nodes: spread over ${picks.length} peer relays (--spread-relays), each node always through the same one: ${picks.map((p) => p.url).join(', ')}; no single peer sees all of this router's traffic`);
    else if (pick) this.log(`nodes: reached through the relay of peer ${pick.peer} (${pick.url}${pick.holderLane ? ', full for today and carrying $' + TICKER + ' holders' : pick.open !== null ? `, ${pick.open} open` : ''}); the nodes see that router, not this computer`);
    else if (was && this.viaPeers) this.log(`nodes: no peer relay can take connections now; the nodes are reached ${nodeProxy() ? 'through --proxy' : 'directly'}`);
  }

  /** Seconds this peer's relay is still passed over for, having not been reached; null when it is not. */
  private relayDownFor(given: string): number | null {
    const base = given.split('#')[0].replace(/\/$/, '');
    const port = this.peerRelay.get(base);
    if (!port) return null;
    let host: string;
    try {
      host = new URL(base).hostname;
    } catch {
      return null;
    }
    const left = (this.relayDownUntil.get(`http://${host}:${port}`) ?? 0) - Date.now();
    return left > 0 ? Math.ceil(left / 1000) : null;
  }

  /** The peer relay in use could not be reached: the request that found out went the router's own way, the relay is passed
   * over for RELAY_DOWN_MS, and the log says so once. */
  private relayDown(url: string, why: string): void {
    this.relayDownUntil.set(url, Date.now() + RELAY_DOWN_MS);
    if (!this.usingPeerRelays.includes(url)) return;
    this.usingPeerRelays = this.usingPeerRelays.filter((u) => u !== url);
    this.usingPeerRelay = this.usingPeerRelays[0] ?? null;
    // Not null: null means "no relay chosen", and the next choice must run even if it finds none, or the relays left
    // in use would stay in use unseen.
    this.usingPeerRelayKey = RELAY_RECHOOSE;
    if (this.usingPeerRelays.length) return this.log(`nodes: the peer relay ${url} could not be reached (${why}); that request went ${nodeProxy() ? 'through --proxy' : 'directly'}, the nodes are spread over the ${this.usingPeerRelays.length} other peer relay${this.usingPeerRelays.length === 1 ? '' : 's'}, and that relay is passed over for ${RELAY_DOWN_MS / 60_000} min`);
    this.log(`nodes: the peer relay ${url} could not be reached (${why}); requests go ${nodeProxy() ? 'through --proxy' : 'directly'} and that relay is passed over for ${RELAY_DOWN_MS / 60_000} min`);
  }

  /** How many routers --meet-peers may add: --meet-max, or MEET_MAX, kept between 0 and 32. */
  private meetMax(): number {
    const n = this.o.meetMax;
    return n === undefined || !Number.isFinite(n) ? MEET_MAX : Math.max(0, Math.min(32, Math.floor(n)));
  }

  /** The addresses of the peers this router was given, each host looked up (an address stays as it is); a host that does
   * not resolve adds nothing. */
  private async resolvePeerHosts(): Promise<Set<string>> {
    const hosts = [...new Set(this.givenPeers().map((g) => { try { return new URL(g.split('#')[0]).hostname.replace(/^\[|\]$/g, ''); } catch { return ''; } }).filter(Boolean))];
    const out = new Set<string>();
    await Promise.all(hosts.map(async (h) => {
      if (isIP(h)) return void out.add(plainAddress(h));
      for (const a of await lookup(h, { all: true }).catch(() => [])) out.add(plainAddress(a.address));
    }));
    return out;
  }

  /** The peers this router was given: --peer, and the lines of --peers-file as the file reads now (a file that cannot be
   * read gives none, and the router says so once). */
  private givenPeers(): string[] {
    let fromFile: string[] = [];
    if (this.o.peersFile) {
      try {
        this.peerNames = peersFileNames(readFileSync(this.o.peersFile, 'utf8'));
        fromFile = [...this.peerNames.keys()];
        this.peersFileUnread = false;
      } catch (e) {
        if (!this.peersFileUnread) this.log(`the peers file ${this.o.peersFile} could not be read (${(e as Error).message}); reading only the --peer list until it can`);
        this.peersFileUnread = true;
      }
    }
    return [...new Set([...(this.o.peers ?? []), ...fromFile])];
  }

  /** Asks each given peer what it says at /orrery/peers: the relay it runs, if any (kept per peer, so the status can say
   * which peers this router could use as its --proxy), and, with --meet-peers, which routers it reads; a router met that
   * way is then asked only about its relay. Of those, up to
   * MEET_MAX are kept, each pinned to the key that peer saw sign their notes, so a router met this way is read only if
   * that same router signs. A peer that does not answer keeps what it said before; routers already given, and
   * introductions of this router itself (its own key), are left out. */
  private async askPeers(): Promise<void> {
    const bases = [...new Set(this.givenPeers().map((g) => g.split('#')[0].replace(/\/$/, '')))];
    const known = new Set(bases);
    const own = this.o.channels.session.publicKey.toBase58();
    const ask = (base: string) => fetchPeer(`${base}/orrery/peers`, { timeoutMs: 3_000 }).then((r) => (r.ok ? r.json() : r.status === 404 ? null : undefined)).catch(() => undefined);
    const keepRelay = (base: string, j: unknown) => {
      if (j === undefined) return;
      this.peerRelay.set(base, readRelayPort(j));
      this.peerRelayOpen.set(base, readRelayOpen(j));
      this.peerRelayFull.set(base, readRelayFull(j));
      this.peerRelayHolders.set(base, readRelayHolders(j));
      this.peerRelayHoldersOnly.set(base, readRelayHoldersOnly(j));
    };
    const heard = await Promise.all(bases.map(async (base) => ({ base, j: await ask(base) })));
    for (const { base, j } of heard) keepRelay(base, j);
    const asked = new Set(bases);
    const before = new Map(this.met);
    const onLan = this.lanMet(known, own);
    if (!this.o.meetPeers) {
      this.met = new Map(onLan);
    } else {
      const next = new Map<string, string>(onLan);
      for (const { base, j } of heard) {
        const named = j === undefined ? [...this.met].filter(([, via]) => via === base).map(([k]) => k) : readIntroductions(j);
        for (const k of named) {
          const [url, by] = k.split('#');
          if (known.has(url) || by === own || next.has(k) || next.size >= this.meetMax()) continue;
          next.set(k, base);
        }
      }
      this.met = next;
    }
    for (const [k, via] of this.met) {
      if (before.has(k)) continue;
      const [url, by] = k.split('#');
      this.log(`met ${url} ${via === LAN_VIA ? 'on this network' : `through ${via}`}, pinned to ${by.slice(0, 4)}\u2026${by.slice(-4)}`);
    }
    // A router met through a peer (or on this network) is asked only which relay it runs: who it reads is never taken
    // from it, so every router this one reads stays at most two steps away.
    const metBases = [...new Set([...this.met.keys()].map((k) => k.split('#')[0].replace(/\/$/, '')))].filter((b) => !known.has(b));
    const metHeard = await Promise.all(metBases.map(async (base) => ({ base, j: await ask(base) })));
    for (const { base, j } of metHeard) keepRelay(base, j);
    // Routers met on this network share the nodes they heard there: their own beacons, each checked like one heard here.
    // Each router met here is pinned to the key its beacons are signed with; its share is read only when that key signed it.
    const lanPeers = [...new Map([...this.met].filter(([k, via]) => via === LAN_VIA && k.includes('#')).map(([k]) => [k.split('#')[0].replace(/\/$/, ''), k.split('#')[1]] as [string, string])).entries()];
    if (this.lan && lanPeers.length) {
      // A router that keeps its list for $OREY holders (--lan-share-holders) is shown this router's wallet's proof, made for
      // that router's key only.
      const signer = this.o.channels.walletSigner();
      const owner = this.o.channels.owner()?.toBase58();
      const holderHeaders = (key: string): Record<string, string> => {
        if (!signer || !owner) return {};
        const ms = Date.now();
        return { [HOLDER_HEADER]: `${owner}.${ms}.${Buffer.from(signer(lanHolderProofMessage(key, ms))).toString('base64url')}` };
      };
      const fetched = await Promise.all(lanPeers.map(([base, key]) => fetchPeer(`${base}/orrery/lan`, { timeoutMs: 3_000, headers: holderHeaders(key) }).then(async (r) => ({ base, key, j: r.ok ? await r.json() : null, holdersOnly: r.status === 403 && ((await r.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code === 'holders_only' })).catch(() => ({ base, key, j: null, holdersOnly: false }))));
      this.lanShareHoldersOnlyBy = new Set(fetched.filter((x) => x.holdersOnly).map((x) => x.base));
      const now = Date.now();
      const shared = fetched.map((x) => ({ ...x, ok: x.j !== null && lanShareSigned(x.j, x.key, now) }));
      const said = new Set<string>();
      this.lanSharedBy = new Map(shared.map(({ base, j, ok }) => [base, j === null ? null : ok ? readLanShare(j).length : 0]));
      this.lanSharedRefused = shared.filter((x) => x.j !== null && !x.ok).length;
      this.lanShareRefusedBy = new Set(shared.filter((x) => x.j !== null && !x.ok).map((x) => x.base));
      this.lanHolderInBy = new Set(shared.filter((x) => x.ok && (x.j as { holdersOnly?: unknown }).holdersOnly === true).map((x) => x.base));
      let unlisted = 0;
      for (const { base, j, ok } of shared) for (const b of ok ? readLanShare(j) : []) {
        // Only listings on this router's map: a router passing on made-up listings cannot fill the room's view.
        if (!this.o.registry.entries.has(b.listing)) {
          unlisted++;
          continue;
        }
        this.lan.take(JSON.stringify(b), Date.now(), base);
        said.add(b.listing);
      }
      const fresh = new Set(this.lan.fresh().map((b) => b.listing));
      this.lanShared = [...said].filter((l) => fresh.has(l)).length;
      this.lanSharedUnlisted = unlisted;
    } else {
      this.lanSharedBy.clear();
      this.lanShareHoldersOnlyBy.clear();
      this.lanHolderInBy.clear();
    }
    for (const b of metBases) asked.add(b);
    for (const m of [this.peerRelay, this.peerRelayOpen, this.peerRelayFull, this.peerRelayHolders]) for (const k of [...m.keys()]) if (!asked.has(k)) m.delete(k);
  }

  /** With --lan-peers, the routers heard on this network as peers to read, each pinned to the key that signed its beacon,
   * leaving out this router itself and routers already given; at most --meet-max of them. */
  private lanMet(known: Set<string>, own: string): [string, string][] {
    if (!this.o.lanPeers || !this.lan) return [];
    return this.lan.routersHeard().filter((r) => r.router !== own && !known.has(r.url)).slice(0, this.meetMax()).map((r) => [`${r.url}#${r.router}`, LAN_VIA]);
  }

  /** With --trust-peers, where a node this router has no record of starts: what the peers saw it answer, a peer this
   * router was given counting in full and a router met through one counting half, each less as its notes age past ten
   * minutes (peerPrior, peerFreshness). Only signed notes count:
   * unsigned ones are shown beside the record, but anyone on the way could have written them, so they steer nothing. */
  priorOf(e: ProviderEntry): number | null {
    if (!this.o.trustPeers) return null;
    const now = Date.now();
    const seen = [...this.peerNotes].filter(([given]) => this.peerSaid.get(given)?.signed === true).flatMap(([given, list]) => list.filter((n) => n.address === e.address).map((n) => ({ weight: this.peerWeight(given, now), sent: n.sent, answered: n.answered })));
    return peerPrior(seen);
  }

  /** How much a peer's notes count under --trust-peers: in full for a peer this router was given, MET_WEIGHT for one met
   * through a peer, each times how fresh the notes are. */
  private peerWeight(given: string, now = Date.now()): number {
    return (this.met.has(given) ? MET_WEIGHT : 1) * peerFreshness(now - this.notesWritten(given));
  }

  /** For the status: with --trust-peers on, how much a signed peer's notes count now (two decimals), else null. */
  private peerSay(given: string, now = Date.now()): number | null {
    const p = this.peerSaid.get(given);
    if (!this.o.trustPeers || !p || !p.signed || p.refused || p.at === 0) return null;
    return Math.round(this.peerWeight(given, now) * 100) / 100;
  }

  /** When a peer wrote the notes this router holds of it: the time in the notes, or when they were read. */
  private notesWritten(given: string): number {
    const at = (this.peerRaw.get(given) as { at?: unknown } | undefined)?.at;
    return typeof at === 'number' ? at : this.peerSaid.get(given)?.at ?? 0;
  }

  /** With a proxy set, asks a node what address it sees of this router and keeps the answer for the status page.
   * `givenAway` is this computer's own public address when the node saw it anyway; while it is set nothing is sent.
   * A check that no node answers changes nothing: what was last learned stands. */
  async checkProxy(own: string[] = ownAddresses(), counts: (a: string) => boolean = isPublic): Promise<{ line: string; givenAway: string | null } | null> {
    const proxy = nodeProxy();
    if (!proxy) {
      this.farSide = null;
      return null;
    }
    const said = await askSeen(this.o.registry.usable().filter((e) => e.manifest).map((e) => ({ name: e.manifest!.name, endpoint: e.account.endpoint })));
    if (!said) return { line: seenSays(null, null, proxy, own).detail, givenAway: this.farSide?.givenAway ?? null };
    const away = givenAway(said.seen, own, counts);
    const line = seenSays(said.name, said.seen, proxy, own).detail;
    if (away && this.farSide?.givenAway !== away) this.log(`${said.name} sees ${away}, this computer's own address, through the proxy at ${proxy.label}: nothing is sent until that stops`);
    this.farSide = { node: said.name, address: said.seen.address, also: seenAddresses(said.seen).filter((a) => a !== said.seen.address), givenAway: away, line, checkedAt: Date.now() };
    return { line, givenAway: away };
  }

  /** This router's wallet's share of the network token, or null when there is no wallet, no token yet, or no RPC. */
  async standing(force = false): Promise<Standing | null> {
    const owner = this.o.channels.owner();
    if (!owner || !this.o.holders) return null;
    try {
      return await this.o.holders.standing(owner, force);
    } catch {
      return null;
    }
  }

  private async offOf(): Promise<(e: ProviderEntry) => number> {
    const s = await this.standing();
    if (!s) return () => 0;
    const off = (e: ProviderEntry) => tierOff(e.manifest?.holder?.tiers, s.balance, s.supply);
    this.noteHolderPrices(off);
    return off;
  }

  /** What each node on the map took off for this wallet's $OREY when the router last looked, and what changed since,
   * newest last. Worked out whenever the router reads the holder prices anyway, so it asks nothing more of the chain.
   * The first look only sets what is known: a router just started has nothing new to say. */
  private holderKnown: Map<string, number> | null = null;
  private holderNews: { at: number; line: string }[] = [];
  private noteHolderPrices(off: (e: ProviderEntry) => number): void {
    const now = new Map<string, { off: number; name: string; models: string[]; holdersOnly: string[] }>();
    for (const e of this.o.registry.usable()) now.set(e.address, { off: off(e), name: e.manifest?.name ?? `${e.address.slice(0, 6)}\u2026`, models: [...new Set(e.manifest?.models.map((m) => m.id) ?? [])].sort(), holdersOnly: [...new Set(e.manifest?.models.filter((m) => m.holdersOnly).map((m) => m.id) ?? [])].sort() });
    if (this.holderKnown) {
      for (const line of holderPriceNews(this.holderKnown, now, TICKER)) {
        this.log(line);
        this.holderNews.push({ at: Date.now(), line });
      }
      this.holderNews = this.holderNews.slice(-5);
    }
    const known = this.holderKnown ?? new Map<string, number>();
    for (const [address, n] of now) known.set(address, n.off);
    this.holderKnown = known;
  }

  /** Waits, for at most `maxMs`, until no answer is being served and every voucher on its way to a node has been
   * handed over, and returns how many are still out. A router that is told to stop calls this first: a node left
   * owed for an answer it holds no signature for cannot be picked back up by a router that lost its records. */
  async drain(maxMs = 5_000): Promise<number> {
    const until = Date.now() + maxMs;
    while ((this.answering > 0 || this.handing.size > 0) && Date.now() < until) {
      await Promise.race([Promise.allSettled([...this.handing]), new Promise((r) => setTimeout(r, 50))]);
      if (this.answering > 0) await new Promise((r) => setTimeout(r, 50));
    }
    await this.o.record?.written();
    return this.answering + this.handing.size;
  }

  /** --keep-days: one pass over the home folder, said in the log when it deleted anything. */
  private forgetTimer: NodeJS.Timeout | null = null;
  private forgetOld(): void {
    try {
      const f = forgetOlder(home('router'), this.o.keepDays!);
      if (f.answers + f.unanswered + f.reports) this.log(forgotLine(f, this.o.keepDays!));
    } catch {
      // What could not be deleted now is tried again in an hour.
    }
  }

  close(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (this.forgetTimer) clearInterval(this.forgetTimer);
    if (this.healthTimer) clearInterval(this.healthTimer);
    if (this.lookTimer) clearInterval(this.lookTimer);
    if (this.lanTimer) clearTimeout(this.lanTimer);
    this.stopLanAnnounce();
    this.lan?.close();
    this.relay?.server.close();
    if (this.burnTimer) clearInterval(this.burnTimer);
    return new Promise((r) => (this.server ? this.server.close(() => r()) : r()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://x');
    url.pathname = apiPath(url.pathname);
    const origin = req.headers.origin;
    if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return send(res, 403, { error: { code: 'origin', message: 'the router only answers this computer' } });
    // A page on some other site that points its own domain at 127.0.0.1 (DNS rebinding) would read this router with no
    // Origin header; the Host header still names that domain, so a router listening on this computer only answers
    // requests addressed to this computer.
    if (LOOPBACK_HOSTS.has(this.o.host ?? '127.0.0.1') && !LOOPBACK_HOSTS.has(hostname(req.headers.host))) return send(res, 403, { error: { code: 'host', message: 'the router only answers requests addressed to this computer' } });
    if (req.method === 'POST') {
      this.answering += 1;
      res.once('close', () => (this.answering -= 1));
    }
    try {
      if (req.method === 'GET' && url.pathname === '/v1/models') return this.models(res, ['1', 'true'].includes(url.searchParams.get('holder_perks') ?? ''), url.searchParams.get('holder_only') === '0', url.searchParams.get('private_only') === '0');
      if (req.method === 'POST' && url.pathname === '/v1/chat/completions') return await this.chat(req, res);
      if (req.method === 'POST' && url.pathname === '/v1/messages') return await this.messages(req, res);
      if (req.method === 'POST' && url.pathname === '/v1/responses') return await this.responses(req, res);
      if (req.method === 'POST' && url.pathname === '/v1/embeddings') return await this.embeddings(req, res);
      if (req.method === 'POST' && url.pathname === '/v1/rerank') return await this.rerank(req, res);
      if (req.method === 'POST' && url.pathname === '/v1/audio/speech') return await this.speech(req, res);
      if (req.method === 'POST' && url.pathname === '/v1/images/generations') return await this.images(req, res);
      if (req.method === 'POST' && url.pathname === '/v1/messages/count_tokens') return send(res, 200, { input_tokens: estimateInputTokens(toOpenAI(await readJson(req))) });
      if (req.method === 'GET' && url.pathname === '/orrery/status') return await this.status(res);
      if (req.method === 'POST' && url.pathname === '/orrery/book') return await this.bookAhead(req, res);
      // A holder check for apps: a wallet's signature over the app's name and a recent time, and its $OREY on chain.
      if (req.method === 'POST' && url.pathname === '/orrery/holder-check') return await this.holderCheck(req, res);
      // This router's own notes on nodes, for other routers: only when it was started to share them.
      if (req.method === 'GET' && url.pathname === '/orrery/notes') {
        if (!this.o.shareNotes) return send(res, 404, { error: { code: 'not_found', message: 'this router does not share notes (start it with --share-notes)' } });
        // Signed with this router's session key: a reader knows which router said it, and that nothing changed on the way.
        const notes = notesFrom([...this.o.registry.entries.values()].map((e) => ({ address: e.address, watched: this.o.registry.watched(e.address) })));
        return send(res, 200, signNotes(notes, this.o.channels.session.publicKey.toBase58(), signerOf(this.o.channels.session)));
      }
      // The routers this one was given and whose notes it could check, each with the key that signed them: for routers
      // that meet their peers' peers (--meet-peers). First-hand only: a router this one met through a peer is not passed
      // on, so a router met this way is always two steps away and counts half (MET_WEIGHT). Only when it shares notes.
      // What this router heard on its network, for the routers on the same network: only while it says where it is there
      // (--lan-announce). The beacons are the nodes' own, signed with their node keys; a reader checks each on chain.
      if (req.method === 'GET' && url.pathname === '/orrery/lan') {
        if (!this.lanAnnouncing || !this.lan) return send(res, 404, { error: { code: 'not_found', message: 'this router does not share what it hears on its network (start it with --lan-listen and --lan-announce)' } });
        if (this.o.lanShareHolders) {
          const proof = req.headers[HOLDER_HEADER];
          if (typeof proof !== 'string' || !(await this.holderProof(proof, lanHolderProofMessage))) {
            this.lanHolderRefused++;
            return send(res, 403, { error: { code: 'holders_only', message: LAN_HOLDERS_ONLY } });
          }
          this.lanHolderShared++;
        }
        // holdersOnly is a note beside the signed list, not part of it: the reader learns its wallet was let in for $OREY.
        return send(res, 200, { ...signLanShare(this.lan.fresh(), Date.now(), this.o.channels.session.publicKey.toBase58(), signerOf(this.o.channels.session)), ...(this.o.lanShareHolders ? { holdersOnly: true } : {}) });
      }
      if (req.method === 'GET' && url.pathname === '/orrery/peers') {
        if (!this.o.shareNotes) return send(res, 404, { error: { code: 'not_found', message: 'this router does not share notes (start it with --share-notes)' } });
        return send(res, 200, { peers: [...this.peerSaid].filter(([g, p]) => !this.met.has(g) && p.signed && p.by && !p.refused && p.at > 0).map(([g, p]) => ({ url: g.split('#')[0], by: p.by })), relay: this.relay ? { port: (this.relay.server.address() as { port: number } | null)?.port ?? null, open: this.relay.open, full: this.relay.full, holders: !!this.o.holders, ...(this.o.relayHoldersOnly && this.o.holders ? { holdersOnly: true } : {}) } : null });
      }
      if (req.method === 'GET' && url.pathname === '/orrery/tasks') return send(res, 200, { tasks: this.tasks.list().map((t) => ({ name: t.name, budget: usd(t.budget), spent: usd(t.spent), left: usd(t.budget > t.spent ? t.budget - t.spent : 0n), answers: t.answers, sealed: t.sealed, ...(t.private ? { private: true, ...(t.privateAt !== undefined ? { privateAt: t.privateAt } : {}) } : {}), ...(t.images?.length ? { images: t.images } : {}), firstAt: t.firstAt, lastAt: t.lastAt })) });
      if (req.method === 'GET' && url.pathname === '/orrery/scattered') {
        const went = this.scattered.went(url.searchParams.get('job') ?? '');
        return went ? send(res, 200, went) : send(res, 404, { error: { message: 'this router sent no piece of a job by that name in the last hour', type: 'no_such_job' } });
      }
      if (req.method === 'GET' && url.pathname === '/orrery/quote') {
        // What one request would cost at every provider of a model, from the lists on chain; nothing is sent or paid.
        // A model listed for embeddings, reranking or speech has no output to price, and speech is billed on its text: the
        // text to speak (text, or prompt) is counted the way a node bills it, one input token per 4 characters.
        // With :holder (or holder_only=1) only the nodes that give this wallet its holder price, as a holder-only request asks.
        // With :open or :original only the nodes that state where the model's weights come from (the original, for :original).
        // With :root-… only the nodes that state a files root starting with those digits.
        const rootQ = stripRoot(url.searchParams.get('model') ?? '');
        const weightsQ = stripWeights(rootQ.raw);
        const holderQ = stripHolder(weightsQ.raw);
        const holderQuote = holderQ.holder || url.searchParams.get('holder_only') === '1' || (!!this.o.holderOnly && url.searchParams.get('holder_only') !== '0');
        const lanQ = stripLan(holderQ.raw);
        // With :near the rows the near route asks first come first: the nodes reached on this network, then the rest.
        const nearQ = stripNear(lanQ.raw);
        const model = nearQ.raw;
        // As an agent is answered (agent=<name>, or the header or key it sends): its builds narrow the nodes as its requests
        // are narrowed, an agent on the privacy route is priced only where an enclave was verified, and a model off its list
        // is refused before anything is priced.
        const agentQ = url.searchParams.get('agent') || (req.headers['x-orrery-agent'] ? String(req.headers['x-orrery-agent']) : agentFromKey(apiKeyOf(req.headers)));
        if (agentQ && !AgentBook.valid(agentQ)) return send(res, 400, { error: { message: 'agent is a name of letters, digits and ._:- up to 64 characters', type: 'invalid_request_error' } });
        const menuQ = agentQ ? this.o.agentModels?.get(agentQ) : undefined;
        if (agentQ && menuQ && model && !menuQ.has(model)) return send(res, 200, { model, rows: [], agent: { name: agentQ, models: [...menuQ], refused: 'agent_model' }, text: `agent ${agentQ} may use ${[...menuQ].join(', ')}; ${model} is not one of them, so a request from it is refused before any node is asked.` });
        const agentWQ = agentQ ? this.o.agentWeights?.get(agentQ) : undefined;
        const weightsAskQ = strictestWeights(weightsQ.weights, agentWQ);
        const agentRouteQ = agentQ ? this.o.agentRoutes?.get(agentQ) : undefined;
        const sealedQ = agentRouteQ === 'privacy' && !this.o.privateOnly;
        const lanQuote = lanQ.lan || url.searchParams.get('lan') === '1';
        const servingQ = this.o.registry.offering().flatMap((e) => e.manifest?.models.filter((m) => m.id === model) ?? []);
        const rootAskQ = rootQ.root;
        const statesQ = (e: ProviderEntry) => (!weightsAskQ && !rootAskQ) || !!e.manifest?.models.some((m) => m.id === model && (!weightsAskQ || weightsFit(m, weightsAskQ)) && (!rootAskQ || rootFits(m, rootAskQ)));
        const servingAtQ = this.o.registry.offering().filter((e) => e.manifest?.models.some((m) => m.id === model) && statesQ(e));
        const sealedCount = servingAtQ.filter((e) => e.tee?.verified).length;
        const quoted = (lanQuote ? this.o.registry.offering().filter((e) => !!this.lan && e.lan) : this.o.registry.offering()).filter(statesQ).filter((e) => !sealedQ || !!e.tee?.verified);
        const stateCount = weightsAskQ ? servingQ.filter((m) => weightsFit(m, weightsAskQ)).length : 0;
        const agentHeldQ = !!agentWQ && agentWQ === weightsAskQ && weightsQ.weights !== weightsAskQ;
        const weightsRefusedQ = weightsAskQ && servingQ.length && !stateCount ? (agentHeldQ ? `agent ${agentQ} is answered only by nodes that state ${weightsAskQ === 'original' ? 'the original weights' : 'where their weights come from'} (--agent-weights ${agentQ}=${weightsAskQ}), and none of the nodes serving ${model} does, so a request from it is refused before anything is sent` : weightsRefusal(model, weightsAskQ, servingQ)) : '';
        const builtQ = weightsAskQ ? servingQ.filter((m) => weightsFit(m, weightsAskQ)) : servingQ;
        const rootCount = rootAskQ ? builtQ.filter((m) => rootFits(m, rootAskQ)).length : 0;
        const rootRefusedQ = !weightsRefusedQ && rootAskQ && builtQ.length && !rootCount ? rootRefusal(model, rootAskQ, builtQ) : '';
        const kind = quoteKind(this.o.registry.offering(), model);
        const prompt = url.searchParams.get('text') ?? url.searchParams.get('prompt');
        const images = kind === 'image' ? imageCount({ n: url.searchParams.get('images') ?? 1 }) : 0;
        const inTokens = prompt ? (kind === 'speech' || kind === 'image' ? speechTokens(prompt) : estimateInputTokens({ messages: [{ role: 'user', content: prompt }] })) : Number(url.searchParams.get('in') ?? (kind === 'image' ? 50 : 2000));
        const outTokens = kind === 'chat' ? Number(url.searchParams.get('out') ?? 500) : images * IMAGE_TOKENS;
        const about = { kind, ...(kind === 'speech' && prompt ? { chars: prompt.length } : {}), ...(images ? { images } : {}) };
        const cachedShare = Math.max(0, Math.min(1, Number(url.searchParams.get('cached') ?? 0.8)));
        if (!model || !Number.isFinite(inTokens) || !Number.isFinite(outTokens)) return send(res, 400, { error: { message: 'quote needs a model and token counts', type: 'invalid_request_error' } });
        const priced = quote(quoted, model, inTokens, outTokens, cachedShare);
        const hereSet = new Set(this.lan ? this.o.registry.usable().filter((e) => e.lan).map((e) => e.address) : []);
        // A node here that gives this wallet its holder price comes first among them, as the near route asks it.
        const quoteOff = await this.offOf();
        const offAt = (address: string) => { const e = this.o.registry.entries.get(address); return e ? quoteOff(e) : 0; };
        const rows = nearQ.near ? [...priced.filter((r) => hereSet.has(r.address)).sort((a, b) => offAt(b.address) - offAt(a.address)), ...priced.filter((r) => !hereSet.has(r.address))] : priced;
        // Beside each price, what this router itself saw of the node that lists it.
        const shown = holderQuote ? rows.filter((r) => offAt(r.address) > 0) : rows;
        const paidAt = (r: (typeof shown)[number]) => costOf(discounted({ input: r.input, output: r.output, ...(r.cachedInput === null ? {} : { cachedInput: r.cachedInput }) }, offAt(r.address)), inTokens, outTokens);
        const dayQ = agentQ ? this.agents!.left(agentQ) : null;
        const cheapestQ = shown.length ? shown.map(paidAt).reduce((x, y) => (y < x ? y : x)) : null;
        const agentLineQ = agentQ ? agentQuoteLine({ name: agentQ, model, ...(agentWQ ? { weights: agentWQ } : {}), ...(agentRouteQ ? { route: agentRouteQ } : {}), sealed: { nodes: sealedCount, of: servingAtQ.length }, day: dayQ, cheapest: cheapestQ }) : '';
        const holderLine = holderQuote ? holderOnlyQuoteLine(model, TICKER, shown.map((r) => ({ name: r.name, off: offAt(r.address), full: r.full, paid: paidAt(r) })), rows.length - shown.length) : '';
        // Without :holder, what this wallet's $OREY does for the model: its holder price beside the list price where it gets
        // one, or else the smallest share of the supply that gets one at a node serving it.
        const priceLine = holderQuote ? '' : holderPriceQuoteLine(model, TICKER, shown.filter((r) => offAt(r.address) > 0).map((r) => ({ name: r.name, off: offAt(r.address), full: r.full, paid: paidAt(r) })),
          shown.flatMap((r) => { const low = [...(this.o.registry.entries.get(r.address)?.manifest?.holder?.tiers ?? [])].sort((x, y) => x.share - y.share)[0]; return low ? [{ name: r.name, share: low.share, off: low.off }] : []; }));
        const billsBy = new Map(this.billsNow().map((x) => [x.provider, x]));
        const saw = (address: string) => sawText(this.o.registry.watched(address), this.stats.all().get(address), Date.now(), billsBy.get(address));
        // A node that keeps this model for $OREY holders: whether this router's wallet gets in there.
        const heldFor = (address: string) => !!this.o.registry.entries.get(address)?.manifest?.models.find((m) => m.id === model)?.holdersOnly;
        return send(res, 200, {
          model, ...(kind === 'chat' ? {} : { kind }), ...(about.chars !== undefined ? { chars: about.chars } : {}), ...(images ? { images } : {}), inTokens, outTokens, cachedShare,
          rows: shown.map((r) => ({ ...r, full: usd(r.full), cached: r.cached === null ? null : usd(r.cached), saw: saw(r.address) || null, ...(hereSet.has(r.address) ? { lan: true } : {}), ...(heldFor(r.address) ? { holdersOnly: true, youGetIn: offAt(r.address) > 0 } : {}), ...(this.o.registry.entries.get(r.address)?.holderSlots ? { holderSlots: this.o.registry.entries.get(r.address)!.holderSlots } : {}) })),
          ...(lanQuote ? { lanOnly: true } : {}), ...(nearQ.near ? { near: true } : {}), ...(holderQuote ? { holderOnly: { nodes: shown.length, of: rows.length } } : {}), ...(weightsAskQ ? { weights: { asked: weightsAskQ, nodes: stateCount, of: servingQ.length } } : {}), ...(rootAskQ ? { root: { asked: rootAskQ, nodes: rootCount, of: builtQ.length } } : {}), ...(agentQ ? { agent: { name: agentQ, ...(agentWQ ? { weights: agentWQ } : {}), ...(agentRouteQ ? { route: agentRouteQ } : {}), ...(sealedQ ? { sealed: { nodes: sealedCount, of: servingAtQ.length } } : {}), ...(dayQ ? { cap: usd(dayQ.cap), left: usd(dayQ.left > 0n ? dayQ.left : 0n), ...(cheapestQ !== null && cheapestQ > 0n && dayQ.left > 0n ? { requests: Number(dayQ.left / cheapestQ) } : {}) } : {}) } } : {}),
          text: (weightsRefusedQ ? weightsRefusedQ : rootRefusedQ ? rootRefusedQ : (weightsAskQ && servingQ.length ? `${weightsQuoteLine(weightsAskQ, stateCount, servingQ.length)}\n` : '') + (rootAskQ && builtQ.length ? `${rootQuoteLine(rootAskQ, rootCount, builtQ.length)}\n` : '') + (holderQuote && !shown.length ? holderLine : renderQuote(model, inTokens, outTokens, cachedShare, shown, saw, about) + (priceLine ? `\n${priceLine}` : '') + (lanQuote ? `\n${lanQuoteLine(shown.length, !!this.lan)}` : '') + (nearQ.near ? `\n${nearQuoteLine(model, shown.filter((r) => hereSet.has(r.address)).map((r) => ({ name: r.name, off: offAt(r.address) })))}` : '') + shown.filter((r) => heldFor(r.address)).map((r) => `\n${holderQuoteLine(model, r.name, offAt(r.address) > 0)}`).join('') + shown.filter((r) => this.o.registry.entries.get(r.address)?.holderSlots).map((r) => `\n${holderSlotsQuoteLine(r.name, this.o.registry.entries.get(r.address)!.holderSlots!, offAt(r.address) > 0)}`).join('') + (holderQuote ? `\n${holderLine}` : ''))) + (agentLineQ ? `\n${agentLineQ}` : ''),
        });
      }
      if (req.method === 'GET' && url.pathname === '/orrery/enclaves') {
        // Every node on the map that claims an enclave, as this router's own check of it last came out, for the console's Enclaves panel.
        this.o.registry.lapseClaims();
        const enAt = Date.now();
        const enclaves = enclaveRows([...this.o.registry.everyEntry()], this.answersKept(), enAt, this.promptCache,
          enAt + nextReadSecs(this.o.registry.refreshedAt, this.o.refreshSecs ?? DEFAULT_REFRESH_SECS, enAt) * 1000, this.holderKnown);
        // And the requests that had to go sealed and found no verified enclave for their model, with where each would go now.
        const sealable = this.o.registry.offering().filter((e) => e.tee?.verified);
        const refused = this.privateRefused.rows((m) => sealable.filter((e) => e.manifest?.models.some((x) => x.id === m)).map((e) => e.manifest?.name ?? e.address.slice(0, 8)));
        // And the models nodes on the map serve that no verified enclave does: what a :private request cannot reach yet;
        // and those whose last verified enclave's claim on chain runs out within a day: what it will not reach soon.
        return send(res, 200, { line: enclavesLine(enclaves), rows: enclaves, noEnclave: noEnclaveModels(this.o.registry.offering()), ending: endingModels(sealable), refused: { total: this.privateRefused.total, line: privateRefusedLine(refused), models: refused } });
      }
      const reportAt = req.method === 'GET' ? /^\/orrery\/reports\/([0-9a-f]{64})$/.exec(url.pathname) : null;
      if (reportAt) {
        // A signed hardware report this router sealed answers under, as the node served it, by the sha256 a sealed
        // answer's line in the log names.
        const kept = this.keepNone ? this.reportsInMemory.get(reportAt[1]) ?? null : readReport(home('router', 'reports'), reportAt[1]);
        return kept ? send(res, 200, kept) : send(res, 404, { error: 'this router kept no hardware report with that sha256' });
      }
      if (req.method === 'GET' && url.pathname === '/orrery/sealed') {
        // ?task=<name>: one job's sealed answers, newest first, from the router's own log, as orrery sealed --task lists them.
        const since = url.searchParams.get('since') ?? '30d';
        const sealedTask = url.searchParams.get('task') || undefined;
        const sealedKept = this.answersKept().filter((t) => !sealedTask || t.task === sealedTask);
        const sealedRows = sealedTrips(sealedKept, windowMs(since));
        if (url.searchParams.get('format') === 'csv') {
          res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${sealedCsvName(sealedTask)}"`, 'cache-control': 'no-store' });
          const sealedPins = new Map([...new Set(sealedRows.map((t) => t.task).filter((n): n is string => !!n))].map((n) => [n, validPins({ private: this.tasks.isPrivate(n), images: this.tasks.imagesOf(n) })] as const).filter(([, im]) => im.length));
          return void res.end(`${sealedCsv(sealedRows, new Map(sealedPins))}\n`);
        }
        // For one job: all its answers in the window (`of`), and the line orrery sealed --task ends with.
        const sealedOf = sealedTask ? sealedKept.filter((t) => Date.now() - t.at <= windowMs(since)).length : 0;
        // For the whole router: which of the sealed answers came from jobs kept private, and the line orrery sealed ends with.
        const fromPrivate = sealedTask ? [] : sealedRows.filter((t) => !!t.task && this.tasks.isPrivate(t.task));
        const privateLine = sealedTask ? '' : privateJobsSealedLine(sealedRows, new Set(fromPrivate.map((t) => t.task!)));
        // For one pinned job: the images it is held to, and on each row whether that answer came from one of them.
        const sealedPin = sealedTask ? validPins({ private: this.tasks.isPrivate(sealedTask), images: this.tasks.imagesOf(sealedTask) }) : [];
        return send(res, 200, { since, ...(sealedTask ? { task: sealedTask, of: sealedOf, line: jobSealedLine(sealedKept, sealedTask, windowMs(since), Date.now(), this.tasks.isPrivate(sealedTask), this.tasks.privateSince(sealedTask), this.tasks.imagesOf(sealedTask)), ...(sealedPin.length ? { pinned: sealedPin } : {}) } : {}), ...(privateLine ? { privateJobs: { answers: fromPrivate.length, jobs: new Set(fromPrivate.map((t) => t.task)).size, line: privateLine } } : {}), answers: sealedRows.length, rows: sealedRows.slice(0, 200).map((t) => ({ at: t.at, model: t.model, node: t.providerName, enclave: t.enclave ?? null, ...(sealedPin.length ? { fromPin: bootedPinned(t.enclave?.image ?? '', sealedPin) } : {}) })) });
      }
      if (req.method === 'GET' && url.pathname === '/orrery/spend') {
        const since = url.searchParams.get('since') ?? '24h';
        const byParam = url.searchParams.get('by');
        const by = byParam === 'provider' || byParam === 'task' || byParam === 'day' || byParam === 'agent' || byParam === 'kind' || byParam === 'network' || byParam === 'weights' || byParam === 'root' ? byParam : 'model';
        // ?task=<name>: only that job's answers, so a job's bill can say what holding $OREY took off it.
        const spendTask = url.searchParams.get('task');
        // ?private=1: the answers of the jobs kept private alone, as orrery spend --private reads them.
        const spendPriv = url.searchParams.get('private') === '1';
        const spendTrips = this.answersKept().filter((t) => (!spendTask || t.task === spendTask) && (!spendPriv || (!!t.task && this.tasks.isPrivate(t.task))));
        const { rows, total } = summarize(spendTrips, by, windowMs(since));
        const spendSealed = spendPriv ? sealedByKey(spendTrips, by, windowMs(since)) : undefined;
        // The console's "Download CSV": the same rows as orrery spend --csv, saved as a file.
        if (url.searchParams.get('format') === 'csv') {
          res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${spendCsvName(by, spendPriv)}"`, 'cache-control': 'no-store' });
          return void res.end(`${spendCsv(rows, by, spendSealed)}\n`);
        }
        const out = (r: { key: string; answers: number; inputTokens: number; outputTokens: number; units: bigint; cacheKept: number }) => ({ ...r, units: undefined, usd: usd(r.units) });
        const skips = skipped(spendTrips, windowMs(since));
        // This UTC month so far, whatever the window: the line under the console's books by day.
        const m = spentThisMonth(spendTrips);
        // What the holder price took off the answers in the window, from the router's own log.
        const held = heldSaved(spendTrips, windowMs(since));
        const keptFor = heldOnly(spendTrips, windowMs(since));
        const firstOpen = firstOpenAnswers(spendTrips, windowMs(since));
        const rode = rodeRelayLane(spendTrips, windowMs(since));
        const keptSlots = keptSlotAnswers(spendTrips, windowMs(since));
        const placesBack = placeResumedAnswers(spendTrips, windowMs(since));
        const askedHolder = holderAskedSpend(spendTrips, windowMs(since));
        // The answers a busy node let in ahead of the line for holding $OREY, and how many places they skipped.
        const ahead = wentAhead(spendTrips, windowMs(since));
        // The part of the bill that went to an enclave this router verified.
        const sealedPart = privateSpend(spendTrips, windowMs(since));
        const lanPart = lanSpend(spendTrips, windowMs(since));
        const lanAtHolder = lanHeld(spendTrips, windowMs(since));
        const lanOff = lanHeldSaved(spendTrips, windowMs(since));
        // Everything holding $OREY did in the window, one line each, as orrery spend --holder prints it.
        const holderView = holderLines(spendTrips, windowMs(since));
        const could = couldSave(spendTrips, windowMs(since));
        // By task, the jobs kept private: marked on their rows, and counted under the table.
        const privRows = by === 'task' ? rows.filter((r) => this.tasks.isPrivate(r.key)).length : 0, jobRowsN = rows.filter((r) => r.key !== '(no task)').length;
        const book = spendPriv ? this.tasks.list() : [], privN = book.filter((t) => t.private).length, withAnswers = spendPriv ? summarize(spendTrips, 'task', windowMs(since)).rows.filter((r) => r.key !== '(no task)').length : 0;
        return send(res, 200, { since, by, ...(spendPriv ? { privateJobsOnly: { jobs: privN, withAnswers, line: privN ? privateOnlySpendLine(withAnswers, privN, since) : noPrivateJobsLine(book.length), sinceLine: privateSinceLine(spendTrips, new Map(book.filter((t) => t.private && t.privateAt !== undefined).map((t) => [t.name, t.privateAt!])), windowMs(since)) } } : {}), ...(privRows && !spendTask ? { privateJobs: { jobs: privRows, line: privateJobsLine(privRows, jobRowsN) } } : {}), ...(spendTask ? { task: spendTask } : {}), ...(holderView.length ? { holder: { line: holderHeader(since, total.answers, spendTask ?? undefined), lines: holderView } } : {}), ...(could.answers ? { holderCould: { answers: could.answers, usd: usd(could.units), off: could.off, line: couldSaveLine(could) } } : {}), rows: rows.map((r) => ({ ...out(r), ...(by === 'task' && this.tasks.isPrivate(r.key) ? { private: true } : {}), ...(spendSealed ? { sealedAnswers: spendSealed.get(r.key) ?? 0 } : {}) })), total: out(total), private: { answers: sealedPart.answers, usd: usd(sealedPart.units), line: privateSpendLine(sealedPart, total, spendTask ?? undefined) }, traveled: { ...traveled(spendTrips, windowMs(since)), line: traveledLine(traveled(spendTrips, windowMs(since))) }, weights: { ...weightsSpend(spendTrips, windowMs(since)), line: weightsSpendLine(weightsSpend(spendTrips, windowMs(since))) }, lan: { answers: lanPart.answers, usd: usd(lanPart.units), ...(lanAtHolder ? { held: lanAtHolder } : {}), ...(lanOff > 0n ? { saved: usd(lanOff) } : {}), line: lanSpendLine(lanPart, total, lanAtHolder, lanOff) }, month: { month: m.month, answers: m.answers, usd: usd(m.units), saved: usd(m.saved), line: spentMonthLine(m) }, held: { answers: held.answers, usd: usd(held.units), off: held.offs, line: heldSavedLine(held) }, ...(keptFor ? { holdersOnly: { answers: keptFor, line: heldOnlyLine(keptFor) } } : {}), ...(firstOpen ? { firstOpen: { answers: firstOpen, line: firstOpenLine(firstOpen) } } : {}), ...(rode ? { relayLane: { answers: rode, line: rodeRelayLaneLine(rode) } } : {}), ...(keptSlots ? { keptSlot: { answers: keptSlots, line: keptSlotLine(keptSlots), at: keptSlotAt(spendTrips, windowMs(since)), atLine: keptSlotAtLine(keptSlotAt(spendTrips, windowMs(since))) } } : {}), ...(placesBack ? { placeResumed: { answers: placesBack, line: placeResumedLine(placesBack), at: placeResumedAt(spendTrips, windowMs(since)), atLine: placeResumedAtLine(placeResumedAt(spendTrips, windowMs(since))) } } : {}), ...(askedHolder.answers ? { holderAsked: { answers: askedHolder.answers, usd: usd(askedHolder.units), line: holderAskedLine(askedHolder) } } : {}), ...(ahead.answers ? { ahead: { ...ahead, line: wentAheadLine(ahead), at: wentAheadAt(spendTrips, windowMs(since)), atLine: wentAheadAtLine(wentAheadAt(spendTrips, windowMs(since))) } } : {}),afterANodeDidNotAnswer: { answers: skips.answers, nodes: skips.nodes }, finishedByAnotherNode: skips.resumed, unanswered: unansweredIn(this.unansweredKept(), windowMs(since)), speed: speeds(spendTrips, windowMs(since)), bills: bills(spendTrips, windowMs(since)) });
      }
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return void res.end(consolePage());
      }
      return send(res, 404, { error: { code: 'not_found', message: 'no such route' } });
    } catch (err) {
      const e = err as Unserved;
      if (!res.headersSent && url.pathname.startsWith('/v1/messages')) return send(res, e.status ?? 500, anthropicError(e.status ?? 500, e.message), e.headers ?? {});
      if (!res.headersSent) return send(res, e.status ?? 500, { error: { code: e.code ?? 'internal', message: e.message, ...(e.extra ?? {}) } }, e.headers ?? {});
      res.end();
    }
  }

  private async models(res: ServerResponse, holderPerks = false, wholeList = false, wholePrivate = false) {
    // The models some nodes keep for $OREY holders: at how many nodes, and at how many of those this router's wallet gets in.
    const offOf = await this.offOf();
    // And when the first of them opens it to every wallet, where a holders-first window is all that keeps it (opens_at).
    const holderAt = new Map<string, { nodes: number; open: number; opensAt: string | null }>();
    for (const e of this.o.registry.offering()) for (const m of e.manifest!.models) if (m.holdersOnly) {
      const h = holderAt.get(m.id) ?? { nodes: 0, open: 0, opensAt: null };
      h.nodes += 1;
      if (offOf(e) > 0) h.open += 1;
      h.opensAt = earliestAt([h.opensAt, opensToAllAt(e, m.id)]);
      holderAt.set(m.id, h);
    }
    // And the nodes serving each model that keep slots for $OREY holders (from their /health), and of those, where this wallet takes them.
    // The enclave nodes among them are counted apart: a :private request goes only there.
    const slotsAt = holderSlotsAt(this.o.registry.usable(), offOf);
    // And the nodes serving each model that give this wallet its $OREY holder price there, with the most any of them takes off.
    const priceAt = new Map<string, { nodes: number; best: number }>();
    const lowAt = new Map<string, { input: number; output: number }>();
    for (const e of this.o.registry.offering()) {
      const off = offOf(e);
      if (off > 0) for (const m of e.manifest!.models) {
        const h = priceAt.get(m.id) ?? { nodes: 0, best: 0 };
        h.nodes += 1;
        h.best = Math.max(h.best, off);
        priceAt.set(m.id, h);
        const paid = discounted(m.price, off);
        const low = lowAt.get(m.id);
        if (!low || paid.input + paid.output < low.input + low.output) lowAt.set(m.id, { input: paid.input, output: paid.output });
      }
    }
    // And, for a wallet without the holder price on a model, the nodes serving it that list a $OREY holder price at all, with
    // the most any of them takes off, from the price lists the router already holds.
    const listedAt = new Map<string, { nodes: number; best: number }>();
    for (const e of this.o.registry.offering()) {
      const top = Math.max(0, ...(e.manifest?.holder?.tiers ?? []).map((t) => t.off));
      if (top > 0 && top < 10_000) for (const m of e.manifest!.models) {
        const h = listedAt.get(m.id) ?? { nodes: 0, best: 0 };
        h.nodes += 1;
        h.best = Math.max(h.best, top);
        listedAt.set(m.id, h);
      }
    }
    // And the nodes serving each model that give $OREY holders longer answers there (holderMaxOutput): the most tokens out
    // any gives holders, what that node gives everyone else, and at how many this wallet gets it, from the lists held.
    const longAt = new Map<string, { nodes: number; upTo: number; others: number; open: number }>();
    for (const e of this.o.registry.offering()) for (const m of e.manifest!.models) {
      if (!m.holderMaxOutput || m.holderMaxOutput <= m.maxOutput) continue;
      const h = longAt.get(m.id) ?? { nodes: 0, upTo: 0, others: 0, open: 0 };
      h.nodes += 1;
      if (m.holderMaxOutput > h.upTo) Object.assign(h, { upTo: m.holderMaxOutput, others: m.maxOutput });
      if (offOf(e) > 0) h.open += 1;
      longAt.set(m.id, h);
    }
    // And the nodes serving each model that take longer prompts from $OREY holders there (holderContext): the most tokens
    // in any takes from holders, what that node takes from everyone else, and at how many this wallet gets it.
    // And the nodes serving each model that keep every model for $OREY holders at set hours of every day (holderHours,
    // from the lists held): which hours, at how many nodes, how many are in them now, and at how many this wallet gets in.
    const hoursAt = new Map<string, { nodes: number; hours: { from: string; to: string }[]; inNow: number; open: number }>();
    for (const e of this.o.registry.offering()) {
      const listed = e.listedManifest;
      if (!listed?.holderHours) continue;
      const now = holderHoursEnd(listed.holderHours) !== null;
      for (const m of listed.models) {
        const h = hoursAt.get(m.id) ?? { nodes: 0, hours: [], inNow: 0, open: 0 };
        h.nodes += 1;
        if (!h.hours.some((x) => x.from === listed.holderHours!.from && x.to === listed.holderHours!.to)) h.hours.push({ from: listed.holderHours.from, to: listed.holderHours.to });
        if (now) h.inNow += 1;
        if (offOf(e) > 0) h.open += 1;
        hoursAt.set(m.id, h);
      }
    }
    const roomAt = new Map<string, { nodes: number; upTo: number; others: number; open: number }>();
    for (const e of this.o.registry.offering()) for (const m of e.manifest!.models) {
      if (!m.holderContext || m.holderContext <= m.context) continue;
      const h = roomAt.get(m.id) ?? { nodes: 0, upTo: 0, others: 0, open: 0 };
      h.nodes += 1;
      if (m.holderContext > h.upTo) Object.assign(h, { upTo: m.holderContext, others: m.context });
      if (offOf(e) > 0) h.open += 1;
      roomAt.set(m.id, h);
    }
    // And the nodes serving each model that take more requests a minute from a wallet with their $OREY holder price
    // (perWallet on the list): the most any takes from holders, what that node takes from everyone else, and at how many
    // this wallet gets it, from the lists held.
    const capAt = new Map<string, { nodes: number; upTo: number; others: number; open: number }>();
    for (const e of this.o.registry.offering()) {
      const w = e.manifest!.perWallet;
      if (!w?.holders || w.holders <= w.perMinute) continue;
      for (const m of e.manifest!.models) {
        const h = capAt.get(m.id) ?? { nodes: 0, upTo: 0, others: 0, open: 0 };
        h.nodes += 1;
        if (w.holders > h.upTo) Object.assign(h, { upTo: w.holders, others: w.perMinute });
        if (offOf(e) > 0) h.open += 1;
        capAt.set(m.id, h);
      }
    }
    const data = this.o.registry.catalog().map((m) => ({
      id: m.id, object: 'model', owned_by: 'network', providers: m.providers, private_providers: m.private, lan_providers: m.lan, ...(m.lanNames.length ? { lan_names: m.lanNames } : {}), context_length: m.context,
      // An image model's price per image and a speech model's per million characters, worked out from the listing the way
      // a node bills them, so a client need not know the token rules to see what a picture or a page of speech costs.
      pricing: { prompt_per_million: m.cheapest.input / 1e6, completion_per_million: m.cheapest.output / 1e6, ...(m.cachedFrom !== null ? { cached_prompt_per_million: m.cachedFrom / 1e6 } : {}), ...(m.kind === 'image' ? { per_image: (m.cheapest.output * IMAGE_TOKENS) / 1e12 } : {}), ...(m.kind === 'speech' ? { per_million_characters: m.cheapest.input / 4 / 1e6 } : {}) },
      ...(m.kind ? { kind: m.kind } : {}),
      // What the nodes serving it state about its weights (their price lists, pinned on chain), and of how many.
      ...(m.weights ? { weights: { ...m.weights, of: m.providers } } : {}),
      ...(holderAt.has(m.id) ? { holders_only: { nodes: holderAt.get(m.id)!.nodes, open_to_you: holderAt.get(m.id)!.open, ...(holderAt.get(m.id)!.opensAt ? { opens_at: holderAt.get(m.id)!.opensAt } : {}) } } : {}),
      ...(slotsAt.has(m.id) ? { holder_slots: slotsAt.get(m.id)! } : {}),
      ...(priceAt.has(m.id) ? { holder_price: { nodes: priceAt.get(m.id)!.nodes, best_off: priceAt.get(m.id)!.best } } : {}),
      ...(!priceAt.has(m.id) && listedAt.has(m.id) ? { holder_listed: { nodes: listedAt.get(m.id)!.nodes, best_off: listedAt.get(m.id)!.best } } : {}),
      ...(longAt.has(m.id) ? { holder_max_output: { nodes: longAt.get(m.id)!.nodes, up_to: longAt.get(m.id)!.upTo, others: longAt.get(m.id)!.others, open_to_you: longAt.get(m.id)!.open } } : {}),
      ...(roomAt.has(m.id) ? { holder_context: { nodes: roomAt.get(m.id)!.nodes, up_to: roomAt.get(m.id)!.upTo, others: roomAt.get(m.id)!.others, open_to_you: roomAt.get(m.id)!.open } } : {}),
      ...(capAt.has(m.id) ? { holder_wallet_cap: { nodes: capAt.get(m.id)!.nodes, up_to: capAt.get(m.id)!.upTo, others: capAt.get(m.id)!.others, open_to_you: capAt.get(m.id)!.open } } : {}),
      ...(hoursAt.has(m.id) ? { holder_hours: { nodes: hoursAt.get(m.id)!.nodes, hours: hoursAt.get(m.id)!.hours.slice(0, 3), in_now: hoursAt.get(m.id)!.inNow, open_to_you: hoursAt.get(m.id)!.open } } : {}),
    }));
    // --private-only: every request goes sealed to a node in an enclave this router verified (under --holder-only too, one
    // at this wallet's holder price), so the list is only the models one of them serves, counted and priced there, and
    // says how many of all; private_only=0 asks for the whole list. A model the computer's own server answers stays on it.
    if (this.o.privateOnly && !wholePrivate) {
      const held = !!this.o.holderOnly && !wholeList;
      const enclaves = this.o.registry.offering().filter((e) => !held || offOf(e) > 0).map((e) => (held && e.manifest ? { tee: e.tee, manifest: { models: e.manifest.models.map((m) => ({ ...m, price: discounted(m.price, offOf(e)) })) } } : e));
      const sealed = privateOnlyModelRows(data, privateFitAt(enclaves));
      return send(res, 200, { object: 'list', data: this.withLocal(sealed.rows, true), private_only: { models: sealed.rows.length, of: sealed.of } });
    }
    // --holder-only: every request asks only the nodes at this wallet's holder price, so the list is only the models it
    // gets one on, priced at it, and says how many of all; holder_only=0 asks for the whole list.
    if (this.o.holderOnly && !wholeList) {
      const wide = holderOnlyModelRows(data, lowAt);
      const pickedWide = holderPerks ? keepHolderPerks(wide.rows) : null;
      return send(res, 200, { object: 'list', data: this.withLocal(pickedWide ? pickedWide.rows : wide.rows, !pickedWide), ...(pickedWide ? { holder_perks: pickedWide.perks } : {}), holder_only: { models: wide.rows.length, of: wide.of } });
    }
    // Asked for holder_perks: only the models where this wallet gets something for holding $OREY, and how many of all.
    const picked = holderPerks ? keepHolderPerks(data) : null;
    const rows = picked ? picked.rows : data;
    const kept = this.o.lanModels && this.lan ? lanModelRows(rows) : [];
    const held = this.o.holderModels ? holderModelRows(rows, lowAt) : [];
    const builds = this.o.weightsModels ? weightsModelRows(rows, this.weightsFitAt()) : [];
    const roots = this.o.weightsModels ? rootModelRows(rows, this.rootFitAt()) : [];
    const sealedTo = this.o.privateModels ? privateModelRows(rows, privateFitAt(this.o.registry.offering())) : [];
    send(res, 200, { object: 'list', data: this.withLocal([...rows, ...kept, ...held, ...builds, ...roots, ...sealedTo], !picked), ...(picked ? { holder_perks: picked.perks } : {}) });
  }

  /** For --weights-models: the nodes serving each model that state a files root for it, by root, with the lowest of
   * their prices, from the lists the router already holds. */
  private rootFitAt(): RootFitAt {
    const at: RootFitAt = new Map();
    for (const e of this.o.registry.offering()) for (const m of e.manifest!.models) {
      const files = m.weights?.root;
      if (!files) continue;
      const byRoot = at.get(m.id) ?? new Map<string, { nodes: number; input: number; output: number }>();
      const f = byRoot.get(files);
      byRoot.set(files, !f ? { nodes: 1, input: m.price.input, output: m.price.output } : { nodes: f.nodes + 1, ...(m.price.input + m.price.output < f.input + f.output ? { input: m.price.input, output: m.price.output } : { input: f.input, output: f.output }) });
      at.set(m.id, byRoot);
    }
    return at;
  }

  /** For --weights-models: the nodes serving each model whose price lists state its weights, for `:open`, and the
   * original weights, for `:original`, with the lowest of their prices, from the lists the router already holds. */
  private weightsFitAt(): WeightsFitAt {
    const at: WeightsFitAt = new Map();
    for (const e of this.o.registry.offering()) for (const m of e.manifest!.models) {
      if (!m.weights) continue;
      const fits = at.get(m.id) ?? {};
      for (const ask of ['open', 'original'] as WeightsAsk[]) {
        if (!weightsFit(m, ask)) continue;
        const f = fits[ask];
        fits[ask] = !f ? { nodes: 1, input: m.price.input, output: m.price.output } : { nodes: f.nodes + 1, ...(m.price.input + m.price.output < f.input + f.output ? { input: m.price.input, output: m.price.output } : { input: f.input, output: f.output }) };
      }
      at.set(m.id, fits);
    }
    return at;
  }

  /** A model list with the models the model server on this computer answers (--local) marked `local: true`, and, when
   * `addMissing`, those no node serves listed after the rest. */
  private withLocal<T extends { id: string }>(rows: T[], addMissing: boolean): unknown[] {
    if (!this.local) return rows;
    const here = new Set(this.local.models), listed = new Set(rows.map((r) => r.id));
    const upTo = this.local.upTo !== undefined ? { local_up_to: this.local.upTo } : {};
    return [...rows.map((r) => (here.has(r.id) ? { ...r, local: true, ...upTo } : r)), ...(addMissing ? this.local.models.filter((id) => !listed.has(id)).map((id) => ({ id, object: 'model', owned_by: 'this computer', local: true, ...upTo })) : [])];
  }

  /** The answers this router paid for: its log of answers, or what it holds in memory with --keep none. */
  private answersKept(): LoggedTrip[] {
    return this.keepNone ? this.answersInMemory : readTrips(home('router', 'trips.jsonl'));
  }

  private unansweredKept(): Unanswered[] {
    return this.keepNone ? this.unansweredInMemory : readUnanswered(home('router', 'unanswered.jsonl'));
  }

  /** Keeps the signed hardware report an answer was sealed under, the first time one is sealed under it: on disk as
   * reports/<sha256>.json, or in memory with --keep none. A report that cannot be written leaves the answer as it was. */
  private keepSealedReport(e: ProviderEntry, r: HeldReport, verdict: string) {
    const kept: KeptReport = { sha256: r.sha256, kind: TEE_KINDS[e.account.teeKind] ?? 'enclave', image: Buffer.from(e.account.teeMeasurement).toString('hex'), enclaveKey: e.tee ? e.tee.enclaveKey.toString('hex') : '', node: e.manifest?.name ?? e.address.slice(0, 8), provider: e.address, verdict, firstSealedAt: new Date().toISOString(), report: r.report, ...(r.vcek ? { vcek: r.vcek } : {}) };
    if (this.keepNone) {
      if (!this.reportsInMemory.has(r.sha256)) this.reportsInMemory.set(r.sha256, kept);
      return;
    }
    try {
      keepReport(home('router', 'reports'), kept);
    } catch {
      return;
    }
  }

  /** Records an answer this router paid for: appended to its log, or held in memory with --keep none. */
  private keepAnswer(t: LoggedTrip) {
    if (!this.keepNone) return appendTrip(home('router', 'trips.jsonl'), t);
    this.answersInMemory.push(t);
    if (this.answersInMemory.length > KEPT_IN_MEMORY) this.answersInMemory.splice(0, this.answersInMemory.length - KEPT_IN_MEMORY);
  }

  private keepUnanswered(u: Unanswered) {
    if (!this.keepNone) return appendUnanswered(home('router', 'unanswered.jsonl'), u);
    this.unansweredInMemory.push(u);
    if (this.unansweredInMemory.length > KEPT_IN_MEMORY) this.unansweredInMemory.splice(0, this.unansweredInMemory.length - KEPT_IN_MEMORY);
  }

  /** How fast each node started answering over the last 24 hours, from the router's log; read again at most every
   * 30 seconds, since a console asks for its status every few. */
  private speedKept: { at: number; rows: Speed[]; bills: Bills[]; heldToday: { answers: number; units: bigint }; couldToday: { answers: number; units: bigint; off: number } } | null = null;
  private speedNow(): Speed[] {
    if (!this.speedKept || Date.now() - this.speedKept.at > 30_000) {
      const trips = this.answersKept();
      const now = new Date();
      const sinceMidnight = now.getTime() - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      const held = heldSaved(trips, sinceMidnight, now.getTime());
      this.speedKept = { at: Date.now(), rows: speeds(trips, windowMs('24h')), bills: bills(trips, windowMs('24h')), heldToday: { answers: held.answers, units: held.units }, couldToday: couldSave(trips, sinceMidnight, now.getTime()) };
    }
    return this.speedKept.rows;
  }

  /** What holding $OREY took off today's answers (UTC), from the same read of the log. */
  private heldTodayNow(): { answers: number; units: bigint } {
    this.speedNow();
    return this.speedKept!.heldToday;
  }

  /** What $OREY holder prices would have taken off today's answers paid at list price (UTC), from the same read of the log. */
  private couldTodayNow(): { answers: number; units: bigint; off: number } {
    this.speedNow();
    return this.speedKept!.couldToday;
  }

  /** What each node billed against what its listed prices come to, from the same read of the log. */
  private billsNow(): Bills[] {
    this.speedNow();
    return this.speedKept!.bills;
  }

  private async status(res: ServerResponse) {
    const held = await this.standing();
    const speedBy = new Map(this.speedNow().map((x) => [x.provider, { answers: x.answers, medianTtftMs: x.medianTtftMs }]));
    const billsBy = new Map(this.billsNow().map((x) => [x.provider, { checked: x.checked, over: x.over }]));
    const providers = [...this.o.registry.entries.values()].map((e) => ({
      address: e.address, name: e.manifest?.name ?? null, endpoint: e.account.endpoint, active: e.account.active, problem: e.problem,
      // Where this router found the listing: in the RPC's list of the program, only because peer routers named it, or only
      // in its own record of the nodes it watched before.
      found: this.o.registry.throughPeers.has(e.address) ? 'peers' : this.o.registry.fromLan.has(e.address) ? 'lan' : this.o.registry.fromNodes.has(e.address) ? 'nodes' : this.o.registry.fromRecord.has(e.address) ? 'record' : 'rpc',
      // On this router's own network: where its requests go there, and the address on chain they would go to otherwise.
      lan: e.lan ?? null,
      // The router on this network that passed on the beacon it is reached at here (GET /orrery/lan), or null when heard here.
      lanFrom: e.lan && this.lan ? this.lan.passedOnBy(e.address) : null,
      lanAnswered: this.lanAnsweredBy.get(e.address) ?? 0,
      ...(this.lanHeldBy.get(e.address) ? { lanHeld: this.lanHeldBy.get(e.address) } : {}),
      ...(this.lanSavedBy.get(e.address) ? { lanSaved: usd(this.lanSavedBy.get(e.address)!) } : {}),
      // How long more its address on this network is passed over after it stopped answering there (ms), or 0.
      lanDownFor: this.o.registry.lanDownFor(e.address),
      // The nodes that name it at /orrery/known (--knows), by name when this router lists them.
      namedBy: this.o.registry.namedBy(e.address).map((a) => this.o.registry.entries.get(a)?.manifest?.name ?? a),
      // The peer relay this router's requests to this node go through now (--proxy-via-peers), or null for its own way.
      via: ((r) => (r ? `http://${r.host}:${r.port}` : null))(this.viaPeers ? relayFor(e.account.endpoint) : null),
      models: e.manifest?.models.length ?? 0, settled: usd(e.account.settled, 2), redeems: Number(e.account.redeems),
      ...(e.manifest?.burn ? { burn: e.manifest.burn } : {}),
      // The models this node keeps for $OREY holders, and whether this router's wallet gets its holder price there.
      // The holder tiers this node lists, and the one this router's wallet reaches there (from the standing already read).
      ...(e.manifest?.holder?.tiers?.length ? { holderTiers: e.manifest.holder.tiers, yourOff: held ? tierOff(e.manifest.holder.tiers, held.balance, held.supply) : 0 } : {}),
      // A node open to $OREY holders first lists its other models as held until then: those are named apart, with until when.
      ...((e.manifest?.models ?? []).some((m) => m.holdersOnly && !opensToAllAt(e, m.id)) ? { holdersOnly: { models: e.manifest!.models.filter((m) => m.holdersOnly && !opensToAllAt(e, m.id)).map((m) => m.id), youGetIn: !!held && tierOff(e.manifest?.holder?.tiers, held.balance, held.supply) > 0 } } : {}),
      // Whether this node's operator holds $OREY as this router last read it for a tie at the top of a route, and when: a
      // node whose operator holds is asked first when it ties. Never read for this list; absent until a tie reads it.
      ...((o) => (o ? { operatorHolds: { holds: o.holds, readAt: new Date(o.at).toISOString() } } : {}))(this.operatorHeld.get(e.account.authority.toBase58())),
      // The models on which this node gives $OREY holders longer answers (holderMaxOutput), and whether this router's
      // wallet gets them there (from the standing already read).
      // The models on which this node takes longer prompts from $OREY holders (holderContext), and whether this router's
      // wallet can send them there.
      ...((e.manifest?.models ?? []).some((m) => m.holderContext) ? { holderRoom: { models: e.manifest!.models.filter((m) => m.holderContext).map((m) => ({ model: m.id, upTo: m.holderContext!, others: m.context })), youGetIt: !!held && tierOff(e.manifest?.holder?.tiers, held.balance, held.supply) > 0 } } : {}),
      ...((e.manifest?.models ?? []).some((m) => m.holderMaxOutput) ? { holderLonger: { models: e.manifest!.models.filter((m) => m.holderMaxOutput).map((m) => ({ model: m.id, upTo: m.holderMaxOutput!, others: m.maxOutput })), youGetIt: !!held && tierOff(e.manifest?.holder?.tiers, held.balance, held.supply) > 0 } } : {}),
      // The requests a minute this node's list says it takes from one wallet (and from one with its $OREY holder price),
      // the number this router's wallet gets there (from the standing already read), and its answers in the last minute.
      ...(e.manifest?.perWallet ? { walletCap: { perMinute: e.manifest.perWallet.perMinute, ...(e.manifest.perWallet.holders ? { holders: e.manifest.perWallet.holders } : {}), yours: walletCapFor(e.manifest, held ? tierOff(e.manifest.holder?.tiers, held.balance, held.supply) : 0)!, lastMinute: this.answeredLastMinute(e.address) } } : {}),
      ...(e.listedManifest && holdersFirstNow(e.listedManifest) ? { holdersFirst: { until: new Date(Date.parse(e.listedManifest.holdersFirstUntil!)).toISOString(), youGetIn: !!held && tierOff(e.listedManifest.holder?.tiers, held.balance, held.supply) > 0 } } : {}),
      // The hours of every day this node keeps every model for $OREY holders (holderHours, from the list the router holds),
      // and whether this router's wallet gets in then (from the standing already read).
      ...(e.listedManifest?.holderHours ? { holderHours: { from: e.listedManifest.holderHours.from, to: e.listedManifest.holderHours.to, youGetIn: !!held && tierOff(e.listedManifest.holder?.tiers, held.balance, held.supply) > 0 } } : {}),
      // The files root this node's list states for each model it serves, for the console's note on the same files.
      ...((e.manifest?.models ?? []).some((m) => m.weights?.root) ? { filesRoots: e.manifest!.models.filter((m) => m.weights?.root).map((m) => ({ model: m.id, root: m.weights!.root! })) } : {}),
      tee: e.tee ? { verified: e.tee.verified, dev: e.tee.dev, reason: e.tee.reason } : null, observed: this.stats.get(e.address),
      modelServer: e.upstream ?? null, healthMs: e.healthMs ?? null, healthAt: e.healthAt ?? null, ...(e.holderSlots ? { holderSlots: e.holderSlots } : {}),
      // This router's own record of the node: health checks made, and how many found it up.
      watched: this.o.registry.watched(e.address),
      // How fast it started answering this router, by the router's clock, and the whole record in lines a person reads.
      speed: speedBy.get(e.address) ?? null,
      // Its bills in the last 24 hours against the prices it listed on chain: how many, and how many were above them.
      bills: billsBy.get(e.address) ?? null,
      // Whether it paced the last sealed answer it was asked to pace; null before it was asked.
      paced: this.pacedBy.get(e.address) ?? null,
      // What the peer routers this router reads saw of it, added up; null when none has a note on it.
      peers: sumPeers(this.peerNotes, e.address),
      record: recordLines({ watched: this.o.registry.watched(e.address), observed: this.stats.get(e.address), speed: speedBy.get(e.address), bills: billsBy.get(e.address), paced: this.pacedBy.get(e.address), peers: sumPeers(this.peerNotes, e.address) }),
      // Whether its last health check was answered (null before the first check), and since when it has not been.
      answering: e.unansweredAt ? false : e.healthAt ? true : null, unansweredSince: e.unansweredAt ?? null,
      // Seconds it is still asked after the others, having said every slot was answering; null when it has not.
      full: ((until) => (until > Date.now() ? Math.ceil((until - Date.now()) / 1000) : null))(this.fullUntil.get(e.address) ?? 0),
      // How a request and its payment go to this node: inside (both sealed to its own key), request (sealed, payment in
      // headers), plain (JSON inside TLS), or withheld (it showed a signed wire key before and shows none now).
      sealing: e.wire ? (e.wireInside ? 'inside' : 'request') : this.o.registry.pinned(e.address) ? 'withheld' : 'plain',
      // It turned away a request paid in headers since the last read of the map ("paymentInsideOnly": true on the node).
      ...(this.insideOnly.marked(e.address, this.o.registry.refreshedAt) ? { paidInHeadersRefused: true } : {}),
      burn: e.manifest?.burn ? { share: e.manifest.burn.share, verified: !!e.burn, spent: usd(e.burn?.spent ?? 0n), burned: (e.burn?.burned ?? 0n).toString(), receipts: e.burn?.receipts ?? 0, kept: e.burn?.kept ?? null } : null,
    }));
    const channels = this.o.channels.list().map((c) => ({ provider: c.provider, channel: c.channel, deposit: usd(c.deposit), spent: usd(c.cumulative), left: usd(c.deposit - c.cumulative) }));
    // How private requests are right now, over the nodes this router would use: the same sentence orrery doctor says.
    const usable = [...this.o.registry.entries.values()].filter((e) => e.account.active && e.manifest && !e.problem).map((e) => ({ wire: !!e.wire, inside: !!e.wire && !!e.wireInside, enclave: !!e.tee?.verified }));
    // And how sealed answers come back: the beat asked for, and how many of the nodes this router would use paced theirs.
    const usableAt = [...this.o.registry.entries.values()].filter((e) => e.account.active && e.manifest && !e.problem).map((e) => e.address);
    const pace = { ms: this.o.frameMs ?? 100, paced: usableAt.filter((a) => this.pacedBy.get(a) === true).length, asked: usableAt.filter((a) => this.pacedBy.has(a)).length };
    const privacy = usable.length ? { pace, line: privacySentence(usable, !!nodeProxy(), pace), inside: usable.filter((x) => x.inside).length, nodes: usable.length, enclaves: usable.filter((x) => x.enclave).length, proxied: !!nodeProxy() } : null;
    const s = await this.standing();
    // The nodes on this network where this wallet's $OREY gets the holder price, with how much it takes off.
    const holderHere = s && this.lan ? [...this.o.registry.entries.values()].filter((e) => e.lan).map((e) => ({ name: e.manifest?.name ?? `${e.address.slice(0, 6)}\u2026`, off: tierOff(e.manifest?.holder?.tiers, s.balance, s.supply) })).filter((x) => x.off > 0).sort((a, b) => b.off - a.off) : [];
    // Where this wallet stands: its holder price at the nodes that list one, and the nearest step up.
    const priced = [...this.o.registry.entries.values()].filter((e) => e.account.active && !e.problem && e.manifest?.holder?.tiers?.length).map((e) => ({ name: e.manifest?.name ?? e.address.slice(0, 6), tiers: e.manifest!.holder!.tiers }));
    // How far this computer's clock is from the peers' (from the notes they already answered with): a $OREY pass is
    // taken only within two minutes, so a wrong clock is named here before relays and room maps quietly turn it away.
    const offs = [...this.peerClock.values()];
    const off = peersOffsetMs(offs);
    const lane = !!s && s.balance > 0n && s.balance * 10_000n >= s.supply * HOLDER_LANE_BP;
    const holder = s ? { mint: s.mint, balance: s.balance.toString(), supply: s.supply.toString(), share: sharePct(s), ...(s.inPools ? { inPools: { amount: s.inPools.amount.toString(), positions: s.inPools.positions } } : {}), line: standingLine(s, priced, TICKER), lane, clock: off === null ? null : { peers: offs.length, offsetMs: off, line: passClockLine(off, offs.length, lane && !!this.o.channels.walletSigner()) } } : null;
    // The models this wallet gets its holder price on at some node, for the console's sentence on :holder.
    const usableNow = new Set(this.o.registry.usable().map((e) => e.address));
    const holderPriceModels = [...new Set(providers.filter((p) => usableNow.has(p.address) && ((p as { yourOff?: number }).yourOff ?? 0) > 0).flatMap((p) => this.o.registry.entries.get(p.address)?.manifest?.models.map((m) => m.id) ?? []))].sort();
    send(res, 200, { version: PACKAGE_VERSION, ...(this.o.weightsModels ? { weightsModels: true } : {}), ...(this.keepNone ? { keep: 'none' } : this.o.keepDays ? { keepDays: this.o.keepDays } : {}), ...(this.o.record ? { record: { answers: this.o.record.answers, lost: this.o.record.lost } } : {}), local: this.local ? { url: this.local.base, answering: this.local.answering, models: this.local.models, answered: this.local.answered, ...(this.local.upTo !== undefined ? { upTo: this.local.upTo } : {}) } : null, holderPriceModels, discovery: this.o.registry.discovery, rpcLeftOut: this.o.registry.rpcLeftOut, peers: [...this.peerSaid].map(([url, p]) => ({ url: url.split('#')[0], pinned: url.includes('#'), ...(this.peerClock.has(url) ? { clockMs: this.peerClock.get(url) } : {}), via: this.met.get(url) ?? null, name: this.peerNames.get(url) ?? null, relayPort: this.peerRelay.get(url.split('#')[0].replace(/\/$/, '')) ?? null, relayOpen: this.peerRelayOpen.get(url.split('#')[0].replace(/\/$/, '')) ?? null, relayFull: this.peerRelayFull.get(url.split('#')[0].replace(/\/$/, '')) ?? null, relayHolders: this.peerRelayHolders.get(url.split('#')[0].replace(/\/$/, '')) ?? null, relayHoldersOnly: this.peerRelayHoldersOnly.get(url.split('#')[0].replace(/\/$/, '')) ?? null, relayDownFor: this.relayDownFor(url), ...(this.lanSharedBy.has(url.split('#')[0].replace(/\/$/, '')) ? { lanShared: this.lanSharedBy.get(url.split('#')[0].replace(/\/$/, '')) } : {}), ...(this.lanShareRefusedBy.has(url.split('#')[0].replace(/\/$/, '')) ? { lanShareRefused: true } : {}), ...(this.lanShareHoldersOnlyBy.has(url.split('#')[0].replace(/\/$/, '')) ? { lanHoldersOnly: true } : {}), ...(this.lanHolderInBy.has(url.split('#')[0].replace(/\/$/, '')) ? { lanHolderIn: true } : {}), unlisted: (this.peerNotes.get(url) ?? []).filter((n) => !this.o.registry.entries.has(n.address)).length, readMs: this.peerMs.get(url) ?? null, kept: this.peerKept.has(url), say: this.peerSay(url), written: this.peerSaid.get(url)?.at ? this.notesWritten(url) : null, retryAt: peerBackoffMs(p.missed) ? (this.peerTried.get(url) ?? 0) + peerBackoffMs(p.missed) : null, ...p })), peerRelay: this.usingPeerRelay, peerRelays: this.usingPeerRelays, proxyViaPeers: this.viaPeers, peerRelaysAside: this.viaPeers && !!nodeProxy(), lanRelaysPassed: this.lanRelaysPassed, spreadRelays: !!this.o.spreadRelays, lan: this.lan ? { listening: this.lan.address, heard: this.lan.fresh().length, nodes: [...this.o.registry.entries.values()].filter((e) => e.lan).length, routers: this.lan.routersHeard().map((r) => ({ key: r.router, url: r.url, at: r.at })), peers: !!this.o.lanPeers, first: !!this.o.lanFirst, only: !!this.o.lanOnly, answered: this.lanAnswered, ...(this.lanHeld ? { held: this.lanHeld } : {}), ...(this.lanSaved > 0n ? { saved: usd(this.lanSaved) } : {}), refused: this.lanRefused, unsigned: this.o.registry.lanUnsignedNow().map((a) => this.o.registry.entries.get(a)?.manifest?.name ?? `${a.slice(0, 6)}\u2026`), unlisted: this.lan.fresh().filter((b) => !this.o.registry.entries.has(b.listing)).length, shared: this.lanShared, ...(this.lanSharedUnlisted ? { sharedUnlisted: this.lanSharedUnlisted } : {}), ...(this.lanSharedRefused ? { sharedRefused: this.lanSharedRefused } : {}), key: this.o.channels.session.publicKey.toBase58(), ...(this.nearAsked ? { near: { asked: this.nearAsked, here: this.nearHere } } : {}), ...(holderHere.length ? { holderHere } : {}) } : null, lanAnnouncing: this.lanAnnouncing ? { ...this.lanAnnouncing, ...(this.o.lanShareHolders ? { holdersOnly: { shared: this.lanHolderShared, refused: this.lanHolderRefused } } : {}) } : null, vouches: this.o.registry.vouches().map((v) => ({ by: this.o.registry.entries.get(v.by)?.manifest?.name ?? v.by, named: v.named.map((a) => ({ name: this.o.registry.entries.get(a)?.manifest?.name ?? null, address: a, onMap: this.o.registry.entries.has(a), notListing: !this.o.registry.entries.has(a) && this.o.registry.isAbsent(a) })) })), relay: this.relay ? { port: (this.relay.server.address() as { port: number } | null)?.port ?? null, relayed: this.relay.relayed, routersToday: this.relay.routersToday, bytes: this.relay.bytes, today: this.relay.today, maxBytes: this.relay.maxBytes || null, forHolders: this.relay.forHolders, holderLane: !!this.o.holders, refused: this.relay.refused, open: this.relay.open, perClient: this.relay.perClient, peersOnly: !!this.o.relayPeersOnly } : null, route: this.o.route, privateOnly: !!this.o.privateOnly, ...(this.o.sealSecrets ? { sealSecrets: { sealed: this.secretsSealed, refused: this.secretsRefused } } : {}), ...(this.o.sealWords?.length ? { sealWords: { terms: this.o.sealWords.length, sealed: this.wordsSealed, refused: this.wordsRefused } } : {}), holderOnly: !!this.o.holderOnly, keepPlace: !!this.o.keepPlace, ...(this.o.holders ? { holderReads: { ...this.o.holders.reads, kept: this.o.holders.walletsKept } } : {}), ...(this.holderChecks.answered ? { holderChecks: { ...this.holderChecks, apps: holderCheckApps(this.holderChecksByApp) } } : {}), ...(this.heldTodayNow().answers ? { heldToday: { answers: this.heldTodayNow().answers, usd: usd(this.heldTodayNow().units) } } : {}), ...(this.couldTodayNow().answers ? { couldToday: { answers: this.couldTodayNow().answers, usd: usd(this.couldTodayNow().units), off: this.couldTodayNow().off } } : {}), ...(this.holderNews.length ? { holderNews: this.holderNews.slice().reverse() } : {}), privacy, proxy: nodeProxy()?.label ?? null, proxySeen: nodeProxy() && this.farSide ? { node: this.farSide.node, address: this.farSide.address, also: this.farSide.also, givenAway: this.farSide.givenAway, checkedAt: this.farSide.checkedAt } : null, refreshedAt: this.o.registry.refreshedAt, spentToday: usd(this.o.channels.todaySpent()), holder, providers, channels, trips: this.trips.slice(-50).reverse().map((t) => (t.task && this.tasks.isPrivate(t.task) ? { ...t, privateTask: true } : t)), agents: this.agents!.list(Date.now(), [...(this.o.agentModels?.keys() ?? []), ...(this.o.agentRoutes?.keys() ?? []), ...(this.o.agentWeights?.keys() ?? [])]).map((a) => ({ name: a.name, cap: a.cap === null ? null : usd(a.cap), spent: usd(a.spent), answers: a.answers, left: a.cap === null ? null : usd(a.cap > a.spent ? a.cap - a.spent : 0n), ...(this.o.agentModels?.get(a.name) ? { models: [...this.o.agentModels.get(a.name)!] } : {}), ...(this.o.agentRoutes?.get(a.name) ? { route: this.o.agentRoutes.get(a.name) } : {}), ...(this.o.agentWeights?.get(a.name) ? { weights: this.o.agentWeights.get(a.name) } : {}), ...this.agentBlockedOf(a.name) })) });
  }

  /** A request that had to go sealed and found no verified enclave serving its model: counted by model, then refused
   * with the models a :private prompt can reach now, in the body and in x-orrery-private-models. */
  private refusedPrivate(model: string, e: Unserved): Unserved {
    if (!NOT_COUNTED.has(e)) this.privateRefused.note(model, e.message);
    const reach = privateReach(privateFitAt(this.o.registry.offering()).keys());
    // A node of this model that answered 409 enclave_key is checked again at the next read of the map: the client is
    // told when, so it asks again then rather than at once or never.
    const recheck: Record<string, string> = this.o.registry.offers(model).some((o) => o.entry.tee?.reason === ENCLAVE_KEY_MOVED)
      ? { 'retry-after': String(nextReadSecs(this.o.registry.refreshedAt, this.o.refreshSecs ?? DEFAULT_REFRESH_SECS, Date.now())) }
      : {};
    return new Unserved(e.message, e.status, e.code, { ...e.headers, ...recheck, ...(reach.models.length ? { 'x-orrery-private-models': reach.models.join(',') } : {}) }, { ...e.extra, privateReach: reach.line, privateModels: reach.models });
  }

  private async chat(req: IncomingMessage, res: ServerResponse) {
    return this.serve(await readJson(req), req, res, null);
  }

  /** The Anthropic Messages API: translated to a chat request, served the same way, answered in Anthropic's shape. */
  private async messages(req: IncomingMessage, res: ServerResponse) {
    const a = await readJson(req);
    if (typeof a.model !== 'string') throw new Unserved('model is required', 400, 'bad_request');
    if (!Array.isArray(a.messages) || !a.messages.length) throw new Unserved('messages is required', 400, 'bad_request');
    return this.serve(toOpenAI(a), req, res, { kind: 'anthropic', id: `msg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`, withheld: identityIn(a) });
  }

  /** The OpenAI Responses API: translated to a chat request, served the same way, answered as a response object. */
  /** OpenAI embeddings: routed and paid like any answer, priced on input tokens only. */
  private async embeddings(req: IncomingMessage, res: ServerResponse) {
    const a = await readJson(req);
    if (typeof a.model !== 'string' && !Array.isArray(a.models)) throw new Unserved('model is required', 400, 'bad_request');
    if (a.input === undefined || (Array.isArray(a.input) && !a.input.length)) throw new Unserved('input is required', 400, 'bad_request');
    return this.serve({ ...a, stream: false }, req, res, { kind: 'embeddings', id: '', withheld: identityIn(a) });
  }

  /** Reranking (a query and the documents to order by it, the shape vLLM and Infinity serve): routed and paid like any
   * answer, priced on input tokens only, as embeddings are. */
  /** Whether the wallet that runs a node holds $OREY (HOLDER_LANE_BP of the supply), read at most once every 30 minutes
   * per operator and only for nodes a route cannot tell apart. A first read waits at most 300 ms; past that the
   * request goes on in the route's order and the answer is kept for the next one. */
  private async operatorHolds(e: ProviderEntry): Promise<boolean> {
    if (!this.o.holders) return false;
    const key = e.account.authority.toBase58();
    const have = this.operatorHeld.get(key);
    if (have && Date.now() - have.at < OPERATOR_HOLDS_MS) return have.holds;
    let p = this.operatorReading.get(key);
    if (!p) {
      p = this.o.holders
        .standing(e.account.authority)
        .then(
          (s) => {
            const holds = !!s && s.balance > 0n && s.balance * 10_000n >= s.supply * HOLDER_LANE_BP;
            this.operatorHeld.set(key, { holds, at: Date.now() });
            return holds;
          },
          () => have?.holds ?? false,
        )
        .finally(() => this.operatorReading.delete(key));
      this.operatorReading.set(key, p);
    }
    if (have) return have.holds;
    return Promise.race([p, new Promise<boolean>((r) => setTimeout(() => r(false), 300).unref())]);
  }

  /** POST /orrery/holder-check: whether the wallet that signed holds $OREY, for an app that opens its own features to
   * holders. The balance is read through the router's holder cache, as for its own standing. */
  private async holderCheck(req: IncomingMessage, res: ServerResponse) {
    if (!this.o.holders) return send(res, 503, { error: { code: 'no_holder_book', message: `this router does not read $${TICKER} holdings` } });
    const read = readHolderCheck(await readJson(req));
    if ('status' in read) return send(res, read.status, { error: { code: read.code, message: read.message } });
    const owner = new PublicKey(read.check.wallet);
    if (!this.o.holders.knows(owner)) {
      const b = this.newWallets.take();
      if (!b.ok) return send(res, 429, { error: { code: 'too_many_new_wallets', message: `this router has read ${this.newWallets.perMin} new wallets\u2019 $${TICKER} in the last minute; try again in ${b.retryAfterS} s` } }, { 'retry-after': String(b.retryAfterS) });
    }
    const s = await this.o.holders.standing(owner).catch(() => undefined);
    if (s === undefined) return send(res, 503, { error: { code: 'chain_unreachable', message: `could not read the wallet\u2019s $${TICKER} on chain just now; try again in a moment` } });
    this.holderChecks.answered += 1;
    const answer = holderCheckAnswer(read.check, s, this.o.holders.readAt(owner));
    if (answer.holder) this.holderChecks.holders += 1;
    countHolderCheck(this.holderChecksByApp, answer.app, answer.holder);
    return send(res, 200, answer);
  }

  /** The route's order, with the nodes tied at the top put operator-holds-$OREY first, and the node that won the tie. */
  private async operatorTie<C extends Candidate>(order: C[], route: Route): Promise<{ order: C[]; won?: { node: C; past: C } }> {
    if (!this.o.holders || !TIEBREAK_ROUTES.includes(route)) return { order };
    const tied = tiedAtTop(order);
    if (!tied.length) return { order };
    const held = new Map(await Promise.all(tied.map(async (c) => [c.entry.address, await this.operatorHolds(c.entry).catch(() => false)] as const)));
    const out = operatorFirst(order, (c) => held.get(c.entry.address) === true);
    if (out.won) {
      const pair = `${out.won.node.offer.id}:${out.won.node.entry.address}:${out.won.past.entry.address}`;
      if (!this.tieSaid.has(pair)) {
        this.tieSaid.add(pair);
        const nameOf = (c: C) => c.entry.manifest?.name ?? `${c.entry.address.slice(0, 6)}\u2026`;
        this.log(`${out.won.node.offer.id}: ${nameOf(out.won.node)} and ${nameOf(out.won.past)} match on price and speed; ${nameOf(out.won.node)} first, its operator holds $${TICKER}`);
      }
    }
    return out;
  }

  /** The node in its first days this conversation goes to first, ahead of the route's pick, when it is the turn of one. */
  private newcomerTurn(offers: { entry: ProviderEntry; offer: ModelOffer }[], first: Candidate | undefined, route: Route, estIn: number, estOut: number, offOf: (e: ProviderEntry) => number, messages: unknown): Candidate | null {
    const every = this.o.newcomers ?? 0, days = this.o.newcomerDays;
    if (every <= 0 || !NEWCOMER_ROUTES.includes(route) || !opensConversation(messages) || Math.random() * every >= 1) return null;
    const now = Date.now();
    const young = offers.filter((o) => inFirstDays(o.entry, now, days));
    if (!young.length) return null;
    const isNew = (a: string) => { const e = this.o.registry.entries.get(a); return !!e && inFirstDays(e, now, days); };
    return newcomerFirst(rank(young, route, estIn, estOut, this.stats, 0, offOf, () => 0, (e) => this.priorOf(e)), first, {
      now, days, seen: (a) => this.stats.get(a), hasChannel: (a) => !!this.o.channels.get(a), mayOpen: mayOpenToNewcomer(this.o.channels.list(), isNew, now),
    });
  }

  /** The candidate whose node keeps this wallet's place for its next step at that model, and how long is left. */
  /** The models on an agent's list its own settings keep it from, for its row in the status. */
  private agentBlockedOf(name: string): { blocked?: { model: string; why: string }[] } {
    const menu = this.o.agentModels?.get(name);
    if (!menu) return {};
    const blocked = agentBlocked(menu, this.o.registry.offering(), this.o.agentWeights?.get(name), this.o.privateOnly ? 'privacy' : this.o.agentRoutes?.get(name));
    return blocked.length ? { blocked } : {};
  }

  private placeBack<C extends { offer: { id: string }; entry: { address: string } }>(cands: C[]): { cand: C; left: number; booked: boolean } | null {
    const now = Date.now();
    for (const c of cands) {
      const p = this.places.get(c.offer.id);
      if (!p) continue;
      if (p.until <= now) {
        this.places.delete(c.offer.id);
        continue;
      }
      if (p.address === c.entry.address) return { cand: c, left: p.until - now, booked: !!p.booked };
    }
    return null;
  }

  /** Book a GPU slot before a job, for $OREY holders: the nodes serving the model at this wallet's holder price are
   * tried best first, each with a booking signed by that channel's session key (sealed to a node with a wire key), until
   * one holds a slot. The next request for the model then goes there first, the way it goes back to a node that kept a
   * place. Nothing is paid for a booking. */
  private async bookAhead(req: IncomingMessage, res: ServerResponse) {
    const a = await readJson(req);
    const model = typeof a.model === 'string' ? a.model.trim() : '';
    if (!model) throw new Unserved('model is required: the model the job will ask', 400, 'bad_request');
    const offers = this.o.registry.offers(model);
    if (!offers.length) throw new Unserved(`no provider on the network serves ${model}`, 404, 'model_not_found');
    const offOf = await this.offOf();
    // A slot is a node's own: the enclave behind one takes its work as it comes.
    const holding = offers.filter((o) => !o.entry.enclaved && offOf(o.entry) > 0);
    if (!holding.length) throw new Unserved(bookNoHolderNode(model, TICKER), 403, 'holders_only');
    const ranked = rank(holding, this.o.route, 2_000, 500, this.stats, this.o.minReputation, offOf, () => 0, (e) => this.priorOf(e));
    const tried: BookTry[] = [];
    for (const cand of ranked.slice(0, 3)) {
      const address = cand.entry.address;
      const name = cand.entry.manifest?.name ?? `${address.slice(0, 6)}\u2026`;
      if (!cand.entry.wire && this.o.registry.pinned(address)) {
        tried.push({ name, said: 'it showed a signed wire key before and shows none now' });
        continue;
      }
      try {
        const ch = await this.o.channels.ensure(address, 1n);
        const booking = JSON.stringify(signBooking(signerOf(this.o.channels.session), new PublicKey(ch.channel), new PublicKey(address)));
        const body = cand.entry.wire ? sealToNode(cand.entry, Buffer.from(booking)).body : booking;
        const r = await fetchNode(`${cand.entry.account.endpoint.replace(/\/$/, '')}/orrery/book`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, timeoutMs: 10_000 });
        const j = (await r.json().catch(() => ({}))) as BookAnswer;
        if (r.status === 200 && j.booked) {
          const holdSecs = Math.max(1, Math.floor(Number(j.holdSecs) || 0));
          this.places.set(cand.offer.id, { address, until: Date.now() + holdSecs * 1_000, booked: true });
          if (!j.already) this.log(bookedLine(cand.offer.id, name, holdSecs, cand.off, TICKER));
          return send(res, 200, { booked: true, model: cand.offer.id, node: name, address, holdSecs, until: j.until ?? new Date(Date.now() + holdSecs * 1_000).toISOString(), off: cand.off, ...(j.already ? { already: true } : {}) });
        }
        tried.push({ name, said: j.error?.message ?? `HTTP ${r.status}` });
      } catch (e) {
        tried.push({ name, said: (e as Error).message });
      }
    }
    throw new Unserved(bookNoneTook(model, tried), 503, 'no_booking', { 'retry-after': '3' });
  }

  /** Once an answer is done: a node that said it keeps the place is remembered from now for that long; one that kept
   * it and did not keep it again is let go. */
  private placeAfter(res: ServerResponse) {
    const said = this.placeSaid.get(res);
    if (!said) return;
    if (said.held) this.places.set(said.model, { address: said.address, until: Date.now() + said.held * 1_000 });
    else if (this.places.get(said.model)?.address === said.address) this.places.delete(said.model);
  }

  private async rerank(req: IncomingMessage, res: ServerResponse) {
    const a = await readJson(req);
    if (typeof a.model !== 'string' && !Array.isArray(a.models)) throw new Unserved('model is required', 400, 'bad_request');
    if (typeof a.query !== 'string' || !a.query) throw new Unserved('query is required', 400, 'bad_request');
    if (!Array.isArray(a.documents) || !a.documents.length) throw new Unserved('documents is required: a list of the texts to rerank', 400, 'bad_request');
    return this.serve({ ...a, stream: false }, req, res, { kind: 'rerank', id: '', withheld: identityIn(a) });
  }

  /** Text to speech (the OpenAI shape: the text as input, a voice, a format): routed and paid like any answer, on its
   * text, one input token per 4 characters. The answer is the audio itself. */
  private async speech(req: IncomingMessage, res: ServerResponse) {
    const a = await readJson(req);
    if (typeof a.model !== 'string' && !Array.isArray(a.models)) throw new Unserved('model is required', 400, 'bad_request');
    if (typeof a.input !== 'string' || !a.input) throw new Unserved('input is required: the text to speak', 400, 'bad_request');
    return this.serve({ ...a, stream: false }, req, res, { kind: 'speech', id: '', withheld: identityIn(a) });
  }

  /** Image generation (the OpenAI shape: a prompt, n, a size): routed and paid like any answer, each image billed as
   * 1,000 output tokens and the prompt on input. The images come back base64 (b64_json), inside the seal like any answer. */
  private async images(req: IncomingMessage, res: ServerResponse) {
    const a = await readJson(req);
    if (typeof a.model !== 'string' && !Array.isArray(a.models)) throw new Unserved('model is required', 400, 'bad_request');
    if (typeof a.prompt !== 'string' || !a.prompt) throw new Unserved('prompt is required: what to draw', 400, 'bad_request');
    if (a.n !== undefined && imageCount({ n: a.n }) !== Number(a.n)) throw new Unserved('n is the number of images, 1 to 10', 400, 'bad_request');
    return this.serve({ ...a, stream: false }, req, res, { kind: 'image', id: '', withheld: identityIn(a) });
  }

  private async responses(req: IncomingMessage, res: ServerResponse) {
    const a = await readJson(req);
    if (typeof a.model !== 'string') throw new Unserved('model is required', 400, 'bad_request');
    if (a.input === undefined || (Array.isArray(a.input) && !a.input.length)) throw new Unserved('input is required', 400, 'bad_request');
    return this.serve(responsesToChat(a), req, res, { kind: 'responses', id: `resp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`, withheld: identityIn(a) });
  }

  /** A request may name fallbacks, as "a|b" or an OpenRouter-style models array: when no provider of one model can
   * serve it (none listed, over the price ceiling, all cooling down or all failed before answering), the next is tried. */
  private async serve(body: Record<string, unknown>, req: IncomingMessage, res: ServerResponse, anth: Shape | null) {
    const list = Array.isArray(body.models) && body.models.length && body.models.every((m) => typeof m === 'string') ? (body.models as string[]) : typeof body.model === 'string' ? body.model.split(req.headers[SCATTER_HEADER] === undefined ? '|' : /[|,]/).map((m) => m.trim()).filter(Boolean) : [];
    if (!list.length) throw new Unserved('model is required', 400, 'bad_request');
    const rest: Record<string, unknown> = { ...body };
    delete rest.models;
    // A piece of a job for several owners: the models named are as good as each other, because one model may have one owner.
    if (list.length > 1 && req.headers[SCATTER_HEADER] !== undefined) return this.serveOne({ ...rest, model: list[0] }, req, res, anth, list.slice(1, 8));
    let last: Unserved | null = null;
    // Nodes asked for this request that did not answer, across its models: counted once the request has no answer at all.
    let asked = 0;
    for (const m of list.slice(0, 4)) {
      try {
        return await this.serveOne({ ...rest, model: m }, req, res, anth);
      } catch (e) {
        const u = e as Unserved & { asked?: number };
        asked += u.asked ?? 0;
        if (res.headersSent || !['model_not_found', 'over_price_ceiling', 'over_budget', 'no_provider', 'all_failed', 'context_length_exceeded', 'tools_not_supported'].includes(u.code)) throw e;
        last = u;
        if (list.length > 1) this.log(`${m}: ${u.message}; trying the next model`);
      }
    }
    // Kept so the router's spend can say what went unanswered, and that nothing was signed for it. A request a fallback
    // model answered is not one of them.
    if (asked > 0) this.keepUnanswered({ at: Date.now(), model: list[0], asked });
    throw last ?? new Unserved('model is required', 400, 'bad_request');
  }

  /** Answers a chat request from the model server on this computer, passing its answer (streamed or not, an error
   * too) back as it comes, with no channel, payment or seal. When the server does not answer, or answers with a
   * server error, a model a node serves goes to the network (false); one no node serves is refused. */
  private async answerLocally(body: Record<string, unknown>, res: ServerResponse, began: number): Promise<boolean> {
    const local = this.local!, model = String(body.model);
    let r: Response;
    try {
      const { reasoning_effort: effort, ...usual } = body, told = effortOf(effort);
      r = await local.ask('chat/completions', body);
      // As a node does: a model that cannot be told how long to think answers the way it always would.
      if (told && (r.status === 400 || r.status === 422)) {
        const said = await r.text().catch(() => '');
        r = refusesEffort(r.status, said) ? await local.ask('chat/completions', usual) : new Response(said, { status: r.status, headers: r.headers });
      }
      if (r.status >= 500) {
        await r.body?.cancel().catch(() => undefined);
        throw new Error(`it answered ${r.status}`);
      }
    } catch (e) {
      const why = (e as Error).message;
      if (this.o.registry.offers(model).length) {
        this.log(`${model}: the model server on this computer did not answer (${why}); asking the network`);
        return false;
      }
      throw new Unserved(`the model server on this computer (${local.base}) did not answer for ${model} (${why}), and no node on the network serves it`, 502, 'local_unavailable');
    }
    const ttft = Math.round(performance.now() - began);
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-cache', 'x-orrery-local': '1', 'x-orrery-route': 'local', 'x-orrery-privacy': receiptHeader(LOCAL_RECEIPT), 'x-orrery-cost': '0', 'x-orrery-ttft-ms': String(ttft) });
    if (r.body) {
      const from = r.body as unknown as AsyncIterable<Uint8Array>;
      const heard = (c: AnswerCheck): void => {
        const line = checkLine(c);
        if (line) this.log(line);
      };
      for await (const chunk of r.ok && this.checkAskedOf.has(res) ? withCheck(from, body.stream === true, body, heard) : from) {
        if (res.destroyed) break;
        res.write(chunk);
      }
    }
    res.end();
    if (r.ok) local.answered += 1;
    this.log(r.ok ? `${model}: answered by the model server on this computer in ${Math.round(performance.now() - began)} ms; nothing left it and nothing was paid` : `${model}: the model server on this computer said ${r.status}; passed back as it said it`);
    return true;
  }

  /** Whether a chat request for a model the server here lists stays here under --local-up-to. A bigger one goes to the
   * network when a node serves the model; when none does it stays, since here is the only place that can answer it. */
  private stayLocal(body: Record<string, unknown>): boolean {
    const local = this.local!;
    if (local.fits(body)) return true;
    const model = String(body.model), size = localSize(body).toLocaleString('en-US'), upTo = (local.upTo ?? 0).toLocaleString('en-US');
    if (!this.o.registry.offers(model).length) {
      this.log(`${model}: about ${size} tokens, past --local-up-to ${upTo}, and no node on the network serves it; answered by the model server on this computer`);
      return true;
    }
    this.log(`${model}: about ${size} tokens, past --local-up-to ${upTo}; asking the network`);
    return false;
  }

  private async serveOne(body: Record<string, unknown>, req: IncomingMessage, res: ServerResponse, anth: Shape | null, others: string[] = []) {
    const began = performance.now();
    if (typeof body.model !== 'string') throw new Unserved('model is required', 400, 'bad_request');
    if (asksCheck(req.headers['x-orrery-check'])) this.checkAskedOf.add(res);
    // A chat request for a model the model server on this computer lists goes there and never leaves (--local), unless
    // it names a node (x-orrery-provider) or asks for the network (x-orrery-local: 0).
    if (this.local && !anth && this.local.has(body.model) && !req.headers['x-orrery-provider'] && String(req.headers['x-orrery-local'] ?? '') !== '0' && this.stayLocal(body) && (await this.answerLocally(body, res, began))) return;
    if (this.local && anth && this.local.has(body.model) && !this.o.registry.offers(body.model).length) throw new Unserved(`${body.model} is on the model server on this computer, which this router answers from on /v1/chat/completions; no node on the network serves it`, 404, 'model_not_found');
    let patienceMs: number;
    let frameMs: number;
    try {
      patienceMs = patienceFrom(req.headers['x-orrery-patience'] === undefined ? undefined : String(req.headers['x-orrery-patience']), this.o.patienceMs ?? 8_000);
      // The beat for this request's sealed answer: x-orrery-frame-ms, else the router's --frame-ms (0 turns it off).
      frameMs = frameMsFrom(req.headers['x-orrery-frame-ms'], this.o.frameMs ?? 100);
    } catch (e) {
      throw new Unserved((e as Error).message, 400, 'bad_request');
    }
    // A proxy that is set and gives this computer's address to a node hides nothing: the request stays here.
    if (this.farSide?.givenAway && nodeProxy()) throw new Unserved(`${this.farSide.node} sees ${this.farSide.givenAway}, this computer's own address, through the proxy; nothing is sent until the proxy stops giving it away`, 503, 'proxy_gives_address_away');
    const header = String(req.headers['x-orrery-route'] ?? '');
    const rootAsked = typeof body.model === 'string' ? stripRoot(body.model) : { raw: body.model, root: null };
    const weightsAsked = typeof rootAsked.raw === 'string' ? stripWeights(rootAsked.raw) : { raw: rootAsked.raw, weights: null };
    const holderAsked = typeof weightsAsked.raw === 'string' ? stripHolder(weightsAsked.raw) : { raw: weightsAsked.raw, holder: false };
    const lanAsked = typeof holderAsked.raw === 'string' ? stripLan(holderAsked.raw) : { raw: holderAsked.raw, lan: false };
    const asked = parseModel(applyAlias(lanAsked.raw as string, this.o.aliases), (ROUTES as readonly string[]).includes(header) ? (header as Route) : this.o.route);
    // An agent given a route (--agent-route) goes by it whatever its request asks; --private-only still comes first.
    const agentAsked = req.headers['x-orrery-agent'] ? String(req.headers['x-orrery-agent']) : agentFromKey(apiKeyOf(req.headers));
    const agentRoute = agentAsked ? this.o.agentRoutes?.get(agentAsked) : undefined;
    // The job is named by header, or, for tools that can only set a key, in the key itself (orrery/<task>/<budget>).
    const keyed = req.headers['x-orrery-task'] ? null : taskFromKey(apiKeyOf(req.headers));
    const taskName = req.headers['x-orrery-task'] ? String(req.headers['x-orrery-task']) : keyed?.name ?? null;
    // A job made private (x-orrery-task-private, or a key ending /private) goes sealed to an enclave this router verified
    // or not at all, from that request on, whatever a later step asks. The mark with no job is refused, never ignored.
    const markHeader = req.headers['x-orrery-task-private'] === undefined ? null : String(req.headers['x-orrery-task-private']).trim();
    // A job can be pinned to the enclave images its owner trusts (x-orrery-task-images): that makes it private as well,
    // and from then on only enclaves that booted one of those images answer it.
    const imagesHeader = req.headers['x-orrery-task-images'] === undefined ? null : String(req.headers['x-orrery-task-images']);
    const imagesAsked = imagesHeader === null ? null : imagesHeader.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
    if (imagesAsked && (!imagesAsked.length || imagesAsked.some((h) => !/^[0-9a-f]{32,96}$/.test(h) || /^0+$/.test(h)))) throw new Unserved('x-orrery-task-images is a comma list of enclave image measurements in hex, 32 to 96 characters each (x-orrery-enclave-image on a sealed answer gives the first 32), and nothing was sent', 400, 'bad_request');
    if (imagesAsked && !taskName) throw new Unserved('x-orrery-task-images pins a job to enclave images; name the job with x-orrery-task (or the key orrery/<task>/<budget>), and nothing was sent', 400, 'bad_request');
    const markAsked = keyed?.private === true || imagesAsked !== null || (markHeader !== null && !/^(0|false|no)$/i.test(markHeader));
    if (markAsked && !taskName) throw new Unserved('x-orrery-task-private makes a job private; name the job with x-orrery-task (or the key orrery/<task>/<budget>/private), and nothing was sent', 400, 'bad_request');
    const taskPrivate = taskName !== null && (markAsked || this.tasks.isPrivate(taskName));
    // --seal-secrets: a request going out in the clear is read here first, and one that carries what looks like a
    // credential goes sealed to a verified enclave or not at all. A request already going sealed is not read for it.
    // x-orrery-max-check-age: the request goes sealed, and only to an enclave this router checked within that many seconds.
    let maxCheckAge: number | null;
    try {
      maxCheckAge = parseMaxCheckAge(req.headers[MAX_CHECK_AGE_HEADER]);
    } catch (e) {
      throw new Unserved((e as Error).message, 400, 'bad_request');
    }
    // x-orrery-enclave-image: the request goes sealed, and only to a verified enclave that booted one of these images.
    let imagePin: string[] | null;
    try {
      imagePin = parseImagePin(req.headers['x-orrery-enclave-image']);
    } catch (e) {
      throw new Unserved((e as Error).message, 400, 'bad_request');
    }
    // x-orrery-enclave-key: the request goes sealed, and only to a verified enclave whose claim names one of these keys.
    let keyPin: string[] | null;
    try {
      keyPin = parseKeyPin(req.headers['x-orrery-enclave-key']);
    } catch (e) {
      throw new Unserved((e as Error).message, 400, 'bad_request');
    }
    // x-orrery-payment: inside: the request goes only to a node that reads the channel and the voucher inside the seal.
    let paymentInside: boolean;
    try {
      paymentInside = parsePaymentAsk(req.headers[PAYMENT_HEADER]);
    } catch (e) {
      throw new Unserved((e as Error).message, 400, 'bad_request');
    }
    // --payment-inside: the router holds every request to it, whatever the request asks.
    if (this.o.paymentInsideOnly) paymentInside = true;
    const readFor = !this.o.privateOnly && !taskPrivate && maxCheckAge === null && imagePin === null && keyPin === null && (agentRoute ?? asked.route) !== 'privacy';
    const credential = this.o.sealSecrets && readFor ? credentialIn(body) : null;
    if (credential) this.credentialOf.set(res, credential.id);
    // --seal-words: the same for a request that mentions a term on the owner's own list.
    const listed = !credential && readFor && !!this.o.sealWords?.length ? listedIn(body, this.o.sealWords!) : null;
    if (listed !== null) this.listedOf.set(res, listed);
    const model = asked.model, route: Route = this.o.privateOnly || taskPrivate || credential || listed !== null || maxCheckAge !== null || imagePin !== null || keyPin !== null ? 'privacy' : agentRoute ?? asked.route;
    const pin = req.headers['x-orrery-provider'] ? String(req.headers['x-orrery-provider']) : null;
    const scatter = readScatter(req.headers[SCATTER_HEADER]);
    if (scatter === 'unreadable') throw new Unserved(`${SCATTER_HEADER} is a name of 8 to 64 letters, digits, - or _, a slash, how many pieces the job has, and if you like another slash and which one this is: ${SCATTER_HEADER}: my-contract-1/12/3`, 400, 'bad_scatter');
    if (scatter && pin) throw new Unserved(`${SCATTER_HEADER} gives the pieces to several owners, and x-orrery-provider names one node: leave one of them out`, 400, 'bad_scatter');
    const wantsStream = body.stream === true;
    const estIn = estimateInputTokens(body);
    const estOut = workOf(anth) ? workOut(anth, body) : Number(body.max_completion_tokens ?? body.max_tokens ?? 1_024);
    // The other models a scattered piece may go to, each asked for in the same way as the first: one word such as :private
    // behind the first and not behind the second would send a part of the job in the open.
    const alike = others.map((raw) => {
      const root = stripRoot(raw), weights = stripWeights(root.raw), holder = stripHolder(weights.raw), lan = stripLan(holder.raw), a = parseModel(applyAlias(lan.raw, this.o.aliases), (ROUTES as readonly string[]).includes(header) ? (header as Route) : this.o.route);
      if (a.route !== asked.route || root.root !== rootAsked.root || weights.weights !== weightsAsked.weights || holder.holder !== holderAsked.holder || lan.lan !== lanAsked.lan) throw new Unserved(`with ${SCATTER_HEADER} every model is asked for in the same way: put the same word behind each of them, or behind none`, 400, 'bad_scatter');
      return a.model;
    });
    let offers = [model, ...alike.filter((m, i) => m !== model && alike.indexOf(m) === i)].flatMap((m) => this.o.registry.offers(m));
    if (pin) offers = offers.filter((o) => o.entry.address.startsWith(pin));
    // A listing that says what its model is for gets only that kind of request; one that does not takes any, as before.
    const wantKind = workOf(anth) ?? 'chat';
    const otherKind = offers.find((o) => o.offer.kind !== undefined && o.offer.kind !== wantKind)?.offer.kind;
    offers = offers.filter((o) => o.offer.kind === undefined || o.offer.kind === wantKind);
    if (!offers.length && otherKind) throw new Unserved(`${model} is listed for ${otherKind}; send it to /v1/${kindPath(otherKind)}`, 400, 'wrong_kind');
    if (!offers.length) throw new Unserved(`no provider on the network serves ${model}${pin ? ` as ${pin}` : ''}`, 404, 'model_not_found');
    let rootSplit: { enclaves: typeof offers; holding: typeof offers } | null = null;
    // :open or :original: only the nodes whose price list states where the model's weights come from (the original, for
    // :original). When none does, no node is asked and the answer says what the nodes serving it state.
    // An agent kept to some builds (--agent-weights) asks as if with that suffix; the stricter of it and the request wins.
    const agentWeights = agentAsked ? this.o.agentWeights?.get(agentAsked) : undefined;
    const weightsAsk = strictestWeights(weightsAsked.weights, agentWeights);
    if (weightsAsk) {
      const ask = weightsAsk;
      const stating = offers.filter((o) => weightsFit(o.offer, ask));
      if (!stating.length && agentWeights === ask && weightsAsked.weights !== ask) throw new Unserved(`agent ${agentAsked} is answered only by nodes that state ${ask === 'original' ? 'the original weights' : 'where their weights come from'} (--agent-weights ${agentAsked}=${ask}), and none of the nodes serving ${model} does, so nothing was sent`, 404, 'weights_not_stated');
      if (!stating.length) throw new Unserved(weightsRefusal(model, ask, offers.map((o) => o.offer)), 404, 'weights_not_stated');
      offers = stating;
    }
    // :root-1db62946: only the nodes that state a files root starting with those digits, the very weight files.
    if (rootAsked.root) {
      const prefix = rootAsked.root;
      const holding = offers.filter((o) => rootFits(o.offer, prefix));
      if (!holding.length) throw new Unserved(rootRefusal(model, prefix, offers.map((o) => o.offer)), 404, 'weights_not_stated');
      rootSplit = { enclaves: offers.filter((o) => o.entry.tee?.verified && !rootFits(o.offer, prefix)), holding };
      offers = holding;
    }
    const lanOnly = this.o.lanOnly || String(req.headers['x-orrery-lan-only'] ?? '') === '1' || lanAsked.lan;
    if (lanOnly && !this.lan) {
      this.lanRefused++;
      throw new Unserved(LAN_ONLY_NOT_LISTENING, 503, 'lan_only');
    }
    if (lanOnly) {
      const near = offers.filter((o) => o.entry.lan);
      if (!near.length) {
        this.lanRefused++;
        const early = lanJustListening(Date.now() - this.lanSince, LAN_EVERY_MS);
        throw new Unserved(lanOnlyRefusal(model, offers.length) + (early?.note ?? ''), 503, 'lan_only', early ? { 'retry-after': String(early.retryAfter) } : {});
      }
      offers = near;
    }
    if (paymentInside) {
      const reading = offers.filter((o) => readsInside(o.entry));
      if (!reading.length) throw new Unserved(paymentInsideRefusal(model, [...new Set(offers.map((o) => o.entry.manifest?.name ?? `${o.entry.address.slice(0, 6)}\u2026`))], this.o.paymentInsideOnly && req.headers[PAYMENT_HEADER] === undefined ? 'router' : 'header'), 503, 'no_provider', { [PAYMENT_HEADER]: 'inside' });
      offers = reading;
    }
    const answering = offers.filter((o) => o.entry.upstream !== 'down');
    if (!answering.length) throw new Unserved(`every provider of ${model} reports its model server down right now`, 503, 'no_provider');
    // A prompt clearly longer than the context a node lists goes to a node that lists enough: the first would refuse
    // it, and that would count against it. Nothing changes when no node lists enough.
    // Longer than every context on offer: no node is asked, and the client gets the error it shortens its conversation on.
    // A node that takes longer prompts from $OREY holders (holderContext) is measured at that length for a wallet that
    // gets its holder price; a wallet that does not is told how much holders can send.
    const offOf = await this.offOf();
    const sized = answering.map((o) => ({ o, offer: { context: inCap(o.offer, offOf(o.entry)) } }));
    const over = tooLong(body, sized);
    if (over) {
      const roomier = answering.filter((o) => (o.offer.holderContext ?? 0) >= over.floor && !offOf(o.entry));
      const note = roomier.length ? holderContextNote(Math.max(...roomier.map((o) => o.offer.holderContext!)), `at ${roomier.length} node${roomier.length === 1 ? '' : 's'} on the map`, TICKER) : '';
      throw new Unserved(anth?.kind === 'anthropic' ? over.anthropic : over.openai + note, 400, 'context_length_exceeded');
    }
    const roomy = fitting(body, sized).map((x) => x.o);
    if (roomy.length < answering.length) this.log(`${model}: a prompt of at least ${textTokensAtLeast(body).toLocaleString('en-US')} tokens passes over ${answering.length - roomy.length} node${answering.length - roomy.length === 1 ? '' : 's'} that list${answering.length - roomy.length === 1 ? 's' : ''} less context`);
    offers = roomy;
    // An agent's request hands the model tools: it goes to nodes whose model server can let it use them.
    if (handsTools(body)) {
      const able = offers.filter((o) => !o.entry.noTools?.includes(o.offer.id));
      if (!able.length && offers.length) throw new Unserved(`this request hands ${model} tools, and ${offers.length === 1 ? 'the node that serves it cannot let it use them' : `none of the ${offers.length} nodes that serve it can let it use them`}. Send it without tools, or name another model`, 400, 'tools_not_supported');
      if (able.length < offers.length) this.log(`${model}: the request hands it tools, which ${offers.length - able.length} of ${offers.length} nodes cannot let it use; they are not asked`);
      offers = able;
    }
    let ceiling: Ceiling | undefined;
    try {
      ceiling = req.headers['x-orrery-max-price'] ? parseCeiling(String(req.headers['x-orrery-max-price'])) : this.o.maxPrice;
    } catch (e) {
      throw new Unserved((e as Error).message, 400, 'bad_request');
    }
    // Holder-first listings are asked only when this wallet gets that node's holder price: anyone else would be refused.
    const forUs = openTo(offers, offOf);
    if (!forUs.open.length) throw new Unserved(keptForHoldersRefusal(model, TICKER, forUs.closed, earliestAt(offers.map((o) => opensToAllAt(o.entry, model)))), 403, 'holders_only');
    offers = forUs.open;
    // x-orrery-holder-only or :holder: this one request goes only to nodes that give this wallet its holder price.
    // With --holder-only every request does, unless it says x-orrery-holder-only: 0.
    if (asksKeepPlace(req.headers['x-orrery-keep-place'], !!this.o.keepPlace)) this.keepPlaceOf.add(res);
    if (asksReceipt(req.headers['x-orrery-receipt'])) this.receiptOf.add(res);
    if (String(req.headers['x-orrery-card'] ?? '') === '1') this.cardAskedOf.set(res, askedText(body.messages));
    const holderOnlyHeader = String(req.headers['x-orrery-holder-only'] ?? '');
    const holderWide = !!this.o.holderOnly && holderOnlyHeader !== '0' && holderOnlyHeader !== '1' && !holderAsked.holder;
    if (holderOnlyHeader === '1' || holderAsked.holder || holderWide) {
      const priced = offers.filter((o) => offOf(o.entry) > 0);
      if (!priced.length) {
        const others = [...new Set(this.o.registry.offering().filter((e) => offOf(e) > 0).flatMap((e) => e.manifest!.models.filter((m) => m.id !== model && (m.kind === undefined || m.kind === wantKind)).map((m) => m.id)))].sort();
        throw new Unserved(holderOnlyRefusal(model, TICKER, offers.length, others, holderWide), 403, 'holder_only');
      }
      offers = priced;
      this.holderAskedOf.add(res);
    }
    if (ceiling) {
      const within = offers.filter((o) => underCeiling(discounted(o.offer.price, offOf(o.entry)), ceiling));
      if (!within.length) {
        const low = offers.map((o) => discounted(o.offer.price, offOf(o.entry))).sort((a, b) => a.input + a.output - (b.input + b.output))[0];
        const d = (u: number) => `$${(u / 1e6).toFixed(u % 10_000 ? 4 : 2)}`;
        throw new Unserved(`no provider serves ${model} under your price ceiling of ${d(ceiling.input)}/${d(ceiling.output)} per million; the lowest listing is ${d(low.input)}/${d(low.output)}`, 404, 'over_price_ceiling');
      }
      offers = within;
    }
    // A dollar budget for this one request. Each provider caps what it bills at the cost of the full prompt plus the
    // most output it may write, and the router never signs past that cap either, so a listing whose cap fits the
    // budget cannot cost more.
    // A task budget: every request that names the same task draws from one budget, so an agent's whole job has a
    // ceiling. What is left of it becomes this request's budget, which is how the total can never be passed.
    let taskLeft: bigint | null = null;
    let taskNow: { budget: bigint; spent: bigint } | null = null;
    if (taskName) {
      const tb = req.headers['x-orrery-task-budget'] ?? keyed?.budget ?? undefined;
      const tDollars = tb === undefined ? null : Number(String(tb).replace(/^\$/, ''));
      if (tDollars !== null && (!Number.isFinite(tDollars) || tDollars <= 0)) throw new Unserved('x-orrery-task-budget must be a dollar amount such as 0.05', 400, 'bad_request');
      try {
        const opened = this.tasks.open(taskName, tDollars === null ? null : BigInt(Math.floor(tDollars * 1e6)), Date.now(), markAsked);
        taskLeft = opened.left;
        taskNow = imagesAsked ? this.tasks.pinImages(taskName, imagesAsked) : opened.task;
      } catch (e) {
        throw new Unserved((e as Error).message, 400, 'bad_request');
      }
      if (taskLeft <= 0n) throw new Unserved(`task ${taskName} has spent its budget; nothing more is sent or paid under it`, 402, 'task_budget_spent', taskHeaders(taskNow!));
      this.taskOf.set(res, taskName);
    }
    // An agent wallet: the agent named by header (or by the key agent/<name>) may have a limit for today (UTC). What is
    // left of it bounds this request as well, so the day's limit can never be passed either.
    const agentName = agentAsked;
    let agentLeft: bigint | null = null;
    let agentDay: { cap: bigint; spent: bigint } | null = null;
    if (agentName) {
      if (!AgentBook.valid(agentName)) throw new Unserved('x-orrery-agent is a name of letters, digits and ._:- up to 64 characters', 400, 'bad_request');
      // An agent given a list of models uses those only: refused before any node is asked or anything is owed.
      const menu = this.o.agentModels?.get(agentName);
      const off = menu && [model, ...alike].find((m) => !menu.has(m));
      if (off) throw new Unserved(`agent ${agentName} may use ${[...menu].join(', ')}; ${off} is not one of them`, 403, 'agent_model');
      const a = this.agents!.left(agentName);
      if (a) {
        agentLeft = a.left;
        agentDay = a;
        if (a.left <= 0n) throw new Unserved(`agent ${agentName} has spent its $${usd(a.cap)} for today (UTC); it can spend again from 00:00 UTC`, 402, 'agent_cap', agentHeaders(a));
      }
      this.agentOf.set(res, agentName);
    }
    const limitLeft = taskLeft === null ? agentLeft : agentLeft === null ? taskLeft : taskLeft < agentLeft ? taskLeft : agentLeft;
    const budgetHeader = req.headers['x-orrery-max-cost'] ?? this.o.maxCost;
    if (budgetHeader !== undefined || limitLeft !== null) {
      const dollars = budgetHeader === undefined ? Infinity : Number(String(budgetHeader).replace(/^\$/, ''));
      if (budgetHeader !== undefined && (!Number.isFinite(dollars) || dollars <= 0)) throw new Unserved('x-orrery-max-cost must be a dollar amount such as 0.001', 400, 'bad_request');
      const own = budgetHeader === undefined ? null : BigInt(Math.floor(dollars * 1e6));
      const budget = own === null ? limitLeft! : limitLeft !== null && limitLeft < own ? limitLeft : own;
      const worst = (o: (typeof offers)[number]) => costOf(discounted(o.offer.price, offOf(o.entry)), estIn, workOf(anth) ? workOut(anth, body) : Math.min(Number(body.max_completion_tokens ?? body.max_tokens ?? o.offer.maxOutput), outCap(o.offer, offOf(o.entry))));
      const fits = offers.filter((o) => worst(o) <= budget);
      if (!fits.length) {
        const low = offers.map(worst).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[0];
        throw new Unserved(`no provider can answer ${model} within $${usd(budget)} for this request; the cheapest could cost up to $${usd(low)} (lower max_tokens or raise the budget)${taskLeft !== null && taskLeft === budget ? `; task ${taskName} has $${usd(taskLeft)} left` : agentLeft !== null && agentLeft === budget ? `; agent ${agentName} has $${usd(agentLeft)} left today (UTC)` : ''}`,
          // A budget the caller set for this one request that nothing fits is a search with no result (404). A job or an
          // agent whose remaining money cannot cover one more request is out of money (402), which no client mistakes for
          // a missing model.
          limitLeft !== null && limitLeft === budget ? 402 : 404, 'over_budget', { ...(taskNow ? taskHeaders(taskNow) : {}), ...(agentDay ? agentHeaders(agentDay) : {}) });
      }
      offers = fits;
    }
    // A job pinned to enclave images: only an enclave that booted one of them may answer it, whatever the step asks.
    const pinnedImages = taskName ? this.tasks.imagesOf(taskName) : undefined;
    if (pinnedImages?.length) {
      offers = offers.filter((o) => { const booted = Buffer.from(o.entry.account.teeMeasurement).toString('hex'); return pinnedImages.some((h) => booted.startsWith(h)); });
      if (!offers.length) throw new Unserved(`no provider with a verified enclave that booted one of the images task ${taskName} is pinned to serves ${model}, so nothing was sent`, 503, 'no_provider', taskNow ? taskHeaders(taskNow) : {});
    }
    if (imagePin) {
      offers = offers.filter((o) => bootedOneOf(o.entry.account.teeMeasurement, imagePin!));
      if (!offers.some((o) => o.entry.tee?.verified)) throw this.refusedPrivate(model, new Unserved(imagePinRefusedLine(model, imagePin), 503, 'no_provider', { [ENCLAVE_IMAGE_HEADER]: imagePin.join(',') }));
    }
    if (keyPin) {
      offers = offers.filter((o) => holdsOneOf(o.entry.account.teeKey, keyPin!));
      if (!offers.some((o) => o.entry.tee?.verified)) throw this.refusedPrivate(model, new Unserved(keyPinRefusedLine(model, keyPin), 503, 'no_provider', { [ENCLAVE_KEY_HEADER]: keyPin.join(',') }));
    }
    if (maxCheckAge !== null && offers.some((o) => o.entry.tee?.verified)) {
      const now = Date.now();
      const recent = checkedWithin(offers, maxCheckAge, now);
      if (!recent.length) throw this.refusedPrivate(model, new Unserved(tooOldLine(model, maxCheckAge, offers, now, this.o.refreshSecs ?? DEFAULT_REFRESH_SECS), 503, 'no_provider', { [MAX_CHECK_AGE_HEADER]: String(maxCheckAge) }));
      offers = recent;
    }
    const keys = prefixes(model, body.messages);
    const sticky = this.affinity.find(keys);
    const ranked0 = rank(offers, route, estIn, estOut, this.stats, scatter ? 0 : this.o.minReputation, offOf, (e) => (sticky && e.address === sticky.address ? sticky.tokens : 0), (e) => this.priorOf(e));
    // Nodes the route cannot tell apart at the top: the one whose operator holds $OREY is asked first.
    const tie = await this.operatorTie(ranked0, route);
    const order = tie.order;
    if (tie.won) this.tieWonOf.set(res, tie.won.node.entry.address);
    const ordered = this.o.lanFirst ? nearFirst(order) : order;
    // A node keeping this wallet's place for its next step at this model goes first, ahead of anything ranked higher.
    const back = scatter ? null : this.placeBack(ordered);
    // One new conversation in a few goes first to a node in its first days; when it does not answer, the route's own order
    // is asked as ever.
    const fresh = back || scatter ? null : this.newcomerTurn(offers, ordered[0], route, estIn, estOut, offOf, body.messages);
    if (fresh) {
      this.newcomerOf.set(res, fresh.entry.address);
      this.log(`${model}: ${fresh.entry.manifest?.name ?? fresh.entry.address.slice(0, 6)} first, in its first week on the network`);
    }
    const ranked = back ? [back.cand, ...ordered.filter((c) => c !== back.cand)] : fresh ? [fresh, ...ordered.filter((c) => c.entry.address !== fresh.entry.address)] : ordered;
    if (!ranked.length && route === 'privacy' && agentRoute === 'privacy' && !this.o.privateOnly) throw this.refusedPrivate(model, new Unserved(`no provider with a verified enclave serves ${model}, and agent ${agentAsked} goes sealed to an enclave this router verified or not at all (--agent-route ${agentAsked}=private), so nothing was sent`, 503, 'no_provider'));
    if (!ranked.length && taskPrivate && !this.o.privateOnly) throw this.refusedPrivate(model, new Unserved(`no provider with a verified enclave serves ${model}, and task ${taskName} is private: every answer of it goes sealed to an enclave this router verified or not at all, so nothing was sent`, 503, 'no_provider', taskNow ? taskHeaders(taskNow) : {}));
    if (!ranked.length && credential) {
      this.secretsRefused++;
      throw this.refusedPrivate(model, new Unserved(refusedForLine(credential, model), 503, 'no_provider', { 'x-orrery-credential': credential.id }));
    }
    if (credential) {
      this.secretsSealed++;
      this.log(sealedForLine(credential, model));
    }
    if (!ranked.length && listed !== null) {
      this.wordsRefused++;
      throw this.refusedPrivate(model, new Unserved(refusedForListedLine(listed, model), 503, 'no_provider', { 'x-orrery-seal-words-line': String(listed) }));
    }
    if (listed !== null) {
      this.wordsSealed++;
      this.log(sealedForListedLine(listed, model));
    }
    // :private with :root-…: the enclaves serving the model state other files, so the refusal says that, not that none serves it,
    // and it is not counted among the requests that found no verified enclave serving their model.
    if (!ranked.length && route === 'privacy' && rootAsked.root && rootSplit?.enclaves.length && !rootSplit.holding.some((o) => o.entry.tee?.verified)) {
      const named = (o: (typeof offers)[number]) => o.entry.manifest?.name ?? o.entry.address.slice(0, 6);
      const filesRefused = new Unserved(privateRootRefusal(model, rootAsked.root, rootSplit.enclaves.map((o) => ({ name: named(o), ...(o.offer.weights?.root ? { root: o.offer.weights.root } : {}) })), rootSplit.holding.map((o) => ({ name: named(o) }))), 503, 'no_provider');
      NOT_COUNTED.add(filesRefused);
      throw this.refusedPrivate(model, filesRefused);
    }
    if (!ranked.length && route === 'privacy') throw this.refusedPrivate(model, new Unserved(`no provider with a verified enclave serves ${model}${whyNotPrivate(offers)}`, 503, 'no_provider'));
    if (!ranked.length) throw new Unserved(route === 'burn' ? `no provider of ${model} has a burn pledge this router has verified on chain` : `every provider for ${model} is cooling down`, 503, 'no_provider');
    if (this.o.channels.overBudget(ranked[0].expected)) throw new Unserved('daily spending cap reached (orrery router --daily-cap)', 429, 'budget');

    // A piece of a job nobody is to have all of: to whoever was sent the least of it so far. When all of it would go to one
    // owner it goes to nobody. A node that is cooling down is somebody too: it is asked later, and the job waits for it.
    const everyone = scatter ? rank(offers, route, estIn, estOut, new Stats(), 0, offOf) : ranked;
    const owners = scatter ? ownersOf([...everyone, ...ranked].map((c) => ({ address: c.entry.address, wallet: c.entry.account.authority.toBase58(), endpoint: c.entry.account.endpoint, from: c.entry.from }))) : null, ownerOf = (c: Candidate): string => owners!.get(c.entry.address)!;
    const few = scatter ? within(everyone) : ranked, near = scatter ? ranked.filter((c) => few.some((f) => f.entry.address === c.entry.address && f.offer.id === c.offer.id)) : ranked, size = scatter ? JSON.stringify(body.messages ?? body.prompt ?? body.input ?? '').length : 0;
    if (scatter && scatter.pieces > 1 && !this.scattered.went(scatter.name) && new Set(few.map(ownerOf)).size < 2) {
      const mine = new Set(few.map((c) => c.entry.account.authority.toBase58()));
      const else_ = this.o.registry.offering().filter((e) => !mine.has(e.account.authority.toBase58())).flatMap((e) => (e.manifest?.models ?? []).filter((m) => m.kind === undefined || m.kind === wantKind).map((m) => m.id));
      throw new Unserved(oneOwnerLine([model, ...alike], few.map((c) => c.entry.manifest?.name ?? c.entry.address.slice(0, 6)), everyone.length - few.length, [...new Set(else_)].filter((m) => m !== model && !alike.includes(m))), 409, 'one_owner');
    }
    if (scatter && !near.length) throw new Unserved(`every node that takes less than ${TIMES} times the lowest price for ${model} is cooling down, so this piece waits`, 503, 'no_provider', { 'retry-after': '3' });

    const tried: string[] = [];
    const state: StreamState = { started: false, stream: null, text: '', tools: false, routeMs: performance.now() - began, frameMs };
    const top = scatter ? this.scattered.order(scatter, size, near, ownerOf) : ranked.slice(0, fresh ? 4 : 3);
    // On the auto and speed routes a provider already answering another request hands this one to the next of the top
    // three that is free; the price and reputation routes wait their turn.
    const free = !scatter && (route === 'auto' || route === 'speed') ? [...top.filter((c) => !this.busy(c.entry.address)), ...top.filter((c) => this.busy(c.entry.address))] : top;
    // A node that said in the last 30 s that every slot was answering goes after the others on every route: asked
    // first, it would hold the request in its queue until it turned it away again.
    const full = (c: (typeof top)[number]) => (this.fullUntil.get(c.entry.address) ?? 0) > Date.now();
    // So does a node whose list caps the requests a minute it takes from this wallet, once this router has had that many
    // answers from it in the last minute: asked first, it would turn the request away as busy.
    const atCap = (c: (typeof top)[number]) => ((cap) => cap !== null && this.answeredLastMinute(c.entry.address) >= cap)(walletCapFor(c.entry.manifest, c.off));
    for (const c of free.filter((x) => atCap(x) && !full(x))) {
      const cap = walletCapFor(c.entry.manifest, c.off)!;
      this.log(`${c.entry.manifest?.name ?? c.entry.address.slice(0, 6)} takes ${cap} requests a minute from this wallet${c.off > 0 && c.entry.manifest?.perWallet?.holders ? `, for holding $${TICKER}` : ''} and answered ${this.answeredLastMinute(c.entry.address)} in the last minute: asked after the others`);
    }
    const lined = [...free.filter((c) => !full(c) && !atCap(c)), ...free.filter((c) => full(c) || atCap(c))];
    const cands = back ? [back.cand, ...lined.filter((c) => c !== back.cand)] : lined;
    if (back) this.log(back.booked ? bookedBackLine(back.cand.offer.id, back.cand.entry.manifest?.name ?? back.cand.entry.address, back.left) : `${back.cand.offer.id}: back to ${back.cand.entry.manifest?.name ?? back.cand.entry.address}, which kept this wallet's place for its next step, ${(back.left / 1000).toFixed(1)} s left`);
    let prefill: string | null = null;
    const counted = new Set<string>();
    // Busy nodes that kept a slot free for $OREY holders meanwhile, by name: the refusal says where a holder had room.
    const holderRoom = new Set<string>();
    // A channel that could not be opened because of this router's own wallet: nothing a node did.
    let payer: PayerProblem | null = null;
    for (let round = 0; ; round++) {
      let allAway = true;
      for (let i = 0; i < cands.length; i++) {
        const cand = cands[i];
        // Kept to this network: a node whose address here stopped answering is not asked at its listed address instead.
        if (lanOnly && !cand.entry.lan) {
          if (cands.every((c) => !c.entry.lan)) {
            this.lanRefused++;
            throw new Unserved(lanOnlyGone(model), 503, 'lan_only');
          }
          continue;
        }
        // Nobody is to have more than half of this job, however many others are away.
        if (scatter && !this.scattered.takes(scatter, ownerOf(cand))) {
          if (round === 0) tried.push(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${HAD_HALF}`);
          continue;
        }
        // A node that turned away a request paid in headers since the last read of the map gets none paid that way.
        if (this.insideOnly.skips(cand.entry.address, this.o.registry.refreshedAt, paysInside(cand.entry, cand.sealed))) {
          if (round === 0) tried.push(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${INSIDE_ONLY_SKIPPED}`);
          allAway = false;
          continue;
        }
        try {
          if (scatter) this.scattered.sent(scatter, { owner: ownerOf(cand), name: cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6) }, size);
          const b = prefill === null ? body : { ...body, messages: [...((body.messages as unknown[]) ?? []), { role: 'assistant', content: prefill }] };
          await this.inLane(cand.entry.address, (door) => this.forward({ ...cand, door }, b, wantsStream, res, route, tried.length, false, anth, state, prefill !== null));
          if (prefill === null) this.affinity.remember(keys, cand.entry.address);
          this.placeAfter(res);
          return;
        } catch (err) {
          if (err instanceof AskerLeft) return this.log(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${err.message}; nothing is owed, and nobody else is asked`);
          // The wallet could not pay for a channel to this node. Another node may already have one open, so the next is
          // tried; this one is not counted against, and waiting would change nothing.
          if (err instanceof PayerProblem) {
            payer = err;
            allAway = false;
            continue;
          }
          // The node said its enclave holds another key than the claim this router read: the next enclave is asked,
          // and this one is not counted against.
          if (err instanceof EnclaveKeyMoved) {
            if (round === 0) tried.push(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${err.message}`);
            allAway = false;
            continue;
          }
          // The enclave behind a node would not take this question, or it asks for what no node sells from one: the next
          // seller is asked, and the node, which could read neither, is not counted against.
          if (err instanceof NotSoldHere) {
            if (round === 0) tried.push(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${err.message}`);
            allAway = false;
            continue;
          }
          // Its model server cannot let the model use tools, which is no fault in an answer: the next node is asked, and
          // this one gets no more requests with tools for as long as it says so.
          if (err instanceof NoToolsThere) {
            if (round === 0) tried.push(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${err.message}`);
            this.log(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${err.message}; asking the next node, nothing counted against it`);
            allAway = false;
            continue;
          }
          // The node takes payment only inside the seal and this request paid in headers: the next node is asked, and
          // this one is not counted against.
          if (err instanceof PaidInHeadersRefused) {
            if (round === 0) tried.push(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${err.message}`);
            allAway = false;
            continue;
          }
          if (round === 0) tried.push(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${(err as Error).message}`);
          // The relay or proxy in front turned the request away before the node saw it: nothing is counted against the
          // node and it is not cooled down. The round still waits, as for a node that is away: a busy relay frees up.
          if (err instanceof RelayRefused || err instanceof ProxyRefused) {
            this.log(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)}: ${(err as Error).message}; nothing counted against the node`);
            continue;
          }
          if (err instanceof NodeStopping) {
            this.log(`${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)} is stopping and finishes the answers it has; asking the next node, nothing counted against it`);
            continue;
          }
          // Nothing answered at the node's address on this network: the next round reaches it as listed, at once.
          if (cand.entry.lan && !res.headersSent && couldNotConnect(err)) this.o.registry.lanFailed(cand.entry.address);
          // A full node is there and honest about it: the next node is asked, and this one is not counted against.
          if (err instanceof NodeFull) {
            allAway = false;
            this.fullUntil.set(cand.entry.address, Date.now() + FULL_MS);
            const fullName = cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6);
            if (err.keptFree) holderRoom.add(fullName);
            const fullWhy = err.said ?? (err.cap ? walletCapWhy(err.cap) : err.keptFree ? `every slot open to every wallet was answering while ${err.keptFree === 1 ? 'a slot' : `${err.keptFree} slots`} kept for $OREY holders stood free` : 'every slot was answering');
            this.log(`${fullName} said ${fullWhy}; asking the next node, nothing counted against it, and it goes after the others for ${FULL_MS / 1000} s`);
            continue;
          }
          if (!away(err)) allAway = false;
          // One request counts once against a node, however many rounds it took.
          if (!counted.has(cand.entry.address)) {
            this.stats.fail(cand.entry.address, err instanceof ModelTurnedAway ? cand.offer.id : undefined);
            this.o.registry.noteRequest(cand.entry.address, false);
          }
          counted.add(cand.entry.address);
          if (res.headersSent) {
            // The client already has part of the answer. Hand that text to the next provider that says it can continue it,
            // and keep writing into the same stream; a stream that carried a tool call ends here.
            const next = state.text && !state.tools ? cands.findIndex((c, j) => j > i && c.entry.manifest?.resume === true) : -1;
            if (next > i) {
              this.log(`stream from ${cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6)} dropped after ${state.text.length} chars; resuming with ${cands[next].entry.manifest?.name ?? cands[next].entry.address.slice(0, 6)}`);
              (state.drops ??= []).push({ from: cand.entry.manifest?.name ?? cand.entry.address.slice(0, 6), chars: state.text.length });
              prefill = state.text;
              i = next - 1;
              continue;
            }
            const dropped = 'the provider dropped the stream and no other provider could resume it';
            if (anth?.kind === 'anthropic') res.write(`event: error\ndata: ${JSON.stringify(anthropicError(502, dropped))}\n\n`);
            if (anth?.kind === 'responses') res.write(`event: error\ndata: ${JSON.stringify({ type: 'error', code: 'provider_dropped', message: dropped })}\n\n`);
            // Without this an app takes half an answer for all of it: a chat stream that just stops looks like one that is done.
            if (!anth) res.write(`data: ${JSON.stringify({ error: { message: dropped, type: 'api_error', code: 'provider_dropped' } })}\n\n`);
            res.end();
            return;
          }
        }
      }
      // Nothing has reached the client. When every node was away (not there, or something in front of it answered for
      // it), the router waits a moment and goes round once more: a node that restarts is back in seconds.
      const wait = allAway && !res.headersSent ? nextWait(round, performance.now() - began, patienceMs) : null;
      if (wait === null) break;
      this.log(`no node for ${model} could be reached; asking again in ${wait / 1000} s`);
      await new Promise((r) => setTimeout(r, wait));
    }
    // The client's SDK reads Retry-After before it tries again; by now this request has already waited its own share.
    // Nothing a node did: the router's own wallet could not pay. Said as that, with what to do.
    if (payer && !tried.length) throw new Unserved(payer.message, 402, 'wallet');
    throw Object.assign(new Unserved(`all providers failed: ${tried.join('; ')}${payer ? `; and ${payer.message}` : ''}${holderRoomNote([...holderRoom])}`, 502, 'all_failed', { 'retry-after': '3', ...(holderRoom.size ? { 'x-orrery-holder-slot-free': String(holderRoom.size) } : {}) }), { asked: tried.length });
  }

  /** For a request that asked for one: its answer held against what was sent, said in the log when something needs a look. */
  private checked(res: ServerResponse, answer: string, body: Record<string, unknown>): AnswerCheck | null {
    if (!this.checkAskedOf.has(res)) return null;
    const c = answerCheck(answer, body, Number(body.n) > 1), line = checkLine(c);
    if (line) this.log(line);
    return c;
  }

  /** For a request that asked for a card: the answer's card, signed by this router's wallet, or why there is none. */
  private cardHeaders(res: ServerResponse, answer: string, c: Omit<AnswerCard, 'payer' | 'q' | 'a'>): Record<string, string> {
    const q = this.cardAskedOf.get(res);
    if (q === undefined) return {};
    if (!q.trim() || !answer.trim()) return { 'x-orrery-card-none': 'no-text' satisfies CardNone };
    const token = this.o.channels.cardFor({ ...c, q, a: answer });
    return token ? { 'x-orrery-card': token } : { 'x-orrery-card-none': 'no-wallet' satisfies CardNone };
  }

  private async forward(cand: Candidate, body: Record<string, unknown>, wantsStream: boolean, res: ServerResponse, route: Route, fellThrough: number, retried = false, anth: Shape | null = null, state: StreamState = { started: false, stream: null, text: '', tools: false }, resumed = false): Promise<void> {
    const address = cand.entry.address, door = cand.door ?? address;
    const maxOut = workOf(anth) ? workOut(anth, body) : Math.min(Number(body.max_completion_tokens ?? body.max_tokens ?? cand.offer.maxOutput), outCap(cand.offer, cand.off));
    // For an enclave behind the node: the question is boxed for that enclave first, because the box is all the node has to
    // price it by before it runs. The node bills what the enclave counted, never the box.
    const boxed = cand.entry.enclaved ? sealQuestion(cand.offer, verifiedKey(cand.entry), withoutIdentity(body), !!this.o.wordByWord, this.whose) : null;
    const maxCost = costOf(cand.offer.price, boxed ? boxed.inputTokens : estimateInputTokens(body), maxOut);
    const beforeChannel = performance.now();
    const ch = await this.o.channels.ensure(door, maxCost, this.newcomerOf.get(res) === address ? NEWCOMER_DEPOSIT : undefined);
    const channelMs = performance.now() - beforeChannel;
    const beforeSeal = performance.now();
    // Ids a client attached to say who is asking are dropped here, before anything leaves this machine, and the
    // answer names them (x-orrery-withheld) so the caller can see it happened.
    const withheld = anth?.withheld ?? identityIn(body);
    const withheldHeader: Record<string, string> = withheld.length ? { 'x-orrery-withheld': withheld.join(',') } : {};
    // Padded to its size class before anything else: sealed or not, its length says the class, not the prompt's length.
    // To a node that reads payment inside the seal, the channel and the voucher go there and not in headers, where the
    // node's hosting platform would read which channel (and so which wallet) each request is paid from.
    const inside = paysInside(cand.entry, cand.sealed);
    // A record holds what this node was sent and what it said, under its own signature. What an enclave behind it says, it can't sign.
    const keeps = this.o.record && !workOf(anth) ? gathering() : null;
    const payload = padRequest(Buffer.from(JSON.stringify({ ...(boxed ? { max_tokens: maxOut, enclaved: boxed.outer } : withoutIdentity(body)), model: cand.offer.id, stream: true, ...(keeps && !boxed ? { signed: true } : {}), ...(inside ? { orrery: { channel: ch.channel, ...(ch.voucher ? { voucher: ch.voucher } : {}), ...(this.holderAskedOf.has(res) ? { holderOnly: true } : {}), ...(this.keepPlaceOf.has(res) ? { keepPlace: true } : {}), ...(this.tieWonOf.get(res) === address ? { tiebreak: true } : {}) } } : {}) }))).toString('utf8');
    let wire = payload;
    // What a sealed answer can say about where it ran: the enclave this router verified before it sealed the prompt.
    const ascii = (v: string) => v.replace(/[^\x20-\x7e]/g, "'");
    const enclave = cand.sealed && cand.entry.tee ? { kind: TEE_KINDS[cand.entry.account.teeKind] ?? 'enclave', image: Buffer.from(cand.entry.account.teeMeasurement).toString('hex').slice(0, 32), key: Buffer.from(cand.entry.account.teeKey).toString('hex'), verdict: ascii(cand.entry.tee.reason), ...(cand.entry.teeAt ? { checkedAt: new Date(cand.entry.teeAt).toISOString() } : {}) } : null;
    const enclaveHeaders: Record<string, string> = enclave ? { 'x-orrery-sealed': '1', 'x-orrery-enclave': enclave.kind, 'x-orrery-enclave-image': enclave.image, 'x-orrery-enclave-key': enclave.key, 'x-orrery-enclave-verdict': enclave.verdict, ...(cand.entry.enclaved ? { 'x-orrery-enclave-behind': `${cand.entry.enclaved.name}; ${cand.entry.enclaved.repo}${cand.entry.enclaved.tag ? `@${cand.entry.enclaved.tag}` : ''}` } : {}), ...(cand.entry.tee?.source ? { 'x-orrery-enclave-source': sourceName(cand.entry.tee.source) } : {}), ...(enclave.checkedAt ? { 'x-orrery-enclave-checked': enclave.checkedAt } : {}), ...(this.credentialOf.has(res) ? { 'x-orrery-credential': this.credentialOf.get(res)! } : {}), ...(this.listedOf.has(res) ? { 'x-orrery-seal-words-line': String(this.listedOf.get(res)) } : {}) } : {};
    let key: Buffer | null = null;
    let wired = false;
    // A node that has shown this router a signed wire key gets nothing in the clear when the key goes missing: a hosting
    // platform in front of it could hide /v1/wire to read the prompt and the payment. The next refresh asks again.
    if (!cand.sealed && !cand.entry.wire && this.o.registry.pinned(address)) {
      throw new Error('this node showed a signed wire key before and shows none now; nothing goes to it in the clear');
    }
    if (boxed) {
      // Twice over: the box only the enclave opens, and around it the node's own key, so nothing between here and the node
      // reads which model it is for or who pays.
      if (!cand.entry.wire) throw new Error('this node has shown no signed wire key, so nothing is sent through it');
      const s = sealToNode(cand.entry, Buffer.from(payload));
      wire = s.body;
      key = s.key;
    } else if (cand.sealed) {
      this.o.registry.lapseClaims();
      if (!cand.entry.tee?.verified) throw new Error('enclave not verified');
      // The key its chip vouches for, and beside it the node's second key when it has one: that can only add to the first.
      const s = sealRequest(cand.entry.tee.enclaveKey, Buffer.from(payload), 'sealed', cand.entry.wireMlkem);
      wire = s.body;
      key = s.key;
    } else if (cand.entry.wire) {
      // Not an enclave, but the node has a key of its own: the request and the answer are ciphertext to everything
      // between this router and the node process.
      const s = sealToNode(cand.entry, Buffer.from(payload));
      wire = s.body;
      key = s.key;
      wired = true;
    }
    const sealMs = performance.now() - beforeSeal;
    const headers: Record<string, string> = { 'content-type': 'application/json', ...(inside ? {} : { 'x-orrery-channel': ch.channel }) };
    if (ch.voucher && !inside) headers['x-orrery-voucher'] = ch.voucher;
    // Sealed, the answer can come back in evenly timed frames of one size, so the connection does not spell out its tokens.
    const frameMs = state.frameMs ?? this.o.frameMs ?? 100;
    const askedPace = !!key && frameMs > 0;
    if (askedPace) headers['x-orrery-frame-ms'] = String(frameMs);
    // A request asked with :holder tells the node so (inside the seal with the payment, where the node reads it there),
    // so its books can count what its holder price won.
    if (this.holderAskedOf.has(res) && !inside) headers['x-orrery-holder-only'] = '1';
    // More steps to come: the node keeps this wallet's place for a while after the answer, if it does that for holders.
    if (this.keepPlaceOf.has(res) && !inside) headers['x-orrery-keep-place'] = '1';
    // Asked first because it tied at the top of the route and its operator holds $OREY: the node's books count those.
    if (this.tieWonOf.get(res) === address && !inside) headers['x-orrery-operator-tiebreak'] = '1';
    let sawPaced = false;
    const t0 = Date.now();
    const sent = performance.now();
    let nodeMs = 0;
    this.inflight.set(door, maxCost);
    let path = 'direct' as Path;
    const base = cand.entry.account.endpoint.replace(/\/$/, ''), work = workOf(anth) ?? 'chat', left = new AbortController();
    const leaves = () => left.abort(new AskerLeft('whoever asked left before the first word'));
    if (res.destroyed) leaves();
    res.once('close', leaves);
    const r = await whileItReads((signal) => fetchNode(`${base}/v1/${kindPath(work)}`, { method: 'POST', headers, body: wire, signal, onPath: (p) => (path = p) }), {
      mostMs: boxed?.outer.whole ? WHOLE_MS : firstWordMs(estimateInputTokens(body), work), left: left.signal, there: () => fetchNode(`${base}/health`, { timeoutMs: 5_000 }).then((h) => (drop(h), h.ok)),
    }).finally(() => res.off('close', leaves));
    // What left this computer for this answer, from what the router decided before it sent it: the answer's receipt.
    const seal: Seal = cand.sealed ? 'enclave' : wired ? 'wire' : 'plain';
    const privacyHeader = receiptHeader({ seal, payment: inside ? 'inside' : 'headers', sent: Buffer.byteLength(payload), withheld, path, paced: askedPace ? frameMs : 0 });
    // Which weights answered, as the node states them for this model on its price list (whose hash is on chain).
    const statedW = (cand.entry.manifest?.models.find((m) => m.id === cand.offer.id) as { weights?: Weights } | undefined)?.weights;
    const statedWeights = weightsHeader(statedW);
    const answeredWeights: AnsweredWeights = statedWeights && statedW ? { source: statedW.source, ...(statedW.derivedFrom ? { derivedFrom: statedW.derivedFrom } : {}) } : 'none';
    const answeredRoot = statedWeights && statedW && typeof statedW.root === 'string' && statedW.root ? statedW.root : 'none';
    const weightsHeaders: Record<string, string> = statedWeights ? { 'x-orrery-weights': statedWeights } : {};
    if ((r.status === 404 || r.status === 409) && !retried) {
      const code = ((await r.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
      // The node restarted with a new wire key: read it again (signature checked as before) and send once more.
      if (code === 'wire_key' && (wired || boxed)) {
        await this.o.registry.refreshWire(address);
        return this.forward(cand, body, wantsStream, res, route, fellThrough, true, anth, state, resumed);
      }
      // The enclave behind the node started again: its papers are read now, checked, and the question sealed to its new key.
      if (code === 'enclave_key' && boxed) {
        const again = await this.o.registry.behindAgain(address, cand.entry.enclaved!.by);
        if (!again) throw new Error(`${cand.entry.enclaved!.name} holds a new key and its papers do not pass yet`);
        return this.forward({ ...cand, entry: again }, body, wantsStream, res, route, fellThrough, true, anth, state, resumed);
      }
      // It may be only the second key that changed, or a node that went back to a version without one. That is read again,
      // and when it did change the request goes once more.
      const second = code === 'enclave_key' && cand.sealed ? cand.entry.wireMlkem : null;
      if (second) {
        await this.o.registry.refreshWire(address);
        const entry = this.o.registry.entries.get(address) ?? cand.entry;
        if (!entry.wireMlkem?.equals(second)) return this.forward({ ...cand, entry }, body, wantsStream, res, route, fellThrough, true, anth, state, resumed);
      }
      // Sealed to an enclave key the node no longer holds: its enclave started again and its new claim is not read yet.
      // Nothing more is sealed to it until the next read of the map, and the next enclave this router verified is asked.
      if (code === 'enclave_key' && cand.sealed) {
        if (this.o.registry.enclaveKeyMoved(address)) this.log(enclaveKeyMovedLine(cand.entry.manifest?.name ?? address.slice(0, 6)));
        throw new EnclaveKeyMoved();
      }
      // The channel is gone (the node released it) or closing: let it go and send once more, on a fresh one. Without
      // this the router kept sending on the old channel, and failing, until its own check came round minutes later.
      if (code === 'unknown_channel' || code === 'channel_closing') {
        this.log(`${cand.entry.manifest?.name ?? address.slice(0, 6)} says channel ${ch.channel.slice(0, 6)} is ${code === 'unknown_channel' ? 'gone' : 'closing'}; going again on a fresh one`);
        this.o.channels.forget(door);
        return this.forward(cand, body, wantsStream, res, route, fellThrough, true, anth, state, resumed);
      }
      throw new Error(`provider answered ${r.status}${code ? ` (${code})` : ''}`);
    }
    if (r.status === 402 && !retried) {
      const j = (await r.json()) as { error: { code: string; box?: string; unpaid?: { requestId: string; model: string; inputTokens: number; outputTokens: number; cost: string }[]; need?: string } };
      // A node that read payment inside the seal seals what its refusal says about the channel: open it with this request's key.
      if (j.error.box && key) {
        try {
          Object.assign(j.error, JSON.parse(decrypt(key, Buffer.from(j.error.box, 'base64')).toString('utf8')));
        } catch {
          // Left as it came: the refusal below names the code.
        }
      }
      if (j.error.code === 'payment_required' && j.error.unpaid?.length === 1) {
        const u = j.error.unpaid[0];
        const allowed = this.inflight.get(door) ?? 0n;
        if (BigInt(u.cost) <= allowed && u.model === cand.offer.id) {
          this.o.channels.settle(door, { ...u, cost: BigInt(u.cost) });
          return this.forward(cand, body, wantsStream, res, route, fellThrough, true, anth, state, resumed);
        }
      }
      if (j.error.code === 'channel_exhausted') {
        await this.o.channels.topUp(door, BigInt(j.error.need ?? '0'));
        return this.forward(cand, body, wantsStream, res, route, fellThrough, true, anth, state, resumed);
      }
      throw new Error(`payment refused: ${j.error.code}`);
    }
    if (!r.ok || !r.body) {
      // The node's code says what kind of failure it was (context_length_exceeded, upstream_error); a body that is not
      // its JSON error is dropped unread.
      const refused = r.ok ? null : ((await r.json().catch(() => null)) as { error?: { code?: unknown; enclaved?: unknown } } | null)?.error;
      const code = refused?.code;
      if (r.ok) drop(r);
      if (boxed && code === 'enclave_key') throw new Error(`${cand.entry.enclaved!.name} holds a new key, and the node has not passed on papers for it yet`);
      if (boxed && (code === 'left_unpaid' || code === 'tools_not_sold')) throw new NotSoldHere(`${cand.entry.manifest?.name ?? 'the node'} takes no more questions for ${cand.entry.enclaved!.name} from this wallet today: ${code === 'left_unpaid' ? 'it left too many before their answers came' : 'one of them used a paid tool in there'}`);
      if (boxed && code === 'enclave_refused') throw new NotSoldHere(`${cand.entry.enclaved!.name} refused the question: ${sealedReason(boxed.ask, refused?.enclaved) ?? 'it gave no reason'}`);
      // A node that answers only requests sealed to its enclave, asked another way: if this router verified that
      // enclave, the same request goes again, sealed to it; if not, it goes to another node.
      if (r.status === 403 && code === 'sealed_only' && !cand.sealed && !retried && cand.entry.tee?.verified) {
        this.log(resentSealedLine(cand.entry.manifest?.name ?? address.slice(0, 6), cand.offer.id));
        return this.forward({ ...cand, sealed: true }, body, wantsStream, res, route, fellThrough, true, anth, state, resumed);
      }
      // A node that takes payment only inside the seal, sent a request paid in headers: it said why, so the next node is
      // asked and nothing is counted against it, and it gets nothing more paid in headers until the next read of the map.
      if (r.status === 403 && code === 'payment_inside_only' && !inside) {
        this.insideOnly.mark(address, this.o.registry.refreshedAt);
        this.log(insideOnlyLine(cand.entry.manifest?.name ?? address.slice(0, 6)));
        throw new PaidInHeadersRefused();
      }
      if (r.status === 503 && code === 'busy') {
        const keptFree = holderSlotsFree(r.headers.get('x-orrery-holder-slot-free'));
        const cap = walletCapOf(r.headers.get('x-orrery-wallet-cap'), r.headers.get('x-orrery-holder-wallet-cap'));
        const said = busySaid(r.headers.get('x-orrery-busy'));
        throw new NodeFull(nodeFullSaid(keptFree, cap, said), keptFree, cap, said);
      }
      if (code === 'tools_not_supported' && handsTools(body)) {
        cand.entry.noTools = [...new Set([...(cand.entry.noTools ?? []), cand.offer.id])];
        throw new NoToolsThere(`its model server cannot let ${cand.offer.id} use tools`);
      }
      if (r.status === 503 && code === 'stopping') throw new NodeStopping('provider answered 503 (stopping): it is finishing the answers it has');
      if (nodeProxy() && ((r.status === 429 && code === 'relay_busy') || (r.status === 403 && code === 'relay_refused'))) {
        throw new RelayRefused(`the relay at ${nodeProxy()!.label} ${code === 'relay_busy' ? 'is busy' : 'does not list this node yet'} (${r.status} ${code})`);
      }
      // It reads a request for a picture before it draws, and does not draw this one: no fault of the node, and another may.
      if (code === 'picture_refused') throw new NotSoldHere('it does not draw that');
      if (code === 'upstream_error') throw new ModelTurnedAway(`provider answered ${r.status} (upstream_error)`);
      throw new Error(`provider answered ${r.status}${typeof code === 'string' && /^[a-z_]{1,40}$/.test(code) ? ` (${code})` : ''}`);
    }
    const theirs = nodeSaid(r.headers.get('server-timing'));
    // A busy node that let this wallet's request ahead of ones without a holder price says how many.
    const ahead = Math.min(1_000, Math.max(0, Math.floor(Number(r.headers.get('x-orrery-ahead') ?? 0)) || 0));
    // A peer relay full for the day that carried it anyway, for holding $OREY, says so; only taken when one carried it.
    const relayLane = this.viaPeers && r.headers.get('x-orrery-relay-lane') === '1';
    // A node that answered it in a slot kept for holders while full for everyone else says so; only taken at a holder price.
    const keptSlot = cand.off > 0 && r.headers.get('x-orrery-kept-slot') === '1';
    // An enclave node that keeps each wallet's prompt cache to that wallet (cache_salt) says so; passed on as it came.
    if (enclave && r.headers.get('x-orrery-cache') === 'per-wallet') enclaveHeaders['x-orrery-cache'] = 'per-wallet';
    if (enclave && !boxed && !workOf(anth)) this.promptCache.set(cand.entry.address, r.headers.get('x-orrery-cache') === 'per-wallet');
    // A node that let this wallet in past the requests a minute it takes from other wallets says how many; only taken at
    // a holder price.
    const pastCap = cand.off > 0 ? Math.min(100_000, Math.max(0, Math.floor(Number(r.headers.get('x-orrery-past-wallet-cap') ?? 0)) || 0)) : 0;
    // A node keeping this wallet's place for its next step says for how long; the next step says when it went back in.
    const placeHeld = cand.off > 0 ? Math.min(60, Math.max(0, Math.floor(Number(r.headers.get('x-orrery-place-held') ?? 0)) || 0)) : 0;
    const placeResumed = cand.off > 0 && r.headers.get('x-orrery-place-resumed') === '1';
    // A node that held a slot this wallet booked before the job says the request went into it.
    const bookedIn = cand.off > 0 && r.headers.get('x-orrery-booked') === '1';
    this.placeSaid.set(res, { model: cand.offer.id, address, held: placeHeld });
    const tieWon = this.tieWonOf.get(res) === address;
    const newcomer = this.newcomerOf.get(res) === address;
    const placeHeaders: Record<string, string> = { ...(placeHeld ? { 'x-orrery-place-held': String(placeHeld) } : {}), ...(placeResumed ? { 'x-orrery-place-resumed': '1' } : {}), ...(bookedIn ? { 'x-orrery-booked': '1' } : {}), ...(tieWon ? { 'x-orrery-operator-tiebreak': '1' } : {}), ...(newcomer ? { 'x-orrery-newcomer': '1' } : {}) };

    let ttft = 0;
    let record: (UsageRecord & { owed: string }) | null = null;
    let claimedOff = 0;
    const chunks: Record<string, unknown>[] = [];
    let mark: unknown;
    const keep = (paid: string | null) => {
      if (!keeps || keeps.empty) return;
      void this.o.record!.add({
        by: { name: cand.entry.manifest?.name ?? address.slice(0, 6), address }, node: cand.entry.account.nodeKey.toBuffer().toString('hex'), model: cand.offer.id, messages: (body.messages as unknown[] | undefined) ?? [], tools: body.tools,
        answer: keeps.text, calls: keeps.calls, signed: mark, paid, ...(paid === null ? { cut: true } : {}), ...(this.agentOf.get(res) ?? this.taskOf.get(res) ? { for: this.agentOf.get(res) ?? this.taskOf.get(res) } : {}),
      });
    };
    // From an enclave behind the node, each frame holds a piece of an answer only this router can open.
    const opened = boxed ? new EnclavedAnswer(boxed.ask, cand.offer.id, !!boxed.outer.whole) : null;
    // answerEvents stops handing out events at [DONE] and then reads the answer to its end, so the connection it
    // came on can carry the next request.
    try {
      for await (const ev of answerEvents(r.body)) {
        let data0 = ev.data;
        if (key) data0 = decrypt(key, Buffer.from(data0, 'base64')).toString('utf8');
        let said: string[];
        if (ev.event === 'orrery') {
          // An answer the enclave sealed in one piece is opened now that all of it is here.
          said = opened?.end() ?? [];
          const y = JSON.parse(data0);
          record = { requestId: y.requestId, model: y.model, inputTokens: y.inputTokens, outputTokens: y.outputTokens, cost: BigInt(y.cost), owed: y.owed };
          claimedOff = knownOff(cand.entry.manifest?.holder?.tiers, y.off);
        } else {
          // A paced node sends its chunks as a list, several to a frame or none (pace.ts); an unpaced one, one per frame.
          if (askedPace) sawPaced ||= data0.trimStart().startsWith('[');
          const frames = data0.trimStart().startsWith('[') ? (JSON.parse(data0) as unknown[]).map((c) => JSON.stringify(c)) : [data0];
          said = opened ? frames.flatMap((f) => opened.push(f)) : frames;
        }
        for (const data of said) {
          const piece = JSON.parse(data) as Chunk & Record<string, unknown>;
          keeps?.take(piece);
          if (piece.signed !== undefined) {
            mark = piece.signed;
            // Asked for the record alone, it is not in the answer: an app may not know what to make of it.
            if (body.signed !== true) continue;
          }
          if (!ttft) {
            ttft = Date.now() - t0;
            nodeMs = performance.now() - sent;
          }
          if (wantsStream) {
            if (!state.started) {
              res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', ...(this.cardAskedOf.has(res) ? { 'x-orrery-card-none': 'streamed' } : {}), ...(anth && this.checkAskedOf.has(res) ? checkHeaders({ none: 'chat-only' }) : {}), 'x-orrery-provider': address, 'x-orrery-provider-name': nameHeader(cand.entry.manifest?.name), 'x-orrery-privacy': privacyHeader, ...weightsHeaders, ...(cand.off ? { 'x-orrery-holder-off': String(cand.off) } : {}), ...(cand.offer.holdersOnly ? { 'x-orrery-holders-only': '1' } : {}), ...(cand.offer.holdersOnly && firstUntilOf(cand.entry, cand.offer.id) ? { 'x-orrery-holders-first-until': firstUntilOf(cand.entry, cand.offer.id)! } : {}), ...(cand.offer.holdersOnly && hoursUntilOf(cand.entry, cand.offer.id) ? { 'x-orrery-holder-hours-until': hoursUntilOf(cand.entry, cand.offer.id)! } : {}), ...(ahead ? { 'x-orrery-ahead': String(ahead) } : {}), ...(relayLane ? { 'x-orrery-relay-lane': '1' } : {}), ...(keptSlot ? { 'x-orrery-kept-slot': '1' } : {}), ...(pastCap ? { 'x-orrery-past-wallet-cap': String(pastCap) } : {}), ...placeHeaders, ...(fellThrough ? { 'x-orrery-skipped': String(fellThrough) } : {}), 'x-orrery-route': route, ...(cand.entry.lan ? { 'x-orrery-lan': '1' } : {}), 'server-timing': serverTiming({ route: state.routeMs, channel: channelMs, seal: sealMs, node: nodeMs, ...theirs }), ...(key ? enclaveHeaders : {}), ...(wired ? { 'x-orrery-wire': '1' } : {}), 'x-orrery-payment': inside ? 'inside' : 'headers', ...withheldHeader, ...(this.taskOf.has(res) && this.tasks.isPrivate(this.taskOf.get(res)!) ? { 'x-orrery-task-private': '1' } : {}) });
              state.started = true;
              const emit = (event: string, d: Record<string, unknown>) => res.write(`event: ${event}\ndata: ${JSON.stringify(d)}\n\n`);
              if (anth) {
                state.stream = anth.kind === 'anthropic' ? new AnthropicStream(emit, anth.id, cand.offer.id, estimateInputTokens(body)) : new ResponsesStream(emit, anth.id, cand.offer.id);
                state.stream.start();
              }
            }
            const parsed: Chunk = piece;
            for (const ch of parsed.choices ?? []) {
              if (ch.delta?.content) state.text += ch.delta.content;
              if (ch.delta?.tool_calls?.length) state.tools = true;
            }
            if (state.stream) state.stream.chunk(parsed);
            else {
              // The provider's own usage numbers stay here: the client gets the billed ones at the end, and only if it asked.
              const { usage, ...rest } = parsed as Chunk & { usage?: unknown; id?: string; created?: number };
              state.id ??= rest.id;
              state.created ??= rest.created;
              if (usage === undefined) res.write(sseFrame(data));
              else if (rest.choices?.length) res.write(sseFrame(JSON.stringify(rest)));
            }
          } else {
            chunks.push(piece);
          }
        }
      }
      if (!record) throw new Error('provider closed the stream without a usage record');
    } catch (e) {
      keep(null);
      throw e;
    }
    // Whether this node paced the sealed answer it was asked to pace: the privacy line counts it.
    if (askedPace) this.pacedBy.set(address, sawPaced);
    if (claimedOff < cand.off) {
      this.stats.penalize(address);
      this.log(`provider ${address.slice(0, 6)} lists a ${cand.off / 100}% holder price but applied ${claimedOff / 100}%; paying its number, counting it against its success rate`);
    }
    // Images and speech the router can count itself: no more images than came back, and the text it sent at the rule
    // the node bills with. A node that says more is paid for what arrived.
    // An enclave behind the node writes its count inside the answer it sealed: a node that says more is paid for that.
    const cap = opened?.usage ?? workCap(anth?.kind, body, chunks[0]);
    const pay = capped(record, cap);
    if (pay.over) this.log(`provider ${address.slice(0, 6)} billed ${record.inputTokens}+${record.outputTokens} tokens for ${opened ? 'what the enclave counted' : cap && 'images' in cap && cap.images !== undefined ? `${cap.images} image${cap.images === 1 ? '' : 's'} that came back` : 'the text this router sent'}; paying for ${pay.inputTokens}+${pay.outputTokens}`);
    const ours = costOf(discounted(cand.offer.price, claimedOff), pay.inputTokens, pay.outputTokens);
    const full = costOf(cand.offer.price, pay.inputTokens, pay.outputTokens);
    const saved = claimedOff && full > ours ? full - ours : 0n;
    // Paid in full where the node lists a holder price: what its top one would have taken off the same tokens.
    const couldOff = claimedOff ? 0 : Math.max(0, ...(cand.entry.manifest?.holder?.tiers ?? []).map((t) => t.off));
    const couldFull = couldOff ? costOf(discounted(cand.offer.price, couldOff), pay.inputTokens, pay.outputTokens) : full;
    const couldSaveUnits = full > couldFull ? full - couldFull : 0n;
    const fair = record.cost <= ours && record.cost <= maxCost ? record.cost : ours < maxCost ? ours : maxCost;
    if (fair !== record.cost) this.log(`provider ${address.slice(0, 6)} billed ${record.cost} but its own prices say ${ours}; paying ${fair}`);
    const beforeSign = performance.now();
    const voucher = this.o.channels.settle(door, { ...record, cost: fair });
    const timing: Timing = { route: roundMs(state.routeMs ?? 0), channel: roundMs(channelMs), seal: roundMs(sealMs), node: roundMs(nodeMs), sign: roundMs(performance.now() - beforeSign), ...theirs };
    this.inflight.delete(door);
    const handed = fetchNode(`${cand.entry.account.endpoint.replace(/\/$/, '')}/orrery/voucher`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: inside && cand.entry.wire ? sealToNode(cand.entry, Buffer.from(JSON.stringify({ channel: ch.channel, voucher }))).body : JSON.stringify({ channel: ch.channel, voucher }), timeoutMs: 5_000,
    }).then(finish).catch(() => undefined);
    this.handing.add(handed);
    void handed.finally(() => this.handing.delete(handed));
    this.stats.ok(address, boxed?.outer.whole ? null : ttft, cand.offer.id);
    this.o.registry.noteRequest(address, true);
    // The signed hardware report this answer was sealed under: kept once, and named on the answer's line in the log.
    const heldR = key && enclave && !wired ? cand.entry.teeReport : undefined;
    if (heldR && enclave) this.keepSealedReport(cand.entry, heldR, enclave.verdict);
    const trip: Trip = {
      at: Date.now(), model: cand.offer.id, route, provider: address, providerName: cand.entry.manifest?.name ?? address.slice(0, 6),
      inputTokens: record.inputTokens, outputTokens: record.outputTokens, cost: usd(fair), billed: usd(record.cost), listed: usd(ours), ttftMs: ttft, totalMs: Date.now() - t0, ...(numberOf(door) > 1 ? { door: numberOf(door) } : {}), ms: timing, sealed: !!key && !wired, ...(wired ? { wire: true } : {}), seal, path, weights: answeredWeights, filesRoot: answeredRoot, ...(inside ? { inside: true } : {}), ...(cand.entry.lan ? { lan: true } : {}), ...(cand.offer.holdersOnly ? { holdersOnly: true, ...(firstUntilOf(cand.entry, cand.offer.id) ? { firstUntil: firstUntilOf(cand.entry, cand.offer.id)! } : {}), ...(hoursUntilOf(cand.entry, cand.offer.id) ? { hoursUntil: hoursUntilOf(cand.entry, cand.offer.id)! } : {}) } : {}), ...(ahead ? { ahead } : {}), ...(relayLane ? { relayLane: true } : {}), ...(keptSlot ? { keptSlot: true } : {}), ...(pastCap ? { pastCap } : {}), ...(cand.off > 0 && cand.offer.holderContext && record.inputTokens > cand.offer.context ? { roomierThan: cand.offer.context } : {}), ...(cand.off > 0 && cand.offer.holderMaxOutput && record.outputTokens > cand.offer.maxOutput ? { longerThan: cand.offer.maxOutput } : {}), ...(placeHeld ? { placeHeld } : {}), ...(placeResumed ? { placeResumed: true } : {}), ...(tieWon ? { operatorTiebreak: true } : {}), ...(newcomer ? { newcomer: true } : {}), ...(this.holderAskedOf.has(res) ? { holderAsked: true } : {}), ...(withheld.length ? { withheld } : {}), ...(key && enclave ? { enclave: heldR ? { ...enclave, report: heldR.sha256 } : enclave } : {}), ...(this.taskOf.get(res) ? { task: this.taskOf.get(res) } : {}), ...(this.agentOf.get(res) ? { agent: this.agentOf.get(res) } : {}), ...(workOf(anth) ? { kind: workOf(anth)! } : {}), fellThrough, off: claimedOff, ...(saved ? { saved: usd(saved) } : {}), ...(couldSaveUnits > 0n ? { couldOff, couldSave: usd(couldSaveUnits) } : {}), ...(resumed ? { resumed: true } : {}), ...(cand.cached && !fellThrough ? { cacheKept: true } : {}),
    };
    this.trips.push(trip);
    if (cand.entry.manifest?.perWallet) {
      const a = this.answeredBy.get(address) ?? [];
      a.push(trip.at);
      if (a.length > 100_000) a.shift();
      this.answeredBy.set(address, a);
    }
    if (route === 'near') {
      this.nearAsked++;
      if (trip.lan) this.nearHere++;
    }
    if (trip.lan) {
      this.lanAnswered++;
      this.lanAnsweredBy.set(address, (this.lanAnsweredBy.get(address) ?? 0) + 1);
      if (trip.off > 0) {
        this.lanHeld++;
        this.lanSaved += saved;
        this.lanHeldBy.set(address, (this.lanHeldBy.get(address) ?? 0) + 1);
        if (saved > 0n) this.lanSavedBy.set(address, (this.lanSavedBy.get(address) ?? 0n) + saved);
      }
    }
    if (this.trips.length > 500) this.trips.splice(0, this.trips.length - 500);
    this.keepAnswer(trip);
    keep(trip.cost);
    this.log(`${route.padEnd(10)} ${cand.offer.id} → ${trip.providerName}  ${record.inputTokens}+${record.outputTokens} tok  $${trip.cost}  ttft ${ttft}ms${claimedOff ? `  holder −${claimedOff / 100}%` : ''}${couldSaveUnits > 0n ? couldLogNote(couldOff, usd(couldSaveUnits)) : ''}${wired ? '  wire' : key ? '  sealed' : ''}${path === 'proxy' || path === 'relay' ? `  via ${path}` : ''}${trip.lan ? '  this network' : ''}${withheld.length ? `  withheld ${withheld.join(',')}` : ''}${resumed ? '  resumed' : ''}${trip.cacheKept ? '  kept for its prompt cache' : ''}`);

    // What this answer sends to the burn: the node's pledged share of what it was just paid, shown only once this router
    // has verified on chain that the node keeps its pledge.
    const burnShare = burning(cand.entry) ? cand.entry.burn!.share : 0;
    const taskName = this.taskOf.get(res);
    const task = taskName ? this.tasks.spend(taskName, fair, Date.now(), trip.sealed) : null;
    const agentName = this.agentOf.get(res);
    if (agentName) this.agents!.spend(agentName, fair);
    const agentNow = agentName ? this.agents!.left(agentName) : null;
    const orreryHeaders = { 'x-orrery-provider': address, 'x-orrery-provider-name': nameHeader(cand.entry.manifest?.name), 'x-orrery-privacy': privacyHeader, ...weightsHeaders, ...(cand.off ? { 'x-orrery-holder-off': String(cand.off) } : {}), ...(saved > 0n ? { 'x-orrery-holder-saved': usd(saved) } : {}), ...(couldSaveUnits > 0n ? { 'x-orrery-holder-could-off': String(couldOff), 'x-orrery-holder-could-save': usd(couldSaveUnits) } : {}), ...(cand.offer.holdersOnly ? { 'x-orrery-holders-only': '1' } : {}), ...(cand.offer.holdersOnly && firstUntilOf(cand.entry, cand.offer.id) ? { 'x-orrery-holders-first-until': firstUntilOf(cand.entry, cand.offer.id)! } : {}), ...(cand.offer.holdersOnly && hoursUntilOf(cand.entry, cand.offer.id) ? { 'x-orrery-holder-hours-until': hoursUntilOf(cand.entry, cand.offer.id)! } : {}), ...(ahead ? { 'x-orrery-ahead': String(ahead) } : {}), ...(relayLane ? { 'x-orrery-relay-lane': '1' } : {}), ...(keptSlot ? { 'x-orrery-kept-slot': '1' } : {}), ...(pastCap ? { 'x-orrery-past-wallet-cap': String(pastCap) } : {}), ...placeHeaders, ...(fellThrough ? { 'x-orrery-skipped': String(fellThrough) } : {}), 'x-orrery-route': route, ...(trip.lan ? { 'x-orrery-lan': '1' } : {}), 'x-orrery-cost': trip.cost, 'x-orrery-billed': usd(record.cost), 'x-orrery-listed': usd(ours), 'x-orrery-ttft-ms': String(ttft), 'server-timing': serverTiming(timing), ...(key ? enclaveHeaders : {}), ...(wired ? { 'x-orrery-wire': '1' } : {}), 'x-orrery-payment': inside ? 'inside' : 'headers', ...withheldHeader, ...(task ? taskHeaders(task) : {}), ...(agentNow ? agentHeaders(agentNow) : {}), ...(burnShare ? { 'x-orrery-burn': usd((fair * BigInt(burnShare)) / 10_000n), 'x-orrery-burn-share': String(burnShare) } : {}), ...(anth && this.checkAskedOf.has(res) ? checkHeaders({ none: 'chat-only' }) : {}) };
    if (wantsStream) {
      if (state.stream) state.stream.finish(record.inputTokens, record.outputTokens);
      else {
        const check = this.checked(res, state.text, body);
        if (check) res.write(checkFrame(check, { id: state.id ?? `chatcmpl-${trip.at}`, created: state.created ?? Math.floor(trip.at / 1000), model: cand.offer.id }));
        if ((body.stream_options as { include_usage?: boolean } | undefined)?.include_usage === true) {
          res.write(sseFrame(JSON.stringify({ id: state.id ?? `chatcmpl-${trip.at}`, object: 'chat.completion.chunk', created: state.created ?? Math.floor(trip.at / 1000), model: cand.offer.id, choices: [], usage: billedUsage(record.inputTokens, record.outputTokens, trip.cost) })));
        }
        if (this.receiptOf.has(res)) {
          res.write(receiptFrame({
            node: cand.entry.manifest?.name ?? null, provider: address, model: cand.offer.id, cost: trip.cost,
            ...(statedWeights ? { weights: statedWeights } : {}), ttftMs: ttft, ...(fellThrough ? { skipped: fellThrough } : {}),
            ...(state.drops?.length ? { resumed: state.drops } : {}), ...(enclave ? { enclave } : {}),
            ...(wired ? { wire: true as const } : {}), payment: inside ? 'inside' : 'headers',
            ...(task && taskName ? { task: { name: taskName, spent: usd(task.spent), left: usd(task.budget > task.spent ? task.budget - task.spent : 0n) } } : {}),
          }));
        }
        res.write(sseFrame('[DONE]'));
      }
      res.end();
      return;
    }
    if (anth?.kind === 'anthropic') return send(res, 200, toMessage(chunks, anth.id, cand.offer.id, record.inputTokens, record.outputTokens), orreryHeaders);
    if (anth?.kind === 'embeddings') return send(res, 200, { ...(chunks[0] ?? {}), model: cand.offer.id, usage: { prompt_tokens: record.inputTokens, total_tokens: record.inputTokens, cost: Number(trip.cost) } }, orreryHeaders);
    if (anth?.kind === 'speech') {
      // The audio came base64 in the node's one data event; it goes back as the bytes, with their type.
      const a = (chunks[0] ?? {}) as { audio?: string; contentType?: string };
      const bytes = Buffer.from(a.audio ?? '', 'base64');
      res.writeHead(200, { ...orreryHeaders, 'content-type': a.contentType ?? 'audio/mpeg', 'content-length': String(bytes.length), 'x-orrery-input-tokens': String(record.inputTokens) });
      res.end(bytes);
      return;
    }
    if (anth?.kind === 'image') {
      const made = (chunks[0] ?? {}) as { data?: unknown[] };
      return send(res, 200, { ...made, model: cand.offer.id, usage: { input_tokens: record.inputTokens, output_tokens: record.outputTokens, images: Array.isArray(made.data) ? made.data.length : 0, cost: Number(trip.cost) } }, orreryHeaders);
    }
    if (anth?.kind === 'rerank') return send(res, 200, { ...(chunks[0] ?? {}), model: cand.offer.id, usage: { total_tokens: record.inputTokens, cost: Number(trip.cost) } }, orreryHeaders);
    if (anth?.kind === 'responses') {
      const r = new ResponsesStream(null, anth.id, cand.offer.id);
      for (const c of chunks) r.chunk(c as Chunk);
      return send(res, 200, r.finish(record.inputTokens, record.outputTokens), orreryHeaders);
    }
    const whole = assemble(chunks, cand.offer.id, record.inputTokens, record.outputTokens), signed = chunks.find((c) => c.signed !== undefined)?.signed;
    const card = this.cardHeaders(res, whole.choices[0]?.message.content ?? '', { model: cand.offer.id, gpu: trip.providerName, paid: trip.cost, off: cand.off ?? 0, at: Math.floor(trip.at / 1000), node: address, ch: ch.channel });
    const check = this.checked(res, whole.choices[0]?.message.content ?? '', body);
    send(res, 200, { ...whole, usage: billedUsage(record.inputTokens, record.outputTokens, trip.cost), ...(check ? { orrery: { check } } : {}), ...(signed ? { signed } : {}) }, { ...orreryHeaders, ...card, ...(check ? checkHeaders(check) : {}) });
  }
}

/** OpenAI's usage object with the tokens this router paid for, plus what the answer cost in USDC (the field OpenRouter
 * calls usage.cost, so tools that already read it show the bill). */
export function billedUsage(prompt: number, completion: number, cost: string) {
  return { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion, cost: Number(cost) };
}

/** Turn a provider's stream back into the single object a non-streaming OpenAI client expects. */
export function assemble(chunks: Record<string, unknown>[], model: string, prompt: number, completion: number) {
  const choices = new Map<number, { index: number; message: { role: string; content: string; tool_calls?: unknown[] }; finish_reason: string | null }>();
  for (const c of chunks) {
    for (const ch of (c.choices as { index?: number; delta?: { role?: string; content?: string; tool_calls?: unknown[] }; finish_reason?: string | null }[] | undefined) ?? []) {
      const i = ch.index ?? 0;
      const cur = choices.get(i) ?? { index: i, message: { role: 'assistant', content: '' }, finish_reason: null };
      if (ch.delta?.content) cur.message.content += ch.delta.content;
      for (const t of (ch.delta?.tool_calls ?? []) as { index?: number; id?: string; type?: string; function?: { name?: string; arguments?: string } }[]) {
        const calls = (cur.message.tool_calls ??= []) as { index: number; id?: string; type: string; function: { name: string; arguments: string } }[];
        const k = t.index ?? 0;
        let c = calls.find((x) => x.index === k);
        if (!c) calls.push((c = { index: k, id: t.id, type: t.type ?? 'function', function: { name: '', arguments: '' } }));
        if (t.id) c.id = t.id;
        if (t.function?.name) c.function.name += t.function.name;
        if (t.function?.arguments) c.function.arguments += t.function.arguments;
      }
      if (ch.finish_reason) cur.finish_reason = ch.finish_reason;
      choices.set(i, cur);
    }
  }
  const first = chunks[0] ?? {};
  return {
    id: (first.id as string) ?? `chatcmpl-${Date.now()}`,
    object: 'chat.completion',
    created: (first.created as number) ?? Math.floor(Date.now() / 1000),
    model,
    choices: [...choices.values()].sort((a, b) => a.index - b.index).map((c) => (c.message.tool_calls ? { ...c, message: { ...c.message, tool_calls: (c.message.tool_calls as { index: number }[]).map(({ index: _i, ...t }) => t) } } : c)),
    usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion },
  };
}

/** Why the private route had nowhere to go: each node that claims an enclave, and the check that stopped it. */
/** Why :private found no node: the enclave claims this router could not verify, each with its reason, or, when no node
 * serving the model claims an enclave at all, what that means for the request and how a node comes to offer :private. */
export function whyNotPrivate(offers: { entry: { manifest: { name: string } | null; address: string; tee: { verified: boolean; reason: string } | null } }[]): string {
  const claims = offers.filter((o) => o.entry.tee && !o.entry.tee.verified).slice(0, 3).map((o) => `${o.entry.manifest?.name ?? o.entry.address.slice(0, 6)}: ${o.entry.tee!.reason}`);
  if (claims.length) return ` (${claims.join('; ')})`;
  if (!offers.length || offers.some((o) => o.entry.tee)) return '';
  const one = offers.length === 1;
  return `: ${one ? 'the one node' : `none of the ${offers.length} nodes`} serving it ${one ? "doesn't run" : 'runs'} in an enclave yet. Without :private, a request to ${one ? 'it' : 'them'} is still sealed to the node's own key, which keeps it from the node's host but not from its operator. A node offers :private by running on AMD SEV-SNP or Intel TDX ("tee" in provider.json)`;
}
