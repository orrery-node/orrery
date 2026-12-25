import { TEE_KINDS } from '../chain/program.ts';
import { utcMinute } from '../manifest.ts';
import type { LoggedTrip } from '../spend.ts';
import { ENCLAVE_KEY_MOVED } from './enclave-moved.ts';
import type { ProviderEntry } from './registry.ts';

export type EnclaveRow = {
  node: string;
  address: string;
  kind: string;
  /** The image measurement the node's listing states its enclave booted, whole. */
  image: string;
  /** The enclave key the node's claim on chain names, whole, in hex: the one a sealed answer carries in
   * x-orrery-enclave-key. Sent in that header, its first 16 characters or more hold a request to this enclave from the
   * very first, before any sealed answer has come back. Null when the claim names none. */
  key: string | null;
  verified: boolean;
  dev: boolean;
  reason: string;
  /** The checks this router's verifier could not run on the node's report, e.g. revocation when the chip maker's list
   * could not be read: passed by default and named in the reason, refused with --full-check. */
  unchecked: string[];
  /** With --trust-first-image, the image this router holds the node to, whole, and since when: what its report first
   * passed with. Null for a router started without it, and for a node before its report first passed. */
  heldImage: string | null;
  heldSince: string | null;
  /** When this router last checked the node's report itself; null before its first check. */
  checkedAt: string | null;
  /** When the node's claim on chain runs out, whole: from that second this router seals nothing to it. Null when the
   * account this router holds states no end. */
  claimUntil: string | null;
  /** On an enclave behind a node: whose it is, and the release its image was built at. */
  behind: ProviderEntry['enclaved'] | null;
  /** What GitHub's build record says the node's own image was built from; null when the node passes on none. */
  source: { repo: string; tag: string; commit: string; at: string } | null;
  /** The models a :private prompt can reach on this node: all it lists when its enclave passed, none when it did not. */
  privateModels: string[];
  /** The model names that hold a :private prompt to this enclave and to the weight files it states, <model>:private:root-<first 8
   * of the files root>: one for each model it lists with a files root, when its enclave passed; none when it did not. */
  privateFiles: string[];
  sealed24h: number;
  /** What the node's last sealed chat answer since this router started said of its prompt cache: true when it keeps
   * each wallet's cache apart (x-orrery-cache: per-wallet), false when it said nothing of it, null before any. */
  cachePerWallet: boolean | null;
  /** For a node that refused a sealed request with 409 enclave_key: when this router reads the map again and checks it
   * again, the same second a :private refusal's Retry-After counts to. Null for every other node. */
  recheckAt: string | null;
  /** What the node's $OREY holder price takes off for this router's wallet, in basis points, as the router last worked
   * it out while routing (it reads nothing more of the chain for it): 0 at a node without one or below its first tier,
   * null before the router has looked. Sealed answers get it like any other. */
  holderOff: number | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const keyHex = (k: Uint8Array | undefined) => (k && k.length && k.some((b) => b !== 0) ? Buffer.from(k).toString('hex') : null);

/** The name that holds a :private prompt to an enclave and to one model's weight files: the first 8 of the files root it states. */
export const privateFilesName = (model: string, root: string) => `${model}:private:root-${root.slice(0, 8)}`;

const statedRoot = (w: unknown) => {
  const r = w && typeof w === 'object' ? (w as { root?: unknown }).root : undefined;
  return typeof r === 'string' && /^[0-9a-f]{64}$/.test(r) ? r : null;
};

/** The names that hold a :private prompt to an enclave and to the weight files a price list states, one per model that
 * states a whole files root: what a router lists as privateFiles and what the node says of itself in provider status. */
export const privateFilesNames = (models: { id: string; weights?: unknown }[]) => models.flatMap((m) => { const r = statedRoot(m.weights); return r ? [privateFilesName(m.id, r)] : []; });

/** In `orrery enclaves`, the part of an enclave's key that x-orrery-enclave-key takes as it is. */
export const keyPinShown = (key: string) => key.slice(0, 16);

/** Every node on this router's map that claims an enclave, as this router's own check of its report last came out,
 * with its sealed answers in the last 24 hours from the router's own log and what its last sealed chat answer said of its
 * prompt cache. Verified first, then the busiest. */
export function enclaveRows(entries: Pick<ProviderEntry, 'address' | 'account' | 'manifest' | 'tee' | 'teeAt' | 'enclaved'>[], trips: Pick<LoggedTrip, 'at' | 'sealed' | 'provider'>[], now = Date.now(), cache: ReadonlyMap<string, boolean> = new Map(), nextRead: number | null = null, offs: ReadonlyMap<string, number> | null = null): EnclaveRow[] {
  const sealedBy = new Map<string, number>();
  for (const t of trips) if (t.sealed && now - t.at <= DAY_MS) sealedBy.set(t.provider, (sealedBy.get(t.provider) ?? 0) + 1);
  return entries
    .filter((e) => e.tee)
    .map((e) => ({
      node: e.manifest?.name ?? e.address.slice(0, 8),
      address: e.address,
      kind: TEE_KINDS[e.account.teeKind] ?? 'enclave',
      image: Buffer.from(e.account.teeMeasurement).toString('hex'),
      key: keyHex(e.account.teeKey),
      verified: e.tee!.verified,
      dev: e.tee!.dev,
      reason: e.tee!.reason,
      unchecked: e.tee!.unchecked ?? [],
      heldImage: e.tee!.held?.image ?? null,
      heldSince: e.tee!.held ? new Date(e.tee!.held.at).toISOString() : null,
      checkedAt: e.teeAt ? new Date(e.teeAt).toISOString() : null,
      // Behind a node there is no claim on chain to run out: whose enclave it is, and the release it was built at.
      behind: e.enclaved ?? null,
      source: e.tee!.source ?? null,
      claimUntil: e.enclaved ? null : typeof e.account.teeExpiresAt === 'bigint' ? new Date(Number(e.account.teeExpiresAt) * 1000).toISOString() : null,
      privateModels: e.tee!.verified ? (e.manifest?.models ?? []).map((m) => m.id) : [],
      privateFiles: e.tee!.verified ? privateFilesNames(e.manifest?.models ?? []) : [],
      sealed24h: sealedBy.get(e.address) ?? 0,
      cachePerWallet: cache.get(e.address) ?? null,
      recheckAt: e.tee!.reason === ENCLAVE_KEY_MOVED && nextRead !== null ? new Date(nextRead).toISOString() : null,
      holderOff: offs ? offs.get(e.address) ?? null : null,
    }))
    .sort((a, b) => Number(b.verified) - Number(a.verified) || b.sealed24h - a.sealed24h || a.node.localeCompare(b.node));
}

const both = (names: string[]) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The line above the console's Enclaves panel: how many of the enclaves on the map passed this router's own check, and
 * which were refused and why. A :private prompt is sealed only to the ones that passed. */
export function enclavesLine(rows: Pick<EnclaveRow, 'node' | 'verified' | 'reason'>[]): string {
  if (!rows.length) return "No node on this router's map claims an enclave, so a :private prompt has nowhere to go yet.";
  const ok = rows.filter((r) => r.verified);
  const no = rows.filter((r) => !r.verified);
  const refused = no.map((r) => `${r.node} (${r.reason})`).join(', ');
  if (!ok.length) return `None of the ${rows.length === 1 ? 'one enclave' : `${rows.length} enclaves`} on this router's map passed its own check, so a :private prompt is refused for now: ${refused}.`;
  const head = no.length ? `${ok.length} of the ${rows.length} enclaves on this router's map passed its own check` : rows.length === 1 ? "The one enclave on this router's map passed its own check" : `All ${rows.length} enclaves on this router's map passed its own check`;
  return `${head}: ${both(ok.map((r) => r.node))}. A :private prompt is sealed only to ${ok.length === 1 ? 'it' : 'them'}${no.length ? `; ${refused} ${no.length === 1 ? 'gets' : 'get'} none` : ''}.`;
}

const shortImage = (h: string) => (h.length > 16 ? `${h.slice(0, 8)}\u2026${h.slice(-4)}` : h);

type MapEntry = { tee?: { verified?: boolean } | null; manifest?: { models: { id: string }[] } | null };

/** The models nodes on the router's map serve that no enclave it verified serves: a :private request for one is
 * refused whoever asks, until a node in an enclave lists it. No line when every model has one, or there are none. */
export function noEnclaveModels(usable: Iterable<MapEntry>): { models: string[]; line: string | null } {
  const all = new Set<string>();
  const inside = new Set<string>();
  for (const e of usable) for (const m of e.manifest?.models ?? []) {
    all.add(m.id);
    if (e.tee?.verified) inside.add(m.id);
  }
  const models = [...all].filter((m) => !inside.has(m)).sort();
  if (!models.length) return { models, line: null };
  const shown = models.length > 8 ? models.slice(0, 6) : models;
  const list = shown.length < models.length ? `${shown.join(', ')} and ${models.length - shown.length} more` : both(models);
  return { models, line: `No enclave this router verified serves ${list}, so a :private request for ${models.length === 1 ? 'it' : 'any of them'} is refused until one does.` };
}

type EndingEntry = MapEntry & { account?: { teeExpiresAt?: bigint | number } | null };

/** The models whose every enclave this router verified has a claim on chain that runs out within the next day, each with
 * when its last one does, soonest first: from then a :private request for it is refused until a node in an enclave posts
 * a new claim. A claim that states no end does not run out. No line when there are none. */
export function endingModels(usable: Iterable<EndingEntry>, now = Date.now(), within = 86_400_000): { models: { model: string; at: string }[]; line: string | null } {
  const last = new Map<string, number>();
  const open = new Set<string>();
  for (const e of usable) {
    if (!e.tee?.verified) continue;
    const end = typeof e.account?.teeExpiresAt === 'bigint' ? Number(e.account.teeExpiresAt) * 1000 : null;
    for (const m of e.manifest?.models ?? []) {
      if (end === null || end - now > within) open.add(m.id);
      else last.set(m.id, Math.max(last.get(m.id) ?? 0, end));
    }
  }
  const models = [...last].filter(([m]) => !open.has(m)).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([model, t]) => ({ model, at: new Date(t).toISOString() }));
  if (!models.length) return { models, line: null };
  const tail = 'From then a :private request for it is refused until a node in an enclave posts a new claim.';
  if (models.length === 1) return { models, line: `${models[0].model} loses its last verified enclave at ${utcMinute(models[0].at)}, when every claim on chain behind it runs out. ${tail}` };
  const shown = models.length > 6 ? models.slice(0, 5) : models;
  const list = shown.map((m) => `${m.model} at ${utcMinute(m.at)}`);
  const named = shown.length < models.length ? `${list.join(', ')} and ${models.length - shown.length} more` : both(list);
  return { models, line: `Within a day ${models.length} models lose their last verified enclave, as every claim on chain behind them runs out: ${named}. ${tail.replace('for it', 'for one')}` };
}

/** `orrery enclaves`: the router's own line, then one row for each node on its map that claims an enclave, as
 * /orrery/enclaves serves them: the chip, the image it booted, the first 16 characters of the key its claim on chain
 * names (x-orrery-enclave-key takes them as they are), verified or refused and why, when the router checked it,
 * until when its claim on chain holds (or when it ran out), the models a :private prompt reaches there, its sealed answers in the last 24 hours and, once one has come, whether its
 * sealed answers keep each wallet's prompt cache apart; then the models no verified
 * enclave on the map serves, when there are any; then the models whose last verified enclave's claim runs out within a
 * day, when there are any; last, when there were any,
 * the requests that had to go sealed and found no verified enclave for their model since the router started. */
/** In `orrery enclaves`, for a node waiting for its recheck after 409 enclave_key: how long until this router checks it
 * again, as a :private refusal's Retry-After says it. */
export const recheckInLine = (at: number, now: number) =>
  at > now ? `checked again in ${Math.max(1, Math.ceil((at - now) / 1000))} s` : 'checked again on this read of the map';

export function enclavesReport(served: unknown, now = Date.now()): string[] {
  const j = (served ?? {}) as { line?: unknown; rows?: unknown; noEnclave?: { line?: unknown }; ending?: { line?: unknown }; refused?: { line?: unknown } };
  const rows = (Array.isArray(j.rows) ? j.rows : []).filter((r): r is EnclaveRow => !!r && typeof r === 'object' && typeof (r as EnclaveRow).node === 'string');
  const head = typeof j.line === 'string' && j.line ? j.line : enclavesLine(rows);
  return [head, ...rows.map((r) => {
    const models = Array.isArray(r.privateModels) ? r.privateModels.filter((m) => typeof m === 'string' && m) : [];
    const files = Array.isArray(r.privateFiles) ? r.privateFiles.filter((m) => typeof m === 'string' && /^\S+:private:root-[0-9a-f]{8}$/.test(m)) : [];
    const checked = typeof r.checkedAt === 'string' && r.checkedAt ? `checked ${r.checkedAt.slice(0, 19).replace('T', ' ')} UTC` : 'not checked yet';
    const again = typeof r.recheckAt === 'string' && Number.isFinite(Date.parse(r.recheckAt)) ? [recheckInLine(Date.parse(r.recheckAt), now)] : [];
    const sealed = Number.isFinite(Number(r.sealed24h)) ? Number(r.sealed24h) : 0;
    const end = typeof r.claimUntil === 'string' && Number.isFinite(Date.parse(r.claimUntil)) ? r.claimUntil : null;
    const since = typeof r.heldSince === 'string' && Number.isFinite(Date.parse(r.heldSince)) && typeof r.heldImage === 'string' && r.heldImage ? r.heldSince : null;
    const held = since ? [r.heldImage === r.image ? `held since ${utcMinute(since)}` : `held to ${shortImage(String(r.heldImage))} since ${utcMinute(since)}`] : [];
    const key = typeof r.key === 'string' && /^[0-9a-f]{16,64}$/.test(r.key) ? [`key ${keyPinShown(r.key)}`] : [];
    return [r.node, String(r.kind ?? 'enclave'), `image ${shortImage(String(r.image ?? ''))}`, ...held, ...key, `${r.verified === true ? 'verified' : 'refused'}: ${String(r.reason ?? '')}`, checked, ...again,
      ...(end ? [Date.parse(end) > now ? `claim until ${utcMinute(end)}` : `claim ran out ${utcMinute(end)}`] : []),
      models.length ? `:private reaches ${models.join(', ')}` : ':private reaches nothing',
      ...(r.verified === true && files.length ? [`to its weight files: ${files.join(', ')}`] : []),
      ...(r.verified === true && Number(r.holderOff) > 0 ? [holderInsideSeal(Number(r.holderOff))] : []), `${sealed.toLocaleString('en-US')} sealed in 24h`,
      ...(r.cachePerWallet === true ? ["keeps each wallet's prompt cache apart"] : r.cachePerWallet === false ? ['said nothing of a per-wallet prompt cache'] : [])].join('  ');
  }), ...(typeof j.noEnclave?.line === 'string' && j.noEnclave.line ? [j.noEnclave.line] : []), ...(typeof j.ending?.line === 'string' && j.ending.line ? [j.ending.line] : []), ...(typeof j.refused?.line === 'string' && j.refused.line ? [j.refused.line] : [])];
}

/** On a verified enclave whose holder price this router's wallet gets: the discount, which sealed answers carry too. */
export const holderInsideSeal = (off: number) => `holder \u2212${off / 100}% for this wallet's $OREY, sealed answers too`;

/** The router's line when the claim on chain of an enclave it verified runs out while it runs. */
export const claimLapsedLine = (node: string, ended: string) =>
  `${node}'s enclave claim on chain ran out at ${utcMinute(ended)}: nothing more is sealed to it until it posts a new one`;

/** `orrery enclaves` with no router answering: the list is the running router's own check, so it says how to start one. */
export const enclavesNoRouterLine = (at: string, start: string) =>
  `No router answers at ${at}. The enclaves list is a running router's own check of each node's hardware report; start one first: ${start}`;

/** `orrery enclaves` against a router that has no /orrery/enclaves: one older than the list. */
export const enclavesOldRouterLine = (at: string) => `The router at ${at} has no enclaves list: it is older than this orrery-node. Restart it to get one.`;
