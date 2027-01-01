import { ImageResponse } from 'next/og';
import { notFound } from 'next/navigation';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dollars } from '@/lib/board';
import { board } from '@/lib/boardnow';
import { answerFrom, KEPT, modelIn, serversOf } from '@/lib/models';
import { CARD, ModelCard } from '@/og/model-card';

// Drawn when it is asked for, never while the site is being built: the rows start the demo's router.
export const dynamic = 'force-dynamic';
export const size = CARD;
export const contentType = 'image/png';
export const alt = 'An open model by name, asked without an account, and what an answer from it costs';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const id = modelIn((await params).id), b = await board(), servers = id ? serversOf(b.rows, id) : [];
  if (!id || (!servers.length && !KEPT.includes(id))) notFound();
  const cost = servers.some((s) => s.terms.output > 0 && !s.terms.picture) ? answerFrom(servers) : null;
  const sans = await readFile(join(process.cwd(), 'src/og/InstrumentSans-Medium.ttf'));
  return new ImageResponse(<ModelCard id={id} asks={cost !== null && (b.asks === null || b.asks.includes(id))} cost={cost === null ? null : dollars(String(cost))} by={!servers.length ? 'Nobody serves it right now. Yours could.' : servers.length === 1 ? servers[0].row.name : cost === null ? `${servers.length} computers serve it` : 'the computer that answers'} />, {
    ...size,
    fonts: [{ name: 'Instrument Sans', data: sans, weight: 500, style: 'normal' }],
    headers: { 'cache-control': 'public, max-age=3600' },
  });
}
