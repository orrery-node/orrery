// Asking from any Solana wallet with nothing installed: the part that runs in the page. It finds the wallets the
// browser has (the Wallet Standard handshake, no library), has the chosen one sign and send the one transaction that
// opens a payment channel, and from then on pays each answer itself: a session key made in the browser (WebCrypto
// Ed25519, its private half never exported) signs the voucher a router would, the same 88 bytes the program checks.
// Nothing here imports a package, so it runs the same in the page and in the tests.

export const SOLANA_MAINNET = 'solana:mainnet';
export const VOUCHER_PREFIX = 'orrery/voucher/1';

export type WalletAccount = { address: string; publicKey: Uint8Array; chains: readonly string[] };
export type StandardWallet = {
  name: string;
  icon: string;
  chains: readonly string[];
  accounts: readonly WalletAccount[];
  features: Record<string, unknown>;
};

type ConnectFeature = { connect(input?: { silent?: boolean }): Promise<{ accounts: readonly WalletAccount[] }> };
type SignAndSendFeature = {
  signAndSendTransaction(...inputs: { account: WalletAccount; transaction: Uint8Array; chain: string }[]): Promise<{ signature: Uint8Array }[]>;
};

/** A wallet that can open a channel here: it is on Solana mainnet, connects, and signs and sends a transaction. */
export function canPay(w: StandardWallet): boolean {
  return w.chains.includes(SOLANA_MAINNET) && 'standard:connect' in w.features && 'solana:signAndSendTransaction' in w.features;
}

type SignMessageFeature = { signMessage(...inputs: { account: WalletAccount; message: Uint8Array }[]): Promise<{ signedMessage: Uint8Array; signature: Uint8Array }[]> };

/** A wallet that can sign a line of text, which moves nothing and costs nothing. */
export const canSign = (w: StandardWallet): boolean => 'solana:signMessage' in w.features;

export async function signMessage(w: StandardWallet, account: WalletAccount, message: Uint8Array): Promise<Uint8Array> {
  const [out] = await (w.features['solana:signMessage'] as SignMessageFeature).signMessage({ account, message });
  return out.signature;
}

/** The Wallet Standard handshake, both ways round: wallets that loaded first answer the app-ready event, wallets that
 * load later announce themselves. onChange gets every wallet that can pay here, once per wallet, in the order found. */
export function discoverWallets(target: EventTarget, onChange: (wallets: StandardWallet[]) => void): () => void {
  const found: StandardWallet[] = [];
  const register = (...wallets: StandardWallet[]) => {
    const added = wallets.filter((w) => canPay(w) && !found.includes(w));
    if (added.length) {
      found.push(...added);
      onChange([...found]);
    }
    return () => undefined;
  };
  const api = Object.freeze({ register });
  const heard = (e: Event) => {
    const callback = (e as CustomEvent<unknown>).detail;
    if (typeof callback === 'function') (callback as (a: typeof api) => void)(api);
  };
  target.addEventListener('wallet-standard:register-wallet', heard);
  target.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }));
  return () => target.removeEventListener('wallet-standard:register-wallet', heard);
}

/** Asks the wallet to connect and returns the account it gives, or null when it gives none. */
export async function connectWallet(w: StandardWallet): Promise<WalletAccount | null> {
  const { accounts } = await (w.features['standard:connect'] as ConnectFeature).connect();
  return accounts.find((a) => a.chains.length === 0 || a.chains.includes(SOLANA_MAINNET)) ?? accounts[0] ?? null;
}

/** The wallet signs the transaction and sends it itself; returns the transaction's signature. */
export async function signAndSend(w: StandardWallet, account: WalletAccount, transaction: Uint8Array): Promise<string> {
  const [out] = await (w.features['solana:signAndSendTransaction'] as SignAndSendFeature).signAndSendTransaction({ account, transaction, chain: SOLANA_MAINNET });
  return base58(out.signature);
}

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits: number[] = [];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  return '1'.repeat(zeros) + digits.reverse().map((d) => ALPHABET[d]).join('');
}

export function fromBase58(s: string): Uint8Array {
  let zeros = 0;
  while (zeros < s.length && s[zeros] === '1') zeros++;
  const bytes: number[] = [];
  for (let i = zeros; i < s.length; i++) {
    let carry = ALPHABET.indexOf(s[i]);
    if (carry < 0) throw new Error('not base58');
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  return new Uint8Array([...new Array<number>(zeros).fill(0), ...bytes.reverse()]);
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** A session key for this page: the private half stays inside the browser's crypto and is never exported. */
export async function newSessionKey(subtle: SubtleCrypto = crypto.subtle): Promise<{ privateKey: CryptoKey; address: string }> {
  const pair = (await subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair;
  const raw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  return { privateKey: pair.privateKey, address: base58(raw) };
}

/** The 88 bytes a voucher signs, as the program rebuilds them: the prefix, the channel, the total so far, the usage hash. */
export function voucherMessage(channel: Uint8Array, cumulative: bigint, usageHash: Uint8Array): Uint8Array<ArrayBuffer> {
  if (channel.length !== 32) throw new Error('a channel address is 32 bytes');
  if (usageHash.length !== 32) throw new Error('usage hash must be 32 bytes');
  const out = new Uint8Array(VOUCHER_PREFIX.length + 72);
  out.set(new TextEncoder().encode(VOUCHER_PREFIX), 0);
  out.set(channel, VOUCHER_PREFIX.length);
  new DataView(out.buffer).setBigUint64(VOUCHER_PREFIX.length + 32, cumulative, true);
  out.set(usageHash, VOUCHER_PREFIX.length + 40);
  return out;
}

export type UsageRecord = { requestId: string; model: string; inputTokens: number; outputTokens: number; cost: bigint };

/** The running hash over every answer paid for on a channel, as a router keeps it. */
export async function nextUsageHash(prev: Uint8Array, r: UsageRecord, subtle: SubtleCrypto = crypto.subtle): Promise<Uint8Array> {
  const line = new TextEncoder().encode(`${r.requestId}|${r.model}|${r.inputTokens}|${r.outputTokens}|${r.cost}`);
  const both = new Uint8Array(prev.length + line.length);
  both.set(prev, 0);
  both.set(line, prev.length);
  return new Uint8Array(await subtle.digest('SHA-256', both));
}

/** A voucher, signed by the page's session key, in the form a node reads (total.hash.signature). */
export async function signVoucher(key: CryptoKey, channel: string, cumulative: bigint, usageHash: Uint8Array, subtle: SubtleCrypto = crypto.subtle): Promise<string> {
  const sig = new Uint8Array(await subtle.sign({ name: 'Ed25519' }, key, voucherMessage(fromBase58(channel), cumulative, usageHash)));
  return `${cumulative}.${hex(usageHash)}.${base58(sig)}`;
}

/** One channel this page pays through: what it has paid so far, and the voucher for the latest answer. */
export type PageChannel = { channel: string; provider: string; deposit: bigint; cumulative: bigint; usageHash: Uint8Array; voucher: string | null };

export function newPageChannel(channel: string, provider: string, deposit: bigint): PageChannel {
  return { channel, provider, deposit, cumulative: 0n, usageHash: new Uint8Array(32), voucher: null };
}

/** Pays for one answer: adds its cost to the total, chains its usage into the hash and signs the new total. */
export async function settle(c: PageChannel, key: CryptoKey, r: UsageRecord, subtle: SubtleCrypto = crypto.subtle): Promise<PageChannel> {
  if (r.cost < 0n) throw new Error('a cost is never below zero');
  const cumulative = c.cumulative + r.cost;
  if (cumulative > c.deposit) throw new Error('this answer costs more than the channel has left');
  const usageHash = await nextUsageHash(c.usageHash, r, subtle);
  return { ...c, cumulative, usageHash, voucher: await signVoucher(key, c.channel, cumulative, usageHash, subtle) };
}
