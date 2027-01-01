// What the router knows about the network: every Provider account on chain, plus the price manifest each node
// serves, kept only if its sha256 matches the hash the provider's wallet put on chain.
import { loadWatched, saveWatched, type Watched } from './watched.ts';
import { ENCLAVE_KEY_MOVED } from './enclave-moved.ts';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { pledgeKept, verifyReceipt, type BurnReceipt, type ParsedTx } from '../burn.ts';
import { Connection, PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import { ACCOUNT, decodeConfig, decodeProvider, pda, programId, TEE_KINDS, type ProviderAccount } from '../chain/program.ts';
import { firmwareFloor, verifySnp, type Firmware } from '../tee/snp.ts';
import { tdxFmspc, verifyTdx } from '../tee/tdx.ts';
import { checkSource, sourceName, sourceRefusal, type ImageSource } from '../tee/source.ts';
import { fetchCrls } from '../tee/crl.ts';
import { fetchTcbInfo } from '../tee/tcb.ts';
import { ed25519Verify, home, writePrivate } from '../keys.ts';
import { readTrips } from '../spend.ts';
import { FROM_HEADER, markIn } from '../place.ts';
import { insideMessage, mlkemFrom, mlkemMessage, wireMessage } from '../seal.ts';
import { checkManifest, holderHoursLastEnd, holderHoursText, holdersFirstNow, holdersFirstView, holdersWindowUntil, manifestHash, modelsFirstPending, utcMinute, type Manifest, type ModelOffer, type Weights, type WeightsSeen } from '../manifest.ts';
import { TICKER } from '../brand.ts';
import { addLanNode, fetchNode, setLanNodes } from '../proxy.ts';
import { roomSaid } from './doors.ts';
import { beaconSigned, type Beacon } from '../lan.ts';
import { readKnown } from '../known.ts';
import { drop } from '../sse.ts';
import { heldReport, type HeldReport } from './reports.ts';
import { routerVerdict } from '../tee/full-check.ts';
import { checkEvidence, type EnclavedVerdict } from '../tee/enclaved.ts';
import { behindEntry, readPapers, sellsFrom, type Behind } from './behind.ts';
import { holdFirstImage, imageChangedReason, loadFirstImages, type HeldImage } from './first-image.ts';
import { readNoTools } from '../provider/tools.ts';

/** `vcek` is the chip's certificate (DER, base64) that an AMD SEV-SNP node serves next to its report. */
export type Attestation = { kind: number; measurement: string; enclaveKey: string; report: string; reportHash: string; vcek?: string; source?: string; build?: unknown; buildRoots?: { fulcio: string[]; rekor: string } };

export type ProviderEntry = {
  address: string;
  account: ProviderAccount;
  manifest: Manifest | null;
  /** The price list as the node listed it, kept while its holders-first window is open: when the window ends, the
   * router opens the node to every wallet from this list, without asking the node for it again. */
  listedManifest?: Manifest;
  problem: string | null;
  checkedAt: number;
  /** Where a node that is reached through another one dialed in from: the mark its carrier gives that network (place.ts). */
  from?: string;
  tee: { verified: boolean; dev: boolean; reason: string; enclaveKey: Buffer; unchecked?: string[]; held?: HeldImage | null; source?: ImageSource | null } | null;
  /** When this router last checked the node's enclave report itself (checkTee); unset before the first check. */
  teeAt?: number;
  /** The signed hardware report the node served at that check, kept when it hashed to the report hash on chain. */
  teeReport?: HeldReport;
  /** The node is on this router's own network: it said so on --lan-listen, signed with the node key on its listing, so
   * its requests go to `url` there and `listed` is the address on chain. Null or unset for a node reached as listed. */
  lan?: { url: string; listed: string } | null;
  /** What the node's /health last said about its model server; unset until checked or for nodes that do not say. */
  upstream?: 'up' | 'down';
  /** Since when it says that the model server does not answer. */
  downAt?: number;
  /** How long the node's /health took to answer, and when, at the last check that got an answer. */
  healthMs?: number;
  /** The models that cannot use tools there, as its /health says, or as it said when it turned such a request away. */
  noTools?: string[];
  /** The slots the node keeps for $OREY holders, as its /health says: so many of its answering slots. */
  holderSlots?: { kept: number; of: number };
  /** How many questions the node says it answers at the same time, holders' slots not counted (doors.ts). Unset: it has
   * not said, and is asked one at a time. */
  room?: number;
  healthAt?: number;
  /** When this router last asked for its /health, answered or not. */
  askedAt?: number;
  /** The enclaves behind this node whose models it sells and cannot read, each a seller of its own (behind.ts). */
  behind?: ProviderEntry[];
  /** On such a seller: whose enclave it is, and the release its image was built at. */
  enclaved?: Behind;
  /** What the node's /health last said about the enclave behind it. */
  enclaveUp?: 'up' | 'down';
  /** When this router's health checks of the node first went unanswered, until one is answered again. */
  unansweredAt?: number;
  /** The node's own encryption key for requests on the wire, kept only if the node key on chain signed it. Null when
   * the node has none (an older node); requests to it travel as plain JSON inside TLS. */
  wire?: Buffer | null;
  /** The ML-KEM key it keeps beside that one, signed as well. A request is then sealed to both, and stays shut unless both
   * can be undone. Null for a node older than 1.20.0. */
  wireMlkem?: Buffer | null;
  /** The node said (on /v1/wire, signed with its node key) that it reads the channel and the voucher from inside the
   * sealed body, now or at some earlier read by this router (see Registry.pins). */
  wireInside?: boolean;
  /** The node's burn pledge and how much of it this router has verified on chain itself. */
  burn?: { share: number; spent: bigint; burned: bigint; receipts: number; kept: number; checkedAt: number };
};

/** What this router asks of an enclave beyond a valid report: which images, how old the chip's firmware may be
 * (AMD: a floor you set; Intel: whether a platform Intel lists as out of date is still accepted). */
export type TeePolicy = { allowDev: boolean; measurements: string[]; minFirmware?: Firmware | null; allowOutdated?: boolean; verifier?: (a: Attestation, p: ProviderAccount) => Promise<boolean>; trustFirst?: boolean; fullCheck?: boolean; sources?: string[]; anyImage?: boolean };

/** A node's /v1/wire answer, read: the wire key if the node key on its listing signed it, and whether the node reads
 * payment inside the seal, which counts only with the node key's signature over that too, as does its ML-KEM key. */
export type Wire = { key: Buffer; inside: boolean; mlkem: Buffer | null; /** The mark of a carrier (place.ts). */ from?: string };
export function readWire(j: { key?: string; sig?: string; inside?: boolean; insideSig?: string; mlkem?: unknown; mlkemSig?: unknown }, nodeKey: PublicKey): Wire | null {
  const key = Buffer.from(j.key ?? '', 'hex'), sig = Buffer.from(j.sig ?? '', 'hex');
  if (key.length !== 32 || !ed25519Verify(nodeKey.toBytes(), wireMessage(key), sig)) return null;
  const insideSig = Buffer.from(j.insideSig ?? '', 'hex');
  const ek = mlkemFrom(j.mlkem), mlkemSig = Buffer.from(typeof j.mlkemSig === 'string' ? j.mlkemSig : '', 'hex');
  const mlkem = ek && mlkemSig.length === 64 && ed25519Verify(nodeKey.toBytes(), mlkemMessage(key, ek), mlkemSig) ? ek : null;
  return { key, inside: j.inside === true && insideSig.length === 64 && ed25519Verify(nodeKey.toBytes(), insideMessage(key), insideSig), mlkem };
}

const isNodeKey = (k: unknown): k is string => {
  if (typeof k !== 'string') return false;
  try {
    return new PublicKey(k).toBase58() === k;
  } catch {
    return false;
  }
};

/** A router's pin file read: the node keys in it, and whether it was there and could not be read whole (cut off, or
 * not a list of node keys). The keys that do read are kept either way. */
export function readPinFile(path?: string): { pins: Set<string>; unreadable: boolean } {
  if (!path || !existsSync(path)) return { pins: new Set(), unreadable: false };
  try {
    const j = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    if (!j || typeof j !== 'object' || Array.isArray(j)) return { pins: new Set(), unreadable: true };
    const inside = (j as { inside?: unknown }).inside;
    if (inside === undefined) return { pins: new Set(), unreadable: false };
    if (!Array.isArray(inside)) return { pins: new Set(), unreadable: true };
    const keys = inside.filter(isNodeKey);
    return { pins: new Set(keys), unreadable: keys.length !== inside.length };
  } catch {
    return { pins: new Set(), unreadable: true };
  }
}

/** The node keys a router keeps to (see Registry.pins), as saved in its pin file; empty when there is none or it cannot be read. */
export function readPins(path?: string): Set<string> {
  return readPinFile(path).pins;
}

/** The nodes a router's own record of answers shows it paid inside the seal, by address. */
export function paidInside(tripsPath?: string): Set<string> {
  return new Set(tripsPath ? readTrips(tripsPath).filter((t) => (t as { inside?: boolean }).inside === true && typeof t.provider === 'string').map((t) => t.provider) : []);
}

/** What a router says once when its pin file could not be read: where it kept it, and what it keeps to instead. */
export function pinsUnreadableLine(path: string, keptAs: string, recorded: number): string {
  const head = `${path} could not be read whole, so it is kept as ${keptAs}`;
  if (!recorded) return `${head}; this router has no record of paying a node inside the seal, so it keeps to each node again from that node's next signed answer`;
  return `${head}; this router's own record of answers shows ${recorded} node${recorded === 1 ? '' : 's'} it paid inside the seal, and it keeps payment inside for ${recorded === 1 ? 'it' : 'them'} again from its next read of the map, nothing sent in the clear`;
}

/** An RPC that will not list the program, and nothing else naming a listing yet: what failed, and how a router gets its
 * first map from another router. */
export function nothingToReadLine(why: string): string {
  return `${why}; no peer router or record of this router names a listing yet, so there is nothing to read one by one. Start the router with --peer <url>#<key> to read another router's notes (orrery peers --check <url> reads it first), or use an RPC that serves getProgramAccounts`;
}

/** Listings the RPC's list of the program left out that the peers named and the chain confirmed. */
/** "Dawn Works is open to every wallet now: it kept its models for $OREY holders first until 12 Dec 00:00 UTC" */
export const openedLine = (name: string, until: string, hours?: { from: string; to: string }): string =>
  hours
    ? `${name} is open to every wallet now, until its holder hours come back: it keeps every model for $${TICKER} holders ${holderHoursText(hours)}`
    : `${name} is open to every wallet now: it kept its models for $${TICKER} holders first until ${utcMinute(until)}`;

/** "Dawn Works opens qwen3-8b to every wallet now: it kept it for $OREY holders first until 12 Dec 00:00 UTC" */
export const modelOpenedLine = (name: string, model: string, until: string): string =>
  `${name} opens ${model} to every wallet now: it kept it for $${TICKER} holders first until ${utcMinute(until)}`;

/** The models a view of a list marks for holders only, as one key. */
const keptKey = (m: Manifest | null | undefined): string => (m?.models ?? []).filter((o) => o.holdersOnly).map((o) => o.id).join('\n');

export function rpcLeftOutLine(n: number): string {
  return `${n} listing${n === 1 ? '' : 's'} this RPC's list of the program left out, named by peer routers and read on chain one by one: the router uses ${n === 1 ? 'it' : 'them'} too`;
}

/** How often a router asks one node which other nodes it names (/orrery/known), and how many nodes it asks per refresh. */
export const KNOWN_EVERY_MS = 10 * 60_000;
export const KNOWN_READS = 32;

/** How often a router that reads the list from Solana seldom asks the nodes that were off whether they are back. */
export const LOOK_AGAIN_SECS = 120;

/** What an address says when it answers for a node that is not there: the page of whatever stands in front of it, or the
 * node it is reached through saying that it has gone. */
async function notItself(r: Response): Promise<string> {
  let why: unknown;
  try {
    why = ((await r.json()) as { error?: { message?: unknown } } | null)?.error?.message;
  } catch {
    why = null;
  }
  const said = typeof why === 'string' ? why.replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ').trim().slice(0, 120) : '';
  return `not answering: its address says ${r.status}${said ? ` (${said})` : ''}`;
}

/** How long a node's address on this router's own network is passed over after it stopped answering there. */
export const LAN_DOWN_MS = 5 * 60_000;

export class Registry {
  entries = new Map<string, ProviderEntry>();
  /** Listing addresses peer routers named (their notes), for an RPC that will not list the program's accounts. */
  peerListings?: () => string[];
  /** How the last refresh found the listings: the program's accounts listed by the RPC, or the peers' addresses read
   * one by one and checked on chain. */
  discovery: 'chain' | 'peers' | 'record' | 'lan' | null = null;
  /** What nodes on this router's own network said (--lan-listen): where each listing can be reached there, believed only
   * with the signature of the node key on that listing. */
  lanBeacons?: () => Beacon[];
  /** The listings this router has only because a node on its own network named itself, read on chain by address. */
  fromLan = new Set<string>();
  /** The listings this router has only because a node it knows named them (/orrery/known), read on chain by address: a
   * node can point at listings, never make one up. */
  fromNodes = new Set<string>();
  /** What each node named at /orrery/known, and when it was asked. */
  private known = new Map<string, { at: number; named: string[] }>();

  /** The nodes (listing addresses) that name this listing at /orrery/known, as last asked. */
  namedBy(address: string): string[] {
    return [...this.known].filter(([, k]) => k.named.includes(address)).map(([by]) => by);
  }

  /** Which listed node names which others at /orrery/known, as last asked: nodes that name none are left out. */
  /** Whether an address was read on chain lately and is not a listing (it is read again after ten minutes). */
  isAbsent(address: string, now = Date.now()): boolean {
    return (this.absentUntil.get(address) ?? 0) > now;
  }

  vouches(): { by: string; named: string[] }[] {
    return [...this.known].filter(([by, k]) => k.named.length && this.entries.has(by)).map(([by, k]) => ({ by, named: [...k.named] }));
  }
  /** Nodes whose address on this network stopped answering this router's health checks, with until when that address is
   * passed over: the node is reached as listed on chain meanwhile, whatever its beacons still say. */
  private lanDown = new Map<string, number>();
  private lanUnsigned = new Set<string>();
  private lanUnsignedNext = new Set<string>();
  /** Told when a node stops answering at its address on this network (the router logs it and refreshes soon). */
  onLanDown?: (e: ProviderEntry) => void;

  /** How long more a node's address on this network is passed over, in ms; 0 when it is not. */
  lanDownFor(address: string, now = Date.now()): number {
    return Math.max(0, (this.lanDown.get(address) ?? 0) - now);
  }
  /** Listings the RPC's list of the program left out that peer routers named and the chain confirmed: an RPC that drops a
   * listing (behind, or leaving it out) cannot hide a node the peers have seen. */
  rpcLeftOut = 0;
  /** The listings this router has only because peer routers named them: all of them when the RPC will not list the
   * program, the ones its list left out otherwise. */
  throughPeers = new Set<string>();
  /** The listings this router has only from its own record of the nodes it watched before (kept across restarts), not
   * from the RPC's list and not named by a peer: a node it has used does not vanish because an RPC stopped listing it. */
  fromRecord = new Set<string>();
  /** Addresses a peer named that the chain did not hold as a listing, with when to read them again: a closed listing a
   * peer still remembers costs one read every ten minutes, not one each refresh. */
  private absentUntil = new Map<string, number>();
  refreshedAt = 0;
  /** Node keys that have shown this router a signed wire key that reads payment inside. A router keeps to that: when the
   * flag or the wire key later goes missing (as a hosting platform in front of the node could make it), it keeps
   * payment inside, and it does not send that node a request in the clear. Kept in `pinPath` across restarts. */
  private pins = new Set<string>();

  /** --trust-first-image without a home folder to keep them in: the images held, until the router stops. */
  private firstHeld = new Map<string, HeldImage>();

  /** Addresses this router's record shows it paid inside the seal, kept to again when the next read of the map names
   * their node keys: set only when the pin file could not be read. */
  private pinsOnRecord = new Set<string>();
  /** The line to say once when the pin file could not be read, or null. */
  readonly pinsLine: string | null = null;

  constructor(private conn: Connection, private tee: TeePolicy, private pinPath?: string, private watchPath?: string, private firstPath?: string, tripsPath?: string) {
    const read = readPinFile(pinPath);
    this.pins = read.pins;
    if (read.unreadable && pinPath) {
      const keptAs = `${pinPath}.unreadable`;
      try {
        renameSync(pinPath, keptAs);
      } catch {
        // Left where it is: the next pin written takes its place.
      }
      this.pinsOnRecord = paidInside(tripsPath);
      this.pinsLine = pinsUnreadableLine(pinPath, keptAs, this.pinsOnRecord.size);
    }
    this.watch = loadWatched(watchPath);
  }

  /** Keeps to a node the router's record shows it paid inside the seal, now that the map names its node key. */
  keepOnRecord(address: string, nodeKey: string): void {
    if (this.pinsOnRecord.delete(address)) this.pin(nodeKey);
  }

  /** Whether this node has shown this router a signed wire key that reads payment inside. */
  pinned(address: string): boolean {
    const e = this.entries.get(address);
    return !!e && this.pins.has(e.account.nodeKey.toBase58());
  }

  private pin(nodeKey: string): void {
    if (this.pins.has(nodeKey)) return;
    this.pins.add(nodeKey);
    if (!this.pinPath) return;
    writePrivate(this.pinPath, JSON.stringify({ inside: [...this.pins] }, null, 1));
  }

  /** Who hears that a node's holders-first window ended and it is open to every wallet now: the router's console. */
  onOpened: ((e: ProviderEntry, until: string, model?: string) => void) | null = null;
  /** Called once when the claim on chain of an enclave this router verified runs out between two refreshes, with when. */
  onLapsed: ((e: ProviderEntry, ended: string) => void) | null = null;
  /** Nodes that answered 409 enclave_key since the read of the map that last checked them: the next read says how each came out. */
  keyMoved = new Set<string>();
  private openedSaid = new Set<string>();

  /** Opens to every wallet each node whose holders-first window or holder hours have ended, from the list it was read
   * with, and keeps a node for holders again when its holder hours come back the next day. Run on every refresh and
   * every health check, so a node opens and closes on this router within half a minute of its hours, with nothing
   * asked of the node or the chain. */
  openEndedWindows(now = Date.now()): ProviderEntry[] {
    const opened: ProviderEntry[] = [];
    for (const e of this.entries.values()) {
      const listed = e.listedManifest;
      if (!listed) continue;
      const view = holdersFirstView(listed, now);
      if (holdersWindowUntil(listed, now)) {
        if (keptKey(e.manifest) !== keptKey(view)) e.manifest = view;
        continue;
      }
      if (!listed.holderHours && !modelsFirstPending(listed, now)) e.listedManifest = undefined;
      const before = keptKey(e.manifest);
      if (before === keptKey(view)) continue;
      const still = new Set(keptKey(view).split('\n'));
      const openedNow = before.split('\n').filter((id) => id && !still.has(id));
      e.manifest = view;
      if (!openedNow.length) continue;
      opened.push(e);
      const nodeEnded = [listed.holdersFirstUntil, listed.holderHours ? holderHoursLastEnd(listed.holderHours, now) : undefined]
        .filter((t): t is string => !!t && Date.parse(t) <= now)
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
      const ownEnded = (id: string): string | null => {
        const t = listed.models.find((o) => o.id === id)?.holdersFirstUntil;
        return t && Date.parse(t) <= now && (!nodeEnded || Date.parse(t) > Date.parse(nodeEnded)) ? t : null;
      };
      if (openedNow.some((id) => !ownEnded(id))) {
        const ended = nodeEnded ?? new Date(now).toISOString();
        const said = `${e.address}|${ended}`;
        if (!this.openedSaid.has(said)) {
          this.openedSaid.add(said);
          this.onOpened?.(e, ended);
        }
      }
      for (const id of openedNow) {
        const ended = ownEnded(id);
        if (!ended) continue;
        const said = `${e.address}|${id}|${ended}`;
        if (!this.openedSaid.has(said)) {
          this.openedSaid.add(said);
          this.onOpened?.(e, ended, id);
        }
      }
    }
    return opened;
  }

  async refresh(): Promise<void> {
    this.openEndedWindows();
    const accounts = await this.listings();
    const seen = new Set<string>();
    const unsigned = new Set<string>();
    this.lanUnsignedNext = unsigned;
    await Promise.all(
      accounts.map(async ({ pubkey, account }) => {
        const address = pubkey.toBase58();
        seen.add(address);
        let p: ProviderAccount;
        try {
          p = decodeProvider(account.data);
        } catch {
          return;
        }
        this.entries.set(address, await this.read(address, p));
      }),
    );
    for (const k of [...this.entries.keys()]) if (!seen.has(k)) this.entries.delete(k);
    this.openEndedWindows();
    if (this.lanBeacons) setLanNodes([...this.entries.values()].flatMap((e) => (e.lan ? [e.lan.url] : [])));
    this.lanUnsigned = unsigned;
    this.refreshedAt = Date.now();
  }

  /** Asks the nodes that did not answer when the list was last read once more, with what Solana said of them then, so one
   * that is back is used again without waiting for the next reading. It reads nothing from Solana. The ones that are back
   * come back by address. */
  async lookAgain(): Promise<string[]> {
    const off = [...this.entries.values()].filter((e) => e.account.active && (e.problem || !e.manifest));
    const back = await Promise.all(off.map(async (was) => {
      const now = await this.read(was.address, was.lan ? { ...was.account, endpoint: was.lan.listed } : was.account);
      // The list may have been read again meanwhile, and what it says is newer.
      if (this.entries.get(was.address) !== was) return null;
      this.entries.set(was.address, now);
      return now.manifest && !now.problem ? was.address : null;
    }));
    return back.filter((a): a is string => !!a);
  }

  /** One node, from its account: its price list held to the hash there, its keys and its enclave. */
  private async read(address: string, p: ProviderAccount): Promise<ProviderEntry> {
    // A node on this router's own network is reached there: the same node (the manifest it serves there must still
    // match the hash on chain, and its wire key the node key's signature), only nearer.
    const listed = p.endpoint;
    const near = p.active ? this.lanUrl(address, p.nodeKey) : null;
    if (near) {
      addLanNode(near);
      p = { ...p, endpoint: near };
    }
    const prev = this.entries.get(address);
    const same = prev && prev.account.manifestHash.equals(p.manifestHash) && prev.account.endpoint === p.endpoint && prev.manifest && Date.now() - prev.checkedAt < 10 * 60_000;
    const entry: ProviderEntry = same ? { ...prev!, account: p } : { address, account: p, manifest: null, problem: null, checkedAt: Date.now(), tee: null };
    // A rebuilt entry keeps what this router last saw of the node's health while it is still at the same address: the
    // next health check is up to half a minute away, and a node known to be down must stay skipped until then.
    if (!same && prev && prev.account.endpoint === p.endpoint) {
      entry.upstream = prev.upstream;
      entry.downAt = prev.downAt;
      entry.askedAt = prev.askedAt;
      entry.healthMs = prev.healthMs;
      if (prev.noTools) entry.noTools = prev.noTools;
      if (prev.room) entry.room = prev.room;
      entry.healthAt = prev.healthAt;
      entry.unansweredAt = prev.unansweredAt;
    }
    if (!same && p.active) {
      try {
        const r = await fetchNode(`${p.endpoint.replace(/\/$/, '')}/v1/manifest`, { timeoutMs: 4_000 });
        if (!r.ok) throw new Error(await notItself(r));
        const bytes = Buffer.from(await r.arrayBuffer());
        if (!manifestHash(bytes).equals(p.manifestHash)) throw new Error('manifest does not match the hash on chain');
        const m = checkManifest(JSON.parse(bytes.toString('utf8')));
        if (m.authority !== p.authority.toBase58()) throw new Error('manifest names another wallet');
        entry.manifest = holdersFirstView(m);
        entry.listedManifest = holdersFirstNow(m) || m.holderHours || modelsFirstPending(m) ? m : undefined;
      } catch (err) {
        entry.problem = (err as Error).message;
      }
    }
    entry.lan = near ? { url: near, listed } : null;
    entry.tee = await this.checkTee(entry);
    entry.teeAt = Date.now();
    entry.behind = await this.checkBehind(entry);
    this.keepOnRecord(address, p.nodeKey.toBase58());
    // A node that showed a signed wire key before and has none now is asked again on every refresh, not only when
    // its listing changes: until then nothing goes to it in the clear.
    if (p.active && (!same || (!entry.wire && this.pins.has(p.nodeKey.toBase58())))) {
      const w = await this.wireKey(p, entry.manifest?.inside === true);
      entry.wire = w?.key ?? null;
      entry.from = w?.from;
      entry.wireMlkem = w?.mlkem ?? null;
      entry.wireInside = !!w?.inside;
    }
    return entry;
  }

  /** Every listing on chain. Many RPCs refuse getProgramAccounts (it reads the whole program); when this one does and
   * peer routers have named listings, those addresses are read one by one (getMultipleAccountsInfo, which every RPC
   * serves) and each is kept only if the program owns it and it reads as a listing: a peer can point at listings,
   * never make one up. When the RPC does list the program, the listings the peers named that its list left out are read
   * the same way and added. The listings this router recorded before (its own record of the nodes it watched) are read
   * the same way too, so with no peers it still finds the nodes it knew. */
  private async listings(): Promise<readonly { pubkey: PublicKey; account: { data: Buffer } }[]> {
    let all: readonly { pubkey: PublicKey; account: { data: Buffer } }[];
    const peerNamed = this.named();
    const byPeers = new Set(peerNamed.map((k) => k.toBase58()));
    const lanNamed = this.lanNamed().filter((k) => !byPeers.has(k.toBase58()));
    const byLan = new Set(lanNamed.map((k) => k.toBase58()));
    const candidates = [...peerNamed, ...lanNamed, ...this.recorded().filter((k) => !byPeers.has(k.toBase58()) && !byLan.has(k.toBase58()))];
    const sort = (got: { pubkey: PublicKey }[]) => {
      this.throughPeers = new Set(got.map((x) => x.pubkey.toBase58()).filter((a) => byPeers.has(a)));
      this.fromLan = new Set(got.map((x) => x.pubkey.toBase58()).filter((a) => byLan.has(a)));
      this.fromRecord = new Set(got.map((x) => x.pubkey.toBase58()).filter((a) => !byPeers.has(a) && !byLan.has(a)));
    };
    this.fromNodes = new Set();
    try {
      all = await this.conn.getProgramAccounts(programId(), { filters: [{ memcmp: { offset: 0, bytes: bs58.encode(ACCOUNT.Provider) } }] });
    } catch (e) {
      if (!candidates.length) throw new Error(nothingToReadLine((e as Error).message));
      const out = await this.readNamed(candidates);
      sort(out);
      this.discovery = this.throughPeers.size || (!this.fromLan.size && !this.fromRecord.size) ? 'peers' : this.fromLan.size ? 'lan' : 'record';
      this.rpcLeftOut = 0;
      return this.withNodesNamed(out);
    }
    this.discovery = 'chain';
    // The listings the RPC's list did not have are read by address, so one RPC is never the whole map.
    const have = new Set(all.map((a) => a.pubkey.toBase58()));
    const now = Date.now();
    const left = candidates.filter((k) => !have.has(k.toBase58()) && (this.absentUntil.get(k.toBase58()) ?? 0) <= now);
    const extra = left.length ? await this.readNamed(left).catch(() => null) : [];
    if (!extra) return this.withNodesNamed(all);
    if (left.length && extra.length < left.length) {
      const found = new Set(extra.map((x) => x.pubkey.toBase58()));
      for (const k of left) if (!found.has(k.toBase58())) this.absentUntil.set(k.toBase58(), now + 10 * 60_000);
    }
    sort(extra);
    this.rpcLeftOut = this.throughPeers.size;
    return this.withNodesNamed(extra.length ? [...all, ...extra] : all);
  }

  /** The listings found so far, and the ones the nodes among them name at /orrery/known that are not among them yet, each
   * read on chain by address. A node is asked at most every KNOWN_EVERY_MS, at most KNOWN_READS of them a refresh. */
  private async withNodesNamed(got: readonly { pubkey: PublicKey; account: { data: Buffer } }[]): Promise<readonly { pubkey: PublicKey; account: { data: Buffer } }[]> {
    const now = Date.now();
    const asked = got.flatMap(({ pubkey, account }) => {
      try {
        const p = decodeProvider(account.data);
        const address = pubkey.toBase58();
        return p.active ? [{ address, endpoint: this.entries.get(address)?.account.endpoint ?? p.endpoint }] : [];
      } catch {
        return [];
      }
    }).slice(0, KNOWN_READS);
    await Promise.all(asked.map(async ({ address, endpoint }) => {
      const k = this.known.get(address);
      if (k && now - k.at < KNOWN_EVERY_MS) return;
      const named = await fetchNode(`${endpoint.replace(/\/$/, '')}/orrery/known`, { timeoutMs: 3_000 }).then((r) => (r.ok ? r.json() : (drop(r), null))).then(readKnown).catch(() => [] as string[]);
      this.known.set(address, { at: now, named });
    }));
    const have = new Set(got.map((x) => x.pubkey.toBase58()));
    const namedAll = new Set([...this.known.values()].flatMap((k) => k.named));
    // A listing the RPC left out that this router also had in its own record counts as found by nodes when a node names
    // it now: a node vouching for it today says more than the router having watched it before.
    const recordNamed = [...this.fromRecord].filter((a) => namedAll.has(a));
    this.fromNodes = new Set(recordNamed);
    const fresh = [...namedAll].filter((a) => !have.has(a) && (this.absentUntil.get(a) ?? 0) <= now);
    if (!fresh.length) return got;
    const keys = fresh.flatMap((a) => { try { return [new PublicKey(a)]; } catch { return []; } });
    const more = await this.readNamed(keys).catch(() => null);
    if (!more) return got;
    const found = new Set(more.map((x) => x.pubkey.toBase58()));
    for (const a of fresh) if (!found.has(a)) this.absentUntil.set(a, now + 10 * 60_000);
    this.fromNodes = new Set([...found, ...recordNamed]);
    return [...got, ...more];
  }

  /** The listing addresses in this router's own record of the nodes it watched, each a valid key. */
  private recorded(): PublicKey[] {
    return [...this.watch.keys()].flatMap((a) => { try { return [new PublicKey(a)]; } catch { return []; } });
  }

  /** The listing addresses nodes on this router's own network named, each a valid key, once. */
  private lanNamed(): PublicKey[] {
    return [...new Set((this.lanBeacons?.() ?? []).map((b) => b.listing))].flatMap((a) => { try { return [new PublicKey(a)]; } catch { return []; } });
  }

  /** The URL on this router's own network a node said it is at, when the node key on its listing signed that and it is recent. */
  private lanUrl(address: string, nodeKey: PublicKey): string | null {
    if (this.lanDownFor(address) > 0) return null;
    const b = (this.lanBeacons?.() ?? []).find((x) => x.listing === address);
    if (b && !beaconSigned(b, nodeKey)) this.lanUnsignedNext.add(address);
    return b && beaconSigned(b, nodeKey) ? b.url : null;
  }

  /** Listings on chain whose beacon on this network was not signed by the node key on the listing (copied, or forged),
   * as of the last refresh: their requests are not sent to the address the beacon gave. */
  lanUnsignedNow(): string[] {
    return [...this.lanUnsigned];
  }

  /** The listing addresses peer routers named, each a valid key, once. */
  private named(): PublicKey[] {
    return [...new Set(this.peerListings?.() ?? [])].flatMap((a) => { try { return [new PublicKey(a)]; } catch { return []; } });
  }

  /** Reads named addresses by address (getMultipleAccountsInfo, which every RPC serves) and keeps each only if the program
   * owns it and it reads as a listing: a peer can point at listings, never make one up. */
  private async readNamed(named: PublicKey[]): Promise<{ pubkey: PublicKey; account: { data: Buffer } }[]> {
    const out: { pubkey: PublicKey; account: { data: Buffer } }[] = [];
    for (let i = 0; i < named.length; i += 100) {
      const keys = named.slice(i, i + 100);
      const infos = await this.conn.getMultipleAccountsInfo(keys);
      infos.forEach((info, j) => {
        if (info && info.owner.equals(programId()) && Buffer.from(info.data).subarray(0, ACCOUNT.Provider.length).equals(Buffer.from(ACCOUNT.Provider))) out.push({ pubkey: keys[j], account: { data: Buffer.from(info.data) } });
      });
    }
    return out;
  }

  /** The key a node wants requests encrypted to, accepted only with a signature from the node key on its listing. */
  /** Reads a node's wire key again, after the node said a request was encrypted to a key it no longer holds. */
  async refreshWire(address: string): Promise<void> {
    const e = this.entries.get(address);
    if (!e) return;
    const w = await this.wireKey(e.account, e.manifest?.inside === true);
    e.wire = w?.key ?? null;
    e.from = w?.from;
    e.wireMlkem = w?.mlkem ?? null;
    e.wireInside = !!w?.inside;
  }

  private async wireKey(p: ProviderAccount, listed = false): Promise<Wire | null> {
    // Listed in the price list whose hash is on chain: kept to from the first request, before any /v1/wire answer.
    if (listed) this.pin(p.nodeKey.toBase58());
    try {
      const r = await fetchNode(`${p.endpoint.replace(/\/$/, '')}/v1/wire`, { timeoutMs: 4_000 });
      if (!r.ok) return null;
      const w = readWire((await r.json()) as Parameters<typeof readWire>[0], p.nodeKey);
      if (!w) return null;
      w.from = markIn(r.headers.get(FROM_HEADER));
      const nodeKey = p.nodeKey.toBase58();
      if (w.inside) this.pin(nodeKey);
      // Shown signed before and missing now: what changed is more likely the platform in front than the node.
      return this.pins.has(nodeKey) ? { ...w, inside: true } : w;
    } catch {
      return null;
    }
  }

  /** The enclaves a node sells from, each with this router's own verdict on its papers. The node only hands the papers
   * over: the chip's report, its certificate and the build record are checked here, against roots this version carries. */
  private async checkBehind(e: ProviderEntry, fresh = false): Promise<ProviderEntry[] | undefined> {
    const from = e.account.active && !e.problem ? sellsFrom(e.manifest) : [];
    if (!from.length) return undefined;
    const crls = await fetchCrls('amd', home('crl')).catch(() => [] as Buffer[]);
    return Promise.all(from.map(async (by) => {
      const no = (reason: string): EnclavedVerdict => ({ ok: false, reason, by, key: null, image: null, build: null, checks: [], unchecked: [], standIn: false });
      let v: EnclavedVerdict;
      try {
        v = checkEvidence(await readPapers(e.account.endpoint, by, fresh), { crls, minFirmware: firmwareFloor(this.tee.minFirmware, process.env.ORRERY_SNP_MIN_FIRMWARE), fullCheck: this.tee.fullCheck, allowDev: this.tee.allowDev });
        if (v.ok && this.tee.measurements.length && !this.tee.measurements.includes(v.image!)) v = { ...v, ok: false, key: null, reason: 'image not on your allow list' };
      } catch (err) {
        v = no((err as Error).message);
      }
      return behindEntry(e, v, Date.now());
    }));
  }

  /** The key of an enclave behind a node turned out to be gone (it started again): its papers are read and checked again
   * now. Returns the seller with the new key, or null when it does not pass. */
  async behindAgain(address: string, by: string): Promise<ProviderEntry | null> {
    const e = this.entries.get(address);
    if (!e) return null;
    e.behind = await this.checkBehind(e, true);
    const again = e.behind?.find((b) => b.enclaved?.by === by);
    return again?.tee?.verified ? again : null;
  }

  private heldImage(address: string): HeldImage | undefined {
    return this.firstPath ? loadFirstImages(this.firstPath).get(address) : this.firstHeld.get(address);
  }

  /** With --trust-first-image, a node whose listing states another image than the one it first showed this router
   * gets no sealed request: the report is not even read. A node whose report passes is held to its image from then on. */
  private async checkTee(e: ProviderEntry): Promise<ProviderEntry['tee']> {
    const p = e.account;
    const shown = Buffer.from(p.teeMeasurement).toString('hex');
    if (this.tee.trustFirst && p.teeKind !== 0 && p.active) {
      const held = this.heldImage(e.address);
      if (held && held.image !== shown) return { verified: false, dev: false, reason: imageChangedReason(held.image, shown, e.address), enclaveKey: Buffer.from(p.teeKey), held };
    }
    const t = await this.verifyTee(e);
    if (t?.verified && this.tee.trustFirst) {
      if (this.firstPath) holdFirstImage(this.firstPath, e.address, shown);
      else if (!this.firstHeld.has(e.address)) this.firstHeld.set(e.address, { image: shown, at: Date.now() });
      return { ...t, held: this.heldImage(e.address) ?? null };
    }
    return t;
  }

  /** A provider's enclave counts only if the report it serves hashes to the on-chain claim, names the on-chain key,
   * is not expired, booted an allowed image, and the hardware verifier accepts it. Dev reports are software
   * stand-ins and pass only when the router is told to accept them for local testing. */
  private async verifyTee(e: ProviderEntry): Promise<ProviderEntry['tee']> {
    const p = e.account;
    if (p.teeKind === 0 || !p.active) return null;
    const enclaveKey = Buffer.from(p.teeKey);
    if (BigInt(Math.floor(Date.now() / 1000)) >= p.teeExpiresAt) return { verified: false, dev: false, reason: 'attestation expired', enclaveKey };
    try {
      const r = await fetchNode(`${p.endpoint.replace(/\/$/, '')}/v1/attestation`, { timeoutMs: 4_000 });
      const a = (await r.json()) as Attestation;
      const report = Buffer.from(a.report, 'base64');
      if (!createHash('sha256').update(report).digest().equals(p.teeReportHash)) {
        e.teeReport = undefined;
        return { verified: false, dev: false, reason: 'report does not match the on-chain hash', enclaveKey };
      }
      e.teeReport = heldReport(a);
      if (a.enclaveKey !== p.teeKey.toString('hex')) return { verified: false, dev: false, reason: 'report names another key', enclaveKey };
      if (this.tee.measurements.length && !this.tee.measurements.includes(p.teeMeasurement.toString('hex'))) return { verified: false, dev: false, reason: 'image not on your allow list', enclaveKey };
      let dev = false;
      try {
        dev = JSON.parse(report.toString('utf8')).dev === true;
      } catch {
        dev = false;
      }
      if (dev) return this.accounted({ verified: this.tee.allowDev, dev: true, reason: this.tee.allowDev ? 'dev report accepted (local testing)' : 'dev report, not hardware', enclaveKey }, a, p.teeMeasurement);
      if (!this.tee.verifier) {
        // The built-in verifier: AMD SEV-SNP reports are and Intel TDX quotes are checked here against the chip makers' own roots, with no outside service.
        // The chip maker's revocation lists are read too (cached on disk for twelve hours); a revoked chip is refused.
        const crls = p.teeKind === 1 || p.teeKind === 2 ? await fetchCrls(p.teeKind === 2 ? 'amd' : 'intel', home('crl')).catch(() => [] as Buffer[]) : [];
        if (p.teeKind === 1) {
          // Intel's TCB list for the platform family says whether its microcode and TDX module are current; out of date is refused.
          const tcb = await fetchTcbInfo(tdxFmspc(report) ?? '', home('tcb')).catch(() => null);
          const v = verifyTdx({ quote: report, measurement: Buffer.from(p.teeMeasurement), enclaveKey, crls, tcb, allowOutdated: this.tee.allowOutdated });
          // A check that could not run (a list unreadable or past its next update) is named in the verdict, and with
          // --full-check refused.
          const rv = routerVerdict(v, !!this.tee.fullCheck);
          return this.accounted({ verified: rv.verified, dev: false, reason: rv.reason, enclaveKey, unchecked: rv.unchecked }, a, p.teeMeasurement);
        }
        if (p.teeKind !== 2) return { verified: false, dev: false, reason: `no built-in verifier for ${TEE_KINDS[p.teeKind] ?? 'this enclave kind'} yet`, enclaveKey };
        if (!a.vcek) return { verified: false, dev: false, reason: 'the node did not serve its chip certificate', enclaveKey };
        // --min-firmware 3.0.8.115 (or ORRERY_SNP_MIN_FIRMWARE) refuses AMD chips below that level; without it the level only has to be the chip key's own.
        const v = verifySnp({ report, vcek: Buffer.from(a.vcek, 'base64'), measurement: Buffer.from(p.teeMeasurement), enclaveKey, crls, minFirmware: firmwareFloor(this.tee.minFirmware, process.env.ORRERY_SNP_MIN_FIRMWARE) });
        const rv = routerVerdict(v, !!this.tee.fullCheck);
        return this.accounted({ verified: rv.verified, dev: false, reason: rv.reason, enclaveKey, unchecked: rv.unchecked }, a, p.teeMeasurement);
      }
      const ok = await this.tee.verifier(a, p);
      return { verified: ok, dev: false, reason: ok ? 'hardware report verified' : 'hardware verifier rejected the report', enclaveKey };
    } catch (err) {
      return { verified: false, dev: false, reason: `attestation fetch failed: ${(err as Error).message}`, enclaveKey };
    }
  }

  /** An enclave whose hardware passed, held to what its image was built from: the build record the node passes on, when
   * it does, and whether this router takes an image nobody accounts for (source.ts). A record that does not hold is a
   * refusal, never a missing one. */
  private accounted(t: NonNullable<ProviderEntry['tee']>, a: Attestation, image: Uint8Array): NonNullable<ProviderEntry['tee']> {
    if (!t.verified) return t;
    const { source, problem } = checkSource(a, image, t.dev ? a.buildRoots : undefined);
    const why = problem ?? (t.dev && !this.tee.sources?.length ? null : sourceRefusal(source, this.tee));
    if (why) return { ...t, verified: false, reason: why, source };
    return { ...t, source, reason: source ? `${t.reason}, image built by GitHub from ${sourceName(source)}` : t.reason };
  }

  /** Asks every usable node's /health whether its model server answers, so the router can skip a node that is up
   * while its model is not, before paying for a request it cannot serve. A node that does not answer keeps its last
   * state; the router's own failure cool-down covers nodes that are down altogether. */
  /** This router's own record of every node it has checked, kept across registry refreshes and, when it has a home
   * folder, across restarts (router/watched.json). */
  private watch: Map<string, Watched>;

  watched(address: string): Watched | null {
    return this.watch.get(address) ?? null;
  }

  /** One request this router sent a node, and whether the node answered it: counted in the same record as the
   * health checks and written with it, so the count outlives the router. */
  noteRequest(address: string, answered: boolean): void {
    const now = Date.now();
    const rec = this.watch.get(address) ?? { checks: 0, up: 0, since: now };
    rec.askedSince ??= now;
    rec.sent = (rec.sent ?? 0) + 1;
    rec.answered = (rec.answered ?? 0) + (answered ? 1 : 0);
    this.watch.set(address, rec);
    if (this.watchPath) saveWatched(this.watchPath, this.watch);
  }

  /** A request could not connect to a node at its address on this network: that address is passed over for LAN_DOWN_MS
   * from now on and the node is reached as listed at once, without waiting for the next health check. False when the
   * node was not reached on this network, or that address is already passed over. */
  lanFailed(address: string): boolean {
    const e = this.entries.get(address);
    if (!e?.lan || this.lanDownFor(address) > 0) return false;
    this.lanDown.set(address, Date.now() + LAN_DOWN_MS);
    this.onLanDown?.(e);
    e.account = { ...e.account, endpoint: e.lan.listed };
    e.lan = null;
    if (this.lanBeacons) setLanNodes([...this.entries.values()].flatMap((x) => (x.lan ? [x.lan.url] : [])));
    return true;
  }

  /** How long a node may take to answer that. */
  healthWaitMs = 2_500;

  async checkHealth(): Promise<void> {
    this.openEndedWindows();
    await Promise.all(
      this.usable().map(async (e) => {
        const t0 = Date.now();
        const rec = this.watch.get(e.address) ?? { checks: 0, up: 0, since: t0 };
        this.watch.set(e.address, rec);
        rec.checks += 1;
        const h = (await fetchNode(`${e.account.endpoint.replace(/\/$/, '')}/health`, { timeoutMs: this.healthWaitMs }).then((r) => (r.ok ? r.json() : (drop(r), null))).catch(() => null)) as { upstream?: string; enclave?: string; slots?: unknown; holderSlots?: unknown; atOnce?: unknown; noTools?: unknown } | null;
        // One answer, one moment: what it says about the node is as of when it was asked, never a tick later.
        const at = (e.askedAt = Date.now());
        if (!h) {
          e.unansweredAt ??= at;
          if (e.lan && !this.lanDownFor(e.address)) {
            this.lanDown.set(e.address, Date.now() + LAN_DOWN_MS);
            this.onLanDown?.(e);
          }
          return;
        }
        e.unansweredAt = undefined;
        if (h.upstream !== 'down') rec.up += 1;
        e.healthMs = at - t0;
        e.healthAt = at;
        if (h.upstream === 'up' || h.upstream === 'down') e.upstream = h.upstream;
        if (h.upstream === 'down') e.downAt ??= at;
        else e.downAt = undefined;
        if (h.enclave === 'up' || h.enclave === 'down') e.enclaveUp = h.enclave;
        e.holderSlots = keptSlots(h);
        e.room = roomSaid(h);
        e.noTools = readNoTools(h.noTools);
      }),
    );
    if (this.watchPath) saveWatched(this.watchPath, this.watch);
  }

  private burnSeen = new Map<string, { usdc: bigint; burned: bigint }>();

  /** For every node that pledged a burn: reads its receipts, then checks each buy and each burn on chain. Only what
   * the chain shows is counted, each transaction once, and `kept` compares it with what the pledge owes on the USDC
   * the provider's account says it has redeemed. */
  async checkBurns(usdcMint: PublicKey, mint: PublicKey): Promise<void> {
    const usedTx = new Map<string, string>();
    await Promise.all(
      this.usable().filter((e) => e.manifest?.burn).map(async (e) => {
        const share = e.manifest!.burn!.share;
        const owner = e.account.authority.toBase58();
        const j = (await fetchNode(`${e.account.endpoint.replace(/\/$/, '')}/orrery/burns`, { timeoutMs: 4_000 }).then((r) => (r.ok ? r.json() : (drop(r), null))).catch(() => null)) as { receipts?: BurnReceipt[] } | null;
        let spent = 0n, burned = 0n, n = 0;
        for (const r of (j?.receipts ?? []).slice(-200)) {
          if (typeof r?.swapTx !== 'string' || typeof r.burnTx !== 'string' || usedTx.has(r.swapTx) || usedTx.has(r.burnTx)) continue;
          usedTx.set(r.swapTx, e.address);
          usedTx.set(r.burnTx, e.address);
          const key = `${e.address}:${r.swapTx}:${r.burnTx}`;
          let v = this.burnSeen.get(key);
          if (!v) {
            const [swap, burn] = await Promise.all([r.swapTx, r.burnTx].map((sig) => this.conn.getParsedTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }).catch(() => null)));
            if (!swap || !burn) continue;
            v = verifyReceipt(r, swap as ParsedTx, burn as ParsedTx, usdcMint.toBase58(), mint.toBase58(), owner);
            this.burnSeen.set(key, v);
          }
          if (v.burned > 0n) { spent += v.usdc; burned += v.burned; n++; }
        }
        e.burn = { share, spent, burned, receipts: n, kept: pledgeKept(e.account.settled, share, spent), checkedAt: Date.now() };
      }),
    );
  }

  private mints: { usdc: PublicKey; token: PublicKey } | null = null;

  /** `checkBurns` with the two mints read from the program's own config (the settlement mint and the network token). */
  async checkBurnsFromConfig(): Promise<void> {
    if (!this.mints) {
      const info = await this.conn.getAccountInfo(pda.config());
      if (!info) return;
      const c = decodeConfig(info.data);
      if (c.bondMint.equals(PublicKey.default)) return;
      this.mints = { usdc: c.settleMint, token: c.bondMint };
    }
    await this.checkBurns(this.mints.usdc, this.mints.token);
  }

  /** A node whose enclave answered 409 enclave_key holds another key than the claim this router read: nothing more is
   * sealed to it until the next refresh of the map reads its claim and its report again. Nothing is read now. Returns
   * whether it had passed this router's checks until then. */
  enclaveKeyMoved(address: string): boolean {
    const e = this.entries.get(address);
    if (!e?.tee?.verified) return false;
    e.tee = { verified: false, dev: false, reason: ENCLAVE_KEY_MOVED, enclaveKey: e.tee.enclaveKey };
    this.keyMoved.add(address);
    return true;
  }

  /** An enclave whose claim on chain has run out is refused from that second, not from the next refresh of the map,
   * which is a minute away by default, longer with --refresh, and does not come while the RPC is not answering: the end
   * is in the account this router already holds, so nothing is read. Returns the enclaves it refused just now. */
  lapseClaims(now = Date.now()): ProviderEntry[] {
    const at = BigInt(Math.floor(now / 1000));
    const out: ProviderEntry[] = [];
    for (const e of this.entries.values()) {
      if (!e.tee?.verified || typeof e.account.teeExpiresAt !== 'bigint' || at < e.account.teeExpiresAt) continue;
      e.tee = { verified: false, dev: false, reason: 'attestation expired', enclaveKey: e.tee.enclaveKey };
      out.push(e);
      this.onLapsed?.(e, new Date(Number(e.account.teeExpiresAt) * 1000).toISOString());
    }
    return out;
  }

  usable(): ProviderEntry[] {
    this.lapseClaims();
    return [...this.entries.values()].filter((e) => e.account.active && e.manifest && !e.problem);
  }

  /** Every seller on the map: each usable node, and each enclave behind one. Counting nodes, use `usable`. */
  offering(): ProviderEntry[] {
    return this.usable().flatMap((e) => (e.behind ? [e, ...e.behind] : [e]));
  }

  /** Every listing on the map whatever its state, and each enclave behind one. */
  *everyEntry(): Generator<ProviderEntry> {
    for (const e of this.entries.values()) {
      yield e;
      if (e.behind) yield* e.behind;
    }
  }

  offers(model: string): { entry: ProviderEntry; offer: ModelOffer }[] {
    const out: { entry: ProviderEntry; offer: ModelOffer }[] = [];
    for (const e of this.offering()) {
      const offer = e.manifest!.models.find((m) => m.id === model);
      if (offer) out.push({ entry: e, offer });
    }
    return out;
  }

  catalog(): { id: string; providers: number; cheapest: ModelOffer['price']; cachedFrom: number | null; context: number; private: number; lan: number; lanNames: string[]; kind: ModelOffer['kind'] | null; holders: number; weights: WeightsSeen | null }[] {
    const by = new Map<string, { id: string; providers: number; cheapest: ModelOffer['price']; cachedFrom: number | null; context: number; private: number; lan: number; lanNames: string[]; kind: ModelOffer['kind'] | null; holders: number; weights: WeightsSeen | null }>();
    // What the nodes state about each model's weights, the same statement counted once per node that makes it.
    const stated = new Map<string, Map<string, Weights & { nodes: number }>>();
    for (const e of this.offering()) {
      // What an enclave behind a node answers can only be asked sealed: not passing the checks, it is not on offer at all.
      if (e.enclaved && !e.tee?.verified) continue;
      for (const m of e.manifest!.models) {
        const c = by.get(m.id) ?? { id: m.id, providers: 0, cheapest: m.price, cachedFrom: null, context: m.context, private: 0, lan: 0, lanNames: [] as string[], kind: null, holders: 0, weights: null };
        if (m.weights) {
          const said = stated.get(m.id) ?? new Map<string, Weights & { nodes: number }>();
          const w: Weights = { source: m.weights.source, ...(m.weights.revision ? { revision: m.weights.revision } : {}), ...(m.weights.sha256 ? { sha256: m.weights.sha256 } : {}), ...(m.weights.license ? { license: m.weights.license } : {}), ...(m.weights.derivedFrom ? { derivedFrom: m.weights.derivedFrom } : {}), ...(m.weights.root ? { root: m.weights.root } : {}) };
          const key = JSON.stringify(w);
          said.set(key, { ...w, nodes: (said.get(key)?.nodes ?? 0) + 1 });
          stated.set(m.id, said);
        }
        c.providers += 1;
        if (m.holdersOnly) c.holders += 1;
        c.kind ??= m.kind ?? null;
        if (m.price.cachedInput !== undefined && (c.cachedFrom === null || m.price.cachedInput < c.cachedFrom)) c.cachedFrom = m.price.cachedInput;
        if (m.price.input + m.price.output < c.cheapest.input + c.cheapest.output) c.cheapest = m.price;
        c.context = Math.max(c.context, m.context);
        if (e.tee?.verified) c.private += 1;
        if (e.lan) {
          c.lan += 1;
          c.lanNames.push(e.manifest?.name ?? `${e.address.slice(0, 6)}\u2026`);
        }
        by.set(m.id, c);
      }
    }
    for (const [id, said] of stated) {
      const all = [...said.values()];
      by.get(id)!.weights = { stated: all.reduce((a, s) => a + s.nodes, 0), original: all.filter((s) => !s.derivedFrom).reduce((a, s) => a + s.nodes, 0), derived: all.filter((s) => s.derivedFrom).reduce((a, s) => a + s.nodes, 0), sources: all.sort((a, b) => b.nodes - a.nodes || a.source.localeCompare(b.source)).slice(0, 3) };
    }
    return [...by.values()].sort((a, b) => b.providers - a.providers || a.id.localeCompare(b.id));
  }

  get(address: string | PublicKey): ProviderEntry | undefined {
    return this.entries.get(typeof address === 'string' ? address : address.toBase58());
  }
}

/** The slots a node's /health says it keeps for $OREY holders, out of how many; nothing for a node that keeps none or says
 * something that does not add up. */
export function keptSlots(h: { slots?: unknown; holderSlots?: unknown }): { kept: number; of: number } | undefined {
  const of = h.slots, kept = h.holderSlots;
  if (typeof of !== 'number' || typeof kept !== 'number' || !Number.isInteger(of) || !Number.isInteger(kept)) return undefined;
  return kept >= 1 && kept <= of && of <= 100_000 ? { kept, of } : undefined;
}
