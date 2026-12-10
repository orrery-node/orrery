import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TICKER } from '@/brand';
import { cardHolder, cardMoney, clip, readCard } from '@/lib/card';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'An answer from the Orrery network, with the GPU that gave it and what it was paid on Solana';

export default async function Image({ params }: { params: Promise<{ card: string }> }) {
  const { card: token } = await params;
  const [sans, mono] = await Promise.all([
    readFile(join(process.cwd(), 'src/og/InstrumentSans-Medium.ttf')),
    readFile(join(process.cwd(), 'src/og/GeistMono-Regular.ttf')),
  ]);
  const r = readCard(token);
  const c = r?.card;
  const holder = r?.signed && c ? cardHolder(c.off, TICKER) : null;
  const tag = !r ? 'NOT A CARD' : r.signed ? 'PAID ON SOLANA' : 'UNSIGNED CARD';
  const stats: [string, string, boolean][] = c
    ? [
        ['Answered by', clip(c.gpu, 22), false],
        ['Model', clip(c.model, 22), false],
        ['Paid on Solana', `${cardMoney(c.paid)} USDC`, true],
      ]
    : [];

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#000', color: '#f7f7f7', padding: '56px 72px', fontFamily: 'Instrument Sans' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 30 }}>
            <div style={{ width: 14, height: 14, borderRadius: 7, background: '#9945ff' }} />
            Orrery
          </div>
          <div style={{ display: 'flex', fontFamily: 'Geist Mono', fontSize: 20, color: r?.signed ? '#14f195' : '#858585' }}>{tag}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ display: 'flex', fontSize: 54, letterSpacing: '-0.03em', lineHeight: 1.08 }}>{c ? clip(c.q, 110) : 'This link holds no answer.'}</div>
          {c ? <div style={{ display: 'flex', fontSize: 26, lineHeight: 1.45, color: '#a8a8a8' }}>{clip(c.a, 210)}</div> : null}
          {holder ? (
            <div style={{ display: 'flex' }}>
              <div style={{ display: 'flex', fontSize: 22, color: '#d6bfff', border: '1px solid #5b2fa3', borderRadius: 999, padding: '8px 18px' }}>{holder}</div>
            </div>
          ) : null}
        </div>
        <div style={{ display: 'flex', borderTop: '1px solid #2e2e2e', paddingTop: 24 }}>
          {stats.map(([k, v, green], i) => (
            <div key={k} style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingLeft: i ? 28 : 0, borderLeft: i ? '1px solid #2e2e2e' : 'none', gap: 8 }}>
              <div style={{ display: 'flex', fontSize: 20, color: '#9c9c9c' }}>{k}</div>
              <div style={{ display: 'flex', fontFamily: 'Geist Mono', fontSize: 32, color: green ? '#14f195' : '#f7f7f7' }}>{v}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Instrument Sans', data: sans, weight: 500, style: 'normal' },
        { name: 'Geist Mono', data: mono, weight: 400, style: 'normal' },
      ],
    },
  );
}
