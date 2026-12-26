// What a link to a model's page shows when it is shared: its name, and what an answer costs.
import { NAME } from '../brand';

export const CARD = { width: 1200, height: 630 };

export function ModelCard({ id, asks, cost, by }: { id: string; asks: boolean; cost: string | null; by: string }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#000', color: '#f7f7f7', padding: '56px 72px', fontFamily: 'Instrument Sans' }}>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', fontSize: id.length > 24 ? 72 : id.length > 17 ? 96 : 120, letterSpacing: '-0.045em', lineHeight: 1.02 }}>{id}</div>
        <div style={{ display: 'flex', marginTop: 12, fontSize: 64, letterSpacing: '-0.04em', lineHeight: 1.08, color: '#8c8c8c' }}>{asks ? 'Ask it without an account.' : 'Private, on somebody’s computer.'}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', borderTop: '1px solid #2a2a2a', paddingTop: 32 }}>
        {cost ? (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 76, letterSpacing: '-0.04em', lineHeight: 1, color: '#14f195' }}>{cost}</div>
            <div style={{ display: 'flex', marginTop: 12, fontSize: 30, color: '#a8a8a8' }}>for 300 words, paid on Solana to {by}</div>
          </div>
        ) : <div style={{ display: 'flex', fontSize: 38, color: '#a8a8a8' }}>{by}</div>}
        <div style={{ display: 'flex', fontSize: 38, letterSpacing: '-0.02em' }}>{NAME}</div>
      </div>
    </div>
  );
}
