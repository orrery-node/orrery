// A key bought on the site with the wallet in the browser (web/src/lib/keybuy.ts). It has to be the very key the terminal
// makes, the desk has to take what the wallet signed, and the page may never have a wallet sign for more than it showed.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import bs58 from 'bs58';
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { deskAt, type Get } from '../src/ask.ts';
import { pda, TOKEN_PROGRAM } from '../src/chain/program.ts';
import { keyFrom, keyLine, keysAt, listOf as terminalList, markOf as markThere, signedFor } from '../src/desk/key.ts';
import { Prepaid } from '../src/desk/prepaid.ts';
import { Charge, readPayment, toHeader } from '../src/x402.ts';
import { buy, canBuy, dropKey, keepKey, keptKeys, listOf, markOf, newKey, NotPaid, type OnSale, signOnly, termsIn, tokenAccount, transferFor } from '../../web/src/lib/keybuy.ts';

const MINT = Keypair.generate().publicKey, NET = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', SELLER = Keypair.generate(), HOST = 'desk.example.com', SITE = deskAt(HOST);

/** An account on Solana with this much USDC in it. */
const purse = (units: bigint) => { const b = Buffer.alloc(165); b.writeBigUInt64LE(units, 64); return b; };
/** The desk behind the site, on a stand-in for Solana, reached the way the page and a terminal reach it. */
async function shop(amount = 20_000n, chain: Record<string, unknown> = {}, log: (line: string) => void = () => undefined) {
  const sent: VersionedTransaction[] = [], heard: string[] = [], conn = {
    getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 9 }),
    // What a buyer holds, who has USDC and no SOL, and what the desk has before it is paid.
    getMultipleAccountsInfo: async ([who]: PublicKey[]) => (who.equals(SELLER.publicKey) ? [{ lamports: 1_000_000 }, { data: purse(0n) }] : [null, { data: purse(50_000_000n) }]),
    simulateTransaction: async (_: unknown, c: { accounts?: unknown }) => ({ value: { err: null, logs: [], accounts: c.accounts ? [{ lamports: 990_000 }, { data: [purse(5_000_000n).toString('base64'), 'base64'] }] : null } }),
    sendRawTransaction: async (raw: Uint8Array) => { sent.push(VersionedTransaction.deserialize(raw)); return 'x'; },
    getSignatureStatuses: async () => ({ value: [{ confirmationStatus: 'confirmed' }] }),
    isBlockhashValid: async () => ({ value: true }), ...chain,
  };
  const charge = new Charge({ conn: conn as never, wallet: SELLER, mint: MINT, amount, network: NET, everyMs: 1, log }), desk = new Prepaid({ secret: new Uint8Array(32).fill(5), dir: mkdtempSync(join(tmpdir(), 'orrery-keybuy-')), charge, log });
  const answer = async (body: string, payment: string | null) => {
    heard.push(body, payment ?? '');
    const s = await desk.sell(JSON.parse(body) as never, payment);
    return Response.json(s.body, { status: s.status, headers: s.price ? { 'payment-required': toHeader(await charge.tag('https://desk.example.com/api/key', 'why', s.price)) } : s.payment && s.tx ? { 'payment-response': charge.receipt(s.payment, s.tx) } : {} });
  };
  return {
    sent, heard, sale: (await desk.state()) as OnSale,
    page: async (_: string, i: { headers: Record<string, string>; body: string }) => answer(i.body, i.headers['payment-signature'] ?? null),
    terminal: (async (_: string, i: { method: string; headers: Record<string, string>; body?: string }) => (i.method === 'GET' ? Response.json(await desk.state()) : answer(i.body!, i.headers['payment-signature'] ?? null))) as unknown as Get,
  };
}
/** A wallet in a browser: it signs, and gives the transaction back. */
const walletOf = (k: Keypair) => ({ address: k.publicKey.toBase58(), asked: 0, async sign(tx: Uint8Array) { this.asked += 1; const t = VersionedTransaction.deserialize(tx); t.sign([k]); return t.serialize(); } });
/** One that puts checks of its own into what it signs, some before the transfer and some after it, as wallets do. Some
 * wallets look at whoever pays the network fee too. */
const guarding = (k: Keypair, before: number, after: number, looksAt: PublicKey = k.publicKey, program = 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95') => ({ address: k.publicKey.toBase58(), async sign(tx: Uint8Array) {
  const m = TransactionMessage.decompile(VersionedTransaction.deserialize(tx).message), mine = pda.ata(k.publicKey, MINT, TOKEN_PROGRAM);
  const checks = (n: number, from: number) => Array.from({ length: n }, (_, i) => new TransactionInstruction({ programId: new PublicKey(program), keys: [{ pubkey: i % 2 ? looksAt : mine, isSigner: false, isWritable: false }], data: Buffer.from([from + i, 0, 4, 1]) }));
  const t = new VersionedTransaction(new TransactionMessage({ payerKey: m.payerKey, recentBlockhash: m.recentBlockhash, instructions: [...checks(before, 2), ...m.instructions, ...checks(after, 9)] }).compileToV0Message());
  t.sign([k]);
  return t.serialize();
} });

describe('a key bought in the browser', () => {
  it('is the key a terminal reads, with the same list', async () => {
    const k = newKey(HOST, 50), there = keyFrom(k.line);
    assert.equal(keyLine(there), k.line);
    const hex = (l: { element: Uint8Array }[]) => l.map((b) => Buffer.from(b.element).toString('hex'));
    assert.deepEqual(hex(await listOf(k)), hex(await terminalList(there)));
    const dashed = newKey('my-desk.example-site.com', 50);
    assert.deepEqual(hex(await listOf(dashed)), hex(await terminalList(keyFrom(dashed.line))));
  });

  it('finds the account a wallet keeps its USDC in', () => {
    for (let i = 0; i < 12; i++) { const k = Keypair.generate().publicKey; assert.equal(tokenAccount(k.toBase58(), MINT.toBase58()), pda.ata(k, MINT, TOKEN_PROGRAM).toBase58()); }
  });

  it('is paid with one transfer that the desk takes, and then works in a terminal with nothing more paid', async () => {
    const s = await shop(), me = Keypair.generate(), wallet = walletOf(me), k = newKey(HOST, 50), steps: string[] = [];
    const got = await buy(k, s.sale, s.page, wallet, (x) => void steps.push(x), MINT.toBase58());
    assert.deepEqual([steps, wallet.asked, s.sent.length, got.usd], [['making', 'signing', 'paying', 'checking'], 1, 1, '1.00']);
    assert.match(got.transaction!, /^[1-9A-HJ-NP-Za-km-z]{64,88}$/);
    // Neither the key nor what a question will carry was ever sent.
    const mine = await signedFor(keyFrom(k.line), SITE, (await keysAt(SITE, s.terminal))!, s.terminal);
    assert.deepEqual([mine.passes.length, mine.charged, s.sent.length], [50, null, 1]);
    const all = s.heard.join(' ');
    assert.ok(!all.includes(k.line.split('-')[2]) && mine.passes.every((p) => !all.includes(p.i) && !all.includes(p.o)));
    // The page closed right after paying: the same key gets its list again, and the wallet is not asked.
    assert.deepEqual(await buy(k, s.sale, s.page, null, undefined, MINT.toBase58()), { usd: null, transaction: null, passes: got.passes });
    // What it gives back is what the terminal has, one for each question.
    assert.deepEqual(got.passes.map((p) => ({ ...p, paid: true })), mine.passes);
    assert.deepEqual([wallet.asked, s.sent.length], [1, 1]);
  });

  it('is sold to a wallet that adds checks of its own to what it signs', async () => {
    for (const [before, after] of [[0, 4], [2, 2], [3, 0], [2, 6]]) {
      const s = await shop(), k = newKey(HOST, 50), got = await buy(k, s.sale, s.page, guarding(Keypair.generate(), before, after), undefined, MINT.toBase58());
      assert.deepEqual([got.usd, got.passes.length, s.sent.length], ['1.00', 50, 1], `${before} before and ${after} after`);
      assert.equal(s.sent[0].message.compiledInstructions.length, 4 + before + after);
    }
  });

  it('is sold to a wallet whose checks look at the desk\u2019s own wallet too, as long as the desk keeps what it has', async () => {
    const s = await shop(), got = await buy(newKey(HOST, 50), s.sale, s.page, guarding(Keypair.generate(), 2, 4, SELLER.publicKey), undefined, MINT.toBase58());
    assert.deepEqual([got.usd, got.passes.length, s.sent.length], ['1.00', 50, 1]);
    const robbed = await shop(20_000n, { simulateTransaction: async () => ({ value: { err: null, logs: [], accounts: [{ lamports: 0 }, { data: [purse(1_000_000n).toString('base64'), 'base64'] }] } }) });
    await assert.rejects(buy(newKey(HOST, 50), robbed.sale, robbed.page, guarding(Keypair.generate(), 0, 2, SELLER.publicKey), undefined, MINT.toBase58()), (e: Error) => e instanceof NotPaid && /more than the network fee for it\. Nothing was charged\.$/.test(e.message));
    assert.equal(robbed.sent.length, 0);
  });

  it('leaves the wallet room for them', async () => {
    const s = await shop(), me = Keypair.generate(), r = await s.page('', { headers: {}, body: JSON.stringify({ answers: 50, list: (await listOf(newKey(HOST, 50))).map((b) => Buffer.from(b.element).toString('base64')) }) });
    const tx = VersionedTransaction.deserialize(transferFor(termsIn(r.headers.get('payment-required'), '1.00', MINT.toBase58()), me.publicKey.toBase58())), limit = Buffer.from(tx.message.compiledInstructions[0].data);
    assert.deepEqual([limit[0], limit.readUInt32LE(1)], [2, 100_000]);
  });

  it('is paid by a wallet with SOL alone, so that it is asked for one signature and no other is on it', async () => {
    const me = Keypair.generate(), s = await shop(20_000n, { getMultipleAccountsInfo: async (k: PublicKey[]) => { assert.deepEqual(k.map(String), [me.publicKey, pda.ata(me.publicKey, MINT, TOKEN_PROGRAM)].map(String)); return [{ lamports: 10_000_000 }, { data: purse(1_000_000n) }]; } });
    const got = await buy(newKey(HOST, 50), s.sale, s.page, walletOf(me), undefined, MINT.toBase58()), [tx] = s.sent;
    assert.deepEqual([got.usd, got.passes.length, s.sent.length], ['1.00', 50, 1]);
    assert.deepEqual([tx.signatures.length, tx.message.staticAccountKeys[0].toBase58(), tx.message.header.numRequiredSignatures], [1, me.publicKey.toBase58(), 1]);
    assert.equal(tx.message.staticAccountKeys.some((k) => k.equals(SELLER.publicKey)), false, 'the site\u2019s own wallet is not in it');
    assert.equal(got.transaction, bs58.encode(tx.signatures[0]));
    // The same with a wallet that adds checks of its own.
    const g = await shop(20_000n, { getMultipleAccountsInfo: async () => [{ lamports: 10_000_000 }, { data: purse(9_000_000n) }] });
    assert.equal((await buy(newKey(HOST, 50), g.sale, g.page, guarding(Keypair.generate(), 2, 4), undefined, MINT.toBase58())).passes.length, 50);
  });

  it('asks no wallet for what it doesn\u2019t hold', async () => {
    for (const [holds, says] of [[999_999n, /^That wallet holds \$0\.99 in USDC on Solana, and this key costs \$1\.00\. Put some USDC in it, or switch to another account in your wallet, and press again\. Nothing was charged\.$/], [0n, /^That wallet holds no USDC on Solana, and this key costs \$1\.00\./]] as const) {
      const wallet = walletOf(Keypair.generate()), s = await shop(20_000n, { getMultipleAccountsInfo: async () => [{ lamports: 10_000_000 }, { data: purse(holds) }] });
      await assert.rejects(buy(newKey(HOST, 50), s.sale, s.page, wallet, undefined, MINT.toBase58()), (e: Error) => says.test(e.message));
      assert.deepEqual([wallet.asked, s.sent.length], [0, 0]);
    }
    // Solana doesn't answer: the wallet is asked, and the desk pays the network fee as before.
    const s = await shop(20_000n, { getMultipleAccountsInfo: async () => { throw new Error('down'); } }), got = await buy(newKey(HOST, 50), s.sale, s.page, walletOf(Keypair.generate()), undefined, MINT.toBase58());
    assert.deepEqual([got.usd, s.sent[0].signatures.length], ['1.00', 2]);
  });

  it('is put away when the payment was turned away or failed, with the reason and that nothing was charged', async () => {
    const lines: string[] = [], turned = await shop(20_000n, {}, (l) => void lines.push(l)), stranger = Keypair.generate(), other = Keypair.generate().publicKey.toBase58();
    await assert.rejects(buy(newKey(HOST, 50), turned.sale, turned.page, guarding(stranger, 0, 1, stranger.publicKey, other), undefined, MINT.toBase58()), (e: Error) => e instanceof NotPaid && e.message.includes(`a part for ${other}`) && e.message.endsWith('Nothing was charged.'));
    assert.equal(turned.sent.length, 0);
    // Whoever runs the desk reads why, and not who.
    assert.ok(lines.some((l) => l.startsWith('a payment for a key was turned away: ') && l.includes(`token 12, memo, ${other} 9`)) && !lines.join(' ').includes(stranger.publicKey.toBase58()), lines.join('\n'));

    lines.length = 0;
    const stopped = await shop(20_000n, { simulateTransaction: async () => ({ value: { err: { InstructionError: [3, 'ProgramFailedToComplete'] }, logs: ['Program log: hello', 'Program X failed: exceeded CUs meter'] } }) }, (l) => void lines.push(l));
    await assert.rejects(buy(newKey(HOST, 50), stopped.sale, stopped.page, walletOf(Keypair.generate()), undefined, MINT.toBase58()), (e: Error) => e instanceof NotPaid && /would not go through on Solana\. Nothing was charged\.$/.test(e.message));
    assert.ok(lines.some((l) => /would not go through: .*ProgramFailedToComplete.*exceeded CUs meter/.test(l)), lines.join('\n'));

    const failed = await shop(20_000n, { getSignatureStatuses: async () => ({ value: [{ err: { InstructionError: [2, 'Custom'] } }] }) });
    await assert.rejects(buy(newKey(HOST, 50), failed.sale, failed.page, walletOf(Keypair.generate()), undefined, MINT.toBase58()), (e: Error) => e instanceof NotPaid && /failed on Solana/.test(e.message));
  });

  it('is a transfer of exactly the price, which the desk pays the fee of', async () => {
    const s = await shop(), me = Keypair.generate(), r = await s.page('', { headers: {}, body: JSON.stringify({ answers: 250, list: (await listOf(newKey(HOST, 250))).map((b) => Buffer.from(b.element).toString('base64')) }) });
    const terms = termsIn(r.headers.get('payment-required'), '5.00', MINT.toBase58()), tx = VersionedTransaction.deserialize(transferFor(terms, me.publicKey.toBase58()));
    tx.sign([me]);
    const header = toHeader({ x402Version: 2, accepted: terms, payload: { transaction: Buffer.from(tx.serialize()).toString('base64') } });
    const p = readPayment(header, { amount: 5_000_000n, mint: MINT, seller: SELLER.publicKey, network: NET });
    assert.ok(typeof p !== 'string', String(p));
    assert.deepEqual([p.units, p.payer.toBase58(), tx.message.staticAccountKeys[0].toBase58()], [5_000_000n, me.publicKey.toBase58(), SELLER.publicKey.toBase58()]);
    assert.throws(() => transferFor(terms, SELLER.publicKey.toBase58()), /the one the site is paid into/);
  });

  it('is never signed for when the site asks for more than the page showed, or for something else', async () => {
    const s = await shop(), wallet = walletOf(Keypair.generate()), cheap = { ...s.sale, packs: [{ answers: 50, usd: '0.99' }] };
    await assert.rejects(buy(newKey(HOST, 50), cheap, s.page, wallet, undefined, MINT.toBase58()), /asked for more than this page showed\. Nothing was signed/);
    await assert.rejects(buy(newKey(HOST, 50), s.sale, s.page, wallet), /named no price this page can pay/, 'another coin than USDC');
    for (const h of [null, '', 'x', toHeader({ accepts: [] }), toHeader({ accepts: 'all' })]) assert.throws(() => termsIn(h, '1.00', MINT.toBase58()), /named no price/);
    assert.deepEqual([wallet.asked, s.sent.length], [0, 0]);
  });

  it('is not used when it was signed with a key of its own', async () => {
    const s = await shop(), other = Buffer.from(Keypair.generate().publicKey.toBytes()).toString('base64');
    await assert.rejects(buy(newKey(HOST, 50), { ...s.sale, key: other }, s.page, walletOf(Keypair.generate()), undefined, MINT.toBase58()), /could tell yours apart/);
  });

  it('is put away only when the site says that it was never paid for', async () => {
    const s = await shop(), k = newKey(HOST, 50);
    await assert.rejects(buy(k, s.sale, s.page, null, undefined, MINT.toBase58()), (e: Error) => e instanceof NotPaid && /never paid for/.test(e.message));
    for (const status of [400, 429, 500, 502, 503]) await assert.rejects(buy(k, s.sale, async () => Response.json({ error: 'later' }, { status }), null), (e: Error) => !(e instanceof NotPaid));
    await assert.rejects(buy(k, s.sale, async () => { throw new TypeError('Failed to fetch'); }, null), (e: Error) => !(e instanceof NotPaid));
  });

  it('says what the site said', async () => {
    const s = await shop();
    await assert.rejects(buy(newKey(HOST, 50), s.sale, async () => Response.json({ error: 'No keys are sold here right now.' }, { status: 503 }), null), /^Error: No keys are sold here right now\.$/);
    await assert.rejects(buy(newKey(HOST, 50), s.sale, async () => new Response('<html>', { status: 502 }), null), /Something went wrong \(502\)/);
    await assert.rejects(buy({ ...newKey(HOST, 50), answers: 60 }, s.sale, s.page, null), /no key of that size/);
  });

  it('stays in this browser until its owner says they have it', () => {
    const box = new Map<string, string>(), store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) }, k = { ...newKey(HOST, 50), paid: false };
    assert.deepEqual(keptKeys(store), []);
    keepKey(store, k);
    assert.deepEqual(keptKeys(store), [k]);
    keepKey(store, { ...k, paid: true });
    assert.deepEqual(keptKeys(store), [{ ...k, paid: true }]);
    dropKey(store, k.line);
    assert.deepEqual([keptKeys(store), box.size], [[], 0]);
    for (const odd of ['[{"line":"sk-x"},null]', '{"line":"ork-50-x"}', 'oops']) { box.set('orrery.keys/1', odd); assert.deepEqual(keptKeys(store), []); }
    const full = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('blocked'); } };
    keepKey(full, k); dropKey(full, k.line);
    assert.deepEqual(keptKeys(full), []);
  });

  it('stays when another tab of the page buys one too, and lets go of its own', () => {
    const box = new Map<string, string>(), store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    const [a, b] = [50, 250].map((n) => ({ ...newKey(HOST, n), paid: false }));
    keepKey(store, a);
    keepKey(store, b);
    // The wallet of the second tab says no.
    dropKey(store, b.line);
    keepKey(store, { ...a, paid: true });
    assert.deepEqual(keptKeys(store), [{ ...a, paid: true }]);
    const shop = readFileSync(new URL('../../web/src/components/KeyShop.tsx', import.meta.url), 'utf8');
    assert.match(shop, /signed = true; keepKey\(store\(\), bought\)/, 'and is written down again before the payment is sent');
    // Asked before the wallet is, wherever the key is bought: a browser that keeps nothing would lose it with the page.
    const keeps = shop.indexOf('if ((w || onHave) && !keptKeys(store()).some((x) => x.line === k!.line)) throw new Error(`This browser keeps nothing'), signs = shop.indexOf('await signOnly(w, account, tx)');
    assert.ok(keeps > 0 && keeps < signs);
    const page = readFileSync(new URL('../../web/src/app/key/page.tsx', import.meta.url), 'utf8');
    assert.ok(page.includes('<KeyModels />') && !/Any model|Kimi|MiniMax/.test(page), 'the page promises no model the desk may not pay for');
    assert.ok(page.includes('<KeyPicture />') && !/draws? too/.test(page), 'and says that a key draws only while it does');
  });

  it('shows what it was signed with the way a terminal does', async () => {
    const s = await shop();
    assert.match(markOf(s.sale), /^[0-9a-f]{4}( [0-9a-f]{4}){3}$/);
    assert.equal(markOf(s.sale), markThere(s.sale));
  });

  it('needs a wallet that signs without sending', async () => {
    const w = (features: Record<string, unknown>) => ({ name: 'W', icon: '', chains: ['solana:mainnet'], accounts: [], features });
    assert.deepEqual([canBuy(w({ 'solana:signAndSendTransaction': {} })), canBuy(w({ 'solana:signTransaction': {} }))], [false, true]);
    let on = '';
    const got = await signOnly(w({ 'solana:signTransaction': { signTransaction: async (i: { chain: string; transaction: Uint8Array }) => { on = i.chain; return [{ signedTransaction: i.transaction.slice(0, 2) }]; } } }), { address: 'a', publicKey: new Uint8Array(32), chains: [] }, Uint8Array.of(1, 2, 3));
    assert.deepEqual([Array.from(got), on], [[1, 2], 'solana:mainnet']);
  });
});
