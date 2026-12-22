import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { providerConsolePage } from '../src/provider/console.ts';
import { askFirst, FIRST_ASK_AT, unpaidConsole, unpaidLine, unpaidNote, writeFirstAnswer } from '../src/provider/firstanswer.ts';
import { joinedLines } from '../src/provider/join.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';
import { quietNote } from '../src/provider/reach.ts';

// A node nobody has paid yet says how it gets its first question now: its listing in the box on /run, where the demo
// asks it and pays it. The operator does that; the node calls nothing.
const L = '8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg';
const dir = () => mkdtempSync(join(tmpdir(), 'orrery-ask-'));
const node = (d: string, over: Partial<ProviderConfig> = {}) => new ProviderNode({
  name: 'Porch', listen: 0, publicUrl: 'https://node.example.com', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET,
  authority: Keypair.generate().publicKey.toBase58(), dataDir: d, upstream: { baseUrl: 'http://127.0.0.1:1/v1' }, models: [], ...over,
} as ProviderConfig);

describe('a node nobody has paid yet', () => {
  it('names its own listing and the page the box is on, which is there', () => {
    assert.equal(askFirst(L), `to have it asked its first question now, put ${L} in the box on orrerynode.com/run: the demo there asks it one and pays it`);
    assert.equal(FIRST_ASK_AT, 'orrerynode.com/run');
    assert.match(readFileSync(new URL('../../web/src/app/run/page.tsx', import.meta.url), 'utf8'), /<FirstAsk \/>/);
  });

  it('is told so once it is listed, right under the transaction, and not when it was listed before', () => {
    const on = joinedLines({ listing: L, tx: 'abc', config: 'c', ask: askFirst(L) });
    assert.deepEqual(on.slice(0, 2), [`listed on Solana: ${L}  tx abc`, askFirst(L)]);
    assert.equal(joinedLines({ listing: L, config: 'c' }).some((l) => l.includes(FIRST_ASK_AT)), false);
  });

  it('reads it in the log three minutes in, whether routers have found it or not', () => {
    assert.equal(unpaidNote(L), `routers reach this node, and none has paid it for an answer yet; ${askFirst(L)}`);
    const alone = quietNote(180_000);
    assert.equal(quietNote(180_000, askFirst(L)), `${alone}. Or ${askFirst(L)}`);
    assert.ok(!alone.includes(FIRST_ASK_AT));
  });

  it('has it in provider status and in the console, in the place of the first paid answer', () => {
    assert.equal(unpaidLine(L), `  first paid answer     none yet; ${askFirst(L)}`);
    const page = providerConsolePage();
    assert.ok(page.includes('s.unpaid?unpaidConsole(s.provider):firstAnswerConsole(fa,Date.now())'));
    const inPage = new Function(`${unpaidConsole.toString()};return unpaidConsole(${JSON.stringify(L)})`)() as string;
    assert.equal(inPage, `No router has paid this node for an answer yet. To have it asked its first question now, put ${L} in the box on orrerynode.com/run: the demo there asks it one and pays it.`);
  });

  it('stops saying it with the first paid answer, whatever kept it: the record, the log of answers, and a free answer does not count', () => {
    const fresh = node(dir());
    assert.equal(fresh.askFirst(), askFirst(fresh.pda.toBase58()));
    assert.equal((fresh.status() as { unpaid?: boolean }).unpaid, true);
    const kept = dir();
    writeFirstAnswer(join(kept, 'first.json'), { at: 1, model: 'm', units: '15' });
    assert.equal(node(kept).askFirst(), null);
    assert.equal('unpaid' in node(kept).status(), false);
    const row = (cost: string) => `${JSON.stringify({ at: 1, model: 'm', cost, inputTokens: 1, outputTokens: 1, ttftMs: 1, totalMs: 1 })}\n`;
    const served = dir();
    writeFileSync(join(served, 'served.jsonl'), row('0.000015'));
    assert.equal(node(served).askFirst(), null);
    const free = dir();
    writeFileSync(join(free, 'served.jsonl'), row('0.000000'));
    assert.notEqual(node(free).askFirst(), null);
  });

  it('says nothing of it on a chain where it is paid in another dollar than the demo\u2019s', () => {
    const n = node(dir(), { settleMint: Keypair.generate().publicKey.toBase58() });
    assert.equal(n.askFirst(), null);
    assert.equal('unpaid' in n.status(), false);
  });

  it('counts its first priced answer as the first once, and stops asking with it', () => {
    const n = node(dir()) as unknown as { firstPaid(model: string, cost: bigint): { model: string; units: string } | null; askFirst(): string | null };
    assert.equal(n.firstPaid('m', 0n), null);
    assert.notEqual(n.askFirst(), null);
    assert.deepEqual([n.firstPaid('m', 15n)?.units, n.askFirst(), n.firstPaid('m', 15n)], ['15', null, null]);
  });
});
