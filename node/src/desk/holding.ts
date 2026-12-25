// The terminal's side of `orrery desk --holders`: a wallet on this computer shows once a day what it holds, and the passes
// it gets are kept here for every command that asks through the same site (pass.js has the rest).
import { readFileSync } from 'node:fs';
import type { Keypair } from '@solana/web3.js';
import type { Get } from '../ask.ts';
import { signerOf, writePrivate } from '../keys.ts';
import { holdersAt, PassBook, takePasses, type Kept } from './pass.js';

/** A file only its owner can read, spoken to as a browser speaks to localStorage. */
export function shelfAt(path: string): { getItem(name: string): string | null; setItem(name: string, value: string): void } {
  const all = (): Record<string, string> => {
    try {
      const j = JSON.parse(readFileSync(path, 'utf8')) as unknown;
      return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, string>) : {};
    } catch {
      return {};
    }
  };
  return {
    getItem: (name) => { const v = all()[name]; return typeof v === 'string' ? v : null; },
    setItem: (name, value) => writePrivate(path, `${JSON.stringify({ ...all(), [name]: value }, null, 1)}\n`),
  };
}

/** What this computer has for one site: the passes it keeps, and the same passes as questions take them. */
export type Holding = { book: PassBook; held: Kept; pass: Pick<PassBook, 'next' | 'spent'> & { renew(): Promise<void> } };

/** The passes for a site: the ones kept here from earlier today, or new ones for the wallet named. Null when there are
 * none and no wallet was named. Throws in words when the wallet holds too little, or the site has nothing for holders. */
export async function holdingAt(site: URL, wallet: Keypair | null, get: Get, path: string, now: () => number = Date.now): Promise<Holding | null> {
  const desk = new URL('../', site).href, book = new PassBook(desk, shelfAt(path), now);
  const web = (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => get(url, { method: init.method ?? 'GET', headers: init.headers ?? {}, ...(init.body === undefined ? {} : { body: init.body }) } as Parameters<Get>[1]);
  const show = async (w: Keypair): Promise<void> => {
    const said = await holdersAt(desk, web);
    if (!said) throw new Error(`${site.host} has no questions for the holders of a token`);
    if (said.left === false) throw new Error(`${site.host} has paid for as many answers as it does in a day. Try again after 00:00 UTC`);
    const sign = signerOf(w), kept = await takePasses(desk, { address: w.publicKey.toBase58(), sign: async (line) => sign(line) }, said, { get: web, atMs: now() })
      .catch((e: Error) => { throw new Error(`${site.host}: ${e.message}`); });
    if (!('passes' in kept)) throw new Error(`this wallet holds ${kept.share} of the supply${said.name ? ` of ${said.name}` : ''}, and ${site.host} answers holders from ${said.tiers[0].bp / 100}%`);
    book.keep(kept);
  };
  if (!book.held()?.passes.length) {
    if (!wallet) return null;
    await show(wallet);
  }
  let showing: Promise<void> | null = null;
  // A router runs for weeks and the passes end with the day, so the wallet named is shown again on the next one.
  const renew = async () => { if (wallet && !book.held()) await (showing ??= show(wallet).finally(() => { showing = null; })); };
  return { book, held: book.held()!, pass: { next: () => book.next(), spent: (p) => book.spent(p), renew } };
}

/** The passes for a program that has not asked yet: its wallet is shown with the first question, once however many come
 * together, and again on another try when that did not work. */
export function passesFor(site: URL, wallet: Keypair, get: Get, path: string, now: () => number = Date.now): Holding['pass'] {
  let mine: Holding | null = null, first: Promise<Holding | null> | null = null;
  return {
    next: () => mine?.pass.next() ?? null,
    spent: (p) => mine?.pass.spent(p),
    renew: async () => {
      if (mine) return mine.pass.renew();
      mine = await (first ??= holdingAt(site, wallet, get, path, now).finally(() => { first = null; }));
    },
  };
}
