// `orrery doctor`: reads everything a router needs and says what is ready. It only reads: the RPC, the program's config,
// every listing and the manifest it points to, your wallet's balances and the local router, if one is running.
import { join } from 'node:path';
import { lanListenHereLine } from './lan.ts';
import { existsSync, readFileSync } from 'node:fs';
import { rpcConnection } from './chain/connect.ts';
import { Connection, PublicKey } from '@solana/web3.js';
import { ACCOUNT, decodeChannel, decodeConfig, pda, programId, TEE_KINDS } from './chain/program.ts';
import { usd } from './pricing.ts';
import { couldTodayText, holderHoursSummary, holderLongerSummary, holderModelsSummary, holderRoomSummary, holderSlotsSummary, holdersFirstSummary, holderWalletCapSummary } from './holder.ts';
import { readPins, Registry, rpcLeftOutLine, type ProviderEntry } from './router/registry.ts';
import { fetchWithTimeout } from './sse.ts';
import { PACKAGE_VERSION } from './version.ts';
import { type PeerSum, relayOrder, readIntroductions, readPeerNotes, readRelayFull, readRelayHolders, readRelayHoldersOnly, readRelayOpen, readRelayPort, peerText } from './router/notes.ts';
import { answeredText, watchedText, type Watched } from './router/watched.ts';
import { billsText, speedText, skipNote, unansweredNote, readTrips, readUnanswered } from './spend.ts';
import { startRouter } from './connect.ts';
import { fetchNode, nodeProxy, type Proxy } from './proxy.ts';
import { askSeen, ownAddresses, seenSays, type Seen } from './seen.ts';
import { privacySentence, type Pace, type NodePrivacy } from './privacy.ts';
import { bytesText } from './router/relay.ts';
import { agentAnswersLine, agentBlockedText, agentRouteText, agentWeightsText } from './router/agents.ts';

export type Check = { ok: boolean | null; what: string; detail: string };

/** Under where the wallet stands on holder prices: what the $OREY holder price would have taken off today's answers
 * paid in full at nodes that list one (`couldToday` in the router's status), in the words the status tool of orrery mcp
 * uses. Nothing when holding took something off today's answers, or with nothing to say. */
export function couldTodayDoctorLine(s: { heldToday?: { answers: number } | null; couldToday?: { answers: number; usd: string } | null } | null | undefined): Check | null {
  const t = couldTodayText(s?.heldToday ?? undefined, s?.couldToday ?? undefined);
  return t ? { ok: null, what: '  holder price today', detail: t.slice('holder price today: '.length) } : null;
}

/** The router runs with --holder-only: every request asks only the nodes that give this wallet its $OREY holder price.
 * Fine when it gets one somewhere (naming the models); a failed check when it gets one nowhere yet, since then the
 * router refuses every request. Nothing when the router asks every node. */
export function holderOnlyDoctorLine(s: { holderOnly?: boolean; holderPriceModels?: string[] } | null | undefined): Check | null {
  if (!s?.holderOnly) return null;
  const m = s.holderPriceModels ?? [];
  if (!m.length) return { ok: false, what: '  holder only', detail: 'no node gives this wallet its $OREY holder price yet, so this router refuses every request: start it without --holder-only, or send x-orrery-holder-only: 0 with a request' };
  return { ok: true, what: '  holder only', detail: `every request asks only the nodes that give this wallet its $OREY holder price; it gets one on ${modelList(m)}` };
}

/** "a", "a and b", "a, b, c, d, e and 2 more": the models a doctor line names. */
function modelList(m: string[]): string {
  const named = m.slice(0, 5);
  const more = m.length - named.length;
  return more > 0 ? `${named.join(', ')} and ${more} more` : named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
}

/** orrery doctor on a router started with --keep-place (or an app's startRouter({ keepPlace: true })): every request
 * asks a busy node to hold the wallet's slot for its next step. Nodes keep places for wallets at their holder price, so
 * fine when the wallet gets one somewhere (naming the models), a failed check when it gets one nowhere yet. */
export function keepPlaceDoctorLine(s: { keepPlace?: boolean; holderPriceModels?: string[] } | null | undefined): Check | null {
  if (!s?.keepPlace) return null;
  const m = s.holderPriceModels ?? [];
  if (!m.length) return { ok: false, what: '  keep your place', detail: 'every request asks for its place, but nodes keep places for wallets at their $OREY holder price and no node gives this wallet one yet' };
  return { ok: true, what: '  keep your place', detail: `every request asks a busy node to hold this wallet's slot for its next step; nodes keep places for wallets at their $OREY holder price, which this wallet gets on ${modelList(m)}` };
}

/** How a request and its payment travel to a node, from what the node signed with its node key: sealed to the node's own
 * key with the payment inside, sealed with the payment in headers its host can read, or plain JSON inside TLS. */
export function sealCheck(e: ProviderEntry, pinned: boolean): Check {
  const what = '    sealing';
  if (!e.wire) return pinned
    ? { ok: false, what, detail: 'showed this router a signed wire key before and shows none now; nothing goes to it in the clear until it does' }
    : { ok: null, what, detail: 'no wire key: requests reach it as plain JSON inside TLS, which its host can read' };
  if (!e.wireInside) return { ok: null, what, detail: 'requests sealed to its own key; it does not sign that it reads payment inside, so which channel pays goes in headers its host can read' };
  const listed = e.manifest?.inside === true ? '; listed in its price list on chain, so kept to from a router’s first request' : '';
  const second = e.wireMlkem ? '; with ML-KEM-768 beside X25519, so what is recorded today stays shut if X25519 is ever broken' : '';
  return { ok: true, what, detail: `requests and payment sealed to its own key, both signed by its node key${second}${listed}${pinned && !listed ? '; this router keeps to that if either goes missing' : ''}` };
}

/** One line on how private this router's requests are right now, from what the lines above found: how many nodes take
 * the request and the payment sealed, how many run in an enclave this computer verified (where :private can go), whether
 * a proxy keeps this computer's address from the nodes and the RPC, and that client IDs never leave. */
export function privacyLine(nodes: NodePrivacy[], proxied: boolean, pace?: Pace): Check {
  return { ok: null, what: 'privacy', detail: privacySentence(nodes, proxied, pace) };
}

const ms = (t0: number) => `${Date.now() - t0} ms`;
const n = (k: number | bigint, one: string, many = `${one}s`) => `${k} ${Number(k) === 1 ? one : many}`;

/** The lines to print. ok null means information only, nothing to fix. */
type Spent = { total?: { answers: number; usd: string }; afterANodeDidNotAnswer?: { answers: number; nodes: number }; finishedByAnotherNode?: number; unanswered?: { requests: number; nodes: number }; speed?: { provider: string; name: string; answers: number; medianTtftMs: number }[]; bills?: { provider: string; name: string; checked: number; over: number }[] };

/** The router line when none answers: how to start one the way it starts now. A wallet this command could read (from
 * --wallet, ORRERY_WALLET or the home folder) is the one the router uses without --wallet. */
export const routerMissing = (router: string, hasWallet: boolean) => `not running at ${router}; start it with ${startRouter(hasWallet, 'orrery')}`;

/** How fast each node started answering this router in the last 24 hours, by the router's own log: one line a node. */
export function speedLines(sp: Spent | null): string[] {
  return (sp?.speed ?? []).map((s) => `${s.name} ${speedText(s)}`);
}

/** What this router found when it checked each node's bills against the prices the node listed on chain, last 24 hours. */
export function billsLines(sp: Spent | null): string[] {
  return (sp?.bills ?? []).filter((b) => b.checked > 0).map((b) => `${b.name} ${billsText(b)}`);
}

/** What a running router's /orrery/spend says about its last 24 hours, as one line: what it paid, and the answers
 * where a node did not answer or did not finish (signed nothing). Null when the router did not say. */
export function paidLine(sp: Spent | null): string | null {
  if (!sp?.total) return null;
  // Requests no node answered: no voucher was signed for them.
  const none = sp.unanswered ? unansweredNote(sp.unanswered) : '';
  if (!sp.total.answers) return `nothing in the last 24 h${none ? ` · ${none}` : ''}`;
  const note = skipNote({ answers: sp.afterANodeDidNotAnswer?.answers ?? 0, nodes: sp.afterANodeDidNotAnswer?.nodes ?? 0, resumed: sp.finishedByAnotherNode ?? 0 });
  return `$${sp.total.usd} for ${sp.total.answers} answer${sp.total.answers === 1 ? '' : 's'} in the last 24 h${note ? ` · ${note}` : ''}${none ? ` · ${none}` : ''}`;
}

/** What the router keeps in its folder on this computer, counted from the files: the answers it paid for, the
 * requests no node answered, the nodes it has its own record of, its channels. None of it holds a prompt or an
 * answer: models, token counts, prices and timings. Null when there is no such folder. */
export function keptLine(dir: string): Check | null {
  if (!existsSync(dir)) return null;
  const n = (x: number, one: string, many: string) => `${x.toLocaleString('en-US')} ${x === 1 ? one : many}`;
  const read = (file: string) => { try { return JSON.parse(readFileSync(join(dir, file), 'utf8')) as unknown; } catch { return null; } };
  const keys = (j: unknown) => (j && typeof j === 'object' && !Array.isArray(j) ? Object.keys(j).length : 0);
  // channels.json holds { channels: [...], spend }: the channels are the list.
  const ch = read('channels.json') as { channels?: unknown[] } | null;
  const parts = [n(readTrips(join(dir, 'trips.jsonl')).length, 'answer', 'answers'), n(readUnanswered(join(dir, 'unanswered.jsonl')).length, 'unanswered request', 'unanswered requests'), `a record of ${n(keys(read('observed.json')), 'node', 'nodes')}`, n(Array.isArray(ch?.channels) ? ch.channels.length : 0, 'channel', 'channels')];
  return { ok: null, what: 'kept here', detail: `${dir}: ${parts.join(', ')} · models, token counts, prices and timings, never a prompt or an answer` };
}

export async function doctor(o: { rpc: string; mint: PublicKey; wallet?: PublicKey; walletFile?: boolean; session?: PublicKey; router: string; deposit: bigint; allowDev?: boolean; version?: string; pins?: string; routerHome?: string; installed?: string | null }): Promise<Check[]> {
  const out: Check[] = [];
  if (o.version) {
    out.push(versionCheck(o.version, await latestOnNpm()));
  }
  const conn = rpcConnection(o.rpc);
  let t0 = Date.now();
  try {
    const slot = await conn.getSlot();
    out.push({ ok: true, what: 'rpc', detail: `${new URL(o.rpc).host} answered in ${ms(t0)} at slot ${slot.toLocaleString('en-US')}` });
  } catch (e) {
    out.push({ ok: false, what: 'rpc', detail: `${new URL(o.rpc).host} did not answer: ${(e as Error).message}` });
    return out;
  }

  const cfgInfo = await conn.getAccountInfo(pda.config());
  if (!cfgInfo) out.push({ ok: false, what: 'program', detail: 'no config account at this program id on this cluster' });
  else {
    const c = decodeConfig(cfgInfo.data);
    out.push({ ok: c.settleMint.equals(o.mint), what: 'program', detail: `${n(c.providers, 'provider')}, ${n(c.channels, 'channel')}, $${usd(c.settled)} settled · close grace ${Number(c.closeGraceSecs) / 60} min · settles in ${c.settleMint.equals(o.mint) ? 'USDC' : c.settleMint.toBase58()}` });
  }

  // The router's pins as it keeps them, read and not written: doctor's own reading of a node changes nothing there.
  const pins = readPins(o.pins);
  // The router's own record of the nodes it watched is read (never written): an RPC that will not list the program does
  // not leave doctor blind to the nodes this router knew.
  const registry = new Registry(conn, { allowDev: o.allowDev ?? false, measurements: [] }, undefined, o.routerHome ? join(o.routerHome, 'watched.json') : undefined);
  t0 = Date.now();
  const unlisted = await registry.refresh().then(() => null, (e) => (e as Error).message);
  const entries = [...registry.entries.values()];
  const up: { name: string; endpoint: string }[] = [];
  const privacy: { wire: boolean; inside: boolean; enclave: boolean }[] = [];
  out.push(unlisted ? { ok: false, what: 'listings', detail: unlisted } : { ok: entries.some((e) => e.account.active && e.manifest && !e.problem), what: 'listings', detail: listingsDetail(entries.length, registry.discovery, registry.fromRecord.size, ms(t0)) });
  for (const e of entries) {
    const name = e.manifest?.name ?? e.address.slice(0, 8);
    if (!e.account.active) {
      out.push({ ok: null, what: `  ${name}`, detail: 'listing closed' });
      continue;
    }
    if (e.problem || !e.manifest) {
      out.push({ ok: false, what: `  ${name}`, detail: e.problem ?? 'no manifest' });
      continue;
    }
    t0 = Date.now();
    const h = await fetchNode(`${e.account.endpoint.replace(/\/$/, '')}/health`, { timeoutMs: 5_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { upstream?: 'up' | 'down' } | null;
    const took = ms(t0);
    if (h) up.push({ name, endpoint: e.account.endpoint.replace(/\/$/, '') });
    const detail = !h ? 'did not answer /health' : h.upstream === 'down' ? `answered /health in ${took}, but its model server is down` : `answered /health in ${took}${h.upstream === 'up' ? ', model server up' : ''}`;
    // Its track record, as its own listing counts it: every payout to its wallet is a transaction on chain.
    const payouts = Number(e.account.redeems);
    out.push({ ok: !!h && h.upstream !== 'down', what: `  ${name}`, detail: `${n(e.manifest.models.length, 'model')}, price list matches its hash on chain, paid out ${payouts} time${payouts === 1 ? '' : 's'} on chain, ${detail}` });
    // A node that claims an enclave: say whether this computer could verify it, and if not, which check stopped it.
    out.push(sealCheck(e, pins.has(e.account.nodeKey.toBase58())));
    privacy.push({ wire: !!e.wire, inside: !!e.wire && !!e.wireInside, enclave: !!e.tee?.verified });
    if (e.tee) out.push({ ok: e.tee.verified ? true : e.tee.dev ? null : false, what: '    enclave', detail: `${TEE_KINDS[e.account.teeKind] ?? 'enclave'} · ${e.tee.verified ? `${e.tee.reason}; :private can use this node` : `not verified: ${e.tee.reason}`}` });
  }
  // What a node sees of this computer: the first node that says is asked, through the proxy when one is set.
  if (up.length) {
    const said = await askSeen(up);
    out.push(seenCheck(said?.name ?? null, said?.seen ?? null, nodeProxy(), ownAddresses()));
  }
  if (privacy.length) out.push(privacyLine(privacy, !!nodeProxy()));

  if (o.wallet) {
    const sol = await conn.getBalance(o.wallet);
    const usdc = await conn.getTokenAccountBalance(pda.ata(o.wallet, o.mint)).then((b) => BigInt(b.value.amount)).catch(() => 0n);
    out.push({ ok: sol >= 5_000_000, what: 'wallet SOL', detail: `${(sol / 1e9).toFixed(4)} SOL${sol >= 5_000_000 ? '' : ' · opening a channel needs about 0.005 for rent and fees'}` });
    out.push({ ok: usdc >= o.deposit, what: 'wallet USDC', detail: `$${usd(usdc, 2)}${usdc >= o.deposit ? '' : ` · one channel locks $${usd(o.deposit, 2)}`}` });
    // The wallet's channels on chain, and how many this computer's router can pick back up (same session key).
    const found = await conn
      .getProgramAccounts(programId(), {
        filters: [
          { memcmp: { offset: 0, bytes: Buffer.from(ACCOUNT.Channel).toString('base64'), encoding: 'base64' } },
          { memcmp: { offset: 8, bytes: o.wallet.toBase58() } },
        ],
      })
      .then((a) => a.map((x) => decodeChannel(x.account.data)))
      .catch(() => null);
    if (found === null) out.push({ ok: null, what: 'channels', detail: 'this RPC would not list program accounts; orrery channels --wallet tries again' });
    else if (!found.length) out.push({ ok: true, what: 'channels', detail: 'none on chain yet · the first request to a provider opens one' });
    else {
      const open = found.filter((c) => c.closingAt === 0n);
      const locked = open.reduce((s, c) => s + (c.deposit - c.redeemed), 0n);
      const mine = o.session ? open.filter((c) => c.sessionKey.equals(o.session!)).length : 0;
      const closing = found.length - open.length;
      out.push({ ok: true, what: 'channels', detail: `${n(open.length, 'open channel')}, $${usd(locked)} still on deposit${o.session ? ` · ${mine} under this computer's session key, picked back up on first use` : ''}${closing ? ` · ${closing} closing` : ''}` });
    }
  } else out.push({ ok: null, what: 'wallet', detail: 'pass --wallet <keypair.json> or --address <pubkey> to check its SOL and USDC' });

  t0 = Date.now();
  const status = await fetchWithTimeout(`${o.router.replace(/\/$/, '')}/orrery/status`, { timeoutMs: 2_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { version?: string | null; privacy?: { pace?: Pace } | null; peers?: { url: string; pinned: boolean; by: string | null; signed: boolean; nodes: number; refused: string | null; at?: number; missed?: number; via?: string | null; retryAt?: number | null; relayPort?: number | null; relayOpen?: number | null; relayFull?: boolean | null; relayHolders?: boolean | null; unlisted?: number }[]; relay?: { port: number | null; relayed: number; refused: number; open?: number; perClient?: number; peersOnly?: boolean; bytes?: number; today?: number; maxBytes?: number | null; forHolders?: number } | null; discovery?: string | null; rpcLeftOut?: number; route?: string; channels?: unknown[]; agents?: { name: string; cap: string | null; spent: string; answers?: number; left: string | null; models?: string[]; route?: string; weights?: string; blocked?: { model: string; why: string }[] }[]; providers?: { name: string | null; address: string; found?: string; watched?: Watched | null; observed?: { ok: number; fail: number; broke?: number } | null; peers?: PeerSum | null }[]; heldToday?: { answers: number } | null; couldToday?: { answers: number; usd: string } | null; holder?: { line?: string | null; lane?: boolean; share?: string; clock?: { line?: string | null } | null } | null } | null;
  out.push(status ? { ok: true, what: 'router', detail: `running at ${o.router}${status.version ? `, orrery-node ${status.version}` : ''}, route ${status.route}, ${n(status.channels?.length ?? 0, 'channel')}` } : { ok: null, what: 'router', detail: routerMissing(o.router, !!o.walletFile) });
  // With a router running, the privacy line also says how its sealed answers come back, as the router's own line does.
  if (status?.privacy?.pace && privacy.length) {
    const at = out.findIndex((l) => l.what === 'privacy');
    if (at >= 0) out[at] = privacyLine(privacy, !!nodeProxy(), status.privacy.pace);
  }
  // A router started before an update keeps the old code until it is started again: npm install changes the files only.
  const behind = routerBehind(status?.version, o.installed === undefined ? PACKAGE_VERSION : o.installed);
  if (behind) out.push({ ok: null, what: '  release', detail: behind });
  const holderOnly = holderOnlyDoctorLine(status as { holderOnly?: boolean; holderPriceModels?: string[] } | null);
  if (holderOnly) out.push(holderOnly);
  const keepPlace = keepPlaceDoctorLine(status as { keepPlace?: boolean; holderPriceModels?: string[] } | null);
  if (keepPlace) out.push(keepPlace);
  const routerProxy = (status as { proxy?: string | null } | null)?.proxy;
  if (routerProxy) out.push({ ok: null, what: '  proxy', detail: routerProxyLine(routerProxy) });
  // The peer routers it reads, the relay it runs and how it found the listings: the console's Peers section, in lines.
  // The peers in one line first, then a line for each in the order orrery peers lists them.
  if (status?.peers?.length) {
    const c = peersSummary(status.peers);
    out.push({ ok: null, what: '  peer routers', detail: `${c.peers} peer router${c.peers === 1 ? '' : 's'}: ${c.signed} signed, ${c.met} met through a peer, ${c.refused} refused, ${c.relaying} relaying${fullRelaysText(status.peers)}` });
  }
  for (const p of byTrust(status?.peers ?? [])) out.push({ ok: p.refused || p.at === 0 ? false : null, what: '  peer', detail: peerLine(p) });
  if (status?.relay) out.push({ ok: null, what: '  relay', detail: relayLine(status.relay) });
  const relayRouters = (status?.relay as { routersToday?: number } | null | undefined)?.routersToday ?? 0;
  if (relayRouters) out.push({ ok: null, what: '  relay today', detail: routersTodayLine(relayRouters) });
  const via = status as { peerRelay?: string | null; peerRelays?: string[]; proxyViaPeers?: boolean; spreadRelays?: boolean; peerRelaysAside?: boolean; lanRelaysPassed?: number; proxy?: string | null } | null;
  if (via?.peerRelaysAside) out.push({ ok: null, what: '  nodes via', detail: `--proxy-via-peers stands aside while ${via.proxy ?? 'a proxy'} is set: requests to nodes leave through it, never straight to a peer's relay, which would see this computer` });
  else if ((via?.peerRelays?.length ?? 0) > 1) out.push({ ok: null, what: '  nodes via', detail: spreadLine(via!.peerRelays!) });
  else if (via?.peerRelay) out.push({ ok: null, what: '  nodes via', detail: `${via.peerRelay}, a peer's relay (--proxy-via-peers): the nodes see that router, not this computer${via.spreadRelays ? SPREAD_WAITS : ''}` });
  else if (via?.proxyViaPeers) out.push({ ok: null, what: '  nodes via', detail: noPeerRelayLine((status?.peers ?? []).filter((p) => ((p as { relayDownFor?: number | null }).relayDownFor ?? 0) > 0).length) });
  if (via?.proxyViaPeers && !via.peerRelaysAside && (via.lanRelaysPassed ?? 0) > 0) out.push({ ok: null, what: '  nodes via', detail: lanRelaysPassedLine(via.lanRelaysPassed!) });
  const lan = (status as { lan?: { listening: string | null; heard: number } | null } | null)?.lan;
  if (lan) out.push({ ok: null, what: '  this network', detail: lanDoctorLine(lan, lanNear((status?.providers ?? []) as FoundRow[]), lanQuiet((status?.providers ?? []) as FoundRow[])) });
  const hereOnly = lan ? lanListenHereLine(lan.listening) : null;
  if (hereOnly) out.push({ ok: null, what: '  this network', detail: hereOnly });
  const lanMore = status as { lan?: { routers?: { key: string; url: string }[]; peers?: boolean } | null; lanAnnouncing?: { to: string; url: string; sent: number; holdersOnly?: { shared: number; refused: number } } | null } | null;
  const answeredLine = lanAnsweredLine((lanMore?.lan as { answered?: number } | null | undefined)?.answered, (lanMore?.lan as { held?: number } | null | undefined)?.held, (lanMore?.lan as { saved?: string } | null | undefined)?.saved);
  const refusedLine = lanRefusedLine((lanMore?.lan as { refused?: number } | null | undefined)?.refused);
  if (refusedLine) out.push({ ok: null, what: '  this network', detail: refusedLine });
  if (answeredLine) out.push({ ok: null, what: '  this network', detail: answeredLine });
  const knownAs = lanMore?.lan ? lanKnownAsLine((lanMore.lan as { key?: string }).key) : null;
  if (knownAs) out.push({ ok: null, what: '  this network', detail: knownAs });
  const hintHere = lanMore?.lan ? lanHintLine(lanNear((status?.providers ?? []) as FoundRow[]).length, !!(lanMore.lan as { first?: boolean }).first, !!(lanMore.lan as { only?: boolean }).only) : null;
  if (hintHere) out.push({ ok: null, what: '  this network', detail: hintHere });
  const holderHereLine = lanMore?.lan ? lanHolderLine((lanMore.lan as { holderHere?: { name: string; off: number }[] }).holderHere) : null;
  if (holderHereLine) out.push({ ok: null, what: '  this network', detail: holderHereLine });
  const refusedShares = lanMore?.lan ? lanShareRefusedLine(lanMore.lan as { sharedRefused?: number; sharedUnlisted?: number }) : null;
  if (refusedShares) out.push({ ok: null, what: '  this network', detail: refusedShares });
  const nearSoFar = lanMore?.lan ? nearAnsweredLine((lanMore.lan as { near?: { asked: number; here: number } }).near) : null;
  if (nearSoFar) out.push({ ok: null, what: '  this network', detail: nearSoFar });
  const nearHere = lanMore?.lan ? nearHintLine(lanNear((status?.providers ?? []) as FoundRow[]).length, !!(lanMore.lan as { first?: boolean }).first, !!(lanMore.lan as { only?: boolean }).only) : null;
  if (nearHere) out.push({ ok: null, what: '  this network', detail: nearHere });
  const mcpNearHere = lanMore?.lan ? mcpNearHintLine(lanNear((status?.providers ?? []) as FoundRow[]).length, !!(lanMore.lan as { first?: boolean }).first, !!(lanMore.lan as { only?: boolean }).only) : null;
  if (mcpNearHere) out.push({ ok: null, what: '  this network', detail: mcpNearHere });
  if (lanMore?.lan && (lanMore.lan as { only?: boolean }).only) out.push({ ok: null, what: '  this network', detail: lanOnlyLine(lanNear((status?.providers ?? []) as FoundRow[]).length) });
  if (lanMore?.lan && (lanMore.lan as { first?: boolean }).first) out.push({ ok: null, what: '  this network', detail: lanFirstLine(lanNear((status?.providers ?? []) as FoundRow[]).length) });
  const routersLine = lanMore?.lan ? lanRoutersLine(lanMore.lan.routers ?? [], !!lanMore.lan.peers) : null;
  if (routersLine) out.push({ ok: null, what: '  this network', detail: routersLine });
  if (lanMore?.lanAnnouncing) out.push({ ok: null, what: '  this network', detail: lanAnnouncingLine(lanMore.lanAnnouncing) });
  const map = mapLine(status?.providers ?? []);
  if (map && (status?.peers?.length || status?.discovery !== 'chain')) out.push({ ok: null, what: '  map', detail: map });
  if (status?.discovery === 'peers') out.push({ ok: null, what: '  listings', detail: 'found from the peers\u2019 notes, each checked on chain (this RPC does not list the program\u2019s accounts)' });
  else if (status?.discovery === 'record') out.push({ ok: null, what: '  listings', detail: RECORD_LINE });
  else if (status?.discovery === 'lan') out.push({ ok: null, what: '  listings', detail: LAN_LISTINGS_LINE });
  else if (status?.rpcLeftOut) out.push({ ok: null, what: '  listings', detail: rpcLeftOutLine(status.rpcLeftOut) });
  // Where the router's wallet stands on holder prices, as its console says it.
  if (status?.holder?.line) out.push({ ok: null, what: '  holder price', detail: status.holder.line });
  const couldToday = couldTodayDoctorLine(status);
  if (couldToday) out.push(couldToday);
  if (status?.holder && typeof status.holder.lane === 'boolean') out.push({ ok: null, what: '  holder lane', detail: holderLaneLine(status.holder.lane, status.holder.share ?? '?') });
  if (status?.holder?.clock?.line) out.push({ ok: false, what: '  holder pass', detail: status.holder.clock.line });
  // The models nodes on the map keep for $OREY holders, and where this router's wallet gets in.
  const keptFor = holderModelsSummary(status?.providers as { holdersOnly?: { models: string[]; youGetIn: boolean } }[] | undefined);
  const slotsFor = holderSlotsSummary(status?.providers as { name?: string | null; address?: string; holderSlots?: { kept: number; of: number } }[] | undefined);
  if (slotsFor) out.push({ ok: null, what: '  holder slots', detail: slotsFor });
  if (keptFor) out.push({ ok: null, what: '  holder models', detail: keptFor });
  // The nodes on the map open to $OREY holders first, until when, and whether this router's wallet gets in.
  const firstFor = holdersFirstSummary(status?.providers as { name?: string | null; address?: string; holdersFirst?: { until: string; youGetIn: boolean } }[] | undefined);
  if (firstFor) out.push({ ok: null, what: '  holders first', detail: firstFor });
  // The nodes on the map that keep every model for holders at set hours of every day, whether they are in them now, and
  // whether this router's wallet gets in then.
  const hoursFor = holderHoursSummary(status?.providers as Parameters<typeof holderHoursSummary>[0]);
  if (hoursFor) out.push({ ok: null, what: '  holder hours', detail: hoursFor });
  // The nodes on the map that take more requests a minute from holders, and whether this router's wallet gets that.
  const capFor = holderWalletCapSummary(status?.providers as { name?: string | null; address?: string; walletCap?: { perMinute: number; holders?: number; yours: number } }[] | undefined);
  if (capFor) out.push({ ok: null, what: '  holder caps', detail: capFor });
  // The nodes on the map that take longer prompts or give longer answers to holders, and whether this router's wallet
  // gets them there.
  const roomFor = holderRoomSummary(status?.providers as Parameters<typeof holderRoomSummary>[0]);
  if (roomFor) out.push({ ok: null, what: '  holder prompts', detail: roomFor });
  const longerFor = holderLongerSummary(status?.providers as Parameters<typeof holderLongerSummary>[0]);
  if (longerFor) out.push({ ok: null, what: '  holder answers', detail: longerFor });
  // Each agent's day on this router: its limit, what it spent and has left, and the models it is kept to.
  for (const a of status?.agents ?? []) out.push({ ok: null, what: '  agent', detail: agentDayLine(a) });
  const agentAnswers = agentAnswersLine(status?.agents ?? []);
  if (agentAnswers) out.push({ ok: null, what: '  agent answers', detail: agentAnswers });
  // The nodes on the router's map that state one files root for a model: the very same weight files, by their price lists.
  for (const l of sameFilesLines(status?.providers as Parameters<typeof sameFilesLines>[0])) out.push({ ok: null, what: '  same files', detail: l });
  const listNote = sameFilesListNote(status as unknown as Parameters<typeof sameFilesListNote>[0]);
  if (listNote) out.push({ ok: null, what: '  same files', detail: listNote });
  // What the running router has seen for itself: how many of its own checks found each node up.
  for (const p of status?.providers ?? []) {
    const said = watchedText(p.watched);
    if (said) out.push({ ok: null, what: '  watched', detail: `${p.name ?? `${p.address.slice(0, 6)}…`} ${said}` });
    // And what the node did with the requests this router sent it.
    const asked = answeredText(p.watched) || answeredText(p.observed);
    if (asked) out.push({ ok: null, what: '  asked', detail: `${p.name ?? `${p.address.slice(0, 6)}…`} ${asked}` });
    // And what peer routers saw of it, when this router reads any.
    const peers = peerText(p.peers);
    if (peers) out.push({ ok: null, what: '  peers', detail: `${p.name ?? `${p.address.slice(0, 6)}…`}: ${peers}` });
  }
  // What it paid in the last day, by its own log, and what it did not pay for.
  if (status) {
    const spent = await fetchWithTimeout(`${o.router.replace(/\/$/, '')}/orrery/spend?since=24h`, { timeoutMs: 2_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Spent | null;
    // And how fast each node started answering, timed by this router.
    for (const line of speedLines(spent)) out.push({ ok: null, what: '  speed', detail: line });
    // And whether each node's bills were within the prices it listed.
    for (const line of billsLines(spent)) out.push({ ok: null, what: '  bills', detail: line });
    const paid = paidLine(spent);
    if (paid) out.push({ ok: null, what: '  paid', detail: paid });
  }
  const kept = o.routerHome ? keptLine(o.routerHome) : null;
  if (kept) out.push(kept);
  return out;
}

/** "researcher: $0.000018 of $0.000020 spent today (UTC), $0.000002 left; may use llama-3.3-70b", and the agent's route
 * when the router keeps it to one. */
export function agentDayLine(a: { name: string; cap: string | null; spent: string; left: string | null; models?: string[]; route?: string; weights?: string; blocked?: { model: string; why: string }[] }): string {
  const day = a.cap === null ? `$${a.spent} spent today (UTC), no limit` : `$${a.spent} of $${a.cap} spent today (UTC), ${a.left !== null && Number(a.left) > 0 ? `$${a.left} left` : 'nothing left until 00:00 UTC'}`;
  return `${a.name}: ${day}${a.models?.length ? `; may use ${a.models.join(', ')}` : ''}${a.route ? `; ${agentRouteText(a.route)}` : ''}${a.weights ? `; ${agentWeightsText(a.weights)}` : ''}${a.blocked?.length ? `; ${agentBlockedText(a.blocked)}` : ''}`;
}

/** Compares dotted versions: is b newer than a? */
/** One line on what a node sees of this computer. It fails only when a proxy is set and an address the node saw is
 * one of this computer's own; an address it cannot place is printed for the reader to compare. */
export function seenCheck(name: string | null, seen: Seen | null, proxy: Proxy | null, own: string[]): Check {
  return { what: 'seen as', ...seenSays(name, seen, proxy, own) };
}

export function newer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pb[i] ?? 0) !== (pa[i] ?? 0)) return (pb[i] ?? 0) > (pa[i] ?? 0);
  }
  return false;
}

/** Set to 1, doctor and provider check skip the npm update check. */
export const NO_UPDATE_CHECK = 'ORRERY_NO_UPDATE_CHECK';
export const updateCheckOff = (env: NodeJS.ProcessEnv = process.env) => env[NO_UPDATE_CHECK] === '1';

/** The newest orrery-node on npm, null when npm did not answer, or 'off' when the check is turned off. */
export async function latestOnNpm(env: NodeJS.ProcessEnv = process.env): Promise<string | null | 'off'> {
  if (updateCheckOff(env)) return 'off';
  return await fetchNode('https://registry.npmjs.org/orrery-node/latest', { timeoutMs: 3_000 }).then((r) => (r.ok ? r.json() : null)).then((j) => (j as { version?: string } | null)?.version ?? null).catch(() => null);
}

/** The relay as `orrery doctor` says it: what it carried and refused, and, from a router that says them, the connections
 * open now and the limit for one address. */
export { bytesText, rpcLeftOutLine };

/** --lan-listen as `orrery doctor` says it: where the router listens, how many listings it heard on its network, and
 * which nodes it reaches there directly (only those whose listing's node key signed where they are). */
export function lanDoctorLine(lan: { listening: string | null; heard: number; unsigned?: string[]; unlisted?: number; shared?: number }, near: { name: string; url: string; from?: string | null }[], down: { name: string; ms: number }[] = []): string {
  const at = lan.listening ?? '?';
  const quiet = down.length ? `; ${down.map((d) => `${d.name} stopped answering there and is reached as listed for ${Math.max(1, Math.ceil(d.ms / 60_000))} more min`).join(', ')}` : '';
  if (!lan.heard) return `listening on ${at} (UDP) for nodes on this network; none has said where it is yet: a node joins with orrery provider start --lan-announce <this computer>:${at.split(':').pop()} (or the network's broadcast address)`;
  const reached = near.length ? `${near.length} reached there directly: ${near.map((x) => `${x.name} at ${x.url}${x.from ? ` (passed on by the router at ${x.from})` : ''}`).join(', ')}` : 'none reached there yet';
  const rest = lan.heard - near.length - down.length;
  const why = lan.unsigned === undefined ? null : [lan.unsigned.length ? `${lan.unsigned.join(', ')}: the beacon was not signed by the node key on ${lan.unsigned.length === 1 ? 'its listing' : 'their listings'}, so it is not followed` : '', lan.unlisted ? `${lan.unlisted} not a listing on chain` : ''].filter(Boolean).join('; ');
  const passed = lan.shared ? ` (${lan.shared} passed on by routers met here, each beacon checked against the node key on chain)` : '';
  return `listening on ${at} (UDP): ${lan.heard} listing${lan.heard === 1 ? '' : 's'} heard on this network${passed}, ${reached}${quiet}${rest > 0 ? (why ? `; the other ${rest} not used: ${why}` : `; the other ${rest} not used (no such listing on chain, or not signed by the node key on it)`) : ''}`;
}

/** The key nodes on this network know this router by: the session key on its channels, the one a node's
 * `orrery provider status` lists among the routers leaning on it. Nothing when the status does not say. */
export function lanKnownAsLine(key: string | undefined): string | null {
  if (!key) return null;
  return `nodes here know this router by its session key ${key.slice(0, 4)}\u2026${key.slice(-4)}: orrery provider status on a node lists the routers leaning on it by that key`;
}

/** How many requests nodes answered at their address on this network since the router started, with how many of those
 * came at this wallet's $OREY holder price (`held`), or nothing when none. */
export function lanAnsweredLine(n: number | undefined, held?: number, saved?: string): string | null {
  if (!n) return null;
  const atHolder = held ? `; ${held >= n ? (n === 1 ? 'that one' : `all ${n}`) : `${held} of them`} at your $OREY holder price${saved ? `, $${saved} off` : ''}` : '';
  return `${n} request${n === 1 ? '' : 's'} answered by nodes at their address on this network since the router started${atHolder}`;
}

/** --proxy-via-peers and the relays of routers met on this network, which it does not use. */
export function lanRelaysPassedLine(n: number): string {
  return `${n === 1 ? 'the relay' : `${n} relays`} of ${n === 1 ? 'a router' : 'routers'} met on this network ${n === 1 ? 'is' : 'are'} passed over: ${n === 1 ? 'it shares' : 'they share'} this network's public address, so the nodes would see it anyway; a peer elsewhere hides it`;
}

/** Requests kept to this network that were refused, since the router started, or nothing when none were. */
export function lanRefusedLine(n: number | undefined): string | null {
  if (!n) return null;
  return `${n} request${n === 1 ? '' : 's'} kept to this network refused since the router started: no node here served the model, and ${n === 1 ? 'it' : 'they'} went nowhere else`;
}

/** When nodes are reached on this network but neither --lan-first nor --lan-only is on: how to use them. Null otherwise. */
export function lanHintLine(near: number, first: boolean, only: boolean): string | null {
  if (!near || first || only) return null;
  return `add --lan-first to ask ${near === 1 ? 'that node' : `those ${near} nodes`} first for the models ${near === 1 ? 'it serves' : 'they serve'}, or --lan-only to keep every request on this network (one request at a time: :lan on the model, or x-orrery-lan-only: 1)`;
}

/** Beside that suggestion: the near route, which asks a node on this network first one request at a time and still lets
 * the rest answer a model none there serves. Nothing when no node is reached here or either flag is on. */
export function nearHintLine(near: number, first: boolean, only: boolean): string | null {
  if (!near || first || only) return null;
  return `:near on a model asks ${near === 1 ? 'that node' : `those ${near} nodes`} first for one request and still lets the rest answer a model ${near === 1 ? 'it does' : 'they do'} not serve (x-orrery-route: near; agents use it in orrery mcp)`;
}

/** For agents, beside the :near suggestion: orrery mcp --near sends every call they make by the near route without
 * their naming it. Nothing when no node is reached here or either flag is on. */
export function mcpNearHintLine(near: number, first: boolean, only: boolean): string | null {
  if (!near || first || only) return null;
  return `for agents: start orrery mcp with --near and every call they make goes by the near route, without their naming it`;
}

/** The nodes on this network where this router's $OREY gets the holder price, and how much it takes off, or nothing. */
export function lanHolderLine(here: { name: string; off: number }[] | undefined): string | null {
  if (!here || !here.length) return null;
  return `your $OREY gets the holder price here at ${here.map((h) => `${h.name} (\u2212${h.off / 100}%)`).join(', ')}`;
}

/** What this router did not take from the routers it met on this network at the last read: lists not signed by the key
 * a router is pinned to, and beacons for listings not on chain. Nothing when it took everything. */
export function lanShareRefusedLine(lan: { sharedRefused?: number; sharedUnlisted?: number } | null | undefined): string | null {
  const refused = lan?.sharedRefused ?? 0;
  const unlisted = lan?.sharedUnlisted ?? 0;
  if (!refused && !unlisted) return null;
  const parts = [
    refused ? `${refused} list${refused === 1 ? '' : 's'} passed on by ${refused === 1 ? 'a router' : 'routers'} here refused, not signed by the key ${refused === 1 ? 'it is' : 'they are'} pinned to` : '',
    unlisted ? `${unlisted} beacon${unlisted === 1 ? '' : 's'} passed on for listings not on chain not taken` : '',
  ].filter(Boolean);
  return `at the last read: ${parts.join('; ')}`;
}

/** How the near route has gone since the router started: how many requests asked it, how many a node here answered. */
export function nearAnsweredLine(near: { asked: number; here: number } | undefined): string | null {
  if (!near || !near.asked) return null;
  return `${near.asked} request${near.asked === 1 ? '' : 's'} asked with :near since the router started, ${near.here} answered by a node on this network${near.asked > near.here ? ` and ${near.asked - near.here} by the rest` : ''}`;
}

/** --lan-only as `orrery doctor` says it: requests stay on this network, and how many nodes there can take them. */
export function lanOnlyLine(near: number): string {
  const who = near ? `${near === 1 ? 'the node' : `the ${near} nodes`} reached here` : 'no node reached here yet, so every request is refused until one says where it is';
  return `--lan-only: requests go only to nodes on this network (${who}); a model none of them serves is refused, never sent elsewhere. The router still reads the chain and checks the nodes it lists`;
}

/** --lan-first as `orrery doctor` says it: how many nodes reached on this network go first for the models they serve. */
export function lanFirstLine(near: number): string {
  if (!near) return '--lan-first is on, but no node is reached on this network yet: requests follow the route\'s order';
  return `--lan-first: ${near === 1 ? 'the node' : `the ${near} nodes`} reached on this network ${near === 1 ? 'is' : 'are'} asked first for every model ${near === 1 ? 'it serves' : 'they serve'}, then the route's order (the privacy and burn routes still ask only the nodes that qualify)`;
}

/** The routers heard on this network (each signed with its own key), and whether this router reads them as peers. */
export function lanRoutersLine(routers: { key: string; url: string }[], lanPeers: boolean): string | null {
  if (!routers.length) return null;
  const named = routers.slice(0, 4).map((r) => `${r.url} (${r.key.slice(0, 4)}\u2026${r.key.slice(-4)})`).join(', ');
  const more = routers.length > 4 ? ` and ${routers.length - 4} more` : '';
  return `${routers.length} router${routers.length === 1 ? '' : 's'} heard on this network, each signed with its own key: ${named}${more}; ${lanPeers ? 'read as peers, each pinned to that key' : 'start this router with --lan-peers to read them as peers'}`;
}

/** What this router says on its network (--lan-announce): where its notes are, to whom, how many beacons went out. */
export function lanAnnouncingLine(a: { to: string; url: string; sent: number; holdersOnly?: { shared: number; refused: number } }): string {
  const holders = a.holdersOnly ? `; its map of this network goes to $OREY holders only (--lan-share-holders): ${a.holdersOnly.shared} read${a.holdersOnly.shared === 1 ? '' : 's'} let in, ${a.holdersOnly.refused} turned away` : '';
  return `this router says where its notes are (${a.url}) to ${a.to.split(',').map((t) => t.trim()).join(', ')} every 15 s, signed with its key: ${a.sent} sent${holders}`;
}

/** The running router's proxy as `orrery doctor` says it: for --tor, that the nodes and the RPC see a Tor exit and names
 * are resolved by Tor; for any other, that they see the proxy's address. */
export function routerProxyLine(label: string): string {
  if (label.startsWith('Tor (')) return `${label}: the nodes and the Solana RPC see a Tor exit, not this computer, and Tor resolves their names`;
  return `${label}: the nodes and the Solana RPC see this proxy's address, not this computer`;
}

/** How many routers this router's relay carried today, as a count only. */
export function routersTodayLine(n: number): string {
  return `this router's relay carried connections for ${n} router${n === 1 ? '' : 's'} today (a count only: no address is kept past the day or shown)`;
}

export function relayLine(r: { port: number | null; relayed: number; refused: number; open?: number; perClient?: number; peersOnly?: boolean; bytes?: number; today?: number; maxBytes?: number | null; forHolders?: number }): string {
  const now = r.open !== undefined && r.perClient !== undefined ? `, ${r.open} open now (up to ${r.perClient} at a time for one address)` : '';
  const size = typeof r.bytes === 'number' && r.bytes > 0 ? ` (${bytesText(r.bytes)})` : '';
  const cap = r.maxBytes ? `, ${bytesText(r.today ?? 0)} of ${bytesText(r.maxBytes)} today` : '';
  const lane = r.forHolders ? `, ${r.forHolders} carried for $OREY holders past it` : '';
  return `open on port ${r.port ?? '?'}: carried ${r.relayed}${size}, refused ${r.refused}${now}${cap}${lane} (listed nodes only${r.peersOnly ? ', for peer routers only' : ''})`;
}

/** One peer router as `orrery doctor` says it: where, who signed its notes, how many nodes, or why it was refused. */
export function peerLine(p: { clockMs?: number; url: string; pinned: boolean; by: string | null; signed: boolean; nodes: number; refused: string | null; at?: number; missed?: number; via?: string | null; retryAt?: number | null; relayPort?: number | null; relayOpen?: number | null; relayFull?: boolean | null; relayHolders?: boolean | null; unlisted?: number; name?: string | null; kept?: boolean; say?: number | null; written?: number | null; lanShared?: number | null; lanShareRefused?: boolean; lanHoldersOnly?: boolean; lanHolderIn?: boolean }, now = Date.now()): string {
  const at = p.name ? `${p.name} (${p.url})` : p.url;
  const via = p.via ? `, met through ${p.via}` : '';
  if (p.refused) return `${at}: refused, ${p.refused}${via}`;
  const missed = p.missed ?? 0;
  const later = p.retryAt && p.retryAt > now ? `; next read in ${Math.max(1, Math.ceil((p.retryAt - now) / 60_000))} min` : '';
  if (p.at === 0) return `${at}: no answer yet (${missed} read${missed === 1 ? '' : 's'} tried${later})${via}`;
  const who = p.signed && p.by ? `signed by ${p.by.slice(0, 4)}\u2026${p.by.slice(-4)}${p.pinned ? ' (pinned)' : ''}` : 'unsigned';
  const quiet = missed ? `; no answer to the last ${missed === 1 ? 'read' : `${missed} reads`}, these notes are kept for up to an hour${later}` : '';
  const busy = [typeof p.relayOpen === 'number' ? `${p.relayOpen} open now` : '', p.relayFull ? (p.relayHolders ? 'full for today, $OREY holders still ride' : 'full for today') : ''].filter(Boolean).join(', ');
  const load = busy ? ` (${busy})` : '';
  const relays = p.relayPort ? `; relays on port ${p.relayPort}${load}, usable as --proxy http://<its host>:${p.relayPort}` : '';
  const unlisted = p.unlisted ? `, ${p.unlisted} of them not listed on chain (not used)` : '';
  const kept = p.kept && p.at ? `, kept from before the restart (written ${Math.max(1, Math.round((now - p.at) / 60_000))} min ago)` : '';
  const age = p.written && now - p.written > 600_000 ? ` (notes ${Math.round((now - p.written) / 60_000)} min old)` : '';
  const say = typeof p.say === 'number' && p.say < 1 ? `; counts ${Math.round(p.say * 100)}% under --trust-peers${age}` : '';
  const lanShared = p.lanHoldersOnly ? '; keeps the nodes it heard on this network for $OREY holders only (0.01% of the supply), and this router\u2019s wallet did not show that much' : p.lanShared === undefined ? '' : p.lanShared === null ? '; did not answer /orrery/lan, so the nodes it heard on this network are not passed on here' : `; passed on ${p.lanShared} node${p.lanShared === 1 ? '' : 's'} it heard on this network${p.lanHolderIn ? ', kept for $OREY holders and shown to this router\u2019s wallet' : ''}`;
  const refusedList = p.lanShareRefused ? '; its last list was not signed by the key it is pinned to, so nothing from it was taken' : '';
  const clock = peerClockNote(p.clockMs);
  return `${at}: ${who}, notes on ${p.nodes} node${p.nodes === 1 ? '' : 's'}${unlisted}${kept}${via}${lanShared}${refusedList}${say}${relays}${clock}${quiet}`;
}

/** orrery peers on a peer whose clock is two minutes or more from this computer's: a $OREY pass signed here is past its two
 * minutes there, so that router turns it away. Nothing for a close or unknown clock. */
export function peerClockNote(ms: number | undefined): string {
  const off = Math.abs(ms ?? 0);
  if (off < 120_000) return '';
  const span = off < 5_400_000 ? `${Math.round(off / 60_000)} min` : `${Math.round(off / 3_600_000)} h`;
  return `; its clock is ${span} ${(ms ?? 0) > 0 ? 'ahead of' : 'behind'} this computer\u2019s, so it takes no $OREY pass from here`;
}

/** A running router older than the release installed where doctor runs. Asks npm nothing. */
export function routerBehind(running: string | null | undefined, here: string | null): string | null {
  if (!running || !here || !newer(running, here)) return null;
  return `${running} is running; ${here} is installed here: stop the router and start it again to run ${here}`;
}

export function versionCheck(current: string, latest: string | null | 'off'): Check {
  if (latest === 'off') return { ok: null, what: 'version', detail: `${current}; not checked against npm (${NO_UPDATE_CHECK}=1)` };
  if (!latest) return { ok: null, what: 'version', detail: `${current}; npm did not answer` };
  if (newer(current, latest)) return { ok: null, what: 'version', detail: `${current}; ${latest} is on npm: npx -y orrery-node@latest` };
  if (newer(latest, current)) return { ok: true, what: 'version', detail: `${current}, ahead of npm (${latest})` };
  return { ok: true, what: 'version', detail: `${current}, the latest on npm` };
}

export function render(lines: Check[]): string {
  return lines.map((l) => `${l.ok === true ? '✓' : l.ok === false ? '✗' : '·'} ${l.what.padEnd(14)} ${l.detail}`).join('\n');
}

type PeerRow = { clockMs?: number; url: string; pinned: boolean; by: string | null; signed: boolean; nodes: number; refused: string | null; readMs?: number | null; relayDownFor?: number | null; relayHoldersOnly?: boolean | null; at?: number; missed?: number; via?: string | null; retryAt?: number | null; relayPort?: number | null; relayOpen?: number | null; relayFull?: boolean | null; relayHolders?: boolean | null; unlisted?: number; name?: string | null; kept?: boolean; say?: number | null; written?: number | null ; lanHoldersOnly?: boolean; lanHolderIn?: boolean };

/** The counts `orrery peers` heads its list with, and gives under --json. */
export function peersSummary(peers: PeerRow[]): { peers: number; signed: number; met: number; refused: number; relaying: number } {
  return {
    peers: peers.length,
    signed: peers.filter((p) => p.signed && !p.refused).length,
    met: peers.filter((p) => p.via).length,
    refused: peers.filter((p) => p.refused).length,
    relaying: peers.filter((p) => p.relayPort).length,
  };
}

/** Whether this router's wallet rides $OREY holder lanes: a peer relay past its daily limit still carries a router whose
 * wallet holds at least 0.01% of the supply. */
export function holderLaneLine(lane: boolean, share: string): string {
  return lane
    ? `this wallet holds ${share} of $OREY, past the 0.01% that rides holder lanes: peer relays that carry holders take it past their daily limit (--proxy-via-peers)`
    : `0.01% of $OREY's supply (100k) rides holder lanes on peer relays past their daily limit; this wallet holds ${share}`;
}

/** How this router's own requests reach the nodes now, when it goes through its peers: one peer's relay, spread over
 * several, or its own way because none can take it. Null when --proxy-via-peers is off. */
export function nodesViaLine(status: { peerRelay?: string | null; peerRelays?: string[]; proxyViaPeers?: boolean; spreadRelays?: boolean; peers?: PeerRow[] }): string | null {
  if ((status.peerRelays?.length ?? 0) > 1) return `your requests to nodes: ${spreadLine(status.peerRelays!)}`;
  if (status.peerRelay) return `your requests to nodes: through ${status.peerRelay}, a peer's relay (--proxy-via-peers); the nodes see that router, not this computer${status.spreadRelays ? SPREAD_WAITS : ''}`;
  if (status.proxyViaPeers) return `your requests to nodes: ${noPeerRelayLine((status.peers ?? []).filter((p) => (p.relayDownFor ?? 0) > 0).length)}`;
  return null;
}

/** Under --spread-relays, which relay each node goes through, one line each. */
export function spreadByNode(providers: FoundRow[]): string[] {
  return providers.filter((p) => p.via).map((p) => `  ${p.name ?? p.address} \u2192 ${p.via}`);
}

/** Under --spread-relays with a single relay to use: the spreading starts with the second. */
export const SPREAD_WAITS = '; --spread-relays spreads them as soon as a second signed peer offers a relay';

/** --spread-relays: the peer relays the nodes are spread over. */
export function spreadLine(relays: string[]): string {
  return `spread over ${relays.length} peer relays (--spread-relays): ${relays.join(', ')}; each node is always reached through the same one, so no single peer sees all of this router's traffic`;
}

/** --proxy-via-peers is on but no signed peer offers a relay that takes connections now. */
export function noPeerRelayLine(passedOver = 0): string {
  const why = passedOver ? ` (${passedOver} passed over for a few minutes after it could not be reached)` : '';
  return `--proxy-via-peers is on, but no signed peer offers a relay that takes connections now${why}, so the nodes are reached the router's own way (directly, or through --proxy); orrery peers --relays lists what the peers offer`;
}

/** `orrery peers --relays`: the peers' relays this router could point --proxy at, least busy first (between relays as
 * busy, the peer that answered quicker), each as the --proxy
 * it would take (the peer's host, the relay's port). Relays full for today are left out and said, except, for a router
 * whose wallet rides the $OREY holder lanes, those that still carry holders; refused peers and peers that never
 * answered are not offered. */
export function relayChoices(peers: PeerRow[], holder = false, inUse: string[] = []): string[] {
  const running = peers.filter((p) => p.relayPort && !p.refused && (p.at ?? 0) > 0);
  const lane = (p: PeerRow) => !!p.relayFull && holder && !!p.relayHolders;
  const isDown = (p: PeerRow) => (p.relayDownFor ?? 0) > 0;
  const shut = (p: PeerRow) => !!p.relayHoldersOnly && !holder;
  const full = running.filter((p) => p.relayFull && !lane(p) && !isDown(p) && !shut(p));
  const down = running.filter((p) => isDown(p) && !shut(p));
  const holdersOnlyOut = running.filter(shut);
  const offer = (p: PeerRow) => ({ holderLane: lane(p), open: p.relayOpen ?? null, ms: p.readMs ?? null, signed: p.signed });
  const usable = running.filter((p) => (!p.relayFull || lane(p)) && !isDown(p) && !shut(p)).sort((a, b) => relayOrder(offer(a), offer(b)));
  if (!running.length) return ['No peer offers a relay yet. A peer started with --relay <port> offers one; until then your router reaches the nodes itself (or through your own --proxy).'];
  const host = (url: string) => {
    try {
      return new URL(url).hostname;
    } catch {
      return '<its host>';
    }
  };
  const out: string[] = [];
  if (usable.length) {
    out.push(`${usable.length} peer relay${usable.length === 1 ? '' : 's'} you can use, least busy first:`);
    for (const p of usable) {
      const using = inUse.includes(`http://${host(p.url)}:${p.relayPort}`);
      const about = [p.name ?? p.url, p.via ? `met through ${p.via}` : '', typeof p.relayOpen === 'number' ? `${p.relayOpen} open now` : '', lane(p) ? 'full for today, carries you as a $OREY holder' : '', p.relayHoldersOnly ? 'for $OREY holders only' : '', p.signed ? '' : 'unsigned', (p.missed ?? 0) > 0 ? 'quiet' : ''].filter(Boolean).join(', ');
      out.push(`  --proxy http://${host(p.url)}:${p.relayPort}  (${about})${using ? '  \u2190 in use now' : ''}`);
    }
  } else out.push('No peer relay can take new connections right now.');
  if (full.length) out.push(`${full.length} full for today, left out: ${full.map((p) => p.url).join(', ')}`);
  if (down.length) out.push(relayDownLine(down.map((p) => ({ url: p.url, seconds: p.relayDownFor ?? 0 }))));
  if (holdersOnlyOut.length) out.push(`${holdersOnlyOut.length} for $OREY holders only, left out: ${holdersOnlyOut.map((p) => p.url).join(', ')} (a router whose wallet holds 0.01% of the supply can use ${holdersOnlyOut.length === 1 ? 'it' : 'them'})`);
  if (usable.length) out.push('Start your router with one as --proxy and the nodes see that router, not this computer.');
  const signedUsable = usable.filter((p) => p.signed).length;
  if (signedUsable >= 2) out.push(spreadHintLine(signedUsable));
  return out;
}

/** The peers whose relay could not be reached when this router last used it: passed over for a few minutes each. */
export function relayDownLine(down: { url: string; seconds: number }[]): string {
  return `${down.length} could not be reached and ${down.length === 1 ? 'is' : 'are'} passed over for now: ${down.map((d) => `${d.url} (${Math.max(1, Math.ceil(d.seconds / 60))} more min)`).join(', ')}`;
}

/** `orrery peers --relays --json`: every relay the peers offer as data, the ones a router could use now first (in the
 * order --proxy-via-peers weighs them), with why the others are left out. */
export type RelayRow = { proxy: string | null; peer: string; name: string | null; open: number | null; readMs: number | null; signed: boolean; usable: boolean; full: boolean; holderLane: boolean; holdersOnly: boolean; downFor: number | null; inUse: boolean };
export function relayChoicesJson(peers: PeerRow[], holder = false, inUse: string[] = []): { relays: RelayRow[]; inUse: string[] } {
  const running = peers.filter((p) => p.relayPort && !p.refused && (p.at ?? 0) > 0);
  const lane = (p: PeerRow) => !!p.relayFull && holder && !!p.relayHolders;
  const hostOf = (url: string) => {
    try {
      return new URL(url).hostname;
    } catch {
      return null;
    }
  };
  const rows: RelayRow[] = running.map((p) => {
    const h = hostOf(p.url);
    const proxy = h ? `http://${h}:${p.relayPort}` : null;
    const down = (p.relayDownFor ?? 0) > 0;
    const onlyHolders = !!p.relayHoldersOnly;
    return { proxy, peer: p.url, name: p.name ?? null, open: p.relayOpen ?? null, readMs: p.readMs ?? null, signed: p.signed, usable: (!p.relayFull || lane(p)) && !down && (!onlyHolders || holder), full: !!p.relayFull, holderLane: lane(p), holdersOnly: onlyHolders, downFor: down ? p.relayDownFor ?? null : null, inUse: !!proxy && inUse.includes(proxy) };
  });
  rows.sort((a, b) => Number(b.usable) - Number(a.usable) || relayOrder({ holderLane: a.holderLane, open: a.open, ms: a.readMs, signed: a.signed }, { holderLane: b.holderLane, open: b.open, ms: b.readMs, signed: b.signed }));
  return { relays: rows, inUse };
}

/** Under orrery peers --relays, when two or more signed peers offer a relay: --spread-relays would use all of them. */
export function spreadHintLine(n: number): string {
  return `Or start it with --proxy-via-peers --spread-relays: it uses all ${n} of these signed peers' relays, each node always through the same one, so no single peer sees all of your traffic.`;
}

/** How many of the peers' relays say they are full for today, for the summary line: " (1 full for today)", or nothing. */
export function fullRelaysText(peers: PeerRow[]): string {
  const n = peers.filter((p) => p.relayPort && p.relayFull).length;
  return n ? ` (${n} full for today)` : '';
}

/** Peers in the order an operator reads them: the ones given and answering first, then those met through a peer, those
 * gone quiet, those that never answered, and the refused last; signed before unsigned within each. */
export function byTrust<T extends PeerRow>(peers: T[]): T[] {
  const rank = (p: PeerRow) => (p.refused ? 4 : p.at === 0 ? 3 : (p.missed ?? 0) > 0 ? 2 : p.via ? 1 : 0) * 2 + (p.signed ? 0 : 1);
  return [...peers].sort((a, b) => rank(a) - rank(b));
}

/** doctor's listings line: how many, and when the RPC did not give them all, how many came from the router's own record. */
export function listingsDetail(n: number, discovery: string | null, fromRecord: number, took: string): string {
  if (discovery === 'record') return `${n} from this router\u2019s own record of the nodes it watched, each read on chain (this RPC does not list the program\u2019s accounts), read in ${took}`;
  return `${n} on chain${fromRecord ? `, ${fromRecord} of them only in this router\u2019s own record (the RPC\u2019s list left ${fromRecord === 1 ? 'it' : 'them'} out)` : ''}, read in ${took}`;
}

/** Where the listings came from when the RPC will not list the program and no peer named any: the router's own record. */
export const RECORD_LINE = 'the listings came from this router\u2019s own record of the nodes it watched before, each checked on chain (this RPC does not list the program\u2019s accounts; add a peer router with --peer to find new ones)';

export type FoundRow = { address: string; name?: string | null; found?: string; via?: string | null; peers?: { routers: number } | null; lan?: { url: string } | null; lanFrom?: string | null; lanDownFor?: number; namedBy?: string[] };

/** The nodes a router reaches on its own network, by name and the address there. */
export function lanNear(providers: FoundRow[]): { name: string; url: string; from?: string }[] {
  return providers.filter((p) => p.lan).map((p) => ({ name: p.name ?? `${p.address.slice(0, 6)}\u2026`, url: p.lan!.url, ...(p.lanFrom ? { from: p.lanFrom } : {}) }));
}

/** The nodes whose address on this network went quiet, by name and how long more they are reached as listed. */
export function lanQuiet(providers: FoundRow[]): { name: string; ms: number }[] {
  return providers.filter((p) => (p.lanDownFor ?? 0) > 0).map((p) => ({ name: p.name ?? `${p.address.slice(0, 6)}\u2026`, ms: p.lanDownFor! }));
}

/** Where the listings came from when the RPC will not list the program and only nodes on this network named them. */
export const LAN_LISTINGS_LINE = 'the listings came from nodes on this network that said where they are, each checked on chain (this RPC does not list the program\u2019s accounts)';

/** The listings a router has only because its peers named them, one line each with how many peers named it: the part of
 * its map the peers drew. At most ten, then how many more. */
export function foundThroughPeers(providers: FoundRow[], most = 10): string[] {
  const through = providers.filter((p) => p.found === 'peers');
  const kept = providers.filter((p) => p.found === 'record').length;
  const recordLine = kept ? [`  ${kept} listing${kept === 1 ? '' : 's'} only in this router\u2019s own record of the nodes it watched before, read on chain`] : [];
  if (!through.length) return recordLine;
  const line = (p: FoundRow) => {
    const n = p.peers?.routers ?? 0;
    return `  ${p.name ? `${p.name} (${p.address.slice(0, 4)}\u2026${p.address.slice(-4)})` : p.address}: found through peers${n ? `, named by ${n} peer router${n === 1 ? '' : 's'}` : ''}, read on chain`;
  };
  return [...through.slice(0, most).map(line), ...(through.length > most ? [`  and ${through.length - most} more found through peers`] : []), ...recordLine];
}

/** The listings a router has only because nodes it lists named them (/orrery/known), one line each with which nodes
 * did: the part of its map the nodes drew. At most ten, then how many more. */
export function foundThroughNodes(providers: FoundRow[], most = 10): string[] {
  const named = providers.filter((p) => p.found === 'nodes');
  const line = (p: FoundRow) => `  ${p.name ? `${p.name} (${p.address.slice(0, 4)}\u2026${p.address.slice(-4)})` : p.address}: named by ${(p.namedBy ?? []).length ? (p.namedBy ?? []).join(', ') : 'a node'} at /orrery/known, read on chain`;
  return [...named.slice(0, most).map(line), ...(named.length > most ? [`  and ${named.length - most} more named by nodes`] : [])];
}

export type VouchRow = { by: string; named: { name: string | null; address: string; onMap: boolean; notListing?: boolean }[] };

/** Which node vouches for which (/orrery/known), one line a node: the names on this router's map, and how many it names
 * that are not on the map (not a listing on chain, or not read yet). */
export function vouchLines(vouches: VouchRow[]): string[] {
  return vouches.map((v) => {
    const on = v.named.filter((n) => n.onMap).map((n) => n.name ?? `${n.address.slice(0, 4)}\u2026${n.address.slice(-4)}`);
    const off = v.named.length - on.length;
    const checked = v.named.some((n) => !n.onMap && n.notListing !== undefined);
    const bad = v.named.filter((n) => !n.onMap && n.notListing).length;
    const pending = off - bad;
    const rest = !off ? '' : !checked ? ` (and ${off} not on your map: not a listing on chain, or not read yet)` : ` (and ${[bad ? `${bad} that ${bad === 1 ? 'is' : 'are'} not a listing on chain, checked` : '', pending ? `${pending} not read yet` : ''].filter(Boolean).join('; ')})`;
    return `  ${v.by} vouches for ${on.length ? on.join(', ') : 'no node on your map'}${rest}`;
  });
}

/** Where the router's map of the network came from, in one line: how many listings it has, and how many of them are in
 * the RPC's list, from peers (named by peer routers, read on chain), or only in its own record. Null when it has none. */
export function mapLine(providers: FoundRow[]): string | null {
  if (!providers.length) return null;
  const n = (f: string) => providers.filter((p) => (p.found ?? 'rpc') === f).length;
  const [rpc, peers, record, lan, named] = [n('rpc'), n('peers'), n('record'), n('lan'), n('nodes')];
  const parts = [rpc ? `${rpc} in the RPC's list` : "none in the RPC's list", peers ? `${peers} from peers` : '', record ? `${record} from this router's own record` : '', lan ? `${lan} from this network` : '', named ? `${named} named by nodes` : ''].filter(Boolean);
  return `the map: ${providers.length} listing${providers.length === 1 ? '' : 's'}, ${parts.join(', ')}`;
}

/** `orrery peers`: the P2P side of a running router in one place, from its own status. Each peer router (who signed its
 * notes, which peer introduced it, whether it relays), a count of them, this router's relay, and where the listings
 * came from. A router that reads no peers is told how to start. */
/** `orrery lan`: only what the running router says of its own network, one line each, from the same report as orrery
 * peers; a router that does not listen there is told how to start. */
/** `orrery lan --json`: what the running router says of its own network, as data. Its `lan` block from /orrery/status,
 * the routers met there that keep their map of it for $OREY holders, by whether they let this wallet in, and the lines
 * `orrery lan` prints. */
export function lanJson(status: Parameters<typeof peersReport>[0], now = Date.now()): { lan: NonNullable<Parameters<typeof peersReport>[0]['lan']> | null; holderMaps: { letIn: string[]; keptOut: string[] }; lines: string[] } {
  const peers = status.peers ?? [];
  return {
    lan: status.lan ?? null,
    holderMaps: { letIn: peers.filter((p) => p.lanHolderIn).map((p) => p.url), keptOut: peers.filter((p) => p.lanHoldersOnly && !p.lanHolderIn).map((p) => p.url) },
    lines: lanReport(status, now),
  };
}

/** How often `--watch` draws again: `--every <s>`, 5 s without it, kept between 1 s and 5 min. */
export function watchEvery(raw: string | undefined): number {
  return Math.min(300, Math.max(1, Number(raw ?? '5') || 5));
}

/** The time line each `--watch` frame is drawn under. */
export function watchHead(every: number, at = new Date()): string {
  return `${at.toISOString().slice(11, 19)} UTC, every ${every} s (Ctrl-C to stop)`;
}

export function lanReport(status: Parameters<typeof peersReport>[0], now = Date.now()): string[] {
  const lines = peersReport(status, now).filter((l) => l.startsWith('this network: ')).map((l) => l.slice('this network: '.length));
  return lines.length ? lines : ['this router does not listen on its own network: start it with --lan-listen (and --lan-announce, --lan-peers to meet the routers there)'];
}

/** The routers met on this network that keep their map of it for $OREY holders and did not let this router's wallet in,
 * by address, or nothing. */
export function lanKeptFromLine(peers: { url: string; lanHoldersOnly?: boolean; lanHolderIn?: boolean }[]): string | null {
  const kept = peers.filter((p) => p.lanHoldersOnly);
  if (!kept.length) return null;
  return `${kept.length === 1 ? '1 router here keeps its map' : `${kept.length} routers here keep their maps`} for $OREY holders and did not let this wallet in: ${kept.map((p) => p.url).join(', ')}`;
}

/** The routers met on this network that keep their map of it for $OREY holders and let this router's wallet in, by
 * address, or nothing. */
export function lanLetInLine(peers: { url: string; lanHolderIn?: boolean }[]): string | null {
  const open = peers.filter((p) => p.lanHolderIn);
  if (!open.length) return null;
  return `${open.length === 1 ? '1 router here keeps its map' : `${open.length} routers here keep their maps`} for $OREY holders and let this wallet in: ${open.map((p) => p.url).join(', ')}`;
}

/** The nodes on a router's map that state one files root for a model (`filesRoots` in its status): one line for each
 * root two or more of them state, with the model name that asks only them. orrery doctor and the status tool of orrery
 * mcp say it in these words. The hex is the first 8 of the root, longer only where another root stated for the model
 * starts the same, as /v1/models names it. */
/** Under the same files lines, on a router not started with --weights-models: its /v1/models lists none of the
 * :root- names those lines give, and the flag lists them. Nothing where there are no such lines or the router
 * already lists them (weightsModels in its status). */
export const SAME_FILES_UNLISTED = 'this router lists none of these :root- names in /v1/models; started with --weights-models it lists them for chat models, where agents pick a model';
export function sameFilesListNote(status: { weightsModels?: boolean; providers?: Parameters<typeof sameFilesLines>[0] } | null | undefined): string {
  return !status?.weightsModels && sameFilesLines(status?.providers).length ? SAME_FILES_UNLISTED : '';
}

export function sameFilesLines(providers: { address?: string; name?: string | null; filesRoots?: { model: string; root: string }[] }[] | undefined): string[] {
  const groups = new Map<string, { model: string; root: string; names: string[] }>();
  for (const p of providers ?? []) {
    for (const r of p.filesRoots ?? []) {
      const g = groups.get(`${r.model} ${r.root}`) ?? { model: r.model, root: r.root, names: [] };
      g.names.push(p.name || (p.address ?? '').slice(0, 8));
      groups.set(`${r.model} ${r.root}`, g);
    }
  }
  const all = [...groups.values()];
  return all.filter((g) => g.names.length >= 2).map((g) => {
    let len = 8;
    while (len < g.root.length && all.some((o) => o.model === g.model && o.root !== g.root && o.root.startsWith(g.root.slice(0, len)))) len += 1;
    const names = `${g.names.slice(0, -1).join(', ')} and ${g.names[g.names.length - 1]}`;
    return `${names} state one files root for ${g.model} (${g.root.slice(0, 8)}\u2026${g.root.slice(-4)}), so they say they serve the very same weight files; ask ${g.model}:root-${g.root.slice(0, len)} to send only there`;
  });
}

export function peersReport(status: { peers?: PeerRow[]; relay?: { port: number | null; relayed: number; refused: number; open?: number; perClient?: number; peersOnly?: boolean; bytes?: number; today?: number; maxBytes?: number | null; forHolders?: number } | null; discovery?: string | null; rpcLeftOut?: number; providers?: FoundRow[] ; peerRelay?: string | null; peerRelays?: string[]; proxyViaPeers?: boolean; spreadRelays?: boolean; peerRelaysAside?: boolean; lanRelaysPassed?: number; lan?: { listening: string | null; heard: number; routers?: { key: string; url: string }[]; peers?: boolean; first?: boolean; only?: boolean; answered?: number; held?: number; saved?: string; refused?: number } | null; lanAnnouncing?: { to: string; url: string; sent: number } | null }, now = Date.now()): string[] {
  const peers = status.peers ?? [];
  const out: string[] = [];
  if (!peers.length) {
    out.push('This router reads no peer routers. Start it with --peer <url>#<key> to read another router\u2019s notes on nodes, and --meet-peers to meet the routers that one reads.');
  } else {
    const c = peersSummary(peers);
    out.push(`${c.peers} peer router${c.peers === 1 ? '' : 's'}: ${c.signed} signed, ${c.met} met through a peer, ${c.refused} refused, ${c.relaying} relaying${fullRelaysText(peers)}`);
    for (const p of byTrust(peers)) out.push(`  ${peerLine(p, now)}`);
  }
  out.push(status.relay ? `this router's relay: ${relayLine(status.relay)}` : 'this router runs no relay (start it with --relay <port> to carry other routers\u2019 traffic to listed nodes)');
  const carriedFor = (status.relay as { routersToday?: number } | null | undefined)?.routersToday ?? 0;
  if (carriedFor) out.push(routersTodayLine(carriedFor));
  const route = nodesViaLine(status);
  if (route) out.push(route);
  if (status.proxyViaPeers && !status.peerRelaysAside && (status.lanRelaysPassed ?? 0) > 0) out.push(`your requests to nodes: ${lanRelaysPassedLine(status.lanRelaysPassed!)}`);
  if ((status.peerRelays?.length ?? 0) > 1) out.push(...spreadByNode(status.providers ?? []));
  if (status.lan) out.push(`this network: ${lanDoctorLine(status.lan, lanNear(status.providers ?? []), lanQuiet(status.providers ?? []))}`);
  const listenHere = status.lan ? lanListenHereLine(status.lan.listening) : null;
  if (listenHere) out.push(`this network: ${listenHere}`);
  const answeredHere = lanAnsweredLine(status.lan?.answered, status.lan?.held, status.lan?.saved);
  const refusedHere = lanRefusedLine(status.lan?.refused);
  if (refusedHere) out.push(`this network: ${refusedHere}`);
  if (answeredHere) out.push(`this network: ${answeredHere}`);
  const knownHere = status.lan ? lanKnownAsLine((status.lan as { key?: string }).key) : null;
  if (knownHere) out.push(`this network: ${knownHere}`);
  if (status.lan?.only) out.push(`this network: ${lanOnlyLine(lanNear(status.providers ?? []).length)}`);
  const hintPeers = status.lan ? lanHintLine(lanNear(status.providers ?? []).length, !!status.lan.first, !!status.lan.only) : null;
  if (hintPeers) out.push(`this network: ${hintPeers}`);
  const holderPeers = status.lan ? lanHolderLine((status.lan as { holderHere?: { name: string; off: number }[] }).holderHere) : null;
  if (holderPeers) out.push(`this network: ${holderPeers}`);
  const sharesRefused = status.lan ? lanShareRefusedLine(status.lan as { sharedRefused?: number; sharedUnlisted?: number }) : null;
  if (sharesRefused) out.push(`this network: ${sharesRefused}`);
  const keptFrom = lanKeptFromLine(status.peers ?? []);
  if (keptFrom) out.push(`this network: ${keptFrom}`);
  const letIn = lanLetInLine(status.peers ?? []);
  if (letIn) out.push(`this network: ${letIn}`);
  const nearCount = status.lan ? nearAnsweredLine((status.lan as { near?: { asked: number; here: number } }).near) : null;
  if (nearCount) out.push(`this network: ${nearCount}`);
  const nearPeers = status.lan ? nearHintLine(lanNear(status.providers ?? []).length, !!status.lan.first, !!status.lan.only) : null;
  if (nearPeers) out.push(`this network: ${nearPeers}`);
  const mcpNearPeers = status.lan ? mcpNearHintLine(lanNear(status.providers ?? []).length, !!status.lan.first, !!status.lan.only) : null;
  if (mcpNearPeers) out.push(`this network: ${mcpNearPeers}`);
  if (status.lan?.first) out.push(`this network: ${lanFirstLine(lanNear(status.providers ?? []).length)}`);
  const heardRouters = status.lan ? lanRoutersLine(status.lan.routers ?? [], !!status.lan.peers) : null;
  if (heardRouters) out.push(`this network: ${heardRouters}`);
  if (status.lanAnnouncing) out.push(`this network: ${lanAnnouncingLine(status.lanAnnouncing)}`);
  const map = mapLine(status.providers ?? []);
  if (map) out.push(map);
  if (status.discovery === 'peers') out.push('the listings came from the peers\u2019 notes, each checked on chain');
  else if (status.discovery === 'record') out.push(RECORD_LINE);
  else if (status.discovery === 'lan') out.push(LAN_LISTINGS_LINE);
  else if (status.rpcLeftOut) out.push(rpcLeftOutLine(status.rpcLeftOut));
  out.push(...foundThroughPeers(status.providers ?? []));
  out.push(...foundThroughNodes(status.providers ?? []));
  const vouches = (status as { vouches?: VouchRow[] }).vouches ?? [];
  if (vouches.length) out.push(`nodes naming nodes (/orrery/known): ${vouches.length} node${vouches.length === 1 ? ' names' : 's name'} others`, ...vouchLines(vouches));
  return out;
}

/** How many of the nodes a router names are already on this router's map, and how many it would bring. */
export function newToMapLine(named: string[], mine: Set<string>): string {
  const all = [...new Set(named)];
  const fresh = all.filter((a) => !mine.has(a)).length;
  const have = all.length - fresh;
  if (!fresh) return all.length === 1 ? 'the node it names is on your map already' : `all ${all.length} nodes it names are on your map already`;
  return `${!have ? (all.length === 1 ? 'the node it names is' : `all ${all.length} nodes it names are`) : `${fresh} of the ${all.length} nodes it names ${fresh === 1 ? 'is' : 'are'}`} not on your map yet${have ? ` (${have} already ${have === 1 ? 'is' : 'are'})` : ''}: once added, your router reads ${fresh === 1 ? 'it' : 'each'} on chain and keeps ${fresh === 1 ? 'it only if it is a listing' : 'only the ones that are listings'}`;
}

/** `orrery peers --check <url[#key]>`: what this router would make of a router before it is added as a peer, from its
 * notes and its /orrery/peers as they came back (or why nothing did). Ok is false when its notes would be refused or it
 * did not answer. Nothing is kept. With `mine` (the listings on the local router's map), it also says how many of the
 * nodes it names are new to that map. */
export function peerCheck(target: string, notes: unknown, intros: unknown = null, now = Date.now(), mine: Set<string> | null = null): { ok: boolean; lines: string[] } {
  const [base, pinned] = target.split('#');
  const url = base.replace(/\/$/, '');
  if (typeof notes === 'string') return { ok: false, lines: [`${url}: no notes (${notes}); a router shares them only when started with --share-notes`] };
  const read = readPeerNotes(notes, pinned || undefined, now);
  if ('refused' in read) return { ok: false, lines: [`${url}: its notes would be refused: ${read.refused}`] };
  const at = (notes as { at?: number }).at ?? now;
  const ago = Math.max(0, Math.round((now - at) / 1000));
  const who = read.signed && read.by ? `signed by ${read.by.slice(0, 4)}\u2026${read.by.slice(-4)}` : 'unsigned';
  const lines = [`${url}: answers, ${who}, notes on ${read.nodes.length} node${read.nodes.length === 1 ? '' : 's'}, written ${ago} s ago`];
  if (pinned) lines.push(`pinned to ${pinned.slice(0, 4)}\u2026${pinned.slice(-4)}: its notes are signed by that key`);
  else if (!read.signed) lines.push('unsigned: shown beside your record, but --trust-peers will not count them');
  const port = readRelayPort(intros);
  const open = readRelayOpen(intros);
  const lane = readRelayHolders(intros) === true;
  const onlyHolders = readRelayHoldersOnly(intros) === true;
  const busy = [open !== null ? `${open} open now` : '', onlyHolders ? 'for $OREY holders only' : '', readRelayFull(intros) ? (lane ? 'full for today, $OREY holders still ride' : 'full for today') : lane ? 'keeps a lane for $OREY holders past its daily limit' : ''].filter(Boolean).join(', ');
  lines.push(port ? `relays on port ${port}${busy ? ` (${busy})` : ''}, usable as --proxy http://<its host>:${port}` : 'runs no relay');
  const named = readIntroductions(intros);
  lines.push(intros === null ? 'introduces no routers (no /orrery/peers)' : `introduces ${named.length} router${named.length === 1 ? '' : 's'}${named.length ? ', read with --meet-peers' : ''}`);
  lines.push(read.signed && read.by ? `add it with: --peer ${url}#${read.by}` : `add it with: --peer ${url} (unsigned, so it cannot be pinned)`);
  if (mine && read.nodes.length) lines.push(newToMapLine(read.nodes.map((n) => n.address), mine));
  return { ok: true, lines };
}
