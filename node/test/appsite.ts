// A stand-in for orrerynode.com with keys for sale and one computer behind it, for the tests of /apps: the desk that signs
// and strikes off the answers is the real one, on a stand-in for Solana, and so is the seal.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { Prepaid } from '../src/desk/prepaid.ts';
import { signerOf } from '../src/keys.ts';
import type { DeskEvent } from '../src/desk/carry.ts';
import * as seal from '../src/seal.ts';
import { Charge, toHeader } from '../src/x402.ts';

const NET = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
export type Asked = { model: string; max_tokens: number; stream: boolean; messages: { role: string; content: string }[] };

export async function appSite(says: (asked: Asked) => string[] | null = () => ['A payment ', 'channel.'], mint = Keypair.generate().publicKey) {
  const conn = {
    getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 9 }),
    getMultipleAccountsInfo: async () => { const b = Buffer.alloc(165); b.writeBigUInt64LE(50_000_000n, 64); return [null, { data: b }]; },
    simulateTransaction: async () => ({ value: { err: null, logs: [] } }),
    sendRawTransaction: async () => 'x',
    getSignatureStatuses: async () => ({ value: [{ confirmationStatus: 'confirmed' }] }),
    isBlockhashValid: async () => ({ value: true }),
  };
  const charge = new Charge({ conn: conn as never, wallet: Keypair.generate(), mint, amount: 20_000n, network: NET, everyMs: 1 }), desk = new Prepaid({ secret: new Uint8Array(32).fill(5), dir: mkdtempSync(join(tmpdir(), 'orrery-apps-')), charge, log: () => undefined });
  const nodeKey = Keypair.generate(), wire = { ...seal.newEnclaveKey(), mlkem: seal.mlkemKey() }, address = Keypair.generate().publicKey.toBase58();
  const node = { address, name: 'Orrery One', model: 'gpt-oss-120b', outside: false, context: 131_072, key: hex(wire.publicKey), sig: hex(signerOf(nodeKey)(seal.wireMessage(wire.publicKey))), node: hex(nodeKey.publicKey.toBytes()) };
  const json = (status: number, body: unknown) => Response.json(body, { status }), asked: Asked[] = [], carried: string[] = [];
  const it = {
    /** How many more computers could answer, and what happens while the list is on its way. No words: the model only thinks. */
    others: 0, listed: (): void => undefined,
    /** What the computer that answers read, and everything the site was sent. */
    asked, carried, desk, mint: mint.toBase58(),
    list: () => { it.listed(); return json(200, { nodes: Array.from({ length: 1 + it.others }, () => node), longest: { question: 16_384, answer: 1_000 } }); },
    /** One sealed question with an answer that was paid for. */
    async take(body: { sealed: Record<string, unknown>; pass: unknown }): Promise<Response> {
      carried.push(JSON.stringify(body));
      if (!(await desk.take(body.pass))) return desk.busy(body.pass) ? json(423, { error: 'A question with that answer of your key is being answered right now.' }) : json(409, { error: 'That answer was given already.' });
      const o = seal.openRequest(wire, { wire: 1, ...body.sealed } as never), q = JSON.parse(o.plaintext.toString('utf8')) as Asked;
      asked.push(q);
      const words = says(q), line = (v: unknown) => `${JSON.stringify(v)}\n`, box = (v: unknown) => line({ t: 'box', d: seal.encrypt(o.key, seal.padFrame(JSON.stringify(v))).toString('base64') });
      if (!words) { desk.back(body.pass); return new Response(line({ t: 'error', error: 'No computer answered in time. Try again in a minute.' })); }
      desk.answered(body.pass);
      return new Response(line({ t: 'reading' }) + line({ t: 'node', name: node.name, address, outside: false, ms: 40 }) + words.map((w) => box({ choices: [{ delta: { content: w }, finish_reason: null }] })).join('') + box({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + line({ t: 'paid', model: q.model, provider: { address, name: node.name }, outside: false, inputTokens: 9, outputTokens: 5, cost: '0.0002', ttftMs: 40, totalMs: 1_200 } satisfies DeskEvent));
    },
    keys: async () => json(200, await desk.state()),
    async sell(body: string, payment: string | null): Promise<Response> {
      const s = await desk.sell(JSON.parse(body) as never, payment);
      return Response.json(s.body, { status: s.status, headers: s.price ? { 'payment-required': toHeader(await charge.tag('https://orrerynode.com/api/key', 'why', s.price)) } : s.payment && s.tx ? { 'payment-response': charge.receipt(s.payment, s.tx) } : {} });
    },
    /** A wallet in a browser that signs whatever it is shown. */
    wallet: (k = Keypair.generate()) => ({ address: k.publicKey.toBase58(), async sign(tx: Uint8Array) { const t = VersionedTransaction.deserialize(tx); t.sign([k]); return t.serialize(); } }),
  };
  return it;
}
