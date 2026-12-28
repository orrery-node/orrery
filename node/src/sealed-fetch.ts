// One option for a program that uses an AI SDK already, and its requests are sealed on this computer and answered by a node
// on the network. The SDK stays what it was: OpenAI's, Anthropic's, or anything else that takes a `fetch` of its own.
//
//   import OpenAI from 'openai';
//   import { sealed } from 'orrery-node';
//   const client = new OpenAI(sealed('desk.example.com'));
//
// sealed() is what such an SDK's client is given; sealedFetch() is the fetch inside it, for a client with options of its own.
//
// The address the SDK would have called is not called: only what it asks for is read from it. Nothing listens on a port.
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Keypair, PublicKey } from '@solana/web3.js';
import { deskAt } from './ask.ts';
import { PUBLIC_RPC, USDC_MAINNET } from './brand.ts';
import { rpcConnection } from './chain/connect.ts';
import { passesFor } from './desk/holding.ts';
import { KeyBook, keyFrom, KeyShelf } from './desk/key.ts';
import { home, loadKeypair } from './keys.ts';
import { fetchPeer } from './proxy.ts';
import { paidHandler, type PaidBy } from './router/paidby.ts';
import { listedOn, offersOf } from './site.ts';
import { Purse, type Names } from './x402.ts';

export type SealedFetchOptions = {
  /** The model every request goes to, whatever the program names; `auto` takes any the site pays for. Without it a request
   * goes to the model it names, and one the site does not have is refused with the names of those it does. */
  model?: string;
  /** What the owner of the site gave you, when it answers only some people. */
  invite?: string;
  /** The wallet that pays a site that charges, as a keypair or the path of its key file: USDC on Solana, no SOL needed. */
  pay?: { secretKey: Uint8Array } | string;
  /** A key that was paid for in advance at this site (`orrery key buy`), as the line it is. One of its answers goes with each
   * request, and the site cannot tell which key it came from. */
  key?: string;
  /** The file the answers of a key are kept in: ~/.orrery/keys.json unless set, which `orrery ask --key` uses too. */
  keys?: string;
  /** A wallet that holds the token of a site that answers its holders, as a keypair or the path of its key file. It signs one
   * line a day and nothing leaves it; the site then sees that a holder is asking, and not which one. */
  holder?: { secretKey: Uint8Array } | string;
  /** The file the day's passes are kept in: ~/.orrery/passes.json unless set, which `orrery ask --holder` uses too. A wallet
   * gets them once a day, so keep the file where it is still there after a restart. */
  passes?: string;
  /** Dollars: the most one answer may cost (0.05) and the most this wallet spends in a day (1). */
  most?: number;
  perDay?: number;
  /** The Solana RPC the listing of a node is read from. */
  rpc?: string;
  /** The settlement mint; USDC unless set. */
  mint?: string;
  log?: (line: string) => void;
};

/** The same options, as a program gives them: to the function whose name it wrote. */
const given = (to: string): Names => ({ most: `The most option of ${to}`, perDay: `The perDay option of ${to}`, pay: `The pay option of ${to}`, model: `give ${to} the model option` });

const dollars = (n: number, what: string) => {
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${what} is a number of dollars above 0`);
  return BigInt(Math.round(n * 1e6));
};

/** What an AI SDK's client is given to be private: `new OpenAI(sealed(site))`, `new Anthropic(sealed(site))`,
 * `createOpenAI(sealed(site))`. Every request goes to `auto`, whatever model the program names, unless one is named here;
 * the answer says which model gave it. */
export function sealed(site: string, o: SealedFetchOptions = {}): { apiKey: string; fetch: typeof fetch } {
  return { apiKey: 'none', fetch: fetchOf(site, { model: 'auto', ...o }, given('sealed')) };
}

/** A `fetch` for an AI SDK. `site` pays for the answers and carries boxes it cannot open. */
export function sealedFetch(site: string, o: SealedFetchOptions = {}): typeof fetch {
  return fetchOf(site, o, given('sealedFetch'));
}

function fetchOf(site: string, o: SealedFetchOptions, names: Names): typeof fetch {
  const at = deskAt(site), conn = rpcConnection(o.rpc ?? PUBLIC_RPC);
  const keyOf = (k: { secretKey: Uint8Array } | string) => (typeof k === 'string' ? loadKeypair(k) : Keypair.fromSecretKey(k.secretKey));
  const bought = o.key === undefined ? null : keyFrom(o.key, `The key option of ${names.most!.split(' ').at(-1)}`);
  if (bought && bought.host !== at.host) throw new Error(`this key is for ${bought.host}, and not for ${at.host}`);
  if (bought && (o.pay !== undefined || o.holder !== undefined || o.invite !== undefined)) throw new Error('a key was paid for already, so pay, holder and invite do not go with it');
  const purse = o.pay === undefined ? null : new Purse({
    wallet: keyOf(o.pay), mint: new PublicKey(o.mint ?? USDC_MAINNET), most: dollars(o.most ?? 0.05, 'most'), perDay: dollars(o.perDay ?? 1, 'perDay'),
    blockhash: async () => (await conn.getLatestBlockhash('confirmed')).blockhash, names,
  });
  return fetchThrough({
    site: at, listedKey: listedOn(conn), get: fetchPeer, models: async () => (await offersOf(at, fetchPeer, o.invite)).models, log: o.log ?? (() => undefined), names,
    ...(o.model ? { model: o.model } : {}), ...(o.invite ? { invite: o.invite } : {}), ...(purse ? { purse } : {}),
    ...(bought ? { pass: new KeyBook(bought, at, fetchPeer, new KeyShelf(o.keys ?? home('keys.json'))) } : {}),
    ...(o.holder === undefined ? {} : { pass: passesFor(at, keyOf(o.holder), fetchPeer, o.passes ?? home('passes.json')) }),
  });
}

/** What an SDK asks for, whichever address it was made for. */
const WANTED = /\/(chat\/completions|messages(?:\/count_tokens)?|responses|models)\/?$/;

/** The address on this computer that `orrery router --paid-by` serves, without the address: a request goes in, and the
 * answer comes back as it is written. */
export function fetchThrough(by: PaidBy): typeof fetch {
  const answer = paidHandler({ names: given('sealedFetch'), ...by });
  return async (input, init) => {
    const r = new Request(input, init), { pathname } = new URL(r.url), { signal } = r, wanted = WANTED.exec(pathname)?.[1];
    signal.throwIfAborted();
    const { origin: _o, ...headers } = Object.fromEntries(r.headers), body = Buffer.from(await r.arrayBuffer());
    const req = Object.assign(Readable.from(body.length ? [body] : []), { method: r.method, url: wanted ? `/v1/${wanted}` : pathname, headers });
    return new Promise<Response>((done, fail) => {
      let out!: ReadableStreamDefaultController<Uint8Array>, over = false;
      const res = {
        headersSent: false,
        writeHead(status: number, h: Record<string, string>) {
          res.headersSent = true;
          done(new Response(new ReadableStream<Uint8Array>({ start: (c) => void (out = c), cancel: () => void (over = true) }), { status, headers: h }));
          return res;
        },
        write(s: string) { if (!over) out.enqueue(Buffer.from(s)); return true; },
        end(s?: string) {
          if (s) res.write(s);
          if (!over) out.close();
          over = true;
          return res;
        },
      };
      signal.addEventListener('abort', () => {
        if (!res.headersSent) return fail(signal.reason);
        if (!over) out.error(signal.reason);
        over = true;
      }, { once: true });
      answer(req as unknown as IncomingMessage, res as unknown as ServerResponse);
    });
  };
}
