import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { genesis, silent } from '@/lib/genesis';
import { cardLines } from '@/lib/sky';
import { CARD, RunCard } from '@/og/run-card';

// Drawn when it is asked for, never while the site is being built: the list starts the demo's router.
export const dynamic = 'force-dynamic';
export const size = CARD;
export const contentType = 'image/png';
export const alt = 'Every node answering on Orrery now, read from Solana, and the next place, open';

export default async function Image() {
  const [g, sans] = await Promise.all([genesis(), readFile(join(process.cwd(), 'src/og/InstrumentSans-Medium.ttf'))]);
  return new ImageResponse(<RunCard lines={cardLines(g.rows, new Set(g.rows.filter((r) => silent(r, g.away.get(r.address))).map((r) => r.address)))} />, {
    ...size,
    fonts: [{ name: 'Instrument Sans', data: sans, weight: 500, style: 'normal' }],
    // The list is read once an hour, so a card is not kept longer than that.
    headers: { 'cache-control': 'public, max-age=3600' },
  });
}
