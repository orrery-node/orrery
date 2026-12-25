// The published orrery-node package ships JavaScript only. The site loads its router modules on the server for the
// "try it" page; these are the few shapes it touches.
declare module 'orrery-node/dist/router/server.js' {
  export const Router: new (o: Record<string, unknown>) => {
    trips: { at: number; model: string; route: string; provider: string; providerName: string; inputTokens: number; outputTokens: number; cost: string; ttftMs: number; totalMs: number; sealed: boolean; fellThrough: number; off?: number }[];
    start(): Promise<unknown>;
    close(): Promise<void>;
    stats: { all(): Map<string, { cooldownUntil: number }> };
  };
}
declare module 'orrery-node/dist/router/channels.js' {
  export const Channels: new (...a: unknown[]) => {
    list(): { provider: string; channel: string; deposit: bigint; cumulative: bigint }[];
    todaySpent(): bigint;
    ensure(provider: string, need: bigint): Promise<unknown>;
  };
}
declare module 'orrery-node/dist/router/registry.js' {
  export const Registry: new (...a: unknown[]) => { usable(): { address: string }[] };
}
declare module 'orrery-node/dist/holder.js' {
  export const HolderBook: new (...a: unknown[]) => unknown;
}
declare module 'orrery-node/dist/pricing.js' {
  export function costOf(p: { input: number; output: number; cachedInput?: number }, inputTokens: number, outputTokens: number, cachedTokens?: number): bigint;
  export function estimateInputTokens(body: unknown): number;
}
declare module 'orrery-node/dist/seal.js' {
  export function sealRequest(recipient: Buffer, plaintext: Buffer, tag?: 'sealed' | 'wire'): { body: string; key: Buffer };
  export function padRequest(plaintext: Buffer): Buffer;
}
declare module 'orrery-node/dist/proxy.js' {
  export function fetchNode(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<Response>;
}
declare module 'orrery-node/dist/reading.js' {
  export function firstWordMs(tokens: number): number;
  export function whileItReads(ask: (signal: AbortSignal) => Promise<Response>, o: { mostMs: number; there?: () => Promise<boolean> }): Promise<Response>;
}
declare module 'orrery-node/dist/brand.js' {
  export const USDC_MAINNET: string;
}
declare module 'orrery-node/dist/manifest.js' {
  export function checkManifest(m: unknown): unknown;
  export function manifestHash(m: Buffer): Buffer;
}
declare module 'orrery-node/dist/keys.js' {
  export function loadOrCreateKeypair(path: string): import('@solana/web3.js').Keypair;
}
declare module 'orrery-node/dist/chain/send.js' {
  import type { Connection, Signer, Transaction } from '@solana/web3.js';
  export function sendFresh(conn: Connection, build: () => Transaction, signers: Signer[], tries?: number): Promise<string>;
}
declare module 'orrery-node/dist/chain/voucher.js' {
  import type { PublicKey, TransactionInstruction } from '@solana/web3.js';
  export type Voucher = { cumulative: bigint; usageHash: Buffer; signature: Buffer };
  export function decodeVoucher(v: string): Voucher;
  export function redeemInstructions(o: { caller: PublicKey; providerAuthority: PublicKey; channel: PublicKey; mint: PublicKey; sessionKey: PublicKey; voucher: Voucher }): TransactionInstruction[];
}
declare module 'orrery-node/dist/chain/program.js' {
  import type { PublicKey, TransactionInstruction } from '@solana/web3.js';
  export const ACCOUNT: { Channel: Uint8Array };
  export const IX: Record<string, Uint8Array>;
  export const TOKEN_PROGRAM: PublicKey;
  export const ATA_PROGRAM: PublicKey;
  export const programId: () => PublicKey;
  export function decodeChannel(data: Buffer): { payer: PublicKey; provider: PublicKey; sessionKey: PublicKey; mint: PublicKey; deposit: bigint; redeemed: bigint; usageHash: Buffer; openedAt: bigint; closingAt: bigint };
  export function decodeProvider(data: Buffer): { authority: PublicKey };
  export function decodeConfig(data: Buffer): { closeGraceSecs: bigint; minDeposit: bigint };
  export const pda: { channel(payer: PublicKey, provider: PublicKey, id: bigint): PublicKey; provider(authority: PublicKey): PublicKey; config(): PublicKey; ata(owner: PublicKey, mint: PublicKey): PublicKey };
  export const ins: {
    updateProvider(authority: PublicKey, a: { manifestHash?: Uint8Array; active?: boolean }): TransactionInstruction;
    registerProvider(authority: PublicKey, nodeKey: PublicKey, endpoint: string, manifestHash: Uint8Array): TransactionInstruction;
    openChannel(payer: PublicKey, provider: PublicKey, mint: PublicKey, id: bigint, deposit: bigint, sessionKey: PublicKey): TransactionInstruction;
    requestClose(payer: PublicKey, channel: PublicKey): TransactionInstruction;
    closeChannel(closer: PublicKey, providerAuthority: PublicKey, channel: PublicKey, payer: PublicKey, mint: PublicKey): TransactionInstruction;
  };
}
