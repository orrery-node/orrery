// `orrery provider check`: everything a node needs to earn, looked at from the operator's side before (or after) it
// lists: the model server, the address routers will call, the listing on chain, the fee money, the enclave, the pledge.
import { paymentInsideOnlyCheck } from './payment-inside-only.ts';
import { readRefused, refusedCounts, refusedText } from './refusal.ts';
import { upstreamPlaceLine } from './sealed-path.ts';
import { keepsNothingLine } from './keeps-nothing.ts';
import { keptList } from './relist.ts';
import { ownServer, takesSalt } from './apart.ts';
import { enclaveKeyRestLine, readMounts } from './key-rest.ts';
import { RENEW_WITHIN_MS } from './claim-renew.ts';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import { decodeProvider, pda, programId } from '../chain/program.ts';
import { knownList } from '../known.ts';
import { PublicKey } from '@solana/web3.js';
import { kindOf, kindPath, manifestHash, utcMinute, weightsProblem, weightsStatedLine } from '../manifest.ts';
import { usd } from '../pricing.ts';
import { Registry, readWire } from '../router/registry.ts';
import { compare, type CompareRow } from './compare.ts';
import { fetchWithTimeout } from '../sse.ts';
import { verifySnp } from '../tee/snp.ts';
import { tdxFmspc, verifyTdx } from '../tee/tdx.ts';
import { sourceName, type ImageSource } from '../tee/source.ts';
import { fetchCrls } from '../tee/crl.ts';
import { checkEvidence } from '../tee/enclaved.ts';
import { behindLine } from './enclave-line.ts';
import { fetchTcbInfo } from '../tee/tcb.ts';
import { home } from '../keys.ts';
import { enclaveLine } from './enclave-line.ts';
import type { Painter, PictureOffer } from './pictures.ts';
import { privateAddress } from '../address.ts';
import { servedContext } from './init.ts';
import { noToolsSentence } from './tools.ts';
import { refusedFirst } from './turns-away.ts';
import { droppedNote, offGpuNote, roomToListNote, servedByServer } from './served.ts';
import { folderRisk, folderWarning } from './folder.ts';
import { nodeKept } from './kept.ts';
import { postNotice } from './payouts.ts';
import { firstPayoutSoon } from './firstanswer.ts';
import { FEE_FLOOR_LAMPORTS, NODE_VERSION, TOKEN_ACCOUNT_BYTES, type ProviderNode } from './node.ts';
import { readOwnStatus } from './console.ts';
import { fetchNode } from '../proxy.ts';
import { latestOnNpm, newer, NO_UPDATE_CHECK } from '../doctor.ts';
import { networkAddress } from '../lan.ts';

export type CheckLine = { ok: boolean | null; what: string; detail: string };

/** What the node states about its models' weights, as routers read it from the price list: for each model that states
 * them, the statement and which asks reach it (`:open` any statement, `:original` only the original), that every answer
 * carries it, and the models that state none, which those asks skip. Null for a node that lists no model. */
export function weightsCheckLine(models: { id: string; weights?: unknown }[]): CheckLine | null {
  const w = weightsStatedLine(models);
  return w ? { ok: w.stated ? true : null, what: 'weights', detail: w.line } : null;
}

/** Until when a node's enclave claim on chain holds, for a node with an enclave set up and a claim on chain. Routers
 * seal :private requests to it until that second and nothing after, so a claim that has run out fails the check and
 * one with less than a day left is a note to post a new one. Null without an enclave in provider.json or a claim. */
export function claimCheckLine(cfg: { tee?: { mode: string } | null }, acct: { teeKind: number; teeExpiresAt: bigint } | null, now = Date.now()): CheckLine | null {
  if (!cfg.tee || !acct || acct.teeKind === 0) return null;
  const end = Number(acct.teeExpiresAt) * 1000;
  const at = utcMinute(new Date(end).toISOString());
  const renew = 'orrery provider attest --config \u2026 posts a new one';
  if (now >= end) return { ok: false, what: 'enclave claim', detail: `ran out on chain at ${at}: routers send this node nothing sealed until a new one is posted; ${renew}` };
  const left = end - now;
  const span = left < 3_600_000 ? `${Math.max(1, Math.floor(left / 60_000))} min` : left < 2 * 86_400_000 ? `${Math.floor(left / 3_600_000)} h` : `${Math.floor(left / 86_400_000)} days`;
  if (left < 86_400_000) return { ok: null, what: 'enclave claim', detail: `runs out on chain in ${span}, at ${at}: from then routers send this node nothing sealed; ${renew} before then` };
  return { ok: true, what: 'enclave claim', detail: `holds on chain until ${at}, ${span} from now; routers seal :private requests to this node until then` };
}

/** The enclave image routers see on this node's claim on chain, as the first 32 hex of its measurement: the value every
 * sealed answer from this node carries in x-orrery-enclave-image, and the one a client sends back on a request to be
 * held to this build. Read from the listing the check already reads; null without an enclave in provider.json, a claim,
 * or a measurement on it. */
export function enclaveImageCheckLine(cfg: { tee?: { mode: string } | null }, acct: { teeKind: number; teeMeasurement: Uint8Array } | null): CheckLine | null {
  if (!cfg.tee || !acct || acct.teeKind === 0 || acct.teeMeasurement.every((b) => b === 0)) return null;
  const image = Buffer.from(acct.teeMeasurement).toString('hex').slice(0, 32);
  return { ok: true, what: 'enclave image', detail: `${image}: every sealed answer from this node names it in x-orrery-enclave-image, and a client that sends it back on a request is held to this build` };
}

/** What a node does with its model server's prompt cache. A server that takes a salt (upstream.cacheSalt, or vLLM and
 * SGLang by what they say of themselves: `salts`) gets one with every chat request, made by the node for the channel it
 * was paid from, so one wallet's cached prefix is never reused for another. Another server keeps one store of prompts for
 * everybody: in front of the operator's own, the node answers a prompt it knows from somebody else no sooner than a new
 * one (apart.ts). Null in front of a service elsewhere, whose store this node has no say in. */
export function promptCacheCheckLine(cfg: { tee?: { mode: string } | null; upstream: { baseUrl?: string; cacheSalt?: boolean } }, salts = false): CheckLine | null {
  const what = 'prompt cache', kept = cfg.upstream.cacheSalt ?? salts;
  if (cfg.tee && kept) return { ok: true, what, detail: 'kept to each wallet: every sealed request reaches your model server with a salt made inside the enclave for the channel it was paid from, so no wallet is answered from another\'s cache' };
  if (kept) return { ok: true, what, detail: 'kept to each wallet: every chat request reaches your model server with a salt this node makes for the channel it was paid from, so no wallet is answered from another\'s cache' };
  if (cfg.upstream.cacheSalt === false) return { ok: null, what, detail: 'one cache for every wallet: another wallet can send a guess and time the reply to learn a prompt sent to you. Take "cacheSalt": false out of provider.json and the node keeps them apart' };
  return cfg.upstream.baseUrl && ownServer(cfg.upstream.baseUrl)
    ? { ok: true, what, detail: 'your model server keeps one store of prompts for every wallet, so the node keeps it to itself: no wallet is told how much of a prompt was read for another, and a prompt somebody else had sent is answered no sooner than a new one' } : null;
}

/** Whether anybody can look up what the image of this node's enclave was built from, and what routers do when nobody can. */
export function imageSourceLine(source: ImageSource | null): CheckLine {
  return source
    ? { ok: true, what: 'image source', detail: `GitHub built it from ${sourceName(source)}, in the public log since ${source.at.slice(0, 10)}; routers check the same record` }
    : { ok: null, what: 'image source', detail: 'nobody can look up what your image was built from, so a router seals to this node only when its owner names the image (--enclave-images) or takes any (--any-enclave-image). Build it in a public GitHub repository and set "source" and "build" under tee' };
}

/** A node in an enclave, in its own check: whether it answers only prompts sealed to the enclave key its hardware report
 * names (tee.sealedOnly), or prompts in the clear too, which whatever sits in front of it could read. Null outside an
 * enclave, where there is no such key. */
export function sealedOnlyCheckLine(cfg: { tee?: { mode: string; sealedOnly?: boolean } | null }): CheckLine | null {
  if (!cfg.tee) return null;
  if (cfg.tee.sealedOnly === true) return { ok: true, what: 'sealed only', detail: 'answers only prompts sealed to the enclave key its hardware report names; anything else is refused before it is served or owed' };
  return { ok: null, what: 'sealed only', detail: 'off: this node answers prompts in the clear too, and whatever sits in front of it could read those. To serve private inference alone, set "sealedOnly": true under tee in provider.json' };
}

/** A node in an enclave, in its own check: the model names that hold a private prompt to this enclave and to the very
 * weight files it states (`<model>:private:root-<first 8 of its files root>`, as a router reads them), and the models
 * that state no files root, which such a request never reaches. Null outside an enclave. */
export function privateFilesCheckLine(cfg: { tee?: { mode: string } | null; models: { id: string; weights?: unknown }[] }): CheckLine | null {
  if (!cfg.tee || !cfg.models.length) return null;
  const rootOf = (m: { weights?: unknown }) => (m.weights && !weightsProblem(m.weights) && typeof (m.weights as { root?: unknown }).root === 'string' && /^[0-9a-f]{64}$/.test((m.weights as { root: string }).root) ? (m.weights as { root: string }).root : null);
  const rooted = cfg.models.filter((m) => rootOf(m));
  const bare = cfg.models.filter((m) => !rootOf(m)).map((m) => m.id);
  const list = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const howTo = 'orrery provider weights <folder> gives a model\u2019s files root; add it to "weights" in provider.json, then provider register';
  if (!rooted.length) return { ok: null, what: 'private files', detail: `no model here states a files root, so a :private request held to weight files (<model>:private:root-\u2026) never reaches this enclave. ${howTo}` };
  const names = rooted.map((m) => `${m.id}:private:root-${rootOf(m)!.slice(0, 8)}`);
  const reach = `${list(names)} reach${names.length === 1 ? 'es' : ''} this node sealed: a client can hold a private prompt to this enclave and to the weight files it states`;
  if (!bare.length) return { ok: true, what: 'private files', detail: reach };
  return { ok: null, what: 'private files', detail: `${reach}. ${list(bare)} state${bare.length === 1 ? 's' : ''} no files root, so such a request never reaches ${bare.length === 1 ? 'it' : 'them'} here; ${howTo}` };
}

/** A node in an enclave, in its own check: whether it keeps its claim on chain going itself (tee.renew), inside the
 * last day of the claim and as soon as it starts with a key or report the claim does not name (claim-renew.ts), or
 * leaves it to the operator. Null outside an enclave. */
export function renewCheckLine(cfg: { tee?: { mode: string; renew?: boolean } | null }): CheckLine | null {
  if (!cfg.tee) return null;
  if (cfg.tee.renew === true) return { ok: true, what: 'claim renewal', detail: `on: this node posts a new claim on chain in the last ${RENEW_WITHIN_MS / 3_600_000} hours of the one it holds, and as soon as it starts with a key or report the claim does not name` };
  return { ok: null, what: 'claim renewal', detail: 'off: when the claim on chain ends, routers seal nothing to this node until orrery provider attest posts a new one. To keep it going, set "renew": true under tee in provider.json' };
}

export { upstreamPlaceLine };

/** The address provider init writes until the operator sets a real one. */
export const PLACEHOLDER_URL = /^https?:\/\/your-node\.example\.com\/?$/;
/** What a little SOL means for a node key: one payout is one transaction at the base fee. */
const FEE_EXAMPLE = '0.01 SOL pays for about 2,000 payouts';

/** What 0.01 SOL on the node key pays for. When the first payout must open the wallet's USDC account, that rent comes
 * first, and the payouts left after it are said instead (about 1,700 on mainnet, rounded to the hundred). */
export function feeExample(accountRent: number | null): string {
  if (!accountRent) return FEE_EXAMPLE;
  const left = Math.max(0, 10_000_000 - accountRent);
  return `0.01 SOL pays for that and about ${(Math.round(left / 5_000 / 100) * 100).toLocaleString('en-US')} payouts`;
}

export { TOKEN_ACCOUNT_BYTES };

/** The node key's line. `accountRent` is the rent of the wallet's USDC account when it does not exist yet (null when
 * it does): the first payout opens it and the node's key pays that, so the key needs it on top of its fee money. A
 * key that passed this check would otherwise fail its first payout. */
export function nodeKeyLine(o: { lamports: number; accountRent: number | null; nodeKey: string }): CheckLine {
  const sol = (n: number) => (n / LAMPORTS_PER_SOL).toFixed(4);
  const ok = o.lamports >= FEE_FLOOR_LAMPORTS + (o.accountRent ?? 0);
  const opens = o.accountRent ? `; the first payout also opens your wallet’s USDC account, about ${sol(o.accountRent)} SOL once from this key` : '';
  return { ok, what: 'node key', detail: `${sol(o.lamports)} SOL for redeem fees${opens}${ok ? '' : `; send a little to ${o.nodeKey} (${feeExample(o.accountRent)}), or have the listing wallet send it: provider register --fund-key`}` };
}

/** What `provider register --fund-key` says it sent, and how many payouts that is once the first has opened the
 * wallet's USDC account, when it has to. */
export function fundKeyNote(lamports: number, nodeKey: string, accountRent: number | null): string {
  const left = Math.max(0, lamports - (accountRent ?? 0));
  return `sent ${(lamports / LAMPORTS_PER_SOL).toFixed(4)} SOL to the node’s key ${nodeKey} for redeem fees (about ${Math.floor(left / 5_000).toLocaleString('en-US')} payouts${accountRent ? '; the first also opens your wallet’s USDC account' : ''})`;
}

/** What provider.json lists as context beyond what the model server says it serves (max_model_len in /models), or
 * null. Clients size their prompts to the listed number, and a longer prompt fails at the server. */
export function contextNote(listed: { id: string; upstreamModel?: string; context: number }[], served: { id: string; max_model_len?: unknown }[]): string | null {
  const at = new Map(served.flatMap((m) => { const c = servedContext(m); return c ? [[m.id, c] as const] : []; }));
  const over = listed.flatMap((m) => { const c = at.get(m.upstreamModel ?? m.id); return c && m.context > c ? [{ id: m.id, listed: m.context, served: c }] : []; });
  const n = (x: number) => x.toLocaleString('en-US');
  if (!over.length) return null;
  if (over.length === 1) return `provider.json lists ${n(over[0].listed)} tokens of context for ${over[0].id}, but the model server serves ${n(over[0].served)}. Longer requests fail there and count against this node: set "context" to ${n(over[0].served)} or less`;
  const each = over.map((o) => `${o.id} (${n(o.listed)}; it serves ${n(o.served)})`);
  return `provider.json lists more context than the model server serves for ${each.slice(0, -1).join(', ')} and ${each[each.length - 1]}. Longer requests fail there and count against this node: set each "context" to what the server serves`;
}

/** Listings whose maxOutput leaves no room for a prompt in their context, or null. A request that leaves max_tokens
 * to the node gets maxOutput, and the model server refuses a prompt plus that much beyond its context. Embedding
 * models (priced on input only) write no output and are left alone. */
export function roomNote(models: { id: string; context: number; maxOutput: number; price: { output: number } }[]): string | null {
  const n = (x: number) => x.toLocaleString('en-US');
  const tight = models.filter((m) => m.price.output > 0 && m.context > 0 && m.maxOutput >= m.context);
  if (!tight.length) return null;
  const what = tight.length === 1
    ? `${tight[0].id} lists a maxOutput of ${n(tight[0].maxOutput)} in a context of ${n(tight[0].context)}`
    : `${tight.slice(0, -1).map((m) => `${m.id} (maxOutput ${n(m.maxOutput)}, context ${n(m.context)})`).join(', ')} and ${(([m]) => `${m.id} (maxOutput ${n(m.maxOutput)}, context ${n(m.context)})`)(tight.slice(-1))} list a maxOutput as large as their context`;
  return `${what}: nothing is left for the prompt, so a request that leaves max_tokens to the node fails at the model server. Set maxOutput to a quarter of context or less${tight.length === 1 ? ` (${n(Math.max(1, Math.floor(tight[0].context / 4)))})` : ''}`;
}

export type ListingState = 'listed' | 'missing' | 'closed' | 'prices_changed' | 'prices_pending' | 'prices_waiting' | 'restart_needed' | 'address_changed';

/** Where this node's listing stands on chain. Routers read the price list the running node serves, so that decides
 * whether they accept it; provider.json only says what comes next. Without a running node's word, provider.json
 * stands in for it. */
export function listingState(acct: { active: boolean; manifestHash: Uint8Array; endpoint: string } | null, node: { manifestHash: Buffer; runningHash?: Buffer | null; nextHash?: Buffer | null; publicUrl: string }): ListingState {
  if (!acct) return 'missing';
  if (!acct.active) return 'closed';
  const inConfig = node.manifestHash.equals(acct.manifestHash), served = (node.runningHash ?? node.manifestHash).equals(acct.manifestHash);
  if (!served) return inConfig ? 'restart_needed' : 'prices_changed';
  if (!inConfig) return node.nextHash?.equals(node.manifestHash) ? 'prices_waiting' : 'prices_pending';
  return acct.endpoint === node.publicUrl ? 'listed' : 'address_changed';
}

/** What a router would make of the price list at the public address, read as a router reads it. Null when it matches
 * the hash on chain. */
export function servedManifestLine(served: Buffer | null, chain: Uint8Array, url: string): CheckLine | null {
  if (!served) return { ok: false, what: 'manifest', detail: `${url}/v1/manifest did not answer, so routers cannot read this node’s prices` };
  if (served.equals(chain)) return null;
  return { ok: false, what: 'manifest', detail: `the price list ${url} serves is not the one on chain, so routers refuse this node: run provider register if the new prices are right, and restart the node so it serves what is listed` };
}

/** With --knows: whether each listing this node names at /orrery/known is an open listing on chain. One that is not (a
 * typo, a closed node) is left off by every router that reads it, so it is said here first. */
export function knowsCheckLine(named: string[], open: Set<string>): CheckLine | null {
  if (!named.length) return null;
  const missing = named.filter((a) => !open.has(a));
  if (!missing.length) return { ok: true, what: 'knows', detail: `names ${named.length} node${named.length === 1 ? '' : 's'} at /orrery/known, each an open listing on chain` };
  return { ok: false, what: 'knows', detail: `names ${named.length} at /orrery/known; ${missing.length} ${missing.length === 1 ? 'is' : 'are'} not an open listing on chain, so routers leave ${missing.length === 1 ? 'it' : 'them'} off: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''}` };
}

/** With --lan-announce: whether the address this node gives routers on its network serves this node's price list (the
 * one on chain once listed), read there as a router on that network would. */
export function lanCheckLine(o: { to: string; url: string; served: Buffer | null; want: Uint8Array }): CheckLine {
  if (!o.served) return { ok: false, what: 'this network', detail: `${o.url}/v1/manifest did not answer, so routers that hear this node on its network would not reach it there: --lan-url is the address they are sent to` };
  if (!o.served.equals(Buffer.from(o.want))) return { ok: false, what: 'this network', detail: `${o.url} serves another price list than this node's, so routers on its network would refuse it there: --lan-url must reach this node` };
  return { ok: true, what: 'this network', detail: `says where it is to ${o.to}; routers there reach it at ${o.url}, which serves this node's price list` };
}

/** The line `provider status` prints for it: what the state means for routers, and the command that clears it. */
export function listingLine(state: ListingState, o: { config: string; endpoint?: string; page?: string | null }): string {
  const register = `orrery provider register --config ${o.config}`;
  const said: Record<ListingState, string> = {
    listed: 'on chain, with this node’s prices and address',
    missing: `not on chain yet, so no router can find this node: ${register}`,
    closed: 'closed on chain, so no router uses this node',
    prices_changed: `this node serves prices the chain does not have, so a router reading them now refuses it: ${register}`,
    prices_pending: `provider.json has new prices that are not live yet, and routers still get the listed ones: ${register}, then restart the node`,
    prices_waiting: `the new prices wait for the wallet this node is listed under; it sells by the listed ones and switches by itself once they are signed: ${o.page ? `${o.page}, or ` : ''}${register}`,
    restart_needed: `this node still serves its old prices, so a router reading them now refuses it: restart it with orrery provider start --config ${o.config}`,
    address_changed: `on chain under ${o.endpoint}, so routers go there: ${register}`,
  };
  return `  listing               ${said[state]}`;
}

/** Each model against the other listings of it, for the request the :cheap route compares (2,000 tokens in, 500 out):
 * the cheapest, or how many list it cheaper and the lowest, or that nobody else lists it; and, when some list it
 * cheaper, the command that suggests prices under them. Four models at most; null when there are none. */
export function pricesLine(rows: CompareRow[]): CheckLine | null {
  if (!rows.length) return null;
  const at = (r: CompareRow) => (r.per ? `$${usd(r.myCost)} ${r.per}` : `$${usd(r.myCost)}`);
  const say = (r: CompareRow) => (!r.others ? `${r.model}${r.per ? ` at ${at(r)},` : ''} listed by no other node` : !r.cheaper ? `${r.model}${r.per ? ` at ${at(r)},` : ''} the cheapest of ${r.others + 1}` : r.others === 1 ? `${r.model} at ${at(r)}, the one other listing cheaper at $${usd(r.lowestCost!)}` : `${r.model} at ${at(r)}, ${r.cheaper} of ${r.others} other listings cheaper, the lowest $${usd(r.lowestCost!)}`);
  const more = rows.length > 4 ? `; and ${rows.length - 4} more` : '';
  const under = rows.some((r) => r.cheaper > 0) ? ' · orrery provider price suggests prices under the cheapest' : '';
  return { ok: null, what: 'prices', detail: `a 2,000-in / 500-out request: ${rows.slice(0, 4).map(say).join('; ')}${more}${under}` };
}

/** Models whose listing bills nothing for the work they do: an image model with no output price (an image is billed
 * as output), a speech, embedding or rerank model with no input price (they are billed on input), a chat model with
 * neither. Each would answer for free; null when every model bills something. */
export function freeNote(models: { id: string; kind?: string; price: { input: number; output: number } }[]): string | null {
  const free = models.flatMap((m) => {
    if (!m.kind && m.price.input === 0 && m.price.output === 0) return [`${m.id} has neither an input nor an output price, so every answer would be free`];
    const kind = m.kind ?? (m.price.output === 0 ? 'embeddings' : 'chat');
    if (kind === 'image' && m.price.output === 0) return [`${m.id} is listed for images with no output price, and an image is billed as output, so every image would be free: an output price of $3 per million is $0.003 an image`];
    if ((kind === 'speech' || kind === 'embeddings' || kind === 'rerank') && m.price.input === 0) return [`${m.id} is listed for ${kind} with no input price, and ${kind} is billed on input, so every answer would be free`];
    if (kind === 'chat' && m.price.input === 0 && m.price.output === 0) return [`${m.id} has neither an input nor an output price, so every answer would be free`];
    return [];
  });
  return free.length ? `${free.slice(0, 3).join('; ')}${free.length > 3 ? `; and ${free.length - 3} more` : ''}. Set the price in provider.json, then provider register` : null;
}

/** A running node older than the release installed where this command runs: `npm install -g orrery-node@latest`
 * changes the files, not the process, so the node keeps the old code until it is started again. Asks npm nothing. */
export function releaseLine(running: string | null | undefined, here: string | null, start: string): string | null {
  if (!running || !here || !newer(running, here)) return null;
  return `  release               ${running} is running; ${here} is installed here: stop the node and start it again to run ${here} (${start})`;
}

/** Which release the node runs, beside the newest on npm. A running node is asked for its own version (it may have been
 * started before an update); with none running, this command's own version is the one that would start. */
export function versionLine(o: { running: string | null; here: string | null; latest: string | null | 'off' }): CheckLine {
  const v = o.running ?? o.here ?? 'unknown';
  const who = o.running ? 'the running node is ' : '';
  if (o.latest === 'off') return { ok: null, what: 'version', detail: `${who}${v}; not checked against npm (${NO_UPDATE_CHECK}=1)` };
  if (!o.latest) return { ok: null, what: 'version', detail: `${who}${v}; npm did not answer` };
  if (v !== 'unknown' && newer(v, o.latest)) return { ok: null, what: 'version', detail: `${who}${v}; ${o.latest} is on npm: ${o.running ? 'stop it and start it again with' : 'start it with'} npx -y orrery-node@latest provider start --config …` };
  if (v !== 'unknown' && newer(o.latest, v)) return { ok: true, what: 'version', detail: `${who}${v}, ahead of npm (${o.latest})` };
  return { ok: true, what: 'version', detail: `${who}${v}, the latest on npm` };
}

export async function providerCheck(node: ProviderNode): Promise<CheckLine[]> {
  const cfg = node.cfg, out: CheckLine[] = [];
  const base = cfg.upstream.baseUrl.replace(/\/$/, '');
  const key = cfg.upstream.apiKey ?? (cfg.upstream.apiKeyEnv ? process.env[cfg.upstream.apiKeyEnv] : undefined);
  const models = node.behind && !cfg.models.length ? null : (await fetchWithTimeout(`${base}/models`, { timeoutMs: 5_000, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(cfg.upstream.headers ?? {}) } }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { data?: { id: string; max_model_len?: unknown }[] } | null;
  // What another program on this computer draws is not the model server's to serve.
  const served = node.painter ? cfg.models.filter((m) => m.kind !== 'image') : cfg.models;
  // A node that sells only from the enclave behind it has no model server here to ask.
  const none = !!node.behind && !cfg.models.length;
  if (none) out.push({ ok: null, what: 'model server', detail: `none here: all this node sells is answered in ${node.behind!.source.name}'s enclave` });
  else if (!models) out.push({ ok: false, what: 'model server', detail: `${base} did not answer /models` });
  else {
    const have = new Set((models.data ?? []).map((m) => m.id));
    const missing = served.filter((m) => have.size && !have.has(m.upstreamModel ?? m.id)).map((m) => m.upstreamModel ?? m.id);
    out.push({ ok: missing.length ? null : true, what: 'model server', detail: missing.length ? `answers at ${base}; its /models list does not name ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''} (fine if it accepts those names anyway)` : `answers at ${base}, serves all ${cfg.models.length} listed model${cfg.models.length === 1 ? '' : 's'}` });
  }
  const room = roomNote(cfg.models);
  if (room) out.push({ ok: false, what: 'max output', detail: room });
  // A model that bills nothing for its work earns nothing for it: said before anyone is served for free.
  const free = freeNote(cfg.models);
  if (free) out.push({ ok: false, what: 'free work', detail: free });
  // What routers read of the weights behind each model, and which asks that lets reach this node.
  const weightsLine = weightsCheckLine(cfg.models as { id: string; weights?: unknown }[]);
  if (weightsLine) out.push(weightsLine);
  // What the model server turned away lately, from the node's own record of it: the node's log says each one.
  const refused = refusedCounts(readRefused(`${node.dir}/refused.jsonl`), 86_400_000);
  if (Object.keys(refused).length) out.push({ ok: null, what: 'refusals', detail: `the model server refused ${refusedText(refused)} (orrery provider status shows it too; the node's log says each one)` });
  // What the server says beyond /models (Ollama's loaded context, a Modelfile's num_ctx, llama.cpp's n_ctx), for the
  // listings it does not give a max_model_len for there.
  const native = models ? await servedByServer('any', base, cfg.models.map((m) => m.upstreamModel ?? m.id), undefined, { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(cfg.upstream.headers ?? {}) }) : null;
  const saysLen = new Set((models?.data ?? []).filter((m) => servedContext(m) !== null).map((m) => m.id));
  const ownServed = native ? { ...native, contexts: Object.fromEntries(Object.entries(native.contexts).filter(([id]) => !saysLen.has(id))) } : null;
  const tooLong = models ? contextNote(cfg.models, [...(models.data ?? []), ...Object.entries(ownServed?.contexts ?? {}).filter(([id]) => ownServed!.from[id] === 'server').map(([id, c]) => ({ id, max_model_len: c }))]) : null;
  if (tooLong) out.push({ ok: null, what: 'context', detail: tooLong });
  const dropped = ownServed ? droppedNote(cfg.models, ownServed) : null;
  if (dropped) out.push({ ok: null, what: 'context', detail: dropped });
  const roomier = ownServed ? roomToListNote(cfg.models, ownServed) : null;
  if (roomier) out.push({ ok: null, what: 'context', detail: roomier });
  const spilled = native ? offGpuNote(native) : null;
  if (spilled) out.push({ ok: null, what: 'gpu', detail: spilled });
  const noTools = noToolsSentence(native?.noTools);
  if (noTools) out.push({ ok: null, what: 'tools', detail: noTools });
  // Listed is not the same as answering: one small request to each model, straight to the model server.
  if (models) out.push(await modelTest(base, { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(cfg.upstream.headers ?? {}) }, refusedFirst(served, readRefused(`${node.dir}/refused.jsonl`))));
  if (node.painter) out.push(await picturesTest(node.painter, cfg.models.filter((m) => m.kind === 'image')));

  const t0 = Date.now();
  const health = (await fetchWithTimeout(`${cfg.publicUrl.replace(/\/$/, '')}/health`, { timeoutMs: 5_000, headers: { 'x-orrery-own-check': '1' } }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { provider?: string; slots?: number; holderSlots?: number } | null;
  const local = privateAddress(cfg.publicUrl);
  const via = cfg.through ? new URL(cfg.through).host : null;
  out.push(!health && via ? { ok: false, what: 'public address', detail: `${via} is not carrying this node: start it (orrery provider start), and if it is running, orrery provider status says why` }
    : !health ? { ok: false, what: 'public address', detail: PLACEHOLDER_URL.test(cfg.publicUrl) ? `${cfg.publicUrl} is still the placeholder from provider init: set publicUrl to the address routers will reach` : `${cfg.publicUrl} did not answer /health (is the node running, and reachable from outside?)` }
    : health.provider !== node.pda.toBase58() ? { ok: false, what: 'public address', detail: `${cfg.publicUrl} answers as another listing` }
    : { ok: local ? null : true, what: 'public address', detail: `${cfg.publicUrl} answered in ${Date.now() - t0} ms${via ? `, through ${via}, which carries this node: nothing to open here` : ''}${local ? ', but only machines on your network can reach that address' : ''}` });

  // The slots kept for $OREY holders, as routers read them from /health.
  if (cfg.slots && cfg.holderSlots) out.push(holderSlotsCheckLine(cfg.slots, cfg.holderSlots, health));

  // What routers read of this node's wire key, fetched from the public address as they fetch it. A hosting platform in
  // front of the node can change that answer, and routers then send less sealed than the node offers.
  const wire = (await fetchWithTimeout(`${cfg.publicUrl.replace(/\/$/, '')}/v1/wire`, { timeoutMs: 5_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as Parameters<typeof readWire>[0] | null;
  const read = wire ? readWire(wire, node.node.publicKey) : null;
  out.push(!health ? { ok: null, what: 'wire key', detail: 'not read: the public address did not answer' }
    : !wire ? { ok: false, what: 'wire key', detail: `${cfg.publicUrl} did not answer /v1/wire, so routers send this node plain requests that whatever is in front of it can read` }
    : !read ? { ok: false, what: 'wire key', detail: 'what arrives at /v1/wire is not signed by this node key, so routers do not seal requests to this node' }
    : !read.key.equals(node.wire.publicKey) ? { ok: false, what: 'wire key', detail: 'routers read a wire key at your address that is not the one this node holds (another node answering there?)' }
    : !read.inside ? { ok: false, what: 'wire key', detail: 'routers read the key, but not the signed flag that payment goes inside: something in front of this node drops it, so routers new to this node send the channel in headers' }
    : !read.mlkem || !read.mlkem.equals(node.wire.mlkem!.ek) ? { ok: false, what: 'wire key', detail: 'routers read the first key and not the second, the one that keeps a recorded request shut if X25519 is ever broken: something in front of this node drops or changes it' }
    : { ok: true, what: 'wire key', detail: `routers read it signed, payment inside: what sits in front of this node sees neither prompts nor which channel pays${node.manifest.inside ? '; listed in your price list on chain, so routers keep to it from their first request' : '. Set "paymentInside": true and register again to list it on chain, so routers keep to it from their first request'}` });

  const info = await node.conn.getAccountInfo(node.pda);
  const acct = info ? decodeProvider(info.data) : null;
  if (!acct) {
    // What listing will cost here: the rent for an account that size on this cluster, plus the fee. Read, not assumed.
    const rent = await node.conn.getMinimumBalanceForRentExemption(LISTING_BYTES).catch(() => null);
    out.push({ ok: false, what: 'listing', detail: `not on chain yet: orrery provider register --config … lists it${rent === null ? '' : ` (takes about ${((rent + 10_000) / LAMPORTS_PER_SOL).toFixed(4)} SOL once, the rent for the listing)`}` });
  }
  else {
    // Still sold by the listed prices, while the new ones wait for the wallet: nothing is wrong, and one signature is left.
    const state = listingState(acct, { manifestHash: node.manifestHash, publicUrl: cfg.publicUrl });
    const waits = state === 'prices_changed' && keptList(node.dir)?.hash === Buffer.from(acct.manifestHash).toString('hex') && acct.endpoint === cfg.publicUrl;
    out.push({ ok: waits ? null : state === 'listed', what: 'listing', detail: waits ? 'your new price list waits for the wallet this node is listed under. Started like this, the node sells by the listed one and switches by itself once the wallet signs: orrery provider register signs it where the wallet\u2019s file is' : state === 'closed' ? 'on chain but closed' : state === 'prices_changed' ? 'your price list changed since you listed; run provider register again so routers accept it' : state === 'address_changed' ? `on chain with another address (${acct.endpoint}); run provider register again` : `on chain, price list matches, $${usd(acct.settled)} settled in ${acct.redeems} redeems` });
  }

  // Where each price stands among the other listings of the same model, as a router on this cluster reads them. A node
  // priced above every other listing of its models waits longest for its first answer; info only, never a failure.
  const network = await (async () => {
    const r = new Registry(node.conn, { allowDev: !!privateAddress(node.conn.rpcEndpoint), measurements: [] });
    await r.refresh();
    return r.usable();
  })().catch(() => null);
  const prices = network ? pricesLine(compare(cfg.models.map((m) => ({ id: m.id, price: m.price, kind: m.kind })), network, node.pda.toBase58())) : null;
  if (prices) out.push(prices);

  // The price list as a router reads it, from the public address: a node listed anew and not restarted still serves the
  // old one, and provider.json cannot show that.
  if (acct?.active && health?.provider === node.pda.toBase58()) {
    const served = await fetchWithTimeout(`${cfg.publicUrl.replace(/\/$/, '')}/v1/manifest`, { timeoutMs: 5_000 }).then(async (r) => (r.ok ? Buffer.from(await r.arrayBuffer()) : null)).catch(() => null);
    const line = servedManifestLine(served ? manifestHash(served) : null, acct.manifestHash, cfg.publicUrl);
    if (line) out.push(line);
  }

  // The listings this node names for routers (--knows), each read on chain as a router would read it.
  const named = knownList(node.knows(), node.pda.toBase58());
  if (named.length) {
    const infos = await node.conn.getMultipleAccountsInfo(named.map((a) => new PublicKey(a))).catch(() => null);
    const open = new Set(named.filter((a, i) => {
      const info = infos?.[i];
      if (!info || !info.owner.equals(programId())) return false;
      try {
        return decodeProvider(Buffer.from(info.data)).active;
      } catch {
        return false;
      }
    }));
    const line = infos ? knowsCheckLine(named, open) : { ok: null, what: 'knows', detail: `names ${named.length} at /orrery/known; this RPC did not read them now` };
    if (line) out.push(line);
  }

  // The address this node gives routers on its own network (--lan-announce), read there as they would read it.
  if (cfg.lan) {
    const url = (cfg.lan.url ?? `http://${networkAddress() ?? '127.0.0.1'}:${cfg.listen}`).replace(/\/$/, '');
    const served = await fetchWithTimeout(`${url}/v1/manifest`, { timeoutMs: 5_000 }).then(async (r) => (r.ok ? Buffer.from(await r.arrayBuffer()) : null)).catch(() => null);
    out.push(lanCheckLine({ to: cfg.lan.announce, url, served: served ? manifestHash(served) : null, want: acct?.active ? acct.manifestHash : node.manifestHash }));
  }

  // Payouts go to the wallet's USDC account. A wallet made by `orrery wallet new` has none yet: the first payout opens it.
  const payoutAccount = await node.conn.getAccountInfo(pda.ata(node.authority, node.mint)).catch(() => undefined);
  const accountRent = payoutAccount === null ? await node.conn.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_BYTES).catch(() => null) : null;
  out.push(nodeKeyLine({ lamports: await node.conn.getBalance(node.node.publicKey), accountRent, nodeKey: node.node.publicKey.toBase58() }));

  // A redemption costs its transaction fee whatever it moves; a minimum under a cent means paying more than is collected.
  const min = cfg.redeem?.minUnits;
  if (min !== undefined && min < 10_000) out.push({ ok: null, what: 'redeem', detail: `redeem.minUnits is ${min} ($${(min / 1e6).toFixed(6)}): each redemption costs a transaction fee, usually more than that. 50000 (five cents) is the default` });

  const earned = node.status();
  out.push({ ok: null, what: 'earnings', detail: `$${earned.signed} signed to this node, $${earned.redeemed} redeemed, $${earned.waiting} waiting` });
  // What is waiting exists only in the ledger file in the data folder, so the folder has to outlive a restart.
  const risk = folderRisk(node.dir);
  out.push(risk ? { ok: risk === 'container' ? null : false, what: 'data folder', detail: folderWarning(node.dir, earned.waiting)! }
    : { ok: true, what: 'data folder', detail: `${node.dir} keeps what routers signed to you; $${earned.waiting} waiting there to be redeemed` });
  const kept = nodeKept(node.dir);
  if (kept) out.push(kept);

  if (node.attestation && node.enclave && cfg.tee && cfg.tee.mode !== 'dev') {
    // The same lists a router reads before it seals (the chip maker's revocation list and, on Intel, Intel's TCB list,
    // kept on disk for twelve hours), so a node Intel lists as out of date or whose chip is revoked hears it here.
    const snp = cfg.tee.mode === 'snp';
    const crls = await fetchCrls(snp ? 'amd' : 'intel', home('crl')).catch(() => [] as Buffer[]);
    const v = snp
      ? verifySnp({ report: node.attestation.report, vcek: node.vcekDer()!, measurement: node.attestation.measurement, enclaveKey: node.enclave.publicKey, crls })
      : verifyTdx({ quote: node.attestation.report, measurement: node.attestation.measurement, enclaveKey: node.enclave.publicKey, crls, tcb: await fetchTcbInfo(tdxFmspc(node.attestation.report) ?? '', home('tcb')).catch(() => null) });
    const claimed = !!acct && acct.teeKind === node.attestation.kind && acct.teeReportHash.equals(node.attestation.reportHash) && acct.teeMeasurement.equals(node.attestation.measurement);
    const live = !!acct && BigInt(Math.floor(Date.now() / 1000)) < acct.teeExpiresAt;
    out.push(enclaveLine(v, { claimed, live }));
    out.push(imageSourceLine(node.built?.source ?? null));
  }
  // The enclave behind this node, checked here the way a router checks it before it seals a question to it.
  if (node.behind) {
    const crls = await fetchCrls('amd', home('crl')).catch(() => [] as Buffer[]), name = node.behind.source.name, sells = node.behind.offers.map((o) => o.id);
    out.push(await node.behind.evidence().then((e) => behindLine(name, sells, checkEvidence(e, { crls, allowDev: !!privateAddress(node.conn.rpcEndpoint) })), (e: Error) => ({ ok: false, what: 'enclave behind', detail: e.message })));
  }
  if (cfg.tee?.mode === 'dev') out.push({ ok: null, what: 'enclave', detail: 'a software stand-in for local testing; routers do not treat it as hardware' });
  const claim = claimCheckLine(cfg, acct);
  if (claim) out.push(claim);
  const image = enclaveImageCheckLine(cfg, acct);
  if (image) out.push(image);
  const renew = renewCheckLine(cfg);
  if (renew) out.push(renew);
  const sealedOnly = sealedOnlyCheckLine(cfg);
  if (sealedOnly) out.push(sealedOnly);
  const privateFiles = privateFilesCheckLine(cfg as { tee?: { mode: string } | null; models: { id: string; weights?: unknown }[] });
  if (privateFiles) out.push(privateFiles);
  const promptCache = promptCacheCheckLine(cfg, takesSalt(models));
  if (promptCache) out.push(promptCache);
  const place = upstreamPlaceLine(cfg);
  if (place) out.push(place);
  const copies = keepsNothingLine(cfg);
  if (copies) out.push(copies);
  const keyRest = cfg.tee ? enclaveKeyRestLine(node.dir, readMounts()) : null;
  if (keyRest) out.push(keyRest);
  const payInOnly = paymentInsideOnlyCheck(cfg);
  if (payInOnly) out.push(payInOnly);

  if (cfg.burn) out.push({ ok: null, what: 'burn pledge', detail: `${cfg.burn.share / 100}% of what you redeem; orrery provider burn --config … shows what is due` });
  if (node.notifyTo) out.push(await notifyLine(node.notifyTo, cfg.name));
  // Which release is running, beside the newest on npm: one loopback read of the node's own status, one read of npm
  // (none with ORRERY_NO_UPDATE_CHECK=1).
  const own = await readOwnStatus(cfg.listen, node.consoleKey()).catch(() => null);
  out.push(versionLine({ running: own?.version ?? null, here: NODE_VERSION, latest: await latestOnNpm() }));
  return out;
}

/** The notify webhook, tried with one test notice in the shape a payout's will have, so the operator sees it arrive. */
export async function notifyLine(url: string, name: string, f: typeof fetch = fetch): Promise<CheckLine> {
  const line = `${name}: orrery provider check says hello. Each payout's arrival in your wallet, read back from the chain, will be posted here.`;
  const status = await postNotice(url, { text: line, content: line, payout: null }, f);
  const host = new URL(url).host;
  if (status === null) return { ok: false, what: 'payout notices', detail: `${host} could not be reached; payouts are still in the log and the console` };
  if (status < 200 || status > 299) return { ok: false, what: 'payout notices', detail: `${host} answered ${status} to a test notice; check the webhook address` };
  return { ok: true, what: 'payout notices', detail: `a test notice reached ${host} (HTTP ${status}); each payout's arrival will be posted there` };
}

type TestFetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
const MODELS_TESTED = 3;
const took = (ms: number) => (ms < 1_000 ? `${Math.round(ms)} ms` : `${(ms / 1_000).toFixed(1)} s`);

/** Has the program on this computer draw one picture with each model that is listed for it. */
export async function picturesTest(painter: Pick<Painter, 'name' | 'at' | 'files' | 'draw'>, models: PictureOffer[], mostMs = 120_000): Promise<CheckLine> {
  const files = await painter.files(), what = 'pictures', line = (ok: boolean, detail: string): CheckLine => ({ ok, what, detail });
  if (!files) return line(false, `${painter.name} does not answer at ${painter.at.url}. Start it${painter.at.app === 'webui' ? ' with --api' : ''}, and its pictures are for sale again`);
  const missing = models.filter((m) => !m.workflow && !files.includes(m.upstreamModel ?? m.id)).map((m) => m.upstreamModel ?? m.id);
  if (missing.length) return line(false, `${painter.name} answers and has no ${missing.join(', ')}. It has ${files.slice(0, 4).join(', ') || 'no model yet'}${files.length > 4 ? ` and ${files.length - 4} more` : ''}`);
  const drawn: string[] = [], failed: string[] = [];
  for (const m of models.slice(0, MODELS_TESTED)) {
    const t0 = performance.now();
    await painter.draw(m, { prompt: 'a small blue circle on white paper', n: 1 }, AbortSignal.timeout(mostMs))
      .then(() => drawn.push(`${m.id} in ${took(performance.now() - t0)}`), (e: Error) => failed.push(e.name === 'TimeoutError' ? `${m.id} was not drawn in ${mostMs / 1_000} seconds; a model that loads for the first time can take longer, so run the check again` : e.message));
  }
  return failed.length ? line(false, failed.join('; ')) : line(true, `${painter.name} drew one with ${drawn.join(', ')}`);
}

/** Asks each listed model one small thing (the first three given), the way the node itself would: a model that is listed
 * but not loaded, not pulled or out of memory fails here, in front of the operator, and not later in front of a
 * router. Each is asked the way its listing says it works: a reranker ("kind": "rerank") for a ranking at /rerank, a
 * speech model ("kind": "speech") to say a word at /audio/speech, an embedding model ("kind": "embeddings", or priced
 * on input only) for an embedding, and anything else for a chat answer. */
export async function modelTest(
  base: string,
  headers: Record<string, string>,
  models: { id: string; upstreamModel?: string; kind?: string; price: { input: number; output: number } }[],
  fetchFn: TestFetch = (url, init) => fetchWithTimeout(url, { ...init, timeoutMs: 60_000 }),
): Promise<CheckLine> {
  const good: string[] = [], bad: string[] = [];
  for (const m of models.slice(0, MODELS_TESTED)) {
    const name = m.upstreamModel ?? m.id, t0 = performance.now();
    const kind = m.kind ?? (m.price.output === 0 ? 'embeddings' : 'chat');
    const said = await fetchFn(`${base}/${kindPath(kindOf({ kind }))}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(kind === 'rerank' ? { model: name, query: 'ok', documents: ['ok'] } : kind === 'speech' ? { model: name, input: 'ok' } : kind === 'image' ? { model: name, prompt: 'ok', n: 1, size: '256x256', response_format: 'b64_json' } : kind === 'embeddings' ? { model: name, input: 'ok' } : { model: name, messages: [{ role: 'user', content: 'Reply with the word ok.' }], max_tokens: 8, stream: false }),
    })
      .then(async (r) => {
        const text = await r.text();
        if (r.ok) return null;
        const why = (() => { try { const j = JSON.parse(text) as { error?: { message?: string } | string }; return typeof j.error === 'string' ? j.error : j.error?.message; } catch { return undefined; } })();
        return `${r.status}${why ? `: ${why.slice(0, 120)}` : ''}`;
      })
      // A model server loads a model on its first request, and a large one can take longer than this waits.
      .catch((e) => (/^timeout after/.test((e as Error).message) ? 'no answer in 60 s; a model loading for the first time can take longer, so run the check again' : (e as Error).message.slice(0, 120)));
    if (said === null) good.push(`${name} ${good.length ? '' : 'answered a test request '}in ${took(performance.now() - t0)}`);
    else bad.push(`${name} did not answer a test request (${said})`);
  }
  if (bad.length && good.length) good[0] = good[0].replace('answered a test request in', 'answered in');
  const left = models.length > MODELS_TESTED ? ` (${MODELS_TESTED} of ${models.length} models)` : '';
  return { ok: bad.length === 0, what: 'model test', detail: `${[...bad, ...good].join('; ')}${left}` };
}

/** The size of a node's listing on chain; what it costs to list is the rent for an account this big, paid once. */
export const LISTING_BYTES = 419;

/** `--fund-key`: what the listing wallet sends the node's key in the register transaction, in lamports. With no amount
 * it is 0.01 SOL. More than half a SOL is refused: this is fee money, and a figure that large is a slipped digit. */
export function fundKeyLamports(text: string | undefined): number {
  if (text === undefined) return 10_000_000;
  const sol = Number(text);
  if (!Number.isFinite(sol) || sol <= 0) throw new Error('--fund-key takes an amount of SOL, such as --fund-key 0.01');
  if (sol > 0.5) throw new Error(`--fund-key ${text} is more than a node key needs: it only pays redeem fees (${FEE_EXAMPLE}). The most this sends is 0.5 SOL`);
  return Math.round(sol * 1e9);
}

/** How many payouts that much SOL pays for: one payout is one transaction at the base fee. */
export const payoutsFor = (lamports: number) => Math.floor(lamports / 5_000);

export { privateAddress } from '../address.ts';

/** Why `provider register` should not send its transaction, in words, or null when it can: the address is still the
 * placeholder (the listing would point routers nowhere), it is one only the operator's own network can reach while
 * the cluster is a public one (`localCluster` is a validator on this machine or network; `privateOk` is
 * --private-address), or the wallet cannot pay for it. */
export function registerProblem(o: { publicUrl: string; exists: boolean; lamports: number; rent: number; wallet: string; fund?: number; keep?: number; localCluster?: boolean; privateOk?: boolean }): string | null {
  if (PLACEHOLDER_URL.test(o.publicUrl)) return 'set "publicUrl" first: it is still the placeholder from provider init, and the listing would send routers to an address that is not yours';
  if (!o.localCluster && !o.privateOk && privateAddress(o.publicUrl)) return `"publicUrl" is ${o.publicUrl}, an address only machines on your own network can reach, so routers on the internet could not reach the node you would list. Set it to a public domain or IP with the node’s port open, or pass --private-address to list it for routers on your network only`;
  const fee = 10_000, sol = (n: number) => (n / 1e9).toFixed(4);
  // Solana refuses a transaction that would leave the wallet with less than an empty account must hold.
  const keep = o.exists ? 0 : o.keep ?? 0;
  const need = o.rent + fee + (o.fund ?? 0) + keep;
  if (o.lamports >= need) return null;
  // Rounded up: whoever sends exactly this has enough.
  const all = (Math.ceil(need / 100_000) / 10_000).toFixed(4);
  const key = o.fund ? ` --fund-key sends the node’s key another ${sol(o.fund)} SOL: ${all} SOL in all.` : '';
  return o.exists
    ? `your wallet ${o.wallet} has ${sol(o.lamports)} SOL. Updating a listing is one transaction and needs its fee.${key} Send it a little SOL and run this again`
    : `your wallet ${o.wallet} has ${sol(o.lamports)} SOL. Listing a node takes about ${sol(o.rent + fee)} SOL, once: the rent for its listing on Solana, plus the fee.${keep ? ` Solana also keeps ${sol(keep)} SOL in the wallet itself${o.fund ? '' : `: ${all} SOL in all`}.` : ''}${key} Send it a little SOL and run this again`;
}

/** The one next thing to do, in the order a new node goes through them: model server, address, listing, fee money,
 * then the node itself. Nothing failing means routers can find it, reach it and pay it. */
export function nextStep(lines: CheckLine[], at: { config: string; publicUrl: string; nodeKey: string; running?: boolean; walletInConfig?: boolean; walletAway?: string; localCluster?: boolean; firstPayout?: boolean; everySecs?: number }): string {
  const bad = (what: string) => lines.find((l) => l.what === what && l.ok === false);
  // A config that names a wallet file which is there needs no --wallet: register reads it from the config.
  const register = `orrery provider register --config ${at.config}${at.walletInConfig || at.walletAway ? '' : ' --wallet <keypair.json>'}`;
  // This computer knows the wallet only by its address (a container, a cold wallet): registering is for the one that
  // has the wallet. `walletAway` is the wallet file the config names, or '' when it names none.
  const where = at.walletAway === undefined ? '' : `, on the computer that has your wallet${at.walletAway ? ` (${at.walletAway})` : ''}`;
  const server = bad('model server'), listing = bad('listing'), address = bad('public address'), lowKey = bad('node key');
  if (server) return `next: start your model server: ${server.detail}`;
  const test = bad('model test');
  if (test) return `next: get the model answering: ${test.detail}`;
  if (address && PLACEHOLDER_URL.test(at.publicUrl)) return `next: set "publicUrl" in ${at.config} to the address routers will reach (a domain or IP with this node's port open)`;
  // Not listed yet, under an address only its own network reaches, on a cluster routers reach over the internet:
  // register would refuse it, so the address comes first (--private-address lists it for that network alone).
  if (listing && /not on chain yet/.test(listing.detail) && !at.localCluster && privateAddress(at.publicUrl))
    return `next: set "publicUrl" in ${at.config} to a public domain or IP with this node’s port open: ${at.publicUrl} reaches only machines on your own network, so routers on the internet could not reach it (to list it for your own network anyway: ${register} --private-address)`;
  const cost = listing ? /takes about ([\d.]+ SOL) once/.exec(listing.detail)?.[1] : undefined;
  // A new node's key has no fee money either: the same transaction can send it, so there is one address to fund.
  if (listing) return /not on chain yet/.test(listing.detail) ? `next: list the node on chain${where}: ${register}${lowKey ? ' --fund-key' : ''} (${cost ? `one transaction from your wallet, about ${cost} once for the listing’s rent` : 'a one-time transaction from your wallet'}${lowKey ? '; --fund-key also sends the node’s key 0.01 SOL for redeem fees' : ''})` : `next: run ${register} again: ${listing.detail.split(';')[0]}`;
  // The node key line already worked out what 0.01 SOL pays for on this wallet; the next step says the same.
  if (lowKey) return `next: send a little SOL to ${at.nodeKey} for redeem fees (${/\((0\.01 SOL pays for [^)]*)\)/.exec(lowKey.detail)?.[1] ?? FEE_EXAMPLE}), or from the listing wallet: ${register} --fund-key`;
  // Run as the node starts, this can come before the host routes traffic to the new process (Render takes about 40 s):
  // the node says in the same log when the first check from outside arrives.
  if (address && at.running) return `next: make sure ${at.publicUrl} reaches this node from outside: it did not answer from here (orrery provider check --config ${at.config} looks again). A host that is still switching to this process can take a minute; this log says when the first check from outside arrives`;
  if (address) return `next: start the node (orrery provider start --config ${at.config}, or provider compose for Docker) and make sure ${at.publicUrl} reaches it from outside`;
  const other = lines.find((l) => l.ok === false);
  if (other) return `next: ${other.what}: ${other.detail}`;
  // A node never paid out on chain sends its first payout by itself, seconds after the first signed payment
  // (provider/node.ts payFirstSoon), unless its rounds are set far apart.
  const every = at.everySecs ?? 60;
  const when = !at.firstPayout ? '' : firstPayoutSoon(every) ? '. Its first payout goes to your wallet seconds after its first paid answer' : `. Its first payout goes out at the next round after its first answer (every ${Math.round(every / 60)} min)`;
  return `ready to earn: routers can find this node, reach it and pay it${when}`;
}

/** A line under the next step for a node that is not listed yet, or whose address did not answer from here: this computer
 * cannot tell whether it opens from outside (many modems do not let a machine reach itself by its public address), and
 * the website's page can. It is named in words and nothing here calls it. Null when there is nothing out there to ask
 * about: no address yet, or one of the operator's own network. */
export function outsideTip(lines: CheckLine[], at: { publicUrl: string; running?: boolean; localCluster?: boolean }): string | null {
  const bad = (what: string) => lines.find((l) => l.what === what && l.ok === false);
  const unlisted = /not on chain yet/.test(bad('listing')?.detail ?? '');
  if (at.localCluster || PLACEHOLDER_URL.test(at.publicUrl) || privateAddress(at.publicUrl) || !(unlisted || bad('public address'))) return null;
  return `tip: ${at.running ? '' : 'once the node is running, '}\u201cRun a node\u201d on Orrery\u2019s website opens ${at.publicUrl} from outside and says whether routers can reach it, or what is in the way${unlisted ? '. Worth doing before you list it' : ''}`;
}

export const renderCheck = (name: string, lines: CheckLine[]) => [`"${name}"`, ...lines.map((l) => `${l.ok === null ? '·' : l.ok ? '✓' : '✗'} ${l.what.padEnd(15)}${l.detail}`)].join('\n');

/** provider check's line on the slots kept for $OREY holders: what provider.json keeps against what /health says, which is
 * where routers read it. */
export function holderSlotsCheckLine(slots: number, kept: number, health: { slots?: number; holderSlots?: number } | null): { ok: boolean | null; what: string; detail: string } {
  if (!health) return { ok: null, what: 'holder slots', detail: 'not read: the public address did not answer' };
  if (health.slots === slots && health.holderSlots === kept) return { ok: true, what: 'holder slots', detail: `${kept} of ${slots} kept for $OREY holders, as /health says: routers name this node for it, and holders take ${kept === 1 ? 'it' : 'them'} when the rest are busy` };
  return { ok: false, what: 'holder slots', detail: `provider.json keeps ${kept} of ${slots} for $OREY holders, but /health says ${health.holderSlots ? `${health.holderSlots} of ${health.slots}` : 'none'}: restart the node with this provider.json` };
}
