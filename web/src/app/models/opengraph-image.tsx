import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { board } from '@/lib/boardnow';
import { plain } from '@/lib/models';
import { choices } from '@/lib/several';
import { CARD, SeveralCard } from '@/og/several-card';

// Drawn when it is asked for, never while the site is being built: the rows start the demo's router.
export const dynamic = 'force-dynamic';
export const size = CARD;
export const contentType = 'image/png';
export const alt = 'One question, sealed in the browser to several open models, and the computers that would answer it';

export default async function Image() {
  const [b, sans] = await Promise.all([board(), readFile(join(process.cwd(), 'src/og/InstrumentSans-Medium.ttf'))]);
  const { all, first } = choices(b.rows, (b.asks ?? []).filter(plain), b.last);
  return new ImageResponse(<SeveralCard first={first.map((m) => all.find((c) => c.model === m)!)} />, {
    ...size,
    fonts: [{ name: 'Instrument Sans', data: sans, weight: 500, style: 'normal' }],
    headers: { 'cache-control': 'public, max-age=3600' },
  });
}
