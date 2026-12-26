// What a link to the models page shows when it is shared: the four it begins with, and the computers that would answer.
import { NAME } from '../brand';
import type { Choice } from '../lib/several';

export const CARD = { width: 1200, height: 630 };
const COUNT = ['', 'One', 'Two', 'Three', 'Four'];

export function SeveralCard({ first }: { first: Choice[] }) {
  const n = first.length;
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#000', color: '#f7f7f7', padding: '56px 72px', fontFamily: 'Instrument Sans' }}>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', fontSize: 104, letterSpacing: '-0.045em', lineHeight: 1.02 }}>One question.</div>
        <div style={{ display: 'flex', fontSize: 104, letterSpacing: '-0.045em', lineHeight: 1.08, color: '#14f195' }}>{n > 1 ? `${COUNT[n]} models answer.` : 'No account.'}</div>
      </div>
      {n > 1 && (
        <div style={{ display: 'flex', gap: 24 }}>
          {first.map((c) => (
            <div key={c.model} style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, borderTop: '2px solid #14f195', paddingTop: 18 }}>
              <div style={{ display: 'flex', fontSize: c.model.length > 18 ? 22 : 27, letterSpacing: '-0.02em' }}>{c.model}</div>
              <div style={{ display: 'flex', marginTop: 8, fontSize: 22, color: '#a8a8a8' }}>{c.by.length > 22 ? `${c.by.slice(0, 21)}\u2026` : c.by}</div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', fontSize: 32, color: '#a8a8a8' }}>{n > 1 ? 'Sealed in your browser. No account.' : 'Sealed in your browser.'}</div>
        <div style={{ display: 'flex', fontSize: 38, letterSpacing: '-0.02em' }}>{NAME}</div>
      </div>
    </div>
  );
}
