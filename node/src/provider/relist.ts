// Routers take a node's price list only when its hash is the one in the node's listing on Solana, and only the wallet the
// node is listed under can change that. That wallet may be on a phone and not on this computer. So a node started with
// new prices goes on selling by the list Solana names, offers the new one at /v1/manifest/next for the wallet to sign,
// and switches to it by itself once it is signed. Nothing it sells stops in between.
import { existsSync, readFileSync } from 'node:fs';
import { writePrivate } from '../keys.ts';
import { PACKAGE_HOMEPAGE } from '../version.ts';
import type { ProviderConfig } from './node.ts';

/** Where a node offers the price list its wallet has not signed yet. */
export const NEXT_LIST_PATH = '/v1/manifest/next';

/** What of provider.json is in the price list. */
const PARTS = [
  'name', 'region', 'models', 'holder', 'burn', 'resume', 'paymentInside', 'holdersFirstUntil', 'holderHours', 'perWalletPerMinute', 'holderPerWalletPerMinute',
] as const satisfies readonly (keyof ProviderConfig)[];

/** The part of provider.json the listing names, kept beside the node's keys each time the two agree. */
export type KeptList = { hash: string; parts: Partial<ProviderConfig> };
export type NextList = { hash: string; bytes: Buffer };

const fileOf = (dir: string) => `${dir}/listed.json`;

export function keptList(dir: string): KeptList | null {
  try {
    const k = JSON.parse(readFileSync(fileOf(dir), 'utf8')) as KeptList;
    return typeof k.hash === 'string' && k.parts && typeof k.parts === 'object' && Array.isArray(k.parts.models) ? k : null;
  } catch {
    return null;
  }
}

export function keepList(dir: string, hash: string, cfg: ProviderConfig): void {
  if (existsSync(fileOf(dir)) && keptList(dir)?.hash === hash) return;
  const parts = Object.fromEntries(PARTS.filter((k) => cfg[k] !== undefined).map((k) => [k, cfg[k]]));
  writePrivate(fileOf(dir), JSON.stringify({ hash, parts }));
}

/** provider.json as it is now, with the price list that was kept. */
export function withList(cfg: ProviderConfig, kept: KeptList): ProviderConfig {
  const now = { ...cfg } as Record<string, unknown>;
  for (const k of PARTS) delete now[k];
  return { ...now, ...kept.parts } as ProviderConfig;
}

type Listing = { active: boolean; manifestHash: Uint8Array; endpoint: string; nodeKey: { toBase58(): string } };
type Made = { cfg: ProviderConfig; dir: string; manifestHash: Buffer; node: { publicKey: { toBase58(): string } } };

/** The node to run when provider.json has prices the listing does not name yet: one that sells by the listed prices.
 * Null when the listing names the new list already, or when nothing kept here is what it names: then the node runs as
 * provider.json says, and provider check says what to do. */
export function standing<T extends Made>(fresh: T, listing: Listing | null, make: (cfg: ProviderConfig) => T): T | null {
  if (!listing?.active || listing.nodeKey.toBase58() !== fresh.node.publicKey.toBase58() || listing.endpoint !== fresh.cfg.publicUrl) return null;
  const named = Buffer.from(listing.manifestHash).toString('hex');
  if (fresh.manifestHash.toString('hex') === named) return null;
  const kept = keptList(fresh.dir);
  if (kept?.hash !== named) return null;
  try {
    const old = make(withList(fresh.cfg, kept));
    return old.manifestHash.toString('hex') === named ? old : null;
  } catch {
    return null;
  }
}

/** Looks at the listing until it names the new price list, then hands over once. */
export class Relist {
  private timer: NodeJS.Timeout | null = null;
  private looking: Promise<boolean> | null = null;
  private last = 0;
  private done = false;

  constructor(private readonly d: { want: string; named: () => Promise<string | null>; go: () => Promise<void>; everyMs?: number; restMs?: number; now?: () => number }) {}

  start(): this {
    this.timer = setInterval(() => void this.look(), this.d.everyMs ?? 60_000);
    this.timer.unref?.();
    return this;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.done = true;
  }

  /** One look, and never more than one every few seconds whoever asks. True once the node has switched. */
  look(): Promise<boolean> {
    const now = (this.d.now ?? Date.now)();
    if (this.done) return Promise.resolve(true);
    if (this.looking) return this.looking;
    if (now - this.last < (this.d.restMs ?? 5_000)) return Promise.resolve(false);
    this.last = now;
    this.looking = (async () => {
      if ((await this.d.named().catch(() => null)) !== this.d.want || this.done) return false;
      this.stop();
      await this.d.go();
      return true;
    })().finally(() => { this.looking = null; });
    return this.looking;
  }
}

/** A node's own page, where its wallet can sign the new list. A link for a person to open; the node never asks it. */
export const pageOf = (listing: string): string | null => (PACKAGE_HOMEPAGE ? `${PACKAGE_HOMEPAGE.replace(/\/$/, '')}/address/${listing}` : null);

/** What the node says when it starts with prices its wallet has not signed. `page` is the node's own page on the site,
 * null on a chain of this computer's own. */
export function waitingLines(o: { config: string; page: string | null }): string[] {
  return [
    'new prices: they wait for the wallet this node is listed under. Until it signs them, the node sells by the list on Solana, and then it switches by itself',
    ...(o.page ? [`  sign them in a browser that has the wallet, a phone\u2019s too: ${o.page}`] : []),
    `  or where the wallet\u2019s file is: orrery provider register --config ${o.config}`,
  ];
}

export const SWITCHED = 'new prices: signed on Solana. The node finished the answers it was giving and sells by the new list from here on';
