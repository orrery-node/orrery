/** RFC 9497 in the verifiable mode, and what a browser or a terminal does with it (pass.js). */
export type Key = { secret: bigint; publicKey: Uint8Array };
export type Blinded = { input: Uint8Array; by: bigint; element: Uint8Array };
export type Signed = { elements: Uint8Array[]; proof: Uint8Array };
export type Pass = { input: Uint8Array; output: Uint8Array };
/** A pass as it travels, both parts in base64. */
export type SentPass = { i: string; o: string; /** One of a key that was paid for in advance (key.ts). */ paid?: true };
export type Kept = { day: string; asks: number; passes: SentPass[] };
export type HoldersSaid = { open: true; token: string; name: string | null; tiers: { bp: number; asks: number }[]; day: string; key: string; left: boolean };
type Get = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<Response>;

export function blind(input?: Uint8Array, by?: bigint): Promise<Blinded>;
export function signedByKey(publicKey: Uint8Array, given: readonly Uint8Array[], signed: Signed): Promise<boolean>;
export function unblind(publicKey: Uint8Array, mine: readonly Blinded[], signed: Signed): Promise<Pass[]>;
export function dayKey(secret: Uint8Array, day: string): Promise<Key>;
export function sign(key: Key, given: readonly Uint8Array[], r?: bigint): Promise<Signed>;
export function good(key: Key, pass: Pass): Promise<boolean>;

export function holdersAt(desk: string, get?: Get): Promise<HoldersSaid | null>;
export function takePasses(desk: string, wallet: { address: string; sign(line: Uint8Array): Promise<Uint8Array> }, named: Pick<HoldersSaid, 'day' | 'key'>, o?: { get?: Get; atMs?: number }): Promise<Kept | { asks: 0; share: string }>;
export class PassBook {
  constructor(desk: string, store?: { getItem(name: string): string | null; setItem(name: string, value: string): void } | null, now?: () => number);
  held(): Kept | null;
  keep(k: Kept): void;
  next(): SentPass | null;
  spent(p: SentPass): void;
}
