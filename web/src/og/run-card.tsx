// What a link to /run shows when it is shared: the nodes that are up, and the next place standing open.
import { NAME } from '../brand';
import type { CardLine } from '../lib/sky';

export const CARD = { width: 1200, height: 630 };

export function RunCard({ lines }: { lines: readonly CardLine[] }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#000', color: '#f7f7f7', padding: '56px 72px', fontFamily: 'Instrument Sans' }}>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', fontSize: 76, letterSpacing: '-0.04em', lineHeight: 1.05, color: '#8c8c8c' }}>Every node on {NAME}, live.</div>
        <div style={{ display: 'flex', fontSize: 76, letterSpacing: '-0.04em', lineHeight: 1.05 }}>The next one is yours.</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {lines.map((l) => (
          <div key={l.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 78, borderTop: '1px solid #2a2a2a' }}>
            <div style={{ display: 'flex', alignItems: 'center', fontSize: 38, letterSpacing: '-0.02em', color: l.open ? '#14f195' : '#f7f7f7' }}>
              <div style={{ display: 'flex', width: 18, height: 18, borderRadius: 9, marginRight: 24, ...(l.open ? { border: '3px solid #14f195' } : { background: '#14f195' }) }} />
              {l.name}
            </div>
            <div style={{ display: 'flex', fontSize: 30, color: l.open ? '#14f195' : '#a8a8a8' }}>{l.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
