// orrerynode.com/bill checks in the browser what `orrery bill --check` checks in a terminal. The two are written apart,
// one for a page and one for Node, so every kind of bill goes through both here and has to come out the same.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { byModel, check, hashes, isStart, MOST_CHANNELS, parseBill, raised, type BillLine as PageLine, type OnSolana } from '../../web/src/lib/bill.ts';
import { BillBook, checkBill, parseBillFile, readBill, type BillLine } from '../src/bill.ts';
import { nextUsageHash, ZERO_HASH, type UsageRecord } from '../src/usage.ts';

const NODE = Keypair.generate().publicKey.toBase58(), CHANNEL = Keypair.generate().publicKey.toBase58();
const answer = (i: number): UsageRecord => ({ requestId: `r-${i}`, model: i % 3 ? 'llama3.2:3b' : 'qwen3 é|x', inputTokens: 20 + i, outputTokens: 5 * i, cost: 100n + BigInt(i) });
type Place = { head: Buffer; total: bigint };

function paid(book: BillBook, n: number, o: Partial<Place> & { from?: number } = {}): Place[] {
  let head: Buffer = o.head ?? ZERO_HASH, total = o.total ?? 0n;
  const after = [{ head, total }];
  for (let i = o.from ?? 1; i < (o.from ?? 1) + n; i++) {
    const r = answer(i), next = nextUsageHash(head, r);
    book.write(CHANNEL, NODE, head, total, r, next, 1_000 + i);
    head = next; total += r.cost;
    after.push({ head, total });
  }
  return after;
}
const both = (lines: BillLine[], place: Place, deposit = 1_000_000n) => {
  const redeemed = place.total < deposit ? place.total : deposit;
  const page = check(lines as PageLine[], { redeemed: redeemed.toString(), deposit: deposit.toString(), usageHash: place.head.toString('hex') });
  const node = checkBill(lines, { redeemed, deposit, usageHash: place.head });
  // The page says less of a match: not the hash, which it already has.
  const { head: _, ...rest } = node as { head?: string } & typeof node;
  return { page, node: rest };
};
const file = (lines: unknown[], channels = 1) => JSON.stringify({ orrery: 'bill/1', made: 'now', program: 'p', channels: Array.from({ length: channels }, () => ({ channel: CHANNEL, name: 'Attic Mac', lines })) });

describe('the page that checks a bill', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-billpage-')), book = new BillBook(dir), after = paid(book, 12);
  const lines = readBill(dir, CHANNEL) as BillLine[], gap = { head: Buffer.alloc(32, 7), total: 5_000n };
  const longer = [...lines, ...(() => { const d = mkdtempSync(join(tmpdir(), 'orrery-billpage-')); paid(new BillBook(d), 4, { ...gap, from: 20 }); return readBill(d, CHANNEL) as BillLine[]; })()];

  it('says what the command says, about every kind of bill', () => {
    const changed = lines.map((l, i) => (i === 5 ? { ...l, cost: '1' } : l)) as BillLine[], short = lines.filter((_, i) => i !== 4), headless = lines.slice(1);
    const rewritten = (() => { let h: Buffer = ZERO_HASH; return lines.map((l) => { if ('start' in l) return l; const r = { ...l, model: l.model === 'llama3.2:3b' ? 'other' : l.model }; h = nextUsageHash(h, { requestId: r.id, model: r.model, inputTokens: r.in, outputTokens: r.out, cost: BigInt(r.cost) }); return { ...r, head: h.toString('hex').slice(0, 16) }; }) as BillLine[]; })();
    const cases: [string, BillLine[], Place, bigint?][] = [
      ['same', lines, after[12]], ['same', lines, after[7]], ['uncashed', lines, after[0]], ['same', lines, after[12], 700n],
      ['changed', changed, after[12]], ['changed', short, after[12]], ['changed', headless, after[12]], ['different', rewritten, after[12]],
      ['elsewhere', longer, { head: Buffer.alloc(32, 9), total: 3_000n }], ['same', longer, after[12]],
    ];
    for (const [state, bill, place, deposit] of cases) {
      const said = both(bill, place, deposit);
      assert.equal(said.page.state, state);
      assert.deepEqual(said.page, said.node);
    }
  });

  it('makes the hashes the router made, one a row', () => {
    assert.deepEqual(hashes(lines as PageLine[]), after.slice(1).map((a) => a.head.toString('hex')));
    assert.deepEqual(hashes(longer as PageLine[]).length, 16);
  });

  it('shows a raised price as every hash from that row down, and the line it is on', () => {
    const up = raised(lines as PageLine[], 4), was = hashes(lines as PageLine[]), now = hashes(up.lines);
    assert.equal(up.row, 7);
    assert.deepEqual(now.map((h, i) => h === was[i]), was.map((_, i) => i < 7));
    assert.deepEqual(both(up.lines as BillLine[], after[12]).page, { state: 'changed', line: 9 });
    assert.equal(raised(lines as PageLine[], 100).row, 0);
  });

  it('adds up each model', () => {
    const rows = byModel(lines as PageLine[]);
    assert.deepEqual(rows.map((r) => [r.model, r.answers]), [['llama3.2:3b', 8], ['qwen3 é|x', 4]]);
    assert.equal(rows.reduce((n, r) => n + r.units, 0n), after[12].total);
  });

  it('reads the files the command reads and refuses the ones it refuses', () => {
    const good = file(lines);
    assert.deepEqual(parseBill(good).channels, parseBillFile(good).channels);
    for (const bad of ['no', '{}', '[]', 'null', file([]), file([{ at: 1 }]), file([{ ...lines[1], cost: '-1' }]), file([{ ...lines[1], in: 1.5 }]), good.replace('bill/1', 'bill/2'), good.replace(CHANNEL, 'x')]) {
      assert.throws(() => parseBillFile(bad), bad.slice(0, 40));
      assert.throws(() => parseBill(bad), /not a file orrery bill --out wrote/, bad.slice(0, 40));
    }
    assert.throws(() => parseBill(file(lines, MOST_CHANNELS + 1)), /bill --check/);
  });

  it('opens with a bill the rehearsal paid, and it is the same', () => {
    const sample = JSON.parse(readFileSync(new URL('../../web/src/data/sample-bill.json', import.meta.url), 'utf8')) as { bill: unknown; chain: Record<string, OnSolana> };
    const bill = parseBill(JSON.stringify(sample.bill));
    assert.ok(bill.channels.length);
    for (const c of bill.channels) {
      const chain = sample.chain[c.channel], v = check(c.lines, chain);
      assert.equal(v.state, 'same', c.name);
      assert.equal(c.lines.find(isStart)?.node, chain.node);
    }
  });
});
