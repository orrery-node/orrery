// The enclave claim a node in an enclave posts on chain (orrery provider attest) holds for a week; routers seal :private
// requests to the node only while it holds. Once an hour the running node reads its own listing: inside the last day of
// the claim it posts a new one itself when provider.json says "renew": true under tee, and otherwise says once in its
// log when the claim runs out and how to post a new one.
import { utcMinute } from '../manifest.ts';

const at = (ms: number) => utcMinute(new Date(ms).toISOString());

/** How long before its claim runs out a node renews it, or says that it is about to run out. */
export const RENEW_WITHIN_MS = 86_400_000;
/** How often a node in an enclave reads its own listing for the claim's end. */
export const CLAIM_READ_EVERY_MS = 3_600_000;

/** The part of a claim on chain that names something other than what the node runs with: the enclave key it opens
 * sealed requests with, the hardware report it serves, or the image that report measured (a claim posted before 1.20.0
 * from an Intel TDX VM named its firmware alone). Routers refuse such a node until a new claim is posted. */
export type Stale = 'key' | 'report' | 'image';

export type ClaimStep = { act: 'renew' | 'warn' | 'none'; line: string | null; stale?: Stale; mark?: number | string };

/** Whether the claim on chain still names the key, report and image this node runs with, compared byte for byte. */
export function claimStale(o: { chainKey: Uint8Array; chainReportHash: Uint8Array; key: Uint8Array; reportHash: Uint8Array; chainImage?: Uint8Array; image?: Uint8Array }): Stale | null {
  if (!Buffer.from(o.chainKey).equals(Buffer.from(o.key))) return 'key';
  if (!Buffer.from(o.chainReportHash).equals(Buffer.from(o.reportHash))) return 'report';
  if (o.chainImage && o.image && !Buffer.from(o.chainImage).equals(Buffer.from(o.image))) return 'image';
  return null;
}

const STALE_WHAT: Record<Stale, { thing: string; reason: string }> = {
  key: { thing: 'enclave key', reason: 'report names another key' },
  report: { thing: 'hardware report', reason: 'report does not match the on-chain hash' },
  image: { thing: 'image', reason: 'the image is not the one claimed on chain' },
};

/** What a node does about its claim at `now`: `end` is when the claim on chain runs out (null when it has none) and
 * `warnedFor` the end it last said something about, so a node that does not renew says it once per claim. */
export function claimStep(o: { renew: boolean; end: number | null; now: number; warnedFor: number | string | null; stale?: Stale | null }): ClaimStep {
  if (o.stale && o.end !== null && o.now < o.end) {
    if (o.renew) return { act: 'renew', line: null, stale: o.stale };
    const mark = `${o.stale}:${o.end}`;
    if (o.warnedFor === mark) return { act: 'none', line: null };
    const w = STALE_WHAT[o.stale];
    return {
      act: 'warn',
      mark,
      line: `enclave claim on chain names another ${w.thing} than this node runs with: routers refuse it ("${w.reason}") and seal no :private request to it until it posts a claim for this one; post it with orrery provider attest, or set "renew": true under tee in provider.json and the node posts it itself`,
    };
  }
  if (o.end === null || o.end - o.now > RENEW_WITHIN_MS) return { act: 'none', line: null };
  if (o.renew) return { act: 'renew', line: null };
  if (o.warnedFor === o.end) return { act: 'none', line: null };
  const how = 'post a new one with orrery provider attest, or set "renew": true under tee in provider.json and the node posts it itself';
  return {
    act: 'warn',
    line: o.now >= o.end
      ? `enclave claim on chain ran out at ${at(o.end)}: routers seal nothing to this node until it posts a new one; ${how}`
      : `enclave claim on chain runs out at ${at(o.end)}: from then routers seal no :private request to this node; ${how}`,
  };
}

export const renewedLine = (o: { was: number; until: number; tx: string }) =>
  `enclave claim on chain renewed: it holds until ${at(o.until)} (it was to run out at ${at(o.was)})  tx ${o.tx.slice(0, 12)}\u2026`;

/** What a node in an enclave last read of its claim on chain, kept from the hourly read it already makes: when the
 * claim ends (null when there is none), whether it names another key, report or image, and whether the node renews it. */
export type ClaimState = {
  until: number | null;
  stale: Stale | null;
  renew: boolean;
  readAt: number;
  /** The enclave key the claim names, whole, in hex, as that same read found it: what routers seal to and show in
   * orrery enclaves. Null when there is no claim; absent from a state kept before the node read it. */
  chainKey?: string | null;
};

/** What the node's own status and console say about its claim. Self-contained: the console page inlines it. */
export function claimStateSentence(c: ClaimState | null | undefined, now: number): string | null {
  if (!c) return null;
  if (c.until === null) return 'none on chain yet: routers seal nothing to this node until orrery provider attest posts one';
  const next = c.renew ? 'this node posts the next one itself' : 'orrery provider attest posts the next one';
  const d = new Date(c.until);
  const at = `${d.getUTCDate()} ${'JanFebMarAprMayJunJulAugSepOctNovDec'.slice(d.getUTCMonth() * 3, d.getUTCMonth() * 3 + 3)} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
  if (now >= c.until) return `ran out at ${at}: routers seal nothing to this node until a new one is posted; ${next}`;
  if (c.stale) return `names another ${c.stale === 'key' ? 'enclave key' : c.stale === 'image' ? 'image' : 'hardware report'} than this node runs with, so routers refuse it until a claim for this one is posted; ${next}`;
  return `holds until ${at}, so routers seal :private requests to this node; ${next}`;
}

export const replacedLine = (o: { stale: Stale; until: number; tx: string }) =>
  `enclave claim on chain replaced: it named another ${STALE_WHAT[o.stale].thing} than this node runs with, and the new one names this node's and holds until ${at(o.until)}  tx ${o.tx.slice(0, 12)}\u2026`;

/** How often a router reads the map by default (router/server.ts DEFAULT_REFRESH_SECS): each read checks every
 * node's claim and report again, so a replaced claim is sealed to from the next one. */
export const ROUTER_READ_SECS = 60;

/** Said after replacedLine: when routers seal to the node again, and, for a new key, what a request sealed to the old one
 * meets until then. */
export const routersBackLine = (stale: Stale) =>
  `routers seal :private requests to this node again from their next read of the map, every ${ROUTER_READ_SECS} seconds unless a router sets --refresh${stale === 'key' ? '; until then a request sealed to the old key is refused with 409 enclave_key before anything is owed' : ''}`;

/** A claim that names another key or report could not be replaced: routers refuse the node now, not at the claim's end. */
export const replaceFailedLine = (o: { stale: Stale; error: string }) =>
  `could not replace the enclave claim on chain: ${o.error}; it still names another ${STALE_WHAT[o.stale].thing} than this node runs with, so routers refuse it ("${STALE_WHAT[o.stale].reason}") until a claim for this one is posted. The node tries again in an hour`;

export const renewFailedLine = (o: { was: number; now: number; error: string }) =>
  `could not renew the enclave claim on chain: ${o.error}; ${o.now >= o.was ? `it ran out at ${at(o.was)}, so routers seal nothing to this node` : `routers stop sealing :private requests to this node at ${at(o.was)}`}. The node tries again in an hour`;
