// The bill orrerynode.com/bill opens with: the longest one the last rehearsal paid, and what its local chain held for it.
//   cd node && pnpm tsx devtools/sample-bill.ts [<.local/e2e folder>]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBillFile } from '../src/bill.ts';

const work = process.argv[2] ?? fileURLToPath(new URL('../../.local/e2e', import.meta.url));
const units = (dollars: string) => BigInt(dollars.replace(/\D/g, '')).toString();
type Row = { channel: string; node: string; payer: string; state: string; deposit: string; cashed: string; hash: string };
const bill = parseBillFile(readFileSync(join(work, 'bill-longest.json'), 'utf8')), rows = JSON.parse(readFileSync(join(work, 'bill-chain.json'), 'utf8')) as Row[];
const same = new Map(rows.filter((r) => r.state === 'same').map((r) => [r.channel, r]));
const [longest] = bill.channels.filter((c) => same.has(c.channel)).sort((a, b) => b.lines.length - a.lines.length);
if (!longest) throw new Error('this rehearsal has no bill that is the same as its chain');
const r = same.get(longest.channel)!;
const chain = { [r.channel]: { redeemed: units(r.cashed), deposit: units(r.deposit), usageHash: r.hash, payer: r.payer, node: r.node } };
writeFileSync(new URL('../../web/src/data/sample-bill.json', import.meta.url), `${JSON.stringify({ bill: { ...bill, channels: [longest] }, chain })}\n`);
console.log(`${longest.name ?? r.node}: ${longest.lines.length - 1} answers, $${r.cashed} cashed`);
